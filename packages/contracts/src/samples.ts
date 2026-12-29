/** `contracts/examples/*.json` 样本的 TypeScript 镜像（Issue #57 A3）。
 *
 * 每个样本经 `satisfies` 在编译期对齐导出契约类型；gate 测试
 * `tests/contracts-schema-samples.test.mjs` 强制本文件与 JSON 文件逐字段等同，
 * 并用 ajv（2020-12）把 JSON 样本对四份规范 Schema 做正向/反向校验——
 * 三方链条（Schema ↔ JSON ↔ TS 类型）任何一侧漂移都会先红。
 */

import type {
  CompactionProposal,
  PermissionApproval,
  PluginManifest,
  RunSnapshot,
} from './index.js'

/** `contracts/examples/plugin-manifest.valid.json` 镜像。 @public */
export const PLUGIN_MANIFEST_VALID = {
  schemaVersion: '1.0.0',
  id: '@agent-harness/example-readonly-loop',
  version: '0.1.0',
  entry: './dist/index.js',
  stability: 'S2',
  runtime: {
    node: '>=22.0.0',
    moduleFormat: 'esm',
    requiresDurability: ['in-memory'],
  },
  contributions: [
    {
      id: 'readonly-investigate-loop',
      kind: 'loop',
      contractVersion: '1.0.0',
      capabilities: ['loop.readonly-investigate'],
      selectionMode: 'single',
    },
  ],
  requires: [
    {
      capability: 'workspace.read',
      minContractVersion: '1.0.0',
      guarantees: ['root-confined', 'revision-tracked'],
    },
  ],
  optional: [
    {
      capability: 'compaction.proposal',
      minContractVersion: '1.0.0',
    },
  ],
  conflictsWith: [],
  orderConstraints: [],
  declaredPermissions: ['workspace:read'],
} as const satisfies PluginManifest

/** `contracts/examples/permission-approval.valid.json` 镜像。 @public */
export const PERMISSION_APPROVAL_VALID = {
  schemaVersion: '1.0.0',
  decisionId: 'dec_001',
  decision: 'allow',
  reasonCode: 'approval_valid',
  message: 'Approved for exact baseline W1 and patch diff P2.',
  principal: { id: 'user_01', kind: 'user' },
  actor: {
    agentId: 'doc-maintainer',
    role: 'editor',
    delegationChain: ['user_01', 'doc-maintainer'],
  },
  action: 'workspace:write',
  target: {
    workspaceId: 'ws_docs',
    rootId: 'root_install',
    resourceId: 'docs/install.md',
    baselineRevision: 'rev_w1',
    diffHash: 'sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  },
  approval: {
    approvalId: 'apr_001',
    approvedBy: 'user_01',
    action: 'workspace:write',
    target: {
      workspaceId: 'ws_docs',
      rootId: 'root_install',
      resourceId: 'docs/install.md',
      baselineRevision: 'rev_w1',
      diffHash: 'sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    },
    scope: 'once',
    status: 'approved',
    decidedAt: '2026-12-28T11:45:00+08:00',
  },
  decidedAt: '2026-12-28T11:45:01+08:00',
} as const satisfies PermissionApproval

/**
 * `contracts/examples/permission-approval.invalid.json` 镜像。
 *
 * 反例：`decision: "allow"` + `reasonCode: "approval_valid"` 却缺失绑定 `approval`
 * ——被 Schema allOf 条件与 `PermissionApproval` 类型联合双重拒绝，因此不能
 * `satisfies`，固定为 `unknown` 仅作 gate 测试的反例载荷。
 * @public
 */
export const PERMISSION_APPROVAL_INVALID: unknown = {
  schemaVersion: '1.0.0',
  decisionId: 'dec_bad_missing_approval',
  decision: 'allow',
  reasonCode: 'approval_valid',
  principal: { id: 'user_01', kind: 'user' },
  actor: { agentId: 'doc-maintainer', role: 'editor' },
  action: 'workspace:write',
  target: {
    workspaceId: 'ws_docs',
    resourceId: 'docs/install.md',
    baselineRevision: 'rev_w1',
  },
}

/** `contracts/examples/compaction-proposal.valid.json` 镜像。 @public */
export const COMPACTION_PROPOSAL_VALID = {
  schemaVersion: '1.0.0',
  proposalId: 'cmp_001',
  pluginId: '@agent-harness/example-obligation-compaction',
  baseHistoryRevision: 12,
  coveredRange: { fromSeq: 0, toSeq: 8 },
  summary:
    "Read install.md (W1) and manifest S1 (target 2.4). Rejected naive global replace P1 because migration note for 2.2 must stay unchanged.",
  protectedObligations: {
    userConstraints: [
      {
        id: 'cst_keep_note',
        text: "Preserve user's uncommitted proxy network note.",
        sourceSeq: 0,
      },
      {
        id: 'cst_keep_migration',
        text: 'Keep historical upgrade condition referencing version 2.2.',
        sourceSeq: 4,
      },
    ],
    pendingApprovalIds: ['apr_001'],
    openToolCallIds: ['tc_write_install'],
    evidenceRefs: ['art_val_p1_fail'],
  },
  sourceRefs: ['seq:0', 'seq:2', 'seq:4', 'art_val_p1_fail'],
  uncertainties: [],
} as const satisfies CompactionProposal

/** `contracts/examples/run-snapshot.valid.json` 镜像。 @public */
export const RUN_SNAPSHOT_VALID = {
  schemaVersion: '1.0.0',
  durability: 'in-memory',
  hostVersion: '0.1.0-h1',
  runId: 'run_001',
  sessionId: 'sess_001',
  agentDefinitionId: 'def_doc_maintainer',
  state: 'waiting',
  waitingReason: 'approval_required',
  bindingSnapshot: {
    presetId: 'react',
    loopId: '@agent-harness/example-readonly-loop:readonly-investigate-loop',
    compactionId:
      '@agent-harness/example-obligation-compaction:obligation-compaction',
    modelProviderId: '@agent-harness/adapter-ai-sdk',
    workspaceProviderId: '@agent-harness/workspace-local',
    toolIds: ['workspace.read', 'doc.validate_version', 'workspace.propose_patch'],
  },
  workspaceBaseline: {
    workspaceId: 'ws_docs',
    rootId: 'root_install',
    revision: 'rev_w1',
    includesUncommitted: true,
  },
  historyRevision: 12,
  userConstraints: [
    {
      id: 'cst_keep_note',
      text: "Preserve user's uncommitted proxy network note.",
      sourceSeq: 0,
    },
    {
      id: 'cst_keep_migration',
      text: 'Keep historical upgrade condition referencing version 2.2.',
      sourceSeq: 4,
    },
  ],
  pendingApprovals: [
    {
      approvalId: 'apr_001',
      action: 'workspace:write',
      workspaceId: 'ws_docs',
      resourceId: 'docs/install.md',
      baselineRevision: 'rev_w1',
      diffHash: 'sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      status: 'pending',
    },
  ],
  openToolCalls: [
    {
      toolCallId: 'tc_write_install',
      toolId: 'workspace.propose_patch',
      status: 'awaiting_approval',
    },
  ],
  operations: [
    {
      operationId: 'op_patch_install',
      kind: 'workspace.write',
      effectState: 'not_started',
      attemptCount: 0,
    },
  ],
  strategyState: {
    owner: '@agent-harness/example-readonly-loop',
    formatVersion: '1.0.0',
    payload: { phase: 'awaiting_patch_approval' },
  },
  exportedAt: '2026-12-28T11:45:00+08:00',
} as const satisfies RunSnapshot
