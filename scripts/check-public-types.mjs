// 声明门禁（Issue #56 返修 · 独立供应商类型禁止规则）。
//
// 背景：API Extractor 的基线校验只保证「公开面与基线一致」——把违规的供应商
// 类型发射进 `.d.ts` 后顺手更新基线，聚合门仍可能通过。本脚本提供独立于基线
// 的硬门禁，挂在 `api-extract` 末尾，也可单独跑 `pnpm lint:api`。
//
// 扫描对象（每包，存在才扫）：
// - `packages/*/etc/*.api.md`（API Extractor 基线报告，git 跟踪，新克隆即有）
// - `packages/*/dist/**/*.d.ts`（typecheck 发射的声明；`api-extract` 先跑 typecheck）
//
// 边界（对应 §1 直接复用开源库的归属约束 + §2.5 防腐层）：
// - `ai` 及其子路径（如 `ai/test`）、`@ai-sdk/*`：任何包的公开面都禁止
//   （M0 公开面不含供应商模型类型）。
// - `@standard-schema/spec`：纯类型协议，仅 `contracts` 允许（再导出 StandardSchemaV1）。
// - `memfs`：仅 `workspace-local` 允许（基线已含 memfs.Volume 占位）。
// - `@agent-harness/*` 工作区内部类型与相对导入：允许。
// - `ae-forgotten-export` / `ae-incompatible-release-tags`：基线报告里出现即违规。
//   前者 = 公开面引用了未从入口导出的内部类型；后者 = @public 符号签名引用了
//   @internal 对象。各包 api-extractor.json 已把两条消息升为 error，此处兜底。
// - `@internal` 声明标记：基线（complete 变体）中出现 `// @internal` 标记的声明
//   即违规 —— 内部对象已实际进入公开面基线。
// - 悬空类型引用：报告 ts 代码块里类型位置引用的类型名既未在报告内声明/导入、
//   也不是内置全局 —— 即「隐藏对象泄漏落盘」（extractor 配置使 `--local`
//   退出 1 时仍会把实际签名写入基线，且 `addToApiReportFile: false` 使报告
//   不含任何警告文本，只能按悬空名识别）。
//
// 实现说明（四轮返修）：声明/引用/说明符识别用仓库 TypeScript（6.0.3）AST
// 解析，不再用文本正则——正则曾在识别导出声明名后提前结束该行，漏掉类型别名
// 右侧与函数返回位置的类型引用；又把属性类型位置的字符串字面量（如
// `kind: "acceptance-control"`）误当悬空类型名。AST 区分 TypeReference 与
// LiteralType/关键字类型后两类问题同源消除。运行需要 node_modules/typescript
// （`pnpm install` 后即可）。

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const repoRoot = process.argv[2]
  ? resolve(process.argv[2])
  : dirname(dirname(fileURLToPath(import.meta.url)))

const packagesDir = join(repoRoot, 'packages')

if (!existsSync(packagesDir)) {
  console.error(`[check-public-types] 未找到 packages 目录：${packagesDir}`)
  process.exit(2)
}

/** TS 内置全局类型（关键字类型不会成为 TypeReference，无需列入）。 */
const TS_GLOBAL_TYPES = new Set([
  'Record', 'Partial', 'Required', 'Readonly', 'Pick', 'Omit', 'Exclude', 'Extract',
  'NonNullable', 'ReturnType', 'Parameters', 'InstanceType', 'Awaited',
  'ConstructorParameters', 'ThisParameterType', 'OmitThisParameter', 'NoInfer',
  'Uppercase', 'Lowercase', 'Capitalize', 'Uncapitalize',
  'Promise', 'Array', 'ReadonlyArray', 'Map', 'Set', 'WeakMap', 'WeakSet',
  'Date', 'RegExp', 'Error', 'EvalError', 'RangeError', 'ReferenceError',
  'SyntaxError', 'TypeError', 'URIError',
  'Iterable', 'IterableIterator', 'Iterator', 'AsyncIterable', 'AsyncIterator',
  'Generator', 'AsyncGenerator',
  'Symbol', 'Intl', 'NodeJS', 'globalThis',
])

/**
 * 用 TypeScript AST 分析一段 TS 源（api.md 的 ts 代码块或 .d.ts 文本）：
 * - moduleSpecifiers：import/export/from 的模块说明符与内联 import("x")。
 * - knownNames：块内声明或导入的类型/值名（判定悬空的已知集合）。
 * - referencedTypeNames：类型位置引用的类型名（TypeReference、extends、typeof 查询）。
 */
function analyzeTs(sourceText, fileName) {
  const sf = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true)
  const moduleSpecifiers = new Set()
  const knownNames = new Set()
  const referencedTypeNames = new Set()

  const addSpecifier = (node) => {
    if (node && ts.isStringLiteral(node)) moduleSpecifiers.add(node.text)
  }
  const leftmostIdentifier = (name) => {
    let n = name
    while (ts.isQualifiedName(n) || ts.isPropertyAccessExpression(n)) n = n.left ?? n.expression
    return ts.isIdentifier(n) ? n.text : null
  }

  const visit = (node) => {
    if (ts.isImportDeclaration(node)) {
      addSpecifier(node.moduleSpecifier)
      const clause = node.importClause
      if (clause) {
        if (clause.name) knownNames.add(clause.name.text)
        if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
          knownNames.add(clause.namedBindings.name.text)
        }
        if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
          for (const el of clause.namedBindings.elements) knownNames.add(el.name.text)
        }
      }
    } else if (ts.isExportDeclaration(node)) {
      addSpecifier(node.moduleSpecifier)
      if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const el of node.exportClause.elements) {
          knownNames.add((el.propertyName ?? el.name).text)
        }
      }
    } else if (
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isClassDeclaration(node) ||
      ts.isEnumDeclaration(node) ||
      ts.isFunctionDeclaration(node) ||
      ts.isModuleDeclaration(node)
    ) {
      if (node.name && ts.isIdentifier(node.name)) knownNames.add(node.name.text)
    } else if (ts.isVariableStatement(node)) {
      for (const d of node.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) knownNames.add(d.name.text)
      }
    } else if (ts.isImportTypeNode(node)) {
      if (node.argument && ts.isLiteralTypeNode(node.argument)) {
        addSpecifier(node.argument.literal)
      }
    }

    // 类型位置的引用收集。
    if (ts.isTypeReferenceNode(node)) {
      const id = leftmostIdentifier(node.typeName)
      if (id) referencedTypeNames.add(id)
    } else if (ts.isExpressionWithTypeArguments(node)) {
      const id = leftmostIdentifier(node.expression)
      if (id) referencedTypeNames.add(id)
    } else if (ts.isTypeQueryNode(node)) {
      const id = leftmostIdentifier(node.exprName)
      if (id) referencedTypeNames.add(id)
    }

    ts.forEachChild(node, visit)
  }
  visit(sf)

  return {
    moduleSpecifiers: [...moduleSpecifiers],
    knownNames,
    referencedTypeNames: [...referencedTypeNames],
  }
}

/** 兜底：AST 之外再扫 require('x')（tsc 的 ESM 声明不会出现，防手工报告形态）。 */
function requireSpecifiersOf(text) {
  const found = []
  const re = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  let m
  while ((m = re.exec(text)) !== null) found.push(m[1])
  return found
}

/** 供应商/外部类型边界裁决：返回违规说明，合法返回 null。 */
function judge(pkgName, specifier) {
  if (specifier.startsWith('.') || specifier.startsWith('/')) return null
  if (specifier.startsWith('@agent-harness/')) return null
  if (specifier.startsWith('node:')) return null
  if (specifier === 'ai' || specifier.startsWith('ai/') || specifier.startsWith('@ai-sdk/')) {
    return `供应商模型 SDK 类型 \`${specifier}\` 禁止出现在任何公开面（§2.5 防腐层；M0 公开面不含 ai、ai/* 子路径与 @ai-sdk/* 类型）`
  }
  if (specifier === '@standard-schema/spec') {
    if (pkgName === 'contracts') return null
    return `纯类型协议 \`${specifier}\` 仅允许在 contracts 再导出（§1；当前出现在 ${pkgName}）`
  }
  if (specifier === 'memfs') {
    if (pkgName === 'workspace-local') return null
    return `\`memfs\` 类型仅允许出现在 workspace-local（§2.6；当前出现在 ${pkgName}）`
  }
  return null
}

/** api.md 报告级裁决：警告文本、@internal 声明标记与悬空内部引用。 */
function reportViolations(text, analysis) {
  const found = []
  if (text.includes('ae-forgotten-export')) {
    found.push('内部类型穿透：报告含 ae-forgotten-export（公开面引用了未从入口导出的内部类型）')
  }
  if (text.includes('ae-incompatible-release-tags')) {
    found.push('内部对象暴露：报告含 ae-incompatible-release-tags（@public 符号签名引用了 @internal 对象）')
  }
  if (/^\s*\/\/\s*@internal\b/m.test(text)) {
    found.push('内部对象暴露：报告含 @internal 声明标记（内部对象已进入公开面基线）')
  }
  for (const name of analysis.referencedTypeNames) {
    if (!analysis.knownNames.has(name) && !TS_GLOBAL_TYPES.has(name)) {
      found.push(`隐藏对象泄漏落盘：类型位置引用了报告内未声明/未导入的 \`${name}\``)
    }
  }
  return found
}

const violations = []
const scanned = []

for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const pkgDir = join(packagesDir, entry.name)
  const targets = []
  const etcDir = join(pkgDir, 'etc')
  if (existsSync(etcDir)) {
    for (const f of readdirSync(etcDir)) {
      if (f.endsWith('.api.md')) targets.push(join(etcDir, f))
    }
  }
  const distDir = join(pkgDir, 'dist')
  if (existsSync(distDir)) {
    for (const f of readdirSync(distDir)) {
      if (f.endsWith('.d.ts')) targets.push(join(distDir, f))
    }
  }
  if (targets.length === 0) continue
  for (const file of targets) {
    const text = readFileSync(file, 'utf8')
    const rel = relative(repoRoot, file)
    scanned.push(rel)

    const isReport = file.endsWith('.api.md')
    const tsText = isReport
      ? (/```ts\r?\n([\s\S]*?)```/.exec(text)?.[1] ?? '')
      : text
    const analysis = analyzeTs(tsText, rel.replace(/[^\w.-]/g, '_'))

    const specifiers = [
      ...analysis.moduleSpecifiers,
      ...requireSpecifiersOf(text),
    ]
    for (const spec of specifiers) {
      const verdict = judge(entry.name, spec)
      if (verdict) violations.push(`${rel} → ${verdict}`)
    }
    if (isReport) {
      for (const v of reportViolations(text, analysis)) violations.push(`${rel} → ${v}`)
    }
  }
}

if (scanned.length === 0) {
  console.error(
    '[check-public-types] 未发现任何 API 基线或声明产物（先 pnpm typecheck / pnpm api-extract）',
  )
  process.exit(2)
}

if (violations.length > 0) {
  console.error('[check-public-types] 公开面供应商/外部类型泄露：')
  for (const v of violations) console.error(`  - ${v}`)
  process.exit(1)
}

console.log(`[check-public-types] ${scanned.length} 个公开面文件零供应商类型泄露`)
