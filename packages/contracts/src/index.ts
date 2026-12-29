/** @agent-harness/contracts — 跨边界最小公共契约类型（M1，Issue #57）。
 *
 * 权威对齐（architecture §2.1/§4）：本包不依赖任何内部包、Node IO、模型 SDK 或
 * 校验实现库；允许的唯一外部依赖是纯类型协议 `@standard-schema/spec`。
 * TypeScript 类型与根目录 `contracts/*.schema.json`（schemaVersion 1.0.0）逐字段
 * 对齐，样本等同性由 `src/samples.ts` 与 gate 测试强制（先红后绿）。
 */

import type { StandardSchemaV1 } from '@standard-schema/spec'

/** Standard Schema 协议类型再导出（工具与结构化输出契约的校验协议面；FR-005）。 @public */
export type { StandardSchemaV1 }

/** 跨边界契约版本，等于四份 `contracts/*.schema.json` 的 `schemaVersion` const。 @public */
export const CONTRACTS_SCHEMA_VERSION = '1.0.0' as const

// ---------------------------------------------------------------------------
// 耐久性声明（FR-001：运行结果显式声明 durability）
// ---------------------------------------------------------------------------

/** Run/快照耐久性：M1–M2 固定 `in-memory`（run-snapshot.schema.json const；`durable` 为 M3+ 预留，不在本期承诺）。 @public */
export type RunDurability = 'in-memory'

/** 插件清单运行时耐久性要求（plugin-manifest runtime.requiresDurability 枚举）。 @public */
export type PluginDurability = 'in-memory' | 'durable'

// ---------------------------------------------------------------------------
// Run 状态机（domain §3；run-snapshot.schema.json 枚举与 allOf 条件）
// ---------------------------------------------------------------------------

/** Run 生命周期状态（run-snapshot.schema.json `state` 枚举，与 domain §3 状态图一致）。 @public */
export type RunState =
  | 'accepted'
  | 'queued'
  | 'running'
  | 'waiting'
  | 'finalizing'
  | 'completed'
  | 'failed'
  | 'cancelled'

/** 终态集合（domain §3：进入后不可逆转，重复取消/迟到完成只追加事实证据）。 @public */
export type TerminalRunState = 'completed' | 'failed' | 'cancelled'

/** `waiting` 必携带的等待原因（run-snapshot.schema.json `waitingReason` 枚举）。 @public */
export type WaitingReason =
  | 'approval_required'
  | 'user_input_required'
  | 'external_check_required'
  | 'other'

/** 终态必须携带的终止原因（run-snapshot.schema.json `terminalReason` 枚举；`length`/`content_filter` 截断绝不映射为 `goal_satisfied`）。 @public */
export type TerminalReason =
  | 'goal_satisfied'
  | 'model_length_limit'
  | 'model_content_filter'
  | 'user_cancelled'
  | 'timeout'
  | 'policy_denied'
  | 'missing_capability'
  | 'error'
  | 'pending_action_only'

// ---------------------------------------------------------------------------
// 八个核心语义身份（FR-001 / domain §2）
// ---------------------------------------------------------------------------

/** 身份判别字段值联合（8 个核心身份 + 快照/决策等边界对象另行定义）。 @public */
export type HarnessEntityKind =
  | 'agent-definition'
  | 'agent-instance'
  | 'session'
  | 'run'
  | 'step'
  | 'operation'
  | 'attempt'
  | 'artifact'

/** AgentDefinition：可复用的角色与策略意图（不可变修订；不含租户凭据或运行时状态）。 @public */
export interface AgentDefinition {
  readonly entity: 'agent-definition'
  readonly id: string
  readonly revision: string
}

/** AgentInstance：绑定具体能力与权限上限的装配结果（固定绑定快照，可服务多个 Session）。 @public */
export interface AgentInstance {
  readonly entity: 'agent-instance'
  readonly id: string
  readonly agentDefinitionId: string
  readonly binding: BindingSnapshot
}

/** Session：连续交互与历史归属（同一 Session 最多 1 个活跃 Run——宿主不变量，非字段）。 @public */
export interface Session {
  readonly entity: 'session'
  readonly id: string
}

/** Run 基础字段（状态相关字段按 domain §3 / run-snapshot allOf 条件分支编码）。 @public */
export interface RunBase {
  readonly entity: 'run'
  readonly id: string
  readonly sessionId: string
  readonly agentDefinitionId: string
  readonly durability: RunDurability
}

/** Run：一次有目标和终点的受管执行。`waiting` 必携带 `waitingReason`，终态必携带 `terminalReason`（domain §3 不变量）。 @public */
export type Run =
  | (RunBase & { readonly state: 'waiting'; readonly waitingReason: WaitingReason })
  | (RunBase & { readonly state: TerminalRunState; readonly terminalReason: TerminalReason })
  | (RunBase & { readonly state: 'accepted' | 'queued' | 'running' | 'finalizing' })

/** Step：策略提出、宿主接受的可归因工作（与模型轮次、流增量、消息数解耦）。 @public */
export interface Step {
  readonly entity: 'step'
  readonly id: string
  readonly runId: string
}

/** Operation：希望产生的逻辑业务效果（`kind` 对齐 run-snapshot `operations[].kind`，如 `workspace.write`；独立于模型工具调用关联）。 @public */
export interface Operation {
  readonly entity: 'operation'
  readonly id: string
  readonly kind: string
  readonly effectState: OperationEffectState
  readonly attemptCount: number
}

/** Attempt：对某个 Operation 的具体执行尝试（失败或超时只新增 Attempt，不改变 Operation 身份）。 @public */
export interface Attempt {
  readonly entity: 'attempt'
  readonly id: string
  readonly operationId: string
}

/** Artifact：可独立引用的交付物或证据（如候选补丁 `P2`、校验失败记录 `art_val_p1_fail`）。 @public */
export interface Artifact {
  readonly entity: 'artifact'
  readonly id: string
}

/** 八个核心身份的判别联合。 @public */
export type HarnessEntity =
  | AgentDefinition
  | AgentInstance
  | Session
  | Run
  | Step
  | Operation
  | Attempt
  | Artifact

// ---------------------------------------------------------------------------
// 逻辑模型内容块与结束原因（FR-003/FR-005：防腐层目标类型，不泄露供应商结构）
// ---------------------------------------------------------------------------

/** 单步模型结束原因（FR-003：保留并区分 `stop`/`tool_calls`/`length`/`content_filter`；截断映射 `model_length_limit`/`model_content_filter`，绝不映射 `goal_satisfied`）。 @public */
export type FinishReason = 'stop' | 'tool_calls' | 'length' | 'content_filter'

/** 逻辑文本块。 @public */
export interface LogicalTextBlock {
  readonly type: 'text'
  readonly text: string
}

/** 逻辑工具调用块（`arguments` 为 Standard Schema 校验前的原始候选参数）。 @public */
export interface LogicalToolCallBlock {
  readonly type: 'tool_call'
  readonly toolCallId: string
  readonly toolId: string
  readonly arguments: unknown
}

/** 逻辑工具结果块（`observation` 为宿主核验后的受管观察，区别于工具原始返回）。 @public */
export interface LogicalToolResultBlock {
  readonly type: 'tool_result'
  readonly toolCallId: string
  readonly ok: boolean
  readonly observation: unknown
}

/** 逻辑模型内容块联合（adapter 映射供应商结构的目标类型；公开面不锁定校验库）。 @public */
export type LogicalContentBlock = LogicalTextBlock | LogicalToolCallBlock | LogicalToolResultBlock

// ---------------------------------------------------------------------------
// 错误码（domain §6：区分输入/权限/冲突/瞬态/不可恢复；不外泄内部栈或库异常名）
// ---------------------------------------------------------------------------

/** 权限裁决原因码（permission-approval.schema.json `reasonCode` 枚举，11 值）。 @public */
export type PermissionReasonCode =
  | 'explicit_deny'
  | 'no_grant_default_deny'
  | 'policy_eval_error'
  | 'approval_required'
  | 'approval_missing_channel'
  | 'grant_valid'
  | 'approval_valid'
  | 'approval_baseline_mismatch'
  | 'approval_diff_mismatch'
  | 'approval_revoked'
  | 'approval_expired'

/** 跨边界错误码：权限原因码 + 输入/清单/基线/能力类错误（来源：permission-approval schema、architecture §5.1 `baseline_mismatch`、domain §9 / FR-008 `missing_capability`、FR-004 预检拒绝）。 @public */
export type HarnessErrorCode =
  | PermissionReasonCode
  | 'invalid_input'
  | 'invalid_manifest'
  | 'baseline_mismatch'
  | 'missing_capability'

/** 跨边界结构化错误（`details` 为错误码专属机器可读补充，不含内部栈或库异常名）。 @public */
export interface HarnessError {
  readonly code: HarnessErrorCode
  readonly message?: string
  readonly details?: Readonly<Record<string, unknown>>
}

// ---------------------------------------------------------------------------
// 权限三值决策与绑定式审批（FR-006 / permission-approval.schema.json）
// ---------------------------------------------------------------------------

/** 公共决策固定三值：Allow / Deny / Ask。 @public */
export type PermissionDecision = 'allow' | 'deny' | 'ask'

/** 人工批准范围（domain §4：`once` 批准消费后幂等，不得重复执行）。 @public */
export type ApprovalScope = 'once' | 'run'

/** 批准生命周期状态（permission-approval.schema.json `boundApproval.status` 枚举）。 @public */
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'invalidated' | 'consumed'

/** 委托来源主体（FR-006：Principal 保留来源；授权单向收窄）。 @public */
export interface Principal {
  readonly id: string
  readonly kind: 'user' | 'service' | 'system'
}

/** Agent 角色主体（`delegationChain` 保留委托链来源）。 @public */
export interface Actor {
  readonly agentId: string
  readonly role: string
  readonly delegationChain?: readonly string[]
}

/** 逻辑资源目标（workspaceId+resourceId 必填；rootId/baselineRevision/diffHash 按场景可选）。 @public */
export interface ResourceTarget {
  readonly workspaceId: string
  readonly rootId?: string
  readonly resourceId: string
  readonly baselineRevision?: string
  readonly diffHash?: string
}

/** 绑定审批的目标：强制携带基线修订与候选差异哈希（domain §4 审批绑定不变量）。 @public */
export interface BoundResourceTarget extends ResourceTarget {
  readonly baselineRevision: string
  readonly diffHash: string
}

/** 绑定式批准（写操作批准必须同时绑定 workspaceId/resourceId/baselineRevision/diffHash）。 @public */
export interface BoundApproval {
  readonly approvalId: string
  readonly approvedBy: string
  readonly action: string
  readonly target: BoundResourceTarget
  readonly scope?: ApprovalScope
  readonly status: ApprovalStatus
  readonly decidedAt: string
  readonly expiresAt?: string
}

/** 权限决策记录基础字段（decision/reasonCode 条件分支见 {@link PermissionApproval}）。 @public */
export interface PermissionApprovalBase {
  readonly schemaVersion: typeof CONTRACTS_SCHEMA_VERSION
  readonly decisionId: string
  readonly decision: PermissionDecision
  readonly reasonCode: PermissionReasonCode
  readonly message?: string
  readonly principal: Principal
  readonly actor: Actor
  readonly action: string
  readonly target: ResourceTarget
  readonly decidedAt?: string
}

/** 权限决策记录（permission-approval.schema.json）。`decision: "allow"` 且 `reasonCode: "approval_valid"` 时必须携带 `approval`（schema allOf 条件在类型层的映像）。 @public */
export type PermissionApproval =
  | (PermissionApprovalBase & {
      readonly decision: 'allow'
      readonly reasonCode: 'approval_valid'
      readonly approval: BoundApproval
    })
  | (PermissionApprovalBase &
      { readonly approval?: BoundApproval } &
      ({ readonly decision: 'deny' | 'ask' } | { readonly reasonCode: Exclude<PermissionReasonCode, 'approval_valid'> }))

// ---------------------------------------------------------------------------
// Compaction 提案（FR-005 / compaction-proposal.schema.json）
// ---------------------------------------------------------------------------

/** 用户约束（domain §6：Compaction 必须完整保留；`sourceSeq` 指向事实日志序号）。 @public */
export interface UserConstraint {
  readonly id: string
  readonly text: string
  readonly sourceSeq: number
}

/** 受保护义务清单（用户约束、待批审批 ID、未决工具调用 ID、必需证据引用）。 @public */
export interface ProtectedObligations {
  readonly userConstraints: readonly UserConstraint[]
  readonly pendingApprovalIds: readonly string[]
  readonly openToolCallIds: readonly string[]
  readonly evidenceRefs: readonly string[]
}

/** 覆盖区间（`baseHistoryRevision` 与覆盖区间必须与当前受管历史兼容，否则宿主拒绝）。 @public */
export interface CoveredRange {
  readonly fromSeq: number
  readonly toSeq: number
}

/** Compaction 提案（插件只提交提案，宿主校验后才发布新视图）。 @public */
export interface CompactionProposal {
  readonly schemaVersion: typeof CONTRACTS_SCHEMA_VERSION
  readonly proposalId: string
  readonly pluginId: string
  readonly baseHistoryRevision: number
  readonly coveredRange: CoveredRange
  readonly summary: string
  readonly protectedObligations: ProtectedObligations
  readonly sourceRefs: readonly string[]
  readonly uncertainties?: readonly string[]
}

// ---------------------------------------------------------------------------
// Run 快照（FR-008 / run-snapshot.schema.json，durability: "in-memory"）
// ---------------------------------------------------------------------------

/** 装配快照（运行固定组件选择；`loopId`/`compactionId` 必填）。 @public */
export interface BindingSnapshot {
  readonly presetId?: string
  readonly loopId: string
  readonly compactionId: string
  readonly modelProviderId?: string
  readonly workspaceProviderId?: string
  readonly toolIds?: readonly string[]
}

/** 工作区基线（`includesUncommitted` 表达用户尚未提交的本地修改 W1）。 @public */
export interface WorkspaceBaseline {
  readonly workspaceId: string
  readonly rootId?: string
  readonly revision: string
  readonly includesUncommitted?: boolean
}

/** 待批审批快照项（绑定目标/基线/差异哈希）。 @public */
export interface PendingApproval {
  readonly approvalId: string
  readonly action: string
  readonly workspaceId: string
  readonly resourceId: string
  readonly baselineRevision: string
  readonly diffHash: string
  readonly status: ApprovalStatus
}

/** 未决工具调用状态（domain §3：取消后在途动作依据实际回执记入 effectState）。 @public */
export type ToolCallStatus = 'proposed' | 'awaiting_approval' | 'executing' | 'effect_unknown'

/** 未决工具调用快照项。 @public */
export interface OpenToolCall {
  readonly toolCallId: string
  readonly toolId: string
  readonly status: ToolCallStatus
}

/** 外部效果状态（run-snapshot.schema.json `operations[].effectState` 枚举；外部效果未知不盲重试）。 @public */
export type OperationEffectState = 'not_started' | 'applied' | 'rejected' | 'unknown'

/** Operation 快照项（与 {@link Operation} 身份同形，`operationId` 为快照字段名）。 @public */
export interface OperationRecord {
  readonly operationId: string
  readonly kind: string
  readonly effectState: OperationEffectState
  readonly attemptCount: number
}

/** 策略私有状态（`owner` 缺少读取器时 H2 必须隔离并报告 `missing_capability`，禁止重置为空进度）。 @public */
export interface StrategyState {
  readonly owner: string
  readonly formatVersion: string
  readonly payload: Readonly<Record<string, unknown>>
}

/** Run 快照基础字段（状态条件分支见 {@link RunSnapshot}）。 @public */
export interface RunSnapshotBase {
  readonly schemaVersion: typeof CONTRACTS_SCHEMA_VERSION
  readonly durability: RunDurability
  readonly hostVersion: string
  readonly runId: string
  readonly sessionId: string
  readonly agentDefinitionId: string
  readonly bindingSnapshot: BindingSnapshot
  readonly workspaceBaseline?: WorkspaceBaseline
  readonly historyRevision: number
  readonly userConstraints: readonly UserConstraint[]
  readonly pendingApprovals: readonly PendingApproval[]
  readonly openToolCalls: readonly OpenToolCall[]
  readonly operations: readonly OperationRecord[]
  readonly strategyState?: StrategyState
  readonly exportedAt: string
}

/** 最小可序列化 Run 快照（FR-008；不含活连接、闭包或密钥）。`waiting` 必携带 `waitingReason`，终态必携带 `terminalReason`（schema allOf 条件在类型层的映像）。 @public */
export type RunSnapshot =
  | (RunSnapshotBase & { readonly state: 'waiting'; readonly waitingReason: WaitingReason })
  | (RunSnapshotBase & { readonly state: TerminalRunState; readonly terminalReason: TerminalReason })
  | (RunSnapshotBase & { readonly state: 'accepted' | 'queued' | 'running' | 'finalizing' })

// ---------------------------------------------------------------------------
// 纯声明插件清单（FR-004 / plugin-manifest.schema.json）
// ---------------------------------------------------------------------------

/** 贡献种类（plugin-manifest `$defs.contribution.kind` 枚举，7 值）。 @public */
export type ContributionKind =
  | 'loop'
  | 'compaction'
  | 'tool'
  | 'model-provider'
  | 'workspace-provider'
  | 'preset'
  | 'context-source'

/** 组合语义（domain §7：`single` 单选（Loop/Compaction）、`multi` 多选（ContextSource）、`pipeline` 有序管道且禁止环）。 @public */
export type SelectionMode = 'single' | 'multi' | 'pipeline'

/** 插件稳定性等级（domain §1：S1 稳定公开契约，S2 实验）。 @public */
export type PluginStability = 'S1' | 'S2'

/** 单个贡献声明（纯声明，可执行代码前读取）。 @public */
export interface PluginContribution {
  readonly id: string
  readonly kind: ContributionKind
  readonly contractVersion: string
  readonly capabilities: readonly string[]
  readonly selectionMode?: SelectionMode
}

/** 能力依赖声明（资格先于偏好：不满足必需能力的候选不得被选中）。 @public */
export interface PluginDependency {
  readonly capability: string
  readonly minContractVersion?: string
  readonly guarantees?: readonly string[]
}

/** 管道顺序约束（`pipeline` 贡献受其约束且禁止环）。 @public */
export interface PluginOrderConstraint {
  readonly before: string
  readonly after: string
}

/** 插件运行时声明。 @public */
export interface PluginRuntime {
  readonly node: string
  readonly moduleFormat: 'esm'
  readonly requiresDurability?: readonly PluginDurability[]
}

/** 纯声明插件清单（plugin-manifest.schema.json；声明永不授予授权）。 @public */
export interface PluginManifest {
  readonly schemaVersion: typeof CONTRACTS_SCHEMA_VERSION
  readonly id: string
  readonly version: string
  readonly entry: string
  readonly stability?: PluginStability
  readonly runtime: PluginRuntime
  readonly contributions: readonly PluginContribution[]
  readonly requires?: readonly PluginDependency[]
  readonly optional?: readonly PluginDependency[]
  readonly conflictsWith?: readonly string[]
  readonly orderConstraints?: readonly PluginOrderConstraint[]
  readonly declaredPermissions?: readonly string[]
}
