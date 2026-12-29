/** @agent-harness/plugin-sdk — 轻量插件贡献与声明辅助（M1，Issue #57）。
 *
 * architecture §2.2：本包仅依赖 `contracts`；外部 Loop/Compaction 插件只依赖本包。
 * 职责：`definePlugin`/`defineLoop`/`defineCompaction`/`defineTool` 纯声明构造与
 * 基础结构校验；非职责：注册表、权限裁决、状态机（归 `harness-core`）。
 *
 * 契约类型透传：外部插件经本包获得 `@agent-harness/contracts` 全部公共类型，
 * 唯一例外是 `StandardSchemaV1` —— 架构 §1 规定该纯类型协议仅由 `contracts`
 * 依赖并再导出，不得穿透其他包（插件侧如需该协议可自行添加纯类型依赖）。
 *
 * 清单数组统一处理（acceptance-270 三轮）：权威 Schema 覆盖的全部清单数组
 * （contributions 及项内 capabilities、requires/optional 及项内 guarantees、
 * conflictsWith、orderConstraints、declaredPermissions、runtime.requiresDurability）
 * 走同一条「稠密捕获（逐项单次读取）→ 校验快照 → 快照即输出」路径——稀疏
 * 数组（索引空洞）在构造与直接校验两侧都被拒绝，校验与输出永不重读调用方
 * 数组，`forEach`/`map` 跳空洞的旁路不再存在。
 */

import {
  CONTRACTS_SCHEMA_VERSION,
  type ContributionKind,
  type PluginContribution,
  type PluginDependency,
  type PluginDurability,
  type PluginManifest,
  type PluginOrderConstraint,
  type PluginStability,
  type SelectionMode,
} from '@agent-harness/contracts'

/** contracts 契约版本透传（外部插件经本包获取契约面）。 @public */
export { CONTRACTS_SCHEMA_VERSION }

// ---- contracts 公共类型透传（不含 StandardSchemaV1，见文件头说明） ----------

export type {
  AgentDefinition,
  AgentInstance,
  ApprovalScope,
  ApprovalStatus,
  Artifact,
  Actor,
  BindingSnapshot,
  BoundApproval,
  BoundResourceTarget,
  CompactionProposal,
  ContributionKind,
  CoveredRange,
  FinishReason,
  HarnessEntity,
  HarnessEntityKind,
  HarnessError,
  HarnessErrorCode,
  LogicalContentBlock,
  LogicalTextBlock,
  LogicalToolCallBlock,
  LogicalToolResultBlock,
  Operation,
  OperationEffectState,
  OperationRecord,
  PermissionApproval,
  PermissionApprovalBase,
  PermissionDecision,
  PermissionReasonCode,
  PendingApproval,
  PluginContribution,
  PluginDependency,
  PluginDurability,
  PluginManifest,
  PluginOrderConstraint,
  PluginRuntime,
  PluginStability,
  Principal,
  ProtectedObligations,
  ResourceTarget,
  Run,
  RunBase,
  RunDurability,
  RunSnapshot,
  RunSnapshotBase,
  RunState,
  SelectionMode,
  Session,
  Step,
  StrategyState,
  TerminalReason,
  TerminalRunState,
  ToolCallStatus,
  UserConstraint,
  WaitingReason,
  WorkspaceBaseline,
} from '@agent-harness/contracts'

/** 插件 SDK 契约版本（等于透传的 contracts 契约版本）。 @public */
export const PLUGIN_SDK_CONTRACT_VERSION = CONTRACTS_SCHEMA_VERSION

// ---------------------------------------------------------------------------
// 声明输入类型
// ---------------------------------------------------------------------------

/** `definePlugin` 运行时声明（`moduleFormat` 缺省 `esm`，见架构 §1 ESM-only）。 @public */
export interface DefinePluginRuntimeInput {
  readonly node: string
  readonly moduleFormat?: 'esm'
  readonly requiresDurability?: readonly PluginDurability[]
}

/** `definePlugin` 输入（`schemaVersion` 由构造器注入，不接受调用方覆写）。 @public */
export interface DefinePluginInput {
  readonly id: string
  readonly version: string
  readonly entry: string
  readonly runtime: DefinePluginRuntimeInput
  readonly contributions: readonly PluginContribution[]
  readonly stability?: PluginStability
  readonly requires?: readonly PluginDependency[]
  readonly optional?: readonly PluginDependency[]
  readonly conflictsWith?: readonly string[]
  readonly orderConstraints?: readonly PluginOrderConstraint[]
  readonly declaredPermissions?: readonly string[]
}

/** `defineLoop`/`defineCompaction`/`defineTool` 贡献声明输入。 @public */
export interface DefineContributionInput {
  readonly id: string
  readonly contractVersion: string
  readonly capabilities?: readonly string[]
  readonly selectionMode?: SelectionMode
}

// ---------------------------------------------------------------------------
// 校验结果与错误
// ---------------------------------------------------------------------------

/** 校验问题错误码（`HarnessErrorCode` 的清单校验子集）。 @public */
export type ManifestIssueCode = 'invalid_input' | 'invalid_manifest'

/** 单条校验问题（`path` 为 Manifest 内定位，如 `contributions[0].kind`）。 @public */
export interface ManifestIssue {
  readonly code: ManifestIssueCode
  readonly path: string
  readonly message: string
}

/** `validatePluginManifest` 结果。 @public */
export type ManifestValidation =
  | { readonly ok: true; readonly manifest: PluginManifest }
  | { readonly ok: false; readonly issues: readonly ManifestIssue[] }

/** `definePlugin` 拒绝非法声明时抛出的错误（携带全部问题，不外泄内部栈）。 @public */
export class PluginManifestError extends Error {
  readonly issues: readonly ManifestIssue[]

  constructor(issues: readonly ManifestIssue[], message = 'invalid plugin manifest') {
    super(
      `${message}: ${issues
        .map((issue) => `${issue.path} (${issue.code}): ${issue.message}`)
        .join('; ')}`,
    )
    this.name = 'PluginManifestError'
    this.issues = issues
  }
}

// ---------------------------------------------------------------------------
// 基础结构校验（与 plugin-manifest.schema.json 同形；资格/互斥/顺序预检归宿主）
// ---------------------------------------------------------------------------

const PLUGIN_ID_PATTERN = /^(@[a-z0-9-]+\/)?[a-z0-9-]+$/
const SEMVER_PATTERN = /^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$/
const STRICT_SEMVER_PATTERN = /^[0-9]+\.[0-9]+\.[0-9]+$/
const ACTION_ID_PATTERN = /^[a-z][a-z0-9_.-]*:[a-z][a-z0-9_.-]*$/

const CONTRIBUTION_KINDS: readonly ContributionKind[] = [
  'loop',
  'compaction',
  'tool',
  'model-provider',
  'workspace-provider',
  'preset',
  'context-source',
]
const SELECTION_MODES: readonly SelectionMode[] = ['single', 'multi', 'pipeline']
const STABILITIES: readonly PluginStability[] = ['S1', 'S2']
const DURABILITIES: readonly PluginDurability[] = ['in-memory', 'durable']

const SPARSE_HOLE_MESSAGE =
  '数组含空洞（稀疏数组）；JSON 序列化为 null 后被权威 Schema 拒绝'

class IssueCollector {
  readonly #issues: ManifestIssue[] = []

  add(code: ManifestIssueCode, path: string, message: string): void {
    this.#issues.push({ code, path, message })
  }

  get issues(): readonly ManifestIssue[] {
    return this.#issues
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

// ---- Schema 外字段（additionalProperties: false）同形检查（acceptance-270） ----
// 权威 plugin-manifest.schema.json 各层对象均声明 additionalProperties: false；
// 带闭包（如 execute）等 schema 外字段的对象不得被构造器接受，也不得通过校验。

const MANIFEST_KEYS = [
  'schemaVersion',
  'id',
  'version',
  'entry',
  'stability',
  'runtime',
  'contributions',
  'requires',
  'optional',
  'conflictsWith',
  'orderConstraints',
  'declaredPermissions',
] as const
const RUNTIME_KEYS = ['node', 'moduleFormat', 'requiresDurability'] as const
const CONTRIBUTION_KEYS = [
  'id',
  'kind',
  'contractVersion',
  'capabilities',
  'selectionMode',
] as const
const DEPENDENCY_KEYS = ['capability', 'minContractVersion', 'guarantees'] as const
const ORDER_CONSTRAINT_KEYS = ['before', 'after'] as const
const CONTRIBUTION_INPUT_KEYS = ['id', 'contractVersion', 'capabilities', 'selectionMode'] as const
/** `definePlugin` 输入的顶层已知键（Schema 允许集合去掉构造器注入的 `schemaVersion`）。 */
const DEFINE_PLUGIN_INPUT_KEYS = [
  'id',
  'version',
  'entry',
  'runtime',
  'contributions',
  'stability',
  'requires',
  'optional',
  'conflictsWith',
  'orderConstraints',
  'declaredPermissions',
] as const

function checkUnknownKeys(
  collector: IssueCollector,
  record: Record<string, unknown>,
  knownKeys: readonly string[],
  path: string,
): void {
  for (const key of Object.keys(record)) {
    if (!knownKeys.includes(key)) {
      collector.add(
        'invalid_manifest',
        path === '' ? key : `${path}.${key}`,
        `字段不在 Schema 允许集合内（additionalProperties: false）：${key}`,
      )
    }
  }
}

/** 稠密清单检查辅助（acceptance-270 三轮）：`forEach`/`map`/`every`/`some` 都会
 * 跳过索引空洞，稀疏数组会旁路逐项校验；本遍历用 `index in list` 做存在性
 * 检查（不求值元素 accessor），每个元素恰好读取一次后交给检查回调。 */
function forEachDenseItem(
  collector: IssueCollector,
  list: readonly unknown[],
  path: string,
  checkItem: (item: unknown, itemPath: string) => void,
): void {
  for (let index = 0; index < list.length; index += 1) {
    if (!(index in list)) {
      collector.add('invalid_manifest', `${path}[${index}]`, SPARSE_HOLE_MESSAGE)
      continue
    }
    checkItem(list[index], `${path}[${index}]`)
  }
}

/** 稠密字符串清单检查：全部为字符串且满足 `isValid` 时通过；空洞逐索引报告，
 * 内容问题按清单级路径报告（与既有问题路径兼容）。每项恰好读取一次。 */
function checkStringList(
  collector: IssueCollector,
  value: unknown,
  path: string,
  notStringMessage: string,
  invalidMessage: string,
  isValid: (item: string) => boolean,
): void {
  if (!Array.isArray(value)) {
    collector.add('invalid_manifest', path, notStringMessage)
    return
  }
  let allStrings = true
  let allValid = true
  forEachDenseItem(collector, value, path, (item) => {
    if (typeof item !== 'string') {
      allStrings = false
      return
    }
    if (!isValid(item)) allValid = false
  })
  if (!allStrings) {
    collector.add('invalid_manifest', path, notStringMessage)
  } else if (!allValid) {
    collector.add('invalid_manifest', path, invalidMessage)
  }
}

/** 稠密唯一性字符串清单检查（uniqueItems）：非空字符串 + 去重一次完成。 */
function checkUniqueStringList(
  collector: IssueCollector,
  value: unknown,
  path: string,
  arrayMessage: string,
  uniqueMessage: string,
): void {
  if (!Array.isArray(value)) {
    collector.add('invalid_manifest', path, arrayMessage)
    return
  }
  const seen = new Set<string>()
  let allNonEmptyStrings = true
  let unique = true
  forEachDenseItem(collector, value, path, (item) => {
    if (!isNonEmptyString(item)) {
      allNonEmptyStrings = false
      return
    }
    if (seen.has(item)) unique = false
    else seen.add(item)
  })
  if (!allNonEmptyStrings) {
    collector.add('invalid_manifest', path, arrayMessage)
  } else if (!unique) {
    collector.add('invalid_manifest', path, uniqueMessage)
  }
}

function checkDependencyItem(
  collector: IssueCollector,
  dependency: unknown,
  dependencyPath: string,
): void {
  if (!isRecord(dependency)) {
    collector.add('invalid_manifest', dependencyPath, '必须是对象')
    return
  }
  checkUnknownKeys(collector, dependency, DEPENDENCY_KEYS, dependencyPath)
  if (!isNonEmptyString(dependency.capability)) {
    collector.add(
      'invalid_manifest',
      `${dependencyPath}.capability`,
      '必须是长度 ≥1 的字符串',
    )
  }
  const minContractVersion = dependency.minContractVersion
  if (
    minContractVersion !== undefined &&
    (typeof minContractVersion !== 'string' ||
      !STRICT_SEMVER_PATTERN.test(minContractVersion))
  ) {
    collector.add(
      'invalid_manifest',
      `${dependencyPath}.minContractVersion`,
      '必须匹配 ^[0-9]+\\.[0-9]+\\.[0-9]+$',
    )
  }
  const guarantees = dependency.guarantees
  if (guarantees !== undefined) {
    checkUniqueStringList(
      collector,
      guarantees,
      `${dependencyPath}.guarantees`,
      '必须是长度 ≥1 的字符串数组',
      '元素必须唯一（uniqueItems）',
    )
  }
}

function checkDependencyList(
  collector: IssueCollector,
  value: unknown,
  path: string,
): void {
  if (!Array.isArray(value)) {
    collector.add('invalid_manifest', path, '必须是数组')
    return
  }
  forEachDenseItem(collector, value, path, (item, itemPath) =>
    checkDependencyItem(collector, item, itemPath),
  )
}

function checkContributionItem(
  collector: IssueCollector,
  contribution: unknown,
  contributionPath: string,
): void {
  if (!isRecord(contribution)) {
    collector.add('invalid_manifest', contributionPath, '必须是对象')
    return
  }
  checkUnknownKeys(collector, contribution, CONTRIBUTION_KEYS, contributionPath)
  if (!isNonEmptyString(contribution.id)) {
    collector.add(
      'invalid_manifest',
      `${contributionPath}.id`,
      '必须是长度 ≥1 的字符串',
    )
  }
  const kind = contribution.kind
  if (typeof kind !== 'string' || !CONTRIBUTION_KINDS.includes(kind as ContributionKind)) {
    collector.add(
      'invalid_manifest',
      `${contributionPath}.kind`,
      `必须是 ${CONTRIBUTION_KINDS.join(' | ')} 之一`,
    )
  }
  const contractVersion = contribution.contractVersion
  if (
    typeof contractVersion !== 'string' ||
    !STRICT_SEMVER_PATTERN.test(contractVersion)
  ) {
    collector.add(
      'invalid_manifest',
      `${contributionPath}.contractVersion`,
      '必须匹配 ^[0-9]+\\.[0-9]+\\.[0-9]+$',
    )
  }
  checkUniqueStringList(
    collector,
    contribution.capabilities,
    `${contributionPath}.capabilities`,
    '必须是长度 ≥1 的字符串数组',
    '元素必须唯一（uniqueItems）',
  )
  const selectionMode = contribution.selectionMode
  if (
    selectionMode !== undefined &&
    (typeof selectionMode !== 'string' ||
      !SELECTION_MODES.includes(selectionMode as SelectionMode))
  ) {
    collector.add(
      'invalid_manifest',
      `${contributionPath}.selectionMode`,
      `必须是 ${SELECTION_MODES.join(' | ')} 之一`,
    )
  }
}

/**
 * 基础结构校验：与 `contracts/plugin-manifest.schema.json` 同形的必填/枚举/
 * 模式/唯一性/**schema 外字段（additionalProperties: false）**与**清单稠密性**
 * 检查——含闭包等可执行值或索引空洞的非法 Manifest 必须被拒绝
 * （acceptance-270 一/三轮）。所有顶层与清单字段各读取一次（局部固化），
 * 不受调用方 accessor 多读变值影响。不做资格、互斥、顺序或能力预检
 * （FR-004 归宿主预检）。
 *
 * @public
 */
export function validatePluginManifest(value: unknown): ManifestValidation {
  const collector = new IssueCollector()

  if (!isRecord(value)) {
    collector.add('invalid_input', '$', 'Manifest 必须是对象')
    return { ok: false, issues: collector.issues }
  }

  // 一次性读取全部顶层字段（各恰好一次），后续检查只用局部值。
  const schemaVersion = value.schemaVersion
  const id = value.id
  const version = value.version
  const entry = value.entry
  const stability = value.stability
  const runtime = value.runtime
  const contributions = value.contributions
  const requires = value.requires
  const optional = value.optional
  const conflictsWith = value.conflictsWith
  const orderConstraints = value.orderConstraints
  const declaredPermissions = value.declaredPermissions

  checkUnknownKeys(collector, value, MANIFEST_KEYS, '')

  if (schemaVersion === undefined) {
    collector.add('invalid_manifest', 'schemaVersion', '必填（definePlugin 会注入）')
  } else if (schemaVersion !== CONTRACTS_SCHEMA_VERSION) {
    collector.add(
      'invalid_manifest',
      'schemaVersion',
      `必须是 "${CONTRACTS_SCHEMA_VERSION}"`,
    )
  }

  if (typeof id !== 'string' || !PLUGIN_ID_PATTERN.test(id)) {
    collector.add('invalid_manifest', 'id', '必须匹配 ^(@[a-z0-9-]+/)?[a-z0-9-]+$')
  }
  if (typeof version !== 'string' || !SEMVER_PATTERN.test(version)) {
    collector.add(
      'invalid_manifest',
      'version',
      '必须匹配 ^[0-9]+\\.[0-9]+\\.[0-9]+(-[0-9A-Za-z.-]+)?$',
    )
  }
  if (!isNonEmptyString(entry)) {
    collector.add('invalid_manifest', 'entry', '必须是长度 ≥1 的字符串')
  }
  if (stability !== undefined && !STABILITIES.includes(stability as PluginStability)) {
    collector.add('invalid_manifest', 'stability', '必须是 "S1" 或 "S2"')
  }

  if (!isRecord(runtime)) {
    collector.add('invalid_manifest', 'runtime', '必须是对象')
  } else {
    checkUnknownKeys(collector, runtime, RUNTIME_KEYS, 'runtime')
    if (!isNonEmptyString(runtime.node)) {
      collector.add('invalid_manifest', 'runtime.node', '必须是长度 ≥1 的字符串')
    }
    if (runtime.moduleFormat !== 'esm') {
      collector.add('invalid_manifest', 'runtime.moduleFormat', '必须是 "esm"')
    }
    const requiresDurability = runtime.requiresDurability
    if (requiresDurability !== undefined) {
      checkStringList(
        collector,
        requiresDurability,
        'runtime.requiresDurability',
        '元素只能是 "in-memory" 或 "durable"',
        '元素只能是 "in-memory" 或 "durable"',
        (item) => DURABILITIES.includes(item as PluginDurability),
      )
    }
  }

  if (!Array.isArray(contributions) || contributions.length === 0) {
    collector.add('invalid_manifest', 'contributions', '必须至少包含 1 个贡献')
  } else {
    forEachDenseItem(collector, contributions, 'contributions', (item, itemPath) =>
      checkContributionItem(collector, item, itemPath),
    )
  }

  if (requires !== undefined) {
    checkDependencyList(collector, requires, 'requires')
  }
  if (optional !== undefined) {
    checkDependencyList(collector, optional, 'optional')
  }

  if (conflictsWith !== undefined) {
    checkStringList(
      collector,
      conflictsWith,
      'conflictsWith',
      '必须是长度 ≥1 的字符串数组',
      '必须是长度 ≥1 的字符串数组',
      (item) => item.length > 0,
    )
  }

  if (orderConstraints !== undefined) {
    if (!Array.isArray(orderConstraints)) {
      collector.add('invalid_manifest', 'orderConstraints', '必须是数组')
    } else {
      forEachDenseItem(collector, orderConstraints, 'orderConstraints', (item, itemPath) => {
        if (!isRecord(item)) {
          collector.add('invalid_manifest', itemPath, '必须是对象')
          return
        }
        checkUnknownKeys(collector, item, ORDER_CONSTRAINT_KEYS, itemPath)
        if (!isNonEmptyString(item.before)) {
          collector.add(
            'invalid_manifest',
            `${itemPath}.before`,
            '必须是长度 ≥1 的字符串',
          )
        }
        if (!isNonEmptyString(item.after)) {
          collector.add(
            'invalid_manifest',
            `${itemPath}.after`,
            '必须是长度 ≥1 的字符串',
          )
        }
      })
    }
  }

  if (declaredPermissions !== undefined) {
    checkStringList(
      collector,
      declaredPermissions,
      'declaredPermissions',
      '必须是字符串数组',
      '元素必须匹配 ^[a-z][a-z0-9_.-]*:[a-z][a-z0-9_.-]*$',
      (item) => ACTION_ID_PATTERN.test(item),
    )
  }

  if (collector.issues.length > 0) {
    return { ok: false, issues: collector.issues }
  }
  return { ok: true, manifest: value as unknown as PluginManifest }
}

// ---------------------------------------------------------------------------
// 受控捕获（acceptance-270 二/三轮）：清单数组逐项单次读取的稠密快照
// ---------------------------------------------------------------------------

/** 稠密字符串清单捕获：每项恰好读取一次固化为全新数组；发现空洞按索引报告
 * 并原样透传（调用方在消费快照前先按问题拒绝）。非数组原样透传给校验器。 */
function captureStringList(
  collector: IssueCollector,
  source: unknown,
  path: string,
): unknown {
  if (!Array.isArray(source)) return source
  const items: unknown[] = []
  let dense = true
  for (let index = 0; index < source.length; index += 1) {
    if (!(index in source)) {
      dense = false
      collector.add('invalid_manifest', `${path}[${index}]`, SPARSE_HOLE_MESSAGE)
      continue
    }
    items.push(source[index])
  }
  return dense ? items : source
}

/** 稠密对象清单捕获：每项恰好读取一次；对象项在同一遍内完成键名级
 * additionalProperties 检查（键集合按清单类型传入）与已知字段单次读取快照，
 * 非对象项透传给校验器。 */
function captureObjectList(
  collector: IssueCollector,
  source: unknown,
  path: string,
  itemKeys: readonly string[],
  captureItem: (item: Record<string, unknown>, itemPath: string) => Record<string, unknown>,
): unknown {
  if (!Array.isArray(source)) return source
  const items: unknown[] = []
  let dense = true
  for (let index = 0; index < source.length; index += 1) {
    if (!(index in source)) {
      dense = false
      collector.add('invalid_manifest', `${path}[${index}]`, SPARSE_HOLE_MESSAGE)
      continue
    }
    const item = source[index]
    if (!isRecord(item)) {
      items.push(item)
      continue
    }
    const itemPath = `${path}[${index}]`
    checkUnknownKeys(collector, item, itemKeys, itemPath)
    items.push(captureItem(item, itemPath))
  }
  return dense ? items : source
}

function captureContributionItem(
  collector: IssueCollector,
  item: Record<string, unknown>,
  itemPath: string,
): Record<string, unknown> {
  const capabilities = item.capabilities
  const selectionMode = item.selectionMode
  return {
    id: item.id,
    kind: item.kind,
    contractVersion: item.contractVersion,
    ...(capabilities === undefined
      ? {}
      : { capabilities: captureStringList(collector, capabilities, `${itemPath}.capabilities`) }),
    ...(selectionMode !== undefined ? { selectionMode } : {}),
  }
}

function captureDependencyItem(
  collector: IssueCollector,
  item: Record<string, unknown>,
  itemPath: string,
): Record<string, unknown> {
  const minContractVersion = item.minContractVersion
  const guarantees = item.guarantees
  return {
    capability: item.capability,
    ...(minContractVersion !== undefined ? { minContractVersion } : {}),
    ...(guarantees === undefined
      ? {}
      : { guarantees: captureStringList(collector, guarantees, `${itemPath}.guarantees`) }),
  }
}

function captureOrderItem(
  _collector: IssueCollector,
  item: Record<string, unknown>,
  _itemPath: string,
): Record<string, unknown> {
  return { before: item.before, after: item.after }
}

function captureRuntime(
  collector: IssueCollector,
  runtimeInput: unknown,
): unknown {
  if (!isRecord(runtimeInput)) return runtimeInput
  checkUnknownKeys(collector, runtimeInput, RUNTIME_KEYS, 'runtime')
  const moduleFormat = runtimeInput.moduleFormat
  const requiresDurability = runtimeInput.requiresDurability
  return {
    node: runtimeInput.node,
    moduleFormat: moduleFormat ?? 'esm',
    ...(requiresDurability === undefined
      ? {}
      : {
          requiresDurability: captureStringList(
            collector,
            requiresDurability,
            'runtime.requiresDurability',
          ),
        }),
  }
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.getOwnPropertyNames(value)) {
      deepFreeze((value as Record<string, unknown>)[key])
    }
    Object.freeze(value)
  }
  return value
}

/**
 * 纯声明 Manifest 构造器（acceptance-270 一/二/三轮边界）：
 *
 * 1. **一次性受控读取**——顶层属性各恰好读一次固化为局部值，后续所有阶段
 *    （捕获、校验、构造）只基于这些值，绝不重读调用方字段；
 * 2. **清单统一稠密捕获**——权威 Schema 覆盖的全部清单数组
 *    （contributions/capabilities、requires/optional/guarantees、
 *    conflictsWith、orderConstraints、declaredPermissions、
 *    runtime.requiresDurability）逐项恰好读一次形成全新稠密快照；索引空洞
 *    （稀疏数组）按索引拒绝，键名级 additionalProperties 检查（`Object.keys`
 *    不求值 accessor）在捕获同遍完成——拒绝额外属性（含 `execute` 闭包
 *    accessor）前对其 getter 零触发；
 * 3. **快照校验**——`validatePluginManifest` 校验自有快照而非调用方对象，
 *    缺省值（`schemaVersion`、`stability`/`moduleFormat`/`requiresDurability`/
 *    空数组项）注入快照；
 * 4. **快照即输出**——返回值直接复用已校验快照数组（与校验同源、与调用方
 *    零共享），深度冻结；不执行闭包、不冻结不改写调用方对象与数组；
 * 5. **出口自检**——成功返回值必须再次通过 SDK 自身结构校验。
 *
 * 非法输入抛 {@link PluginManifestError}。
 *
 * @public
 */
export function definePlugin(input: DefinePluginInput): PluginManifest {
  if (!isRecord(input)) {
    throw new PluginManifestError(
      [{ code: 'invalid_input', path: '$', message: '插件声明输入必须是对象' }],
      'invalid plugin definition input',
    )
  }

  // 阶段 1：顶层一次性受控读取（每个顶层属性恰好读一次）。
  const id = input.id
  const version = input.version
  const entry = input.entry
  const stability = input.stability
  const runtimeInput = input.runtime
  const contributionsInput = input.contributions
  const requiresInput = input.requires
  const optionalInput = input.optional
  const conflictsWithInput = input.conflictsWith
  const orderConstraintsInput = input.orderConstraints
  const declaredPermissionsInput = input.declaredPermissions

  // 阶段 2：键名检查 + 清单统一稠密捕获（逐项单次读取 + 缺省注入）。
  const collector = new IssueCollector()
  checkUnknownKeys(collector, input, DEFINE_PLUGIN_INPUT_KEYS, '')
  const runtimeSnapshot = captureRuntime(collector, runtimeInput)
  const contributionsSnapshot =
    contributionsInput === undefined
      ? undefined
      : captureObjectList(collector, contributionsInput, 'contributions', CONTRIBUTION_KEYS, (item, itemPath) => captureContributionItem(collector, item, itemPath))
  const requiresSnapshot =
    requiresInput === undefined
      ? []
      : captureObjectList(collector, requiresInput, 'requires', DEPENDENCY_KEYS, (item, itemPath) => captureDependencyItem(collector, item, itemPath))
  const optionalSnapshot =
    optionalInput === undefined
      ? []
      : captureObjectList(collector, optionalInput, 'optional', DEPENDENCY_KEYS, (item, itemPath) => captureDependencyItem(collector, item, itemPath))
  const conflictsWithSnapshot =
    conflictsWithInput === undefined
      ? []
      : captureStringList(collector, conflictsWithInput, 'conflictsWith')
  const orderConstraintsSnapshot =
    orderConstraintsInput === undefined
      ? []
      : captureObjectList(collector, orderConstraintsInput, 'orderConstraints', ORDER_CONSTRAINT_KEYS, (item, itemPath) => captureOrderItem(collector, item, itemPath))
  const declaredPermissionsSnapshot =
    declaredPermissionsInput === undefined
      ? []
      : captureStringList(collector, declaredPermissionsInput, 'declaredPermissions')

  if (collector.issues.length > 0) {
    throw new PluginManifestError(collector.issues)
  }

  // 阶段 3：校验快照（validatePluginManifest 只触碰自有快照数据）。
  const snapshot = {
    schemaVersion: CONTRACTS_SCHEMA_VERSION,
    id,
    version,
    entry,
    ...(stability !== undefined ? { stability } : {}),
    runtime: runtimeSnapshot,
    contributions: contributionsSnapshot,
    requires: requiresSnapshot,
    optional: optionalSnapshot,
    conflictsWith: conflictsWithSnapshot,
    orderConstraints: orderConstraintsSnapshot,
    declaredPermissions: declaredPermissionsSnapshot,
  }
  const validation = validatePluginManifest(snapshot)
  if (!validation.ok) {
    throw new PluginManifestError(validation.issues)
  }

  // 阶段 4：快照即输出——直接复用已校验的自有稠密数组并深度冻结。
  const snap = validation.manifest
  const manifest: PluginManifest = {
    schemaVersion: CONTRACTS_SCHEMA_VERSION,
    id: snap.id,
    version: snap.version,
    entry: snap.entry,
    stability: snap.stability ?? 'S2',
    runtime: {
      node: snap.runtime.node,
      moduleFormat: snap.runtime.moduleFormat,
      requiresDurability: snap.runtime.requiresDurability ?? ['in-memory'],
    },
    contributions: snap.contributions,
    requires: snap.requires ?? [],
    optional: snap.optional ?? [],
    conflictsWith: snap.conflictsWith ?? [],
    orderConstraints: snap.orderConstraints ?? [],
    declaredPermissions: snap.declaredPermissions ?? [],
  }
  const frozen = deepFreeze(manifest)

  // 阶段 5：出口自检（成功返回必须通过 SDK 自身结构校验，与权威 Schema 同形）。
  const selfCheck = validatePluginManifest(frozen)
  if (!selfCheck.ok) {
    throw new Error(
      `definePlugin 内部不变量破坏：返回值未通过自检 ${JSON.stringify(selfCheck.issues)}`,
    )
  }
  return frozen
}

function defineContribution(
  kind: ContributionKind,
  defaultSelectionMode: SelectionMode,
  input: DefineContributionInput,
): PluginContribution {
  const collector = new IssueCollector()
  let capabilitiesSnapshot: unknown
  if (!isRecord(input)) {
    collector.add('invalid_input', '$', '贡献声明必须是对象')
  } else {
    checkUnknownKeys(collector, input, CONTRIBUTION_INPUT_KEYS, '')
    const capabilities = input.capabilities
    if (capabilities !== undefined) {
      // 稠密捕获：稀疏 capabilities（索引空洞）在此拒绝，数组项各读一次。
      capabilitiesSnapshot = captureStringList(collector, capabilities, 'capabilities')
    }
  }
  if (collector.issues.length > 0) {
    throw new PluginManifestError(collector.issues)
  }
  return {
    id: input.id,
    kind,
    contractVersion: input.contractVersion,
    capabilities:
      capabilitiesSnapshot === undefined ? [] : (capabilitiesSnapshot as string[]),
    selectionMode: input.selectionMode ?? defaultSelectionMode,
  }
}

/**
 * Loop 贡献构造器（`kind: "loop"`，组合语义缺省 `single`——domain §7 单选）。
 *
 * @public
 */
export function defineLoop(input: DefineContributionInput): PluginContribution {
  return defineContribution('loop', 'single', input)
}

/**
 * Compaction 贡献构造器（`kind: "compaction"`，组合语义缺省 `single`）。
 *
 * @public
 */
export function defineCompaction(
  input: DefineContributionInput,
): PluginContribution {
  return defineContribution('compaction', 'single', input)
}

/**
 * Tool 贡献构造器（`kind: "tool"`，组合语义缺省 `multi`）。工具参数契约的
 * Standard Schema 定义在宿主侧工具对象上，Manifest 保持纯声明、不含闭包。
 *
 * @public
 */
export function defineTool(input: DefineContributionInput): PluginContribution {
  return defineContribution('tool', 'multi', input)
}
