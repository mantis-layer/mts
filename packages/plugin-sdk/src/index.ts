/** @agent-harness/plugin-sdk — 轻量插件贡献与声明辅助（M1，Issue #57）。
 *
 * architecture §2.2：本包仅依赖 `contracts`；外部 Loop/Compaction 插件只依赖本包。
 * 职责：`definePlugin`/`defineLoop`/`defineCompaction`/`defineTool` 纯声明构造与
 * 基础结构校验；非职责：注册表、权限裁决、状态机（归 `harness-core`）。
 *
 * 契约类型透传：外部插件经本包获得 `@agent-harness/contracts` 全部公共类型，
 * 唯一例外是 `StandardSchemaV1` —— 架构 §1 规定该纯类型协议仅由 `contracts`
 * 依赖并再导出，不得穿透其他包（插件侧如需该协议可自行添加纯类型依赖）。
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

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  )
}

function hasUniqueItems(value: readonly string[]): boolean {
  return new Set(value).size === value.length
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

function validateDependencyList(
  collector: IssueCollector,
  value: unknown,
  path: string,
): void {
  if (!Array.isArray(value)) {
    collector.add('invalid_manifest', path, '必须是数组')
    return
  }
  value.forEach((dependency, index) => {
    const dependencyPath = `${path}[${index}]`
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
    if (
      dependency.minContractVersion !== undefined &&
      (typeof dependency.minContractVersion !== 'string' ||
        !STRICT_SEMVER_PATTERN.test(dependency.minContractVersion))
      ) {
      collector.add(
        'invalid_manifest',
        `${dependencyPath}.minContractVersion`,
        '必须匹配 ^[0-9]+\\.[0-9]+\\.[0-9]+$',
      )
    }
    const guarantees = dependency.guarantees
    if (guarantees !== undefined) {
      if (!isStringArray(guarantees) || guarantees.some((g) => g.length === 0)) {
        collector.add(
          'invalid_manifest',
          `${dependencyPath}.guarantees`,
          '必须是长度 ≥1 的字符串数组',
        )
      } else if (!hasUniqueItems(guarantees)) {
        collector.add(
          'invalid_manifest',
          `${dependencyPath}.guarantees`,
          '元素必须唯一（uniqueItems）',
        )
      }
    }
  })
}

/**
 * 基础结构校验：与 `contracts/plugin-manifest.schema.json` 同形的必填/枚举/
 * 模式/唯一性/**schema 外字段（additionalProperties: false）**检查——含闭包等
 * 可执行值的非法 Manifest 必须被拒绝（acceptance-270）。不做资格、互斥、顺序
 * 或能力预检（FR-004 归宿主预检）。
 *
 * @public
 */
export function validatePluginManifest(value: unknown): ManifestValidation {
  const collector = new IssueCollector()

  if (!isRecord(value)) {
    collector.add('invalid_input', '$', 'Manifest 必须是对象')
    return { ok: false, issues: collector.issues }
  }

  checkUnknownKeys(collector, value, MANIFEST_KEYS, '')

  if (
    value.schemaVersion !== undefined &&
    value.schemaVersion !== CONTRACTS_SCHEMA_VERSION
  ) {
    collector.add(
      'invalid_manifest',
      'schemaVersion',
      `必须是 "${CONTRACTS_SCHEMA_VERSION}"`,
    )
  } else if (value.schemaVersion === undefined) {
    collector.add('invalid_manifest', 'schemaVersion', '必填（definePlugin 会注入）')
  }

  if (typeof value.id !== 'string' || !PLUGIN_ID_PATTERN.test(value.id)) {
    collector.add('invalid_manifest', 'id', '必须匹配 ^(@[a-z0-9-]+/)?[a-z0-9-]+$')
  }
  if (typeof value.version !== 'string' || !SEMVER_PATTERN.test(value.version)) {
    collector.add(
      'invalid_manifest',
      'version',
      '必须匹配 ^[0-9]+\\.[0-9]+\\.[0-9]+(-[0-9A-Za-z.-]+)?$',
    )
  }
  if (!isNonEmptyString(value.entry)) {
    collector.add('invalid_manifest', 'entry', '必须是长度 ≥1 的字符串')
  }
  if (value.stability !== undefined && !STABILITIES.includes(value.stability as PluginStability)) {
    collector.add('invalid_manifest', 'stability', '必须是 "S1" 或 "S2"')
  }

  if (!isRecord(value.runtime)) {
    collector.add('invalid_manifest', 'runtime', '必须是对象')
  } else {
    checkUnknownKeys(collector, value.runtime, RUNTIME_KEYS, 'runtime')
    if (!isNonEmptyString(value.runtime.node)) {
      collector.add('invalid_manifest', 'runtime.node', '必须是长度 ≥1 的字符串')
    }
    if (value.runtime.moduleFormat !== 'esm') {
      collector.add('invalid_manifest', 'runtime.moduleFormat', '必须是 "esm"')
    }
    const requiresDurability = value.runtime.requiresDurability
    if (requiresDurability !== undefined) {
      if (
        !Array.isArray(requiresDurability) ||
        requiresDurability.some(
          (item) => !DURABILITIES.includes(item as PluginDurability),
        )
        ) {
        collector.add(
          'invalid_manifest',
          'runtime.requiresDurability',
          '元素只能是 "in-memory" 或 "durable"',
        )
      }
    }
  }

  if (!Array.isArray(value.contributions) || value.contributions.length === 0) {
    collector.add('invalid_manifest', 'contributions', '必须至少包含 1 个贡献')
  } else {
    value.contributions.forEach((contribution, index) => {
      const contributionPath = `contributions[${index}]`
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
      if (
        typeof contribution.kind !== 'string' ||
        !CONTRIBUTION_KINDS.includes(contribution.kind as ContributionKind)
        ) {
        collector.add(
          'invalid_manifest',
          `${contributionPath}.kind`,
          `必须是 ${CONTRIBUTION_KINDS.join(' | ')} 之一`,
        )
      }
      if (
        typeof contribution.contractVersion !== 'string' ||
        !STRICT_SEMVER_PATTERN.test(contribution.contractVersion)
        ) {
        collector.add(
          'invalid_manifest',
          `${contributionPath}.contractVersion`,
          '必须匹配 ^[0-9]+\\.[0-9]+\\.[0-9]+$',
        )
      }
      const capabilities = contribution.capabilities
      if (
        !Array.isArray(capabilities) ||
        capabilities.some((c) => !isNonEmptyString(c))
      ) {
        collector.add(
          'invalid_manifest',
          `${contributionPath}.capabilities`,
          '必须是长度 ≥1 的字符串数组',
        )
      } else if (!hasUniqueItems(capabilities as string[])) {
        collector.add(
          'invalid_manifest',
          `${contributionPath}.capabilities`,
          '元素必须唯一（uniqueItems）',
        )
      }
      if (
        contribution.selectionMode !== undefined &&
        (typeof contribution.selectionMode !== 'string' ||
          !SELECTION_MODES.includes(contribution.selectionMode as SelectionMode))
        ) {
        collector.add(
          'invalid_manifest',
          `${contributionPath}.selectionMode`,
          `必须是 ${SELECTION_MODES.join(' | ')} 之一`,
        )
      }
    })
  }

  if (value.requires !== undefined) {
    validateDependencyList(collector, value.requires, 'requires')
  }
  if (value.optional !== undefined) {
    validateDependencyList(collector, value.optional, 'optional')
  }

  if (value.conflictsWith !== undefined) {
    if (!isStringArray(value.conflictsWith) || value.conflictsWith.some((c) => c.length === 0)) {
      collector.add(
        'invalid_manifest',
        'conflictsWith',
        '必须是长度 ≥1 的字符串数组',
      )
    }
  }

  if (value.orderConstraints !== undefined) {
    if (!Array.isArray(value.orderConstraints)) {
      collector.add('invalid_manifest', 'orderConstraints', '必须是数组')
    } else {
      value.orderConstraints.forEach((constraint, index) => {
        const constraintPath = `orderConstraints[${index}]`
        if (!isRecord(constraint)) {
          collector.add('invalid_manifest', constraintPath, '必须是对象')
          return
        }
        checkUnknownKeys(collector, constraint, ORDER_CONSTRAINT_KEYS, constraintPath)
        if (!isNonEmptyString(constraint.before)) {
          collector.add(
            'invalid_manifest',
            `${constraintPath}.before`,
            '必须是长度 ≥1 的字符串',
          )
        }
        if (!isNonEmptyString(constraint.after)) {
          collector.add(
            'invalid_manifest',
            `${constraintPath}.after`,
            '必须是长度 ≥1 的字符串',
          )
        }
      })
    }
  }

  if (value.declaredPermissions !== undefined) {
    if (!isStringArray(value.declaredPermissions)) {
      collector.add('invalid_manifest', 'declaredPermissions', '必须是字符串数组')
    } else if (
      value.declaredPermissions.some((p) => !ACTION_ID_PATTERN.test(p))
    ) {
      collector.add(
        'invalid_manifest',
        'declaredPermissions',
        '元素必须匹配 ^[a-z][a-z0-9_.-]*:[a-z][a-z0-9_.-]*$',
      )
    }
  }

  if (collector.issues.length > 0) {
    return { ok: false, issues: collector.issues }
  }
  return { ok: true, manifest: value as unknown as PluginManifest }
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

/** 投影构造：只保留 Schema 已知字段并复制数组，产出与调用方对象零共享的全新结构。 */
function projectContribution(contribution: PluginContribution): PluginContribution {
  return {
    id: contribution.id,
    kind: contribution.kind,
    contractVersion: contribution.contractVersion,
    capabilities: [...contribution.capabilities],
    ...(contribution.selectionMode !== undefined
      ? { selectionMode: contribution.selectionMode }
      : {}),
  }
}

function projectDependency(dependency: PluginDependency): PluginDependency {
  return {
    capability: dependency.capability,
    ...(dependency.minContractVersion !== undefined
      ? { minContractVersion: dependency.minContractVersion }
      : {}),
    ...(dependency.guarantees !== undefined
      ? { guarantees: [...dependency.guarantees] }
      : {}),
  }
}

function projectOrderConstraint(
  constraint: PluginOrderConstraint,
): PluginOrderConstraint {
  return { before: constraint.before, after: constraint.after }
}

/**
 * 纯声明 Manifest 构造器（acceptance-270 边界）：先按权威 Schema 同形校验
 * **调用方原始输入**（含 `additionalProperties: false`——带 `execute` 闭包等
 * schema 外字段直接拒绝，不静默丢弃、不执行闭包、不冻结调用方对象），再注入
 * `schemaVersion`（`CONTRACTS_SCHEMA_VERSION`）与 Schema 缺省值
 * （`stability: "S2"`、`runtime.moduleFormat: "esm"`、
 * `runtime.requiresDurability: ["in-memory"]`、空数组默认项），最后**投影构造**
 * 全新纯声明对象并深度冻结——返回值与调用方传入的任何对象零共享。非法输入抛
 * {@link PluginManifestError}。
 *
 * @public
 */
export function definePlugin(input: DefinePluginInput): PluginManifest {
  const probe = {
    schemaVersion: CONTRACTS_SCHEMA_VERSION,
    id: input.id,
    version: input.version,
    entry: input.entry,
    stability: input.stability,
    runtime: {
      ...input.runtime,
      moduleFormat: input.runtime.moduleFormat ?? 'esm',
      requiresDurability: input.runtime.requiresDurability ?? ['in-memory'],
    },
    contributions: input.contributions,
    requires: input.requires,
    optional: input.optional,
    conflictsWith: input.conflictsWith,
    orderConstraints: input.orderConstraints,
    declaredPermissions: input.declaredPermissions,
  }

  const validation = validatePluginManifest(probe)
  if (!validation.ok) {
    throw new PluginManifestError(validation.issues)
  }

  const manifest: PluginManifest = {
    schemaVersion: CONTRACTS_SCHEMA_VERSION,
    id: input.id,
    version: input.version,
    entry: input.entry,
    stability: input.stability ?? 'S2',
    runtime: {
      node: input.runtime.node,
      moduleFormat: input.runtime.moduleFormat ?? 'esm',
      requiresDurability: [...(input.runtime.requiresDurability ?? ['in-memory'])],
    },
    contributions: input.contributions.map(projectContribution),
    requires: (input.requires ?? []).map(projectDependency),
    optional: (input.optional ?? []).map(projectDependency),
    conflictsWith: [...(input.conflictsWith ?? [])],
    orderConstraints: (input.orderConstraints ?? []).map(projectOrderConstraint),
    declaredPermissions: [...(input.declaredPermissions ?? [])],
  }
  return deepFreeze(manifest)
}

function defineContribution(
  kind: ContributionKind,
  defaultSelectionMode: SelectionMode,
  input: DefineContributionInput,
): PluginContribution {
  const collector = new IssueCollector()
  if (!isRecord(input)) {
    collector.add('invalid_input', '$', '贡献声明必须是对象')
  } else {
    checkUnknownKeys(collector, input, CONTRIBUTION_INPUT_KEYS, '')
  }
  if (collector.issues.length > 0) {
    throw new PluginManifestError(collector.issues)
  }
  return {
    id: input.id,
    kind,
    contractVersion: input.contractVersion,
    capabilities: [...(input.capabilities ?? [])],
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
