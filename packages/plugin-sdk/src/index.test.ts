import { describe, expect, it } from 'vitest'

import type { PluginContribution, PluginManifest } from '@agent-harness/contracts'

import {
  defineCompaction,
  defineLoop,
  definePlugin,
  defineTool,
  PLUGIN_SDK_CONTRACT_VERSION,
  PluginManifestError,
  validatePluginManifest,
} from './index.js'

/** 代表性合法输入（与 contracts/examples/plugin-manifest.valid.json 同形；
 * 逐字段等同性由根 gate 测试 tests/contracts-schema-samples.test.mjs 交叉验证）。 */
const VALID_INPUT = {
  id: '@agent-harness/example-readonly-loop',
  version: '0.1.0',
  entry: './dist/index.js',
  runtime: { node: '>=22.0.0' },
  contributions: [
    {
      id: 'readonly-investigate-loop',
      kind: 'loop',
      contractVersion: '1.0.0',
      capabilities: ['loop.readonly-investigate'],
      selectionMode: 'single',
    },
  ] satisfies readonly PluginContribution[],
  requires: [
    {
      capability: 'workspace.read',
      minContractVersion: '1.0.0',
      guarantees: ['root-confined', 'revision-tracked'],
    },
  ],
  optional: [{ capability: 'compaction.proposal', minContractVersion: '1.0.0' }],
  declaredPermissions: ['workspace:read'],
} as const

describe('@agent-harness/plugin-sdk 契约版本透传', () => {
  it('PLUGIN_SDK_CONTRACT_VERSION 与 contracts 契约版本一致（1.0.0）', () => {
    expect(PLUGIN_SDK_CONTRACT_VERSION).toBe('1.0.0')
  })
})

describe('@agent-harness/plugin-sdk 贡献构造器', () => {
  it('defineLoop 固定 kind=loop 且缺省 single', () => {
    const contribution = defineLoop({
      id: 'readonly-investigate-loop',
      contractVersion: '1.0.0',
      capabilities: ['loop.readonly-investigate'],
    })
    expect(contribution).toEqual({
      id: 'readonly-investigate-loop',
      kind: 'loop',
      contractVersion: '1.0.0',
      capabilities: ['loop.readonly-investigate'],
      selectionMode: 'single',
    })
  })

  it('defineCompaction 固定 kind=compaction 且缺省 single', () => {
    const contribution = defineCompaction({
      id: 'obligation-compaction',
      contractVersion: '1.0.0',
    })
    expect(contribution.kind).toBe('compaction')
    expect(contribution.selectionMode).toBe('single')
    expect(contribution.capabilities).toEqual([])
  })

  it('defineTool 固定 kind=tool 且缺省 multi，可覆写 selectionMode', () => {
    const contribution = defineTool({
      id: 'validate-version',
      contractVersion: '1.0.0',
      selectionMode: 'pipeline',
    })
    expect(contribution.kind).toBe('tool')
    expect(contribution.selectionMode).toBe('pipeline')
  })
})

describe('@agent-harness/plugin-sdk definePlugin 纯声明构造', () => {
  it('注入 schemaVersion 与 Schema 缺省值（stability/moduleFormat/requiresDurability/空数组）', () => {
    const manifest = definePlugin({ ...VALID_INPUT })
    expect(manifest.schemaVersion).toBe('1.0.0')
    expect(manifest.stability).toBe('S2')
    expect(manifest.runtime.moduleFormat).toBe('esm')
    expect(manifest.runtime.requiresDurability).toEqual(['in-memory'])
    expect(manifest.conflictsWith).toEqual([])
    expect(manifest.orderConstraints).toEqual([])
    expect(manifest.requires).toEqual(VALID_INPUT.requires)
    expect(manifest.optional).toEqual(VALID_INPUT.optional)
    expect(manifest.declaredPermissions).toEqual(['workspace:read'])
  })

  it('返回深度冻结的 Manifest', () => {
    const manifest = definePlugin({
      id: 'frozen-plugin',
      version: '1.0.0',
      entry: './dist/index.js',
      runtime: { node: '>=22.0.0' },
      contributions: [defineTool({ id: 'probe', contractVersion: '1.0.0' })],
    })
    expect(Object.isFrozen(manifest)).toBe(true)
    expect(Object.isFrozen(manifest.runtime)).toBe(true)
    expect(Object.isFrozen(manifest.contributions)).toBe(true)
    expect(Object.isFrozen(manifest.contributions[0])).toBe(true)
  })

  it('非法声明抛 PluginManifestError 并携带定位问题清单', () => {
    let caught: PluginManifestError | undefined
    try {
      definePlugin({
        id: 'Bad_Id',
        version: 'not-semver',
        entry: '',
        runtime: { node: '' },
        contributions: [],
      })
    } catch (error) {
      expect(error).toBeInstanceOf(PluginManifestError)
      caught = error as PluginManifestError
    }
    expect(caught).toBeDefined()
    const paths = caught?.issues.map((issue) => issue.path) ?? []
    expect(paths).toContain('id')
    expect(paths).toContain('version')
    expect(paths).toContain('entry')
    expect(paths).toContain('runtime.node')
    expect(paths).toContain('contributions')
    expect(caught?.issues.every((issue) => issue.code === 'invalid_manifest')).toBe(true)
    expect(caught?.message).toContain('id (invalid_manifest)')
  })
})

describe('@agent-harness/plugin-sdk validatePluginManifest 基础校验', () => {
  it('接受合法 Manifest', () => {
    const result = validatePluginManifest(definePlugin({ ...VALID_INPUT }))
    expect(result.ok).toBe(true)
  })

  it('拒绝非对象输入（invalid_input）', () => {
    for (const value of [null, undefined, 42, 'manifest', []]) {
      const result = validatePluginManifest(value)
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.issues[0]?.code).toBe('invalid_input')
        expect(result.issues[0]?.path).toBe('$')
      }
    }
  })

  it('拒绝非法 schemaVersion / id / contribution kind / 权限动作模式', () => {
    const result = validatePluginManifest({
      ...VALID_INPUT,
      schemaVersion: '0.9.9',
      id: 'Bad Id',
      contributions: [{ ...VALID_INPUT.contributions[0], kind: 'runtime' }],
      declaredPermissions: ['workspace write'],
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      const paths = result.issues.map((issue) => issue.path)
      expect(paths).toContain('schemaVersion')
      expect(paths).toContain('id')
      expect(paths).toContain('contributions[0].kind')
      expect(paths).toContain('declaredPermissions')
    }
  })

  it('拒绝缺失必填字段、非法 moduleFormat 与重复 capabilities', () => {
    const result = validatePluginManifest({
      id: 'missing-required',
      entry: './dist/index.js',
      runtime: { node: '>=22.0.0', moduleFormat: 'cjs' },
      contributions: [
        {
          id: 'dup-capabilities',
          kind: 'tool',
          contractVersion: '1.0.0',
          capabilities: ['cap.a', 'cap.a'],
        },
      ],
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      const paths = result.issues.map((issue) => issue.path)
      expect(paths).toContain('version')
      expect(paths).toContain('runtime.moduleFormat')
      expect(paths).toContain('contributions[0].capabilities')
    }
  })

  it('ok 分支返回收窄的 PluginManifest', () => {
    const result = validatePluginManifest(definePlugin({ ...VALID_INPUT }))
    expect(result.ok).toBe(true)
    if (result.ok) {
      const manifest: PluginManifest = result.manifest
      expect(manifest.id).toBe(VALID_INPUT.id)
    }
  })
})
