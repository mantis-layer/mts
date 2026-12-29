import { describe, expect, it } from 'vitest'

import type {
  HarnessEntity,
  PermissionApproval,
  PluginManifest,
  RunSnapshot,
} from './index.js'
import { CONTRACTS_SCHEMA_VERSION } from './index.js'
import {
  COMPACTION_PROPOSAL_VALID,
  PERMISSION_APPROVAL_VALID,
  PLUGIN_MANIFEST_VALID,
  RUN_SNAPSHOT_VALID,
} from './samples.js'

/** 八类身份的无 default 穷尽 switch：漏判任何 entity 会在编译期报缺返回路径。 */
function entityLabel(entity: HarnessEntity): string {
  switch (entity.entity) {
    case 'agent-definition':
      return 'AgentDefinition'
    case 'agent-instance':
      return 'AgentInstance'
    case 'session':
      return 'Session'
    case 'run':
      return 'Run'
    case 'step':
      return 'Step'
    case 'operation':
      return 'Operation'
    case 'attempt':
      return 'Attempt'
    case 'artifact':
      return 'Artifact'
  }
}

describe('@agent-harness/contracts 契约版本', () => {
  it('CONTRACTS_SCHEMA_VERSION 等于四份 Schema 的 schemaVersion const "1.0.0"', () => {
    expect(CONTRACTS_SCHEMA_VERSION).toBe('1.0.0')
  })
})

describe('@agent-harness/contracts 八个核心身份类型', () => {
  it('HarnessEntity 判别联合可穷尽 switch 八类身份', () => {
    const entities: readonly HarnessEntity[] = [
      { entity: 'agent-definition', id: 'def_doc_maintainer', revision: 'rev_1' },
      {
        entity: 'agent-instance',
        id: 'inst_001',
        agentDefinitionId: 'def_doc_maintainer',
        binding: RUN_SNAPSHOT_VALID.bindingSnapshot,
      },
      { entity: 'session', id: 'sess_001' },
      {
        entity: 'run',
        id: 'run_001',
        sessionId: 'sess_001',
        agentDefinitionId: 'def_doc_maintainer',
        durability: 'in-memory',
        state: 'waiting',
        waitingReason: 'approval_required',
      },
      { entity: 'step', id: 'step_001', runId: 'run_001' },
      {
        entity: 'operation',
        id: 'op_patch_install',
        kind: 'workspace.write',
        effectState: 'not_started',
        attemptCount: 0,
      },
      { entity: 'attempt', id: 'att_001', operationId: 'op_patch_install' },
      { entity: 'artifact', id: 'art_val_p1_fail' },
    ]
    expect(entities.map(entityLabel)).toEqual([
      'AgentDefinition',
      'AgentInstance',
      'Session',
      'Run',
      'Step',
      'Operation',
      'Attempt',
      'Artifact',
    ])
  })

  it('Run 身份类型按状态分支编码等待/终态携带字段', () => {
    const terminal: HarnessEntity = {
      entity: 'run',
      id: 'run_002',
      sessionId: 'sess_001',
      agentDefinitionId: 'def_doc_maintainer',
      durability: 'in-memory',
      state: 'failed',
      terminalReason: 'model_length_limit',
    }
    expect(terminal.entity).toBe('run')
  })
})

describe('@agent-harness/contracts 样本镜像与类型对齐', () => {
  it('四份正向样本经 satisfies 编译期对齐且运行时可读', () => {
    expect(PLUGIN_MANIFEST_VALID.id).toBe('@agent-harness/example-readonly-loop')
    expect(PERMISSION_APPROVAL_VALID.decision).toBe('allow')
    expect(COMPACTION_PROPOSAL_VALID.proposalId).toBe('cmp_001')
    expect(RUN_SNAPSHOT_VALID.state).toBe('waiting')
  })

  it('非法 schemaVersion 字面量被契约类型拒绝', () => {
    const badManifest: PluginManifest = {
      ...PLUGIN_MANIFEST_VALID,
      // @ts-expect-error schemaVersion 必须是 "1.0.0" 字面量（Schema const）
      schemaVersion: '2.0.0',
    }
    expect(badManifest.schemaVersion).toBe('2.0.0')
  })

  it('waiting 快照缺失 waitingReason 被类型联合拒绝', () => {
    const badSnapshot: RunSnapshot = {
      ...RUN_SNAPSHOT_VALID,
      // @ts-expect-error state: "waiting" 必须携带 waitingReason（Schema allOf 条件的类型映像）
      waitingReason: undefined,
    }
    expect(badSnapshot.state).toBe('waiting')
  })

  it('终态快照缺失 terminalReason 被类型联合拒绝', () => {
    // @ts-expect-error 终态必须携带 terminalReason（Schema allOf 条件的类型映像）
    const badSnapshot: RunSnapshot = {
      ...RUN_SNAPSHOT_VALID,
      state: 'completed',
    }
    expect(badSnapshot.state).toBe('completed')
  })

  it('allow + approval_valid 缺失绑定审批被类型联合拒绝', () => {
    // @ts-expect-error decision "allow" + reasonCode "approval_valid" 必须携带 approval（Schema allOf 条件的类型映像）
    const badDecision: PermissionApproval = {
      ...PERMISSION_APPROVAL_VALID,
      approval: undefined,
    }
    expect(badDecision.decision).toBe('allow')
  })

  it('未知 decision 值被三值联合拒绝', () => {
    const badDecision: PermissionApproval = {
      ...PERMISSION_APPROVAL_VALID,
      // @ts-expect-error decision 只能是 allow | deny | ask
      decision: 'maybe',
    }
    expect(badDecision.decision).toBe('maybe')
  })
})
