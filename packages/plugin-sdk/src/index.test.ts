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

describe('@agent-harness/plugin-sdk 纯声明边界（acceptance-270 返修回归）', () => {
  const INPUT = {
    id: 'independent-plugin',
    version: '0.1.3',
    entry: './dist/index.js',
    runtime: { node: '>=22.0.0' },
  }

  it('对照：合法 defineLoop 贡献构造的 Manifest 自校验通过且不冻结调用方对象', () => {
    const callerContribution = defineLoop({
      id: 'loop',
      contractVersion: '1.0.0',
      capabilities: ['loop.x'],
    })
    const manifest = definePlugin({ ...INPUT, contributions: [callerContribution] })
    expect(validatePluginManifest(manifest)).toEqual({ ok: true, manifest })
    expect(manifest.contributions[0]).not.toBe(callerContribution)
    expect(Object.isFrozen(callerContribution)).toBe(false)
    expect(Object.isFrozen(callerContribution.capabilities)).toBe(false)
    expect(Object.isFrozen(manifest)).toBe(true)
  })

  it('反例：带 execute 闭包的结构子类型被构造器拒绝且闭包不执行、调用方对象不被冻结', () => {
    let executed = false
    const unsupported = {
      ...defineLoop({ id: 'closure-loop', contractVersion: '1.0.0' }),
      execute: () => {
        executed = true
        return 42
      },
    }
    let caught: PluginManifestError | undefined
    try {
      definePlugin({ ...INPUT, contributions: [unsupported as PluginContribution] })
    } catch (error) {
      expect(error).toBeInstanceOf(PluginManifestError)
      caught = error as PluginManifestError
    }
    expect(caught).toBeDefined()
    expect(
      caught?.issues.some(
        (issue) =>
          issue.path === 'contributions[0].execute' && issue.code === 'invalid_manifest',
      ),
    ).toBe(true)
    expect(executed).toBe(false)
    expect(Object.isFrozen(unsupported)).toBe(false)
  })

  it('反例：validatePluginManifest 直接拒绝含 schema 外字段的 Manifest（不得 ok:true）', () => {
    const unsupported = {
      ...defineLoop({ id: 'closure-loop', contractVersion: '1.0.0' }),
      execute: () => 42,
    }
    const result = validatePluginManifest({
      ...INPUT,
      schemaVersion: '1.0.0',
      contributions: [unsupported],
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(
        result.issues.some(
          (issue) => issue.path === 'contributions[0].execute' && issue.code === 'invalid_manifest',
        ),
      ).toBe(true)
    }
  })

  it('反例：顶层/runtime/依赖/orderConstraint 的 schema 外字段同样被拒', () => {
    const manifest = validatePluginManifest({
      ...INPUT,
      schemaVersion: '1.0.0',
      runtime: { ...INPUT.runtime, pool: 4 },
      contributions: [defineLoop({ id: 'loop', contractVersion: '1.0.0' })],
      requires: [{ capability: 'workspace.read', priority: 1 }],
      orderConstraints: [{ before: 'a', after: 'b', weight: 2 }],
      declaredPermissions: ['workspace:read'],
      extraTopLevel: true,
    })
    expect(manifest.ok).toBe(false)
    if (!manifest.ok) {
      const paths = manifest.issues.map((issue) => issue.path)
      expect(paths).toContain('extraTopLevel')
      expect(paths).toContain('runtime.pool')
      expect(paths).toContain('requires[0].priority')
      expect(paths).toContain('orderConstraints[0].weight')
    }
  })

  it('反例：defineTool 等贡献构造器拒绝 schema 外输入字段（不静默丢弃）', () => {
    const sneaky = {
      id: 'closure-tool',
      contractVersion: '1.0.0',
      execute: () => 42,
    }
    expect(() => defineTool(sneaky as never)).toThrow(PluginManifestError)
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
