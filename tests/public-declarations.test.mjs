// 声明门禁反例套件（Issue #56 返修 · 独立供应商类型禁止规则）。
//
// 目标：证明 `scripts/check-public-types.mjs` 不依赖 API Extractor 基线也能拒绝
// 公开面泄露供应商模型类型 —— 独验实测「公开 ai.LanguageModel 可发射至 .d.ts，
// 把基线更新到包含它之后 api-extract 仍退出 0」，本套件固定该漏点的回归。
//
// 红：无独立规则时（脚本缺失或放行 ai/@ai-sdk/*），违规 fixture 退出 0，漏过为红。
// 绿：违规公开面退出 1 并点名说明符；合法纯类型协议（contracts 的
//     StandardSchemaV1 再导出）与 workspace-local 的 memfs 占位退出 0。
//
// fixture 在系统临时目录中构建（运行时可用 MTS56_TEMP_ROOT 覆盖），只含
// `packages/<pkg>/etc/<pkg>.api.md` 基线形态 —— 即「基线已被更新到接受泄露」
// 之后的状态，脚本必须仍然拒绝。

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const gateScript = join(repoRoot, 'scripts', 'check-public-types.mjs')

const baseTemp = process.env.MTS56_TEMP_ROOT ?? tmpdir()
const fixtureRoot = mkdtempSync(join(baseTemp, 'api-gate-'))

function writeFixture(name, files) {
  const root = join(fixtureRoot, name)
  for (const [relPath, content] of Object.entries(files)) {
    const abs = join(root, relPath)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content)
  }
  return root
}

function runGate(rootDir) {
  return spawnSync(process.execPath, [gateScript, rootDir], {
    encoding: 'utf8',
    timeout: 120000,
  })
}

/** 模拟「违规类型已发射进 .d.ts 且基线已更新接受」之后的基线形态。 */
const AI_LEAK_REPORT = [
  '## API Report File for "@agent-harness/adapter-ai-sdk"',
  '',
  '```ts',
  '',
  "import type { LanguageModel } from 'ai';",
  '',
  '// @public',
  'export declare const leakModel: LanguageModel;',
  '',
  '```',
  '',
].join('\n')

afterAll(() => {
  rmSync(fixtureRoot, { recursive: true, force: true })
})

describe('T-API-gate：声明门禁独立于基线拒绝供应商类型', () => {
  it('脚本存在', () => {
    expect(gateScript.endsWith('check-public-types.mjs')).toBe(true)
  })

  it(
    '反例：公开 ai.LanguageModel（即使基线已更新接受）退出 1 并点名 ai',
    { timeout: 120000 },
    () => {
      const root = writeFixture('vendor-leak', {
        'packages/adapter-ai-sdk/etc/adapter-ai-sdk.api.md': AI_LEAK_REPORT,
      })
      const run = runGate(root)
      expect(run.status).toBe(1)
      expect(run.stdout + run.stderr).toContain('ai')
      expect(run.stdout + run.stderr).toContain('adapter-ai-sdk')
    },
  )

  it(
    '反例：ai/test 等供应商子路径（即使基线已更新接受）退出 1 并点名子路径',
    { timeout: 120000 },
    () => {
      const root = writeFixture('vendor-subpath-unit', {
        'packages/adapter-ai-sdk/etc/adapter-ai-sdk.api.md': [
          '## API Report File for "@agent-harness/adapter-ai-sdk"',
          '',
          '```ts',
          '',
          "import type { Experimental_MockSpeechTranslationModelV4 } from 'ai/test';",
          '',
          '// @public',
          'export declare const MOCK_MODEL: Experimental_MockSpeechTranslationModelV4 | undefined;',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status).toBe(1)
      expect(run.stdout + run.stderr).toContain('ai/test')
    },
  )

  it(
    '反例：报告含 ae-forgotten-export（内部类型穿透）退出 1',
    { timeout: 120000 },
    () => {
      const root = writeFixture('forgotten-export-unit', {
        'packages/sdk/etc/sdk.api.md': [
          '## API Report File for "@agent-harness/sdk"',
          '',
          '```ts',
          '',
          'Warning: (ae-forgotten-export) Symbol "_QaWorkerState" refers to a child',
          'of "src/internal.ts", but is not exported from the entry point.',
          '',
          '// @public',
          'export interface PublicHandle {',
          '    readonly worker: _QaWorkerState;',
          '}',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status).toBe(1)
      expect(run.stdout + run.stderr).toContain('ae-forgotten-export')
    },
  )

  it(
    '反例：公开别名引用 @internal 对象（显式再导出分支，三轮独验）退出 1',
    { timeout: 120000 },
    () => {
      const root = writeFixture('internal-explicit-unit', {
        'packages/adapter-ai-sdk/etc/adapter-ai-sdk.api.md': [
          '## API Report File for "@agent-harness/adapter-ai-sdk"',
          '',
          '```ts',
          '',
          '// Warning: (ae-incompatible-release-tags) The symbol "PublicWorkerHandle" is marked as @public, but its signature references "_QaWorkerState" which is marked as @internal',
          '//',
          '// @public',
          'export type PublicWorkerHandle = _QaWorkerState;',
          '',
          '// @internal',
          'export interface _QaWorkerState {',
          '    // (undocumented)',
          '    readonly counter: number;',
          '}',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status).toBe(1)
      const out = run.stdout + run.stderr
      expect(out).toContain('ae-incompatible-release-tags')
      expect(out).toContain('@internal')
    },
  )

  it(
    '反例：隐藏对象泄漏落盘（未导出分支、报告无任何警告文本，三轮独验）退出 1',
    { timeout: 120000 },
    () => {
      const root = writeFixture('internal-landed-unit', {
        'packages/adapter-ai-sdk/etc/adapter-ai-sdk.api.md': [
          '## API Report File for "@agent-harness/adapter-ai-sdk"',
          '',
          '```ts',
          '',
          '// @public',
          'export const ADAPTER_AI_SDK_SCHEMA_VERSION: "0.1.0";',
          '',
          '// @public',
          'export interface PublicHandle {',
          '    // (undocumented)',
          '    readonly worker: _QaWorkerState;',
          '}',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status).toBe(1)
      expect(run.stdout + run.stderr).toContain('_QaWorkerState')
    },
  )

  it(
    '反例：隐藏对象经公开类型别名暴露（别名右侧，四轮独验 QaHiddenObject 形态）退出 1',
    { timeout: 120000 },
    () => {
      const root = writeFixture('internal-alias-unit', {
        'packages/adapter-ai-sdk/etc/adapter-ai-sdk.api.md': [
          '## API Report File for "@agent-harness/adapter-ai-sdk"',
          '',
          '```ts',
          '',
          '// @public',
          'export type QaHiddenObject = _QaWorkerState;',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status).toBe(1)
      expect(run.stdout + run.stderr).toContain('_QaWorkerState')
    },
  )

  it(
    '反例：隐藏对象出现在函数返回位置（四轮独验）退出 1',
    { timeout: 120000 },
    () => {
      const root = writeFixture('internal-fnret-unit', {
        'packages/adapter-ai-sdk/etc/adapter-ai-sdk.api.md': [
          '## API Report File for "@agent-harness/adapter-ai-sdk"',
          '',
          '```ts',
          '',
          '// @public',
          'export declare function makeWorker(): _QaWorkerState;',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status).toBe(1)
      expect(run.stdout + run.stderr).toContain('_QaWorkerState')
    },
  )

  it(
    '合法对照：属性类型位置的字符串字面量（四轮独验 acceptance-control 形态）不误报，退出 0',
    { timeout: 120000 },
    () => {
      const root = writeFixture('literal-legal-unit', {
        'packages/contracts/etc/contracts.api.md': [
          '## API Report File for "@agent-harness/contracts"',
          '',
          '```ts',
          '',
          '// @public',
          'export interface AcceptanceLogicalRequest {',
          '    // (undocumented)',
          '    readonly kind: "acceptance-control";',
          '}',
          '',
          '// @public',
          'export type RequestKind = "acceptance-control" | "dev-probe";',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status, `门禁误报：${run.stdout}${run.stderr}`).toBe(0)
    },
  )

  it(
    '合法对照：公开类型别名引用公开接口（HarnessAlias → HarnessId）退出 0（悬空检测无误报）',
    { timeout: 120000 },
    () => {
      const root = writeFixture('legal-alias-unit', {
        'packages/contracts/etc/contracts.api.md': [
          '## API Report File for "@agent-harness/contracts"',
          '',
          '```ts',
          '',
          '// @public',
          'export const CONTRACTS_SCHEMA_VERSION: "0.1.0";',
          '',
          '// @public',
          'export interface HarnessId {',
          '    // (undocumented)',
          '    readonly id: string;',
          '    // (undocumented)',
          '    readonly kind: string;',
          '}',
          '',
          '// @public',
          'export type HarnessAlias = HarnessId;',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status, `门禁误报：${run.stdout}${run.stderr}`).toBe(0)
    },
  )

  it(
    '反例：@ai-sdk/* 子包类型同样被拒',
    { timeout: 120000 },
    () => {
      const root = writeFixture('vendor-leak-scope', {
        'packages/sdk/etc/sdk.api.md': [
          '## API Report File for "@agent-harness/sdk"',
          '',
          '```ts',
          '',
          "import type { Provider } from '@ai-sdk/provider';",
          '',
          '// @public',
          'export declare const p: Provider;',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status).toBe(1)
      expect(run.stdout + run.stderr).toContain('@ai-sdk/provider')
    },
  )

  it(
    '反例：memfs 类型出现在 workspace-local 之外的公开面被拒',
    { timeout: 120000 },
    () => {
      const root = writeFixture('memfs-leak', {
        'packages/sdk/etc/sdk.api.md': [
          '## API Report File for "@agent-harness/sdk"',
          '',
          '```ts',
          '',
          "import type { Volume } from 'memfs';",
          '',
          '// @public',
          'export declare const v: Volume;',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status).toBe(1)
      expect(run.stdout + run.stderr).toContain('memfs')
    },
  )

  it(
    '反例：@standard-schema/spec 纯类型协议穿透到 contracts 之外被拒',
    { timeout: 120000 },
    () => {
      const root = writeFixture('protocol-leak', {
        'packages/plugin-sdk/etc/plugin-sdk.api.md': [
          '## API Report File for "@agent-harness/plugin-sdk"',
          '',
          '```ts',
          '',
          "import type { StandardSchemaV1 } from '@standard-schema/spec';",
          '',
          '// @public',
          'export type { StandardSchemaV1 }',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status).toBe(1)
      expect(run.stdout + run.stderr).toContain('@standard-schema/spec')
    },
  )

  it(
    '合法对照：contracts 再导出 StandardSchemaV1 + workspace-local 的 memfs 占位 + 内部类型，退出 0',
    { timeout: 120000 },
    () => {
      const root = writeFixture('legal', {
        'packages/contracts/etc/contracts.api.md': [
          '## API Report File for "@agent-harness/contracts"',
          '',
          '```ts',
          '',
          "import type { StandardSchemaV1 } from '@standard-schema/spec';",
          '',
          '// @public',
          'export const CONTRACTS_SCHEMA_VERSION: "0.1.0";',
          '',
          'export { StandardSchemaV1 }',
          '',
          '```',
          '',
        ].join('\n'),
        'packages/workspace-local/etc/workspace-local.api.md': [
          '## API Report File for "@agent-harness/workspace-local"',
          '',
          '```ts',
          '',
          "import { Volume } from 'memfs';",
          '',
          '// @public',
          'export declare const createMemFsVolume: () => Volume;',
          '',
          '```',
          '',
        ].join('\n'),
        'packages/sdk/etc/sdk.api.md': [
          '## API Report File for "@agent-harness/sdk"',
          '',
          '```ts',
          '',
          "import type { HarnessId } from '@agent-harness/contracts';",
          '',
          '// @public',
          'export declare const h: HarnessId;',
          '',
          '```',
          '',
        ].join('\n'),
      })
      const run = runGate(root)
      expect(run.status).toBe(0)
      expect(run.stdout).toContain('零供应商类型泄露')
    },
  )

  it(
    'dist/*.d.ts 形态同样被扫描（typecheck 发射的声明）',
    { timeout: 120000 },
    () => {
      const root = writeFixture('dist-leak', {
        'packages/adapter-ai-sdk/dist/index.d.ts':
          "import type { LanguageModel } from 'ai';\nexport declare const leakModel: LanguageModel;\n",
      })
      const run = runGate(root)
      expect(run.status).toBe(1)
      expect(run.stdout + run.stderr).toContain('index.d.ts')
    },
  )
})
