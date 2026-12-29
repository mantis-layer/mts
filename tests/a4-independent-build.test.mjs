// A4 独立构建 gate（Issue #57）：两包支持独立构建产物（含 .d.ts）导出。
//
// 用仓库真实工具链（typescript lib/tsc.js）逐包独立编译：
// 1. 先按 workspace 依赖顺序产出 contracts 的常规 dist（plugin-sdk 的
//    `@agent-harness/contracts` 类型解析依赖它——与 `pnpm -r typecheck` 拓扑一致）；
// 2. 再把每包单独编译到各自的全新隔离 outDir，断言 index.js/index.d.ts 产出、
//    package.json `exports` 的 types/default 映射指向真实存在的产物，并用
//    Node 直接 import 隔离产物做运行时冒烟。
// 隔离 outDir 位于系统临时目录，测试结束清理。

import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const tscJs = join(repoRoot, 'node_modules', 'typescript', 'lib', 'tsc.js')

const tempRoot = mkdtempSync(join(tmpdir(), 'mts57-a4-'))

function runTsc(projectDir, outDir) {
  return spawnSync(
    process.execPath,
    [tscJs, '-p', join(projectDir, 'tsconfig.json'), '--outDir', outDir],
    { cwd: repoRoot, encoding: 'utf8', timeout: 180000 },
  )
}

function readPackageExports(pkgDir) {
  const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'))
  return pkg.exports?.['.'] ?? {}
}

afterAll(() => {
  rmSync(tempRoot, { recursive: true, force: true })
})

describe('A4 · @agent-harness/contracts 独立构建产物', () => {
  it('常规 dist 先产出（plugin-sdk 类型解析的 workspace 依赖序）', () => {
    const result = runTsc(join(repoRoot, 'packages', 'contracts'), join(repoRoot, 'packages', 'contracts', 'dist'))
    expect(result.status, result.stderr).toBe(0)
  })

  it('隔离 outDir 独立产出 index.js 与 index.d.ts', () => {
    const outDir = join(tempRoot, 'contracts')
    const result = runTsc(join(repoRoot, 'packages', 'contracts'), outDir)
    expect(result.status, result.stderr).toBe(0)
    expect(existsSync(join(outDir, 'index.js')), 'index.js 缺失').toBe(true)
    expect(existsSync(join(outDir, 'index.d.ts')), 'index.d.ts 缺失').toBe(true)
    const dts = readFileSync(join(outDir, 'index.d.ts'), 'utf8')
    expect(dts).toContain('PluginManifest')
    expect(dts).toContain('RunSnapshot')
  })

  it('exports 的 types/default 映射指向真实产物且可运行时导入', async () => {
    const pkgDir = join(repoRoot, 'packages', 'contracts')
    const exportsMap = readPackageExports(pkgDir)
    expect(exportsMap.types).toBe('./dist/index.d.ts')
    expect(exportsMap.default).toBe('./dist/index.js')
    expect(existsSync(join(pkgDir, exportsMap.types))).toBe(true)
    expect(existsSync(join(pkgDir, exportsMap.default))).toBe(true)

    const outDir = join(tempRoot, 'contracts-import')
    const result = runTsc(join(repoRoot, 'packages', 'contracts'), outDir)
    expect(result.status, result.stderr).toBe(0)
    const module = await import(pathToFileURL(join(outDir, 'index.js')).href)
    expect(module.CONTRACTS_SCHEMA_VERSION).toBe('1.0.0')
  })
})

describe('A4 · @agent-harness/plugin-sdk 独立构建产物', () => {
  it('隔离 outDir 独立产出 index.js 与 index.d.ts', () => {
    const outDir = join(tempRoot, 'plugin-sdk')
    const result = runTsc(join(repoRoot, 'packages', 'plugin-sdk'), outDir)
    expect(result.status, result.stderr).toBe(0)
    expect(existsSync(join(outDir, 'index.js')), 'index.js 缺失').toBe(true)
    expect(existsSync(join(outDir, 'index.d.ts')), 'index.d.ts 缺失').toBe(true)
    const dts = readFileSync(join(outDir, 'index.d.ts'), 'utf8')
    expect(dts).toContain('definePlugin')
    expect(dts).toContain('PluginManifestError')
  })

  it('exports 的 types/default 映射指向真实产物且可运行时导入', async () => {
    const pkgDir = join(repoRoot, 'packages', 'plugin-sdk')
    const exportsMap = readPackageExports(pkgDir)
    expect(exportsMap.types).toBe('./dist/index.d.ts')
    expect(exportsMap.default).toBe('./dist/index.js')

    // plugin-sdk 常规 dist 产出：运行时入口的裸包名 `@agent-harness/contracts`
    // 经 repo node_modules 工作区符号链接解析到 contracts dist（隔离 outDir 不在
    // repo 解析树上，运行时冒烟走真实 dist）。
    const build = runTsc(pkgDir, join(pkgDir, 'dist'))
    expect(build.status, build.stderr).toBe(0)
    expect(existsSync(join(pkgDir, exportsMap.types))).toBe(true)
    expect(existsSync(join(pkgDir, exportsMap.default))).toBe(true)

    const module = await import(pathToFileURL(join(pkgDir, 'dist', 'index.js')).href)
    expect(module.PLUGIN_SDK_CONTRACT_VERSION).toBe('1.0.0')
    expect(typeof module.definePlugin).toBe('function')
    expect(typeof module.defineLoop).toBe('function')
    expect(typeof module.defineCompaction).toBe('function')
    expect(typeof module.defineTool).toBe('function')
    const manifest = module.definePlugin({
      id: 'a4-smoke-plugin',
      version: '0.1.0',
      entry: './dist/index.js',
      runtime: { node: '>=22.0.0' },
      contributions: [
        module.defineLoop({ id: 'smoke-loop', contractVersion: '1.0.0' }),
      ],
    })
    expect(manifest.schemaVersion).toBe('1.0.0')
    expect(manifest.contributions[0].kind).toBe('loop')
  })
})
