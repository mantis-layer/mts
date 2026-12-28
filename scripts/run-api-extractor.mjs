import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const apiExtractorBin = join(
  repoRoot,
  'node_modules',
  '@microsoft',
  'api-extractor',
  'bin',
  'api-extractor',
)

if (!existsSync(apiExtractorBin)) {
  console.error(`api-extractor 未安装：${apiExtractorBin}（先 pnpm install）`)
  process.exit(2)
}

const packagesDir = join(repoRoot, 'packages')
const entries = readdirSync(packagesDir, { withFileTypes: true }).filter(
  (e) => e.isDirectory(),
)

let failed = false
for (const entry of entries) {
  const pkgDir = join(packagesDir, entry.name)
  const config = join(pkgDir, 'api-extractor.json')
  if (!existsSync(config)) continue
  console.log(`[api-extract] ${entry.name}`)
  try {
    execFileSync(process.execPath, [apiExtractorBin, 'run', '--config', config], {
      cwd: pkgDir,
      stdio: 'inherit',
    })
  } catch {
    failed = true
  }
}

if (failed) {
  console.error('[api-extract] 存在包的 API 基线校验失败')
  process.exit(1)
}
console.log('[api-extract] 全部包 API 基线通过')
