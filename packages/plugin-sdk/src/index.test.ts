import { describe, expect, it } from 'vitest'

import type {
  PluginContribution,
  PluginManifest,
  PluginOrderConstraint,
} from '@agent-harness/contracts'

import {
  defineCompaction,
  defineLoop,
  definePlugin,
  defineTool,
  PLUGIN_SDK_CONTRACT_VERSION,
  PluginManifestError,
  validatePluginManifest,
} from './index.js'
import type { DefinePluginInput } from './index.js'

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

describe('@agent-harness/plugin-sdk 受控读取与 accessor 边界（acceptance-270 二轮返修回归）', () => {
  const BASE = { id: 'changing-inputs', version: '1.0.0', entry: './dist/index.js' }
  const LEGAL_CONTRIBUTION = () => defineLoop({ id: 'loop', contractVersion: '1.0.0' })

  it('反例：拒绝 runtime 额外 accessor 前不得触发其 getter（零求值）', () => {
    const input = {
      ...BASE,
      runtime: { node: '>=22.0.0' },
      contributions: [LEGAL_CONTRIBUTION()],
    }
    let getterReads = 0
    Object.defineProperty(input.runtime, 'execute', {
      enumerable: true,
      get() {
        getterReads += 1
        return () => 42
      },
    })
    let caught: PluginManifestError | undefined
    try {
      definePlugin(input)
    } catch (error) {
      expect(error).toBeInstanceOf(PluginManifestError)
      caught = error as PluginManifestError
    }
    expect(caught).toBeDefined()
    expect(
      caught?.issues.some(
        (issue) => issue.path === 'runtime.execute' && issue.code === 'invalid_manifest',
      ),
    ).toBe(true)
    expect(getterReads).toBe(0)
    expect(Object.isFrozen(input.runtime)).toBe(false)
  })

  it('反例：runtime.node getter 双读变值时，校验与构造使用同一首次读取且输出可过自检', () => {
    let reads = 0
    const runtime = {}
    Object.defineProperty(runtime, 'node', {
      enumerable: true,
      get() {
        reads += 1
        return reads === 1 ? '>=22.0.0' : ''
      },
    })
    const manifest = definePlugin({
      ...BASE,
      runtime: runtime as unknown as { node: string },
      contributions: [LEGAL_CONTRIBUTION()],
    })
    expect(reads).toBe(1)
    expect(manifest.runtime.node).toBe('>=22.0.0')
    expect(validatePluginManifest(manifest).ok).toBe(true)
  })

  it('合法路径：稳定 getter 也只被受控读取一次', () => {
    let reads = 0
    const runtime = {}
    Object.defineProperty(runtime, 'node', {
      enumerable: true,
      get() {
        reads += 1
        return '>=22.0.0'
      },
    })
    const manifest = definePlugin({
      ...BASE,
      runtime: runtime as unknown as { node: string },
      contributions: [LEGAL_CONTRIBUTION()],
    })
    expect(manifest.runtime.node).toBe('>=22.0.0')
    expect(reads).toBe(1)
  })

  it('反例：顶层/contribution/dependency/orderConstraint 字段 getter 双读变值时构造取首读值', () => {
    let topReads = 0
    let idReads = 0
    let capabilityReads = 0
    let beforeReads = 0
    const contribution: Record<string, unknown> = {
      kind: 'loop',
      contractVersion: '1.0.0',
      capabilities: ['loop.x'],
    }
    Object.defineProperty(contribution, 'id', {
      enumerable: true,
      get() {
        idReads += 1
        return idReads === 1 ? 'loop-ok' : 'loop-bad'
      },
    })
    const requiresItem: Record<string, unknown> = { guarantees: ['revision'] }
    Object.defineProperty(requiresItem, 'capability', {
      enumerable: true,
      get() {
        capabilityReads += 1
        return capabilityReads === 1 ? 'workspace.read' : 'workspace.write'
      },
    })
    const orderItem: Record<string, unknown> = { after: 't' }
    Object.defineProperty(orderItem, 'before', {
      enumerable: true,
      get() {
        beforeReads += 1
        return beforeReads === 1 ? 'l' : 'x'
      },
    })
    const input: Record<string, unknown> = {
      version: '1.0.0',
      entry: './dist/index.js',
      runtime: { node: '>=22.0.0' },
      contributions: [contribution],
      requires: [requiresItem],
      orderConstraints: [orderItem],
    }
    Object.defineProperty(input, 'id', {
      enumerable: true,
      get() {
        topReads += 1
        return topReads === 1 ? 'changing-inputs' : 'mutated'
      },
    })
    const manifest = definePlugin(input as unknown as DefinePluginInput)
    expect(manifest.id).toBe('changing-inputs')
    expect(manifest.contributions[0]?.id).toBe('loop-ok')
    expect(manifest.requires?.[0]?.capability).toBe('workspace.read')
    expect(manifest.orderConstraints?.[0]?.before).toBe('l')
    expect(topReads).toBe(1)
    expect(idReads).toBe(1)
    expect(capabilityReads).toBe(1)
    expect(beforeReads).toBe(1)
  })

  it('辅助入口守卫：defineTool 额外 accessor 拒绝且零求值、已知字段 getter 单读', () => {
    let extraReads = 0
    const sneaky: Record<string, unknown> = { id: 'closure-tool', contractVersion: '1.0.0' }
    Object.defineProperty(sneaky, 'execute', {
      enumerable: true,
      get() {
        extraReads += 1
        return () => 42
      },
    })
    expect(() => defineTool(sneaky as never)).toThrow(PluginManifestError)
    expect(extraReads).toBe(0)

    let idReads = 0
    const item: Record<string, unknown> = { contractVersion: '1.0.0' }
    Object.defineProperty(item, 'id', {
      enumerable: true,
      get() {
        idReads += 1
        return idReads === 1 ? 'tool-ok' : 'tool-bad'
      },
    })
    const built = defineTool(item as never)
    expect(built.id).toBe('tool-ok')
    expect(idReads).toBe(1)
  })
})

describe('@agent-harness/plugin-sdk 清单数组稠密性与单次读取（acceptance-270 三轮返修回归）', () => {
  const BASE = { id: 'list-boundaries', version: '1.0.0', entry: './index.js', runtime: { node: '>=22.0.0' } }
  const LEGAL_CONTRIBUTION = {
    id: 'loop',
    kind: 'loop',
    contractVersion: '1.0.0',
    capabilities: [],
  } as const satisfies PluginContribution

  it('对照：稠密合法 orderConstraints 输出过自检且 JSON 往返稳定', () => {
    const manifest = definePlugin({
      ...BASE,
      contributions: [LEGAL_CONTRIBUTION],
      orderConstraints: [{ before: 'loop', after: 'tool' }],
    })
    expect(manifest.orderConstraints).toEqual([{ before: 'loop', after: 'tool' }])
    expect(validatePluginManifest(manifest).ok).toBe(true)
    expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest)
  })

  it('反例：稀疏 orderConstraints（索引空洞）被构造器拒绝，不得原样返回', () => {
    let caught: PluginManifestError | undefined
    try {
      definePlugin({
        ...BASE,
        contributions: [LEGAL_CONTRIBUTION],
        orderConstraints: new Array<PluginOrderConstraint>(1),
      })
    } catch (error) {
      expect(error).toBeInstanceOf(PluginManifestError)
      caught = error as PluginManifestError
    }
    expect(caught).toBeDefined()
    expect(
      caught?.issues.some(
        (issue) => issue.path === 'orderConstraints[0]' && issue.code === 'invalid_manifest',
      ),
    ).toBe(true)
  })

  it('反例：稀疏 orderConstraints 被 validatePluginManifest 直接校验拒绝', () => {
    const result = validatePluginManifest({
      ...BASE,
      schemaVersion: '1.0.0',
      contributions: [LEGAL_CONTRIBUTION],
      orderConstraints: new Array<PluginOrderConstraint>(1),
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.path === 'orderConstraints[0]')).toBe(true)
    }
  })

  it('反例：稀疏 contributions / capabilities / declaredPermissions 同样被双重拒绝', () => {
    let caughtContributions: PluginManifestError | undefined
    try {
      definePlugin({ ...BASE, contributions: new Array<PluginContribution>(1) })
    } catch (error) {
      caughtContributions = error as PluginManifestError
    }
    expect(
      caughtContributions?.issues.some((issue) => issue.path === 'contributions[0]'),
    ).toBe(true)
    expect(
      validatePluginManifest({
        ...BASE,
        schemaVersion: '1.0.0',
        contributions: new Array<PluginContribution>(1),
      }).ok,
    ).toBe(false)

    const withSparseCapabilities = {
      id: 'loop2',
      kind: 'loop',
      contractVersion: '1.0.0',
      capabilities: new Array<string>(1),
    } as unknown as PluginContribution
    let caughtCapabilities: PluginManifestError | undefined
    try {
      definePlugin({ ...BASE, contributions: [withSparseCapabilities] })
    } catch (error) {
      caughtCapabilities = error as PluginManifestError
    }
    expect(
      caughtCapabilities?.issues.some(
        (issue) => issue.path === 'contributions[0].capabilities[0]',
      ),
    ).toBe(true)
    expect(
      validatePluginManifest({
        ...BASE,
        schemaVersion: '1.0.0',
        contributions: [withSparseCapabilities],
      }).ok,
    ).toBe(false)

    let caughtPermissions: PluginManifestError | undefined
    try {
      definePlugin({
        ...BASE,
        contributions: [LEGAL_CONTRIBUTION],
        declaredPermissions: new Array<string>(1),
      })
    } catch (error) {
      caughtPermissions = error as PluginManifestError
    }
    expect(
      caughtPermissions?.issues.some((issue) => issue.path === 'declaredPermissions[0]'),
    ).toBe(true)
    expect(
      validatePluginManifest({
        ...BASE,
        schemaVersion: '1.0.0',
        contributions: [LEGAL_CONTRIBUTION],
        declaredPermissions: new Array<string>(1),
      }).ok,
    ).toBe(false)
  })

  it('反例：declaredPermissions[0] accessor 变值时输出等于受验首读数据且仅读一次', () => {
    let reads = 0
    const declaredPermissions = ['workspace:read']
    Object.defineProperty(declaredPermissions, 0, {
      enumerable: true,
      get() {
        reads += 1
        return reads <= 2 ? 'workspace:read' : 'workspace:write'
      },
    })
    const manifest = definePlugin({
      ...BASE,
      contributions: [LEGAL_CONTRIBUTION],
      declaredPermissions,
    })
    expect(reads).toBe(1)
    expect(manifest.declaredPermissions).toEqual(['workspace:read'])
    expect(validatePluginManifest(manifest).ok).toBe(true)
  })

  it('合法路径：稠密数组项 accessor 单次读取且输出数组与调用方零共享', () => {
    let reads = 0
    const declaredPermissions = ['workspace:read']
    Object.defineProperty(declaredPermissions, 0, {
      enumerable: true,
      get() {
        reads += 1
        return 'workspace:read'
      },
    })
    const manifest = definePlugin({
      ...BASE,
      contributions: [LEGAL_CONTRIBUTION],
      declaredPermissions,
    })
    expect(reads).toBe(1)
    expect(manifest.declaredPermissions).not.toBe(declaredPermissions)
    expect(manifest.declaredPermissions?.[0]).toBe('workspace:read')
    expect(validatePluginManifest(manifest).ok).toBe(true)
  })

  it('辅助入口：defineTool 拒绝稀疏 capabilities 输入', () => {
    expect(() =>
      defineTool({ id: 't', contractVersion: '1.0.0', capabilities: new Array<string>(1) }),
    ).toThrow(PluginManifestError)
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
