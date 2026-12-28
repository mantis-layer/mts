// 声明门禁（Issue #56 返修 · 独立供应商类型禁止规则）。
//
// 背景：API Extractor 的基线校验只保证「公开面与基线一致」——把违规的
// `ai.LanguageModel` 发射进 `.d.ts` 后顺手更新基线，`pnpm api-extract` 仍退出 0
// （独验实测）。`.scd/architecture.md` §1/§2.5 要求公开 `.d.ts` 不泄露供应商 SDK
// 类型，本脚本提供独立于基线的硬门禁，挂在 `api-extract` 末尾，也可单独跑
// `pnpm lint:api`。
//
// 扫描对象（每包，存在才扫）：
// - `packages/*/etc/*.api.md`（API Extractor 基线报告，git 跟踪，新克隆即有）
// - `packages/*/dist/**/*.d.ts`（typecheck 发射的声明；`api-extract` 先跑 typecheck）
//
// 边界（对应 §1 直接复用开源库的归属约束 + §2.5 防腐层）：
// - `ai` / `@ai-sdk/*`：任何包的公开面都禁止（M0 公开面不含供应商模型类型）。
// - `@standard-schema/spec`：纯类型协议，仅 `contracts` 允许（再导出 StandardSchemaV1）。
// - `memfs`：仅 `workspace-local` 允许（基线已含 memfs.Volume 占位）。
// - `@agent-harness/*` 工作区内部类型与相对导入：允许。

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
  if (specifier === 'ai' || specifier.startsWith('@ai-sdk/')) {
    return `供应商模型 SDK 类型 \`${specifier}\` 禁止出现在任何公开面（§2.5 防腐层；M0 公开面不含 ai/@ai-sdk/* 类型）`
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
    scanned.push(relative(repoRoot, file))
    for (const spec of specifiersOf(text)) {
      const verdict = judge(entry.name, spec)
      if (verdict) violations.push(`${relative(repoRoot, file)} → ${verdict}`)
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
