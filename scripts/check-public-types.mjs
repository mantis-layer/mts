// 声明门禁（Issue #56 返修 · 独立供应商类型禁止规则）。
//
// 背景：API Extractor 的基线校验只保证「公开面与基线一致」——把违规的供应商
// 类型发射进 `.d.ts` 后顺手更新基线，`pnpm api-extract` 仍退出 0（独验实测，
// 含 `ai.LanguageModel` 与二轮的 `ai/test` 子路径两类）。本脚本提供独立于基线
// 的硬门禁，挂在 `api-extract` 末尾，也可单独跑 `pnpm lint:api`。
//
// 扫描对象（每包，存在才扫）：
// - `packages/*/etc/*.api.md`（API Extractor 基线报告，git 跟踪，新克隆即有）
// - `packages/*/dist/**/*.d.ts`（typecheck 发射的声明；`api-extract` 先跑 typecheck）
//
// 边界（对应 §1 直接复用开源库的归属约束 + §2.5 防腐层）：
// - `ai` 及其子路径（如 `ai/test`）、`@ai-sdk/*`：任何包的公开面都禁止
//   （M0 公开面不含供应商模型类型；二轮独验证实子路径曾放行）。
// - `@standard-schema/spec`：纯类型协议，仅 `contracts` 允许（再导出 StandardSchemaV1）。
// - `memfs`：仅 `workspace-local` 允许（基线已含 memfs.Volume 占位）。
// - `@agent-harness/*` 工作区内部类型与相对导入：允许。
// - `ae-forgotten-export` / `ae-incompatible-release-tags`：基线报告里出现即违规。
//   前者 = 公开面引用了未从入口导出的内部类型；后者 = @public 符号签名引用了
//   @internal 对象（三轮独验：显式再导出的 @internal 被公开别名引用时两项门禁
//   均放行）。各包 api-extractor.json 已把两条消息升为 error，此处兜底防配置被绕过。
// - `@internal` 声明标记：基线（complete 变体）中出现 `// @internal` 标记的声明
//   即违规 —— 内部对象已实际进入公开面基线。
// - 悬空类型引用：报告 ts 代码块里类型位置出现的标识符既未在报告内声明/导入、
//   也不是内置全局 —— 即「隐藏对象泄漏落盘」（三轮独验：extractor 配置使
//   `--local` 退出 1 时仍把实际签名写入基线，且 `addToApiReportFile: false`
//   使报告不含任何警告文本，只能按悬空名识别）。

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = process.argv[2]
  ? resolve(process.argv[2])
  : dirname(dirname(fileURLToPath(import.meta.url)))

const packagesDir = join(repoRoot, 'packages')

if (!existsSync(packagesDir)) {
  console.error(`[check-public-types] 未找到 packages 目录：${packagesDir}`)
  process.exit(2)
}

/** 模块说明符提取：`from 'x'`、`import('x')`、`require('x')`。 */
const SPECIFIER_PATTERNS = [
  /\bfrom\s*['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
]

function specifiersOf(text) {
  const found = new Set()
  for (const re of SPECIFIER_PATTERNS) {
    re.lastIndex = 0
    let m
    while ((m = re.exec(text)) !== null) found.add(m[1])
  }
  return [...found]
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

/** TS 关键字/原语与内置全局类型：悬空引用检测的白名单。 */
const TS_BUILTIN_NAMES = new Set([
  'string', 'number', 'boolean', 'any', 'unknown', 'never', 'void', 'null', 'undefined',
  'object', 'symbol', 'bigint', 'true', 'false', 'this', 'typeof', 'keyof', 'readonly',
  'infer', 'extends', 'in', 'out', 'asserts', 'is', 'abstract', 'const', 'enum',
  'Record', 'Partial', 'Required', 'Readonly', 'Pick', 'Omit', 'Exclude', 'Extract',
  'NonNullable', 'ReturnType', 'Parameters', 'InstanceType', 'Awaited', 'ConstructorParameters',
  'Promise', 'Array', 'ReadonlyArray', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Date',
  'RegExp', 'Error', 'Symbol', 'Iterable', 'AsyncIterable', 'Iterator', 'Generator',
  'AsyncGenerator', 'IterableIterator', 'JSON',
])

/** 提取 api.md 报告 ts 代码块里的悬空类型引用（类型位置用到、但报告内
 * 既未声明也未导入、亦非 TS 内置名的标识符）——识别「隐藏对象泄漏落盘」。 */
function danglingTypeReferences(text) {
  const block = /```ts\r?\n([\s\S]*?)```/.exec(text)
  if (!block) return []
  const lines = block[1].split(/\r?\n/).filter((l) => !l.trim().startsWith('//'))
  const known = new Set()
  const typeTexts = []
  for (const line of lines) {
    let m
    // 声明与导入名：export interface X / export type X / export const X / export { X } …
    const declRe =
      /^\s*export\s+(?:declare\s+)?(?:abstract\s+)?(interface|type|class|const|enum|function|namespace)\s+([A-Za-z_$][\w$]*)/
    if ((m = declRe.exec(line))) {
      known.add(m[2])
      continue
    }
    if ((m = /^\s*export\s+(?:type\s+)?\{([^}]+)\}/.exec(line))) {
      for (const part of m[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/).pop()?.trim()
        if (name) known.add(name)
      }
      continue
    }
    if ((m = /^\s*import\s+(?:type\s+)?(?:\{([^}]+)\}|([A-Za-z_$][\w$]*)|\*\s+as\s+([A-Za-z_$][\w$]*))/.exec(line))) {
      if (m[1]) {
        for (const part of m[1].split(',')) {
          const name = part.trim().split(/\s+as\s+/).pop()?.trim()
          if (name) known.add(name)
        }
      }
      if (m[2]) known.add(m[2])
      if (m[3]) known.add(m[3])
      continue
    }
    // 类型位置：属性签名 `name: T;`、别名 `= T`、`extends T`
    if ((m = /:\s*([^;]+);?\s*$/.exec(line))) typeTexts.push(m[1])
    if ((m = /=\s*(.+);?\s*$/.exec(line)) && !/^\s*export\s+type\s/.test(line)) typeTexts.push(m[1])
    if ((m = /\bextends\s+([^{]+)\{/.exec(line))) typeTexts.push(m[1])
  }
  const dangling = new Set()
  for (const t of typeTexts) {
    for (const id of t.match(/[A-Za-z_$][\w$]*/g) ?? []) {
      if (!known.has(id) && !TS_BUILTIN_NAMES.has(id)) dangling.add(id)
    }
  }
  return [...dangling]
}

/** api.md 报告级裁决：警告文本、@internal 声明标记与悬空内部引用。 */
function reportViolations(text) {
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
  for (const id of danglingTypeReferences(text)) {
    found.push(`隐藏对象泄漏落盘：类型位置引用了报告内未声明/未导入的 \`${id}\``)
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
    for (const spec of specifiersOf(text)) {
      const verdict = judge(entry.name, spec)
      if (verdict) violations.push(`${rel} → ${verdict}`)
    }
    if (file.endsWith('.api.md')) {
      for (const v of reportViolations(text)) violations.push(`${rel} → ${v}`)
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
