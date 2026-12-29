// 声明门禁端到端反例套件（Issue #56 返修二轮）。
//
// 独验二轮指出：现有单测多用预造报告，未覆盖「从真实 TS 入口生成声明 → 基线
// 更新」的整条路径；且两类泄漏在基线已更新情形下仍被放行——公开 `ai/test`
// 子路径类型（Experimental_MockSpeechTranslationModelV4）与经 alias 引用相对
// 模块 @internal 接口（ae-forgotten-export 仅留警告）。
//
// 本套件用仓库真实工具链（typescript 6.0.3 的 lib/tsc.js + @microsoft/api-extractor
// 7.61.2 内置编译器）在临时目录从真实 TS 源码生成 dist/index.d.ts、真实更新基线，
// 再走 scripts/check-public-types.mjs 裁决：
// - ai/test 子路径：extractor --local 成功（基线接受）但门禁退出 1；
// - 内部类型穿透：仓库式 extractor 配置（ae-forgotten-export=error）令基线更新
//   本身退出非 0；容忍式配置下报告含 ae-forgotten-export，门禁退出 1；
// - 合法对照（StandardSchemaV1 再导出 + HarnessId）：全程退出 0。

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const tscJs = join(repoRoot, 'node_modules', 'typescript', 'lib', 'tsc.js')
const apiExtractorBin = join(
  repoRoot,
  'node_modules',
  '@microsoft',
  'api-extractor',
  'bin',
  'api-extractor',
)
const gateScript = join(repoRoot, 'scripts', 'check-public-types.mjs')

const baseTemp = process.env.MTS56_TEMP_ROOT ?? tmpdir()
const fixtureRoot = mkdtempSync(join(baseTemp, 'api-e2e-'))
const symlinkType = process.platform === 'win32' ? 'junction' : 'dir'

function writeTree(rootDir, files) {
  for (const [relPath, content] of Object.entries(files)) {
    const abs = join(rootDir, relPath)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content)
  }
}

function linkExternal(rootDir, linkPath, repoTarget) {
  const abs = join(rootDir, linkPath)
  mkdirSync(dirname(abs), { recursive: true })
  symlinkSync(join(repoRoot, repoTarget), abs, symlinkType)
}

function runNode(args, cwd) {
  return spawnSync(process.execPath, args, { cwd, encoding: 'utf8', timeout: 180000 })
}

function runGate(rootDir) {
  return runNode([gateScript, rootDir], rootDir)
}

const TSCONFIG = JSON.stringify(
  {
    compilerOptions: {
      target: 'ES2023',
      lib: ['ES2023'],
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
      strict: true,
      verbatimModuleSyntax: true,
      isolatedModules: true,
      declaration: true,
      emitDeclarationOnly: true,
      rootDir: 'src',
      outDir: 'dist',
      skipLibCheck: true,
    },
    include: ['src'],
  },
  null,
  2,
)

const EXTRACTOR_BASE = {
  mainEntryPointFilePath: '<projectFolder>/dist/index.d.ts',
  apiReport: {
    enabled: true,
    reportFolder: '<projectFolder>/etc/',
    reportTempFolder: '<projectFolder>/etc/temp/',
  },
  docModel: { enabled: false },
  dtsRollup: { enabled: false },
  tsdocMetadata: { enabled: false },
}

/** 仓库式配置：ae-forgotten-export 升为 error 且不写进报告（与各包
 * api-extractor.json 同形）。注意默认规则 addToApiReportFile=true 会把消息
 * 埋进报告而绕过 logLevel，必须显式置 false 才会真正 fail the build。 */
const EXTRACTOR_STRICT = {
  ...EXTRACTOR_BASE,
  messages: {
    extractorMessageReporting: {
      'ae-forgotten-export': { logLevel: 'error', addToApiReportFile: false },
    },
  },
}

/** 容忍式配置：模拟绕过包内配置的情形，仅靠门禁兜底。 */
const EXTRACTOR_TOLERANT = { ...EXTRACTOR_BASE }

function buildFixture(name, srcFiles, extractorConfig, external) {
  const root = join(fixtureRoot, name)
  const pkgDir = join(root, 'packages', name)
  writeTree(pkgDir, {
    // 与仓库包同形：ESM（type: module）——缺失时 NodeNext 会按 CJS 解析 .ts，
    // 且 api-extractor 找不到项目 package.json 直接退出 1。合法对照须名为
    // contracts（门禁按包名放行 @standard-schema/spec 再导出）。
    'package.json': JSON.stringify(
      { name: `@agent-harness/${name}`, private: true, type: 'module' },
      null,
      2,
    ) + '\n',
    'tsconfig.json': TSCONFIG,
    'api-extractor.json': JSON.stringify(extractorConfig, null, 2) + '\n',
    ...srcFiles,
  })
  if (external) {
    for (const [link, target] of Object.entries(external)) linkExternal(root, link, target)
  }
  return { root, pkgDir }
}

function compile(pkgDir) {
  return runNode([tscJs, '-p', join(pkgDir, 'tsconfig.json')], pkgDir)
}

function updateBaseline(pkgDir) {
  return runNode(
    [apiExtractorBin, 'run', '--config', join(pkgDir, 'api-extractor.json'), '--local'],
    pkgDir,
  )
}

afterAll(() => {
  rmSync(fixtureRoot, { recursive: true, force: true })
})

describe('T-API-e2e：真实 TS 入口 → 声明生成 → 基线更新 → 门禁裁决', () => {
  it(
    'ai/test 子路径：tsc 生成、extractor --local 基线更新成功，但门禁退出 1 并点名 ai/test',
    { timeout: 300000 },
    () => {
      const { root, pkgDir } = buildFixture(
        'vendor-subpath',
        {
          'src/index.ts':
            "import type { Experimental_MockSpeechTranslationModelV4 } from 'ai/test'\n" +
            '/** 供应商子路径类型公开面反例。 @public */\n' +
            'export const MOCK_MODEL: Experimental_MockSpeechTranslationModelV4 | undefined = undefined\n',
        },
        EXTRACTOR_STRICT,
        { 'node_modules/ai': 'packages/adapter-ai-sdk/node_modules/ai' },
      )
      const tsc = compile(pkgDir)
      expect(tsc.status, `tsc 失败：${tsc.stdout}${tsc.stderr}`).toBe(0)
      const extractor = updateBaseline(pkgDir)
      expect(extractor.status, `extractor 失败：${extractor.stdout}${extractor.stderr}`).toBe(0)
      const gate = runGate(root)
      expect(gate.status).toBe(1)
      expect(gate.stdout + gate.stderr).toContain('ai/test')
    },
  )

  it(
    '内部类型穿透：仓库式配置下基线更新本身退出非 0（ae-forgotten-export 已升 error）',
    { timeout: 300000 },
    () => {
      const { root, pkgDir } = buildFixture(
        'internal-leak-strict',
        {
          'src/internal.ts': 'export interface _QaWorkerState {\n  readonly tag: "qa-worker"\n}\n',
          'src/index.ts':
            "import type { _QaWorkerState } from './internal.js'\n" +
            '/** 引用未从入口导出的内部接口（相对模块 alias 穿透）。 @public */\n' +
            'export interface PublicHandle {\n  readonly worker: _QaWorkerState\n}\n',
        },
        EXTRACTOR_STRICT,
      )
      const tsc = compile(pkgDir)
      expect(tsc.status, `tsc 失败：${tsc.stdout}${tsc.stderr}`).toBe(0)
      const extractor = updateBaseline(pkgDir)
      expect(extractor.status).not.toBe(0)
      expect(extractor.stdout + extractor.stderr).toContain('ae-forgotten-export')
    },
  )

  it(
    '内部类型穿透（绕过包内配置的兜底）：容忍式 extractor 更新基线成功，门禁仍退出 1',
    { timeout: 300000 },
    () => {
      const { root, pkgDir } = buildFixture(
        'internal-leak-tolerant',
        {
          'src/internal.ts': 'export interface _QaWorkerState {\n  readonly tag: "qa-worker"\n}\n',
          'src/index.ts':
            "import type { _QaWorkerState } from './internal.js'\n" +
            '/** 引用未从入口导出的内部接口（相对模块 alias 穿透）。 @public */\n' +
            'export interface PublicHandle {\n  readonly worker: _QaWorkerState\n}\n',
        },
        EXTRACTOR_TOLERANT,
      )
      const tsc = compile(pkgDir)
      expect(tsc.status, `tsc 失败：${tsc.stdout}${tsc.stderr}`).toBe(0)
      const extractor = updateBaseline(pkgDir)
      expect(extractor.status, `extractor 失败：${extractor.stdout}${extractor.stderr}`).toBe(0)
      const gate = runGate(root)
      expect(gate.status).toBe(1)
      expect(gate.stdout + gate.stderr).toContain('ae-forgotten-export')
    },
  )

  it(
    '合法对照：StandardSchemaV1 再导出 + 本地接口，tsc/基线更新/门禁全程退出 0',
    { timeout: 300000 },
    () => {
      const { root, pkgDir } = buildFixture(
        'contracts',
        {
          'src/index.ts':
            "import type { StandardSchemaV1 } from '@standard-schema/spec'\n" +
            '/** 纯类型协议再导出（contracts 同形合法面）。 @public */\n' +
            'export type { StandardSchemaV1 }\n\n' +
            '/** 本地公开接口。 @public */\n' +
            'export interface HarnessId {\n  readonly kind: string\n  readonly id: string\n}\n',
        },
        EXTRACTOR_STRICT,
        {
          'node_modules/@standard-schema/spec':
            'packages/contracts/node_modules/@standard-schema/spec',
        },
      )
      const tsc = compile(pkgDir)
      expect(tsc.status, `tsc 失败：${tsc.stdout}${tsc.stderr}`).toBe(0)
      const extractor = updateBaseline(pkgDir)
      expect(extractor.status, `extractor 失败：${extractor.stdout}${extractor.stderr}`).toBe(0)
      const gate = runGate(root)
      expect(gate.status, `门禁误报：${gate.stdout}${gate.stderr}`).toBe(0)
    },
  )
})
