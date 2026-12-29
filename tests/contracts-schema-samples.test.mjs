// A3 契约校验 gate（Issue #57）：四份规范 JSON Schema 的正向样本全部通过、
// 关键反例全部被拒绝，且「Schema ↔ JSON 样本 ↔ TS 导出契约」三方不漂移。
//
// 链条设计：
// 1. ajv（draft 2020-12，根 devDependency，仅测试面——contracts 包禁依赖校验
//    实现库，见 .dependency-cruiser.cjs a3-1d）把 contracts/examples/*.json 的
//    正向/反向样本对 contracts/*.schema.json 做真实编译校验；
// 2. packages/contracts/src/samples.ts 的 TS 镜像经 `as const satisfies` 在编译
//    期对齐导出契约类型（pnpm typecheck 强制），本测试再断言其与 JSON 文件
//    逐字段等同——任何一侧漂移都会先红；
// 3. plugin-sdk 的 definePlugin 从镜像样本反构造 Manifest，必须复现样本且过
//    Schema（构造器与权威源的一致性）。
//
// 注意：ajv 核心不含 format 校验器，schema 中的 format: "date-time" 按 2020-12
// 规范作为注解处理（strict:false 下打印 unknown format 警告），反例不依赖
// date-time 断言。

import { describe, expect, it } from 'vitest'
import Ajv2020 from 'ajv/dist/2020.js'

import pluginManifestSchema from '../contracts/plugin-manifest.schema.json' with { type: 'json' }
import permissionApprovalSchema from '../contracts/permission-approval.schema.json' with { type: 'json' }
import compactionProposalSchema from '../contracts/compaction-proposal.schema.json' with { type: 'json' }
import runSnapshotSchema from '../contracts/run-snapshot.schema.json' with { type: 'json' }

import pluginManifestValid from '../contracts/examples/plugin-manifest.valid.json' with { type: 'json' }
import permissionApprovalValid from '../contracts/examples/permission-approval.valid.json' with { type: 'json' }
import permissionApprovalInvalid from '../contracts/examples/permission-approval.invalid.json' with { type: 'json' }
import compactionProposalValid from '../contracts/examples/compaction-proposal.valid.json' with { type: 'json' }
import runSnapshotValid from '../contracts/examples/run-snapshot.valid.json' with { type: 'json' }

import {
  COMPACTION_PROPOSAL_VALID,
  PERMISSION_APPROVAL_INVALID,
  PERMISSION_APPROVAL_VALID,
  PLUGIN_MANIFEST_VALID,
  RUN_SNAPSHOT_VALID,
} from '../packages/contracts/src/samples.ts'
import { definePlugin } from '../packages/plugin-sdk/src/index.ts'

const ajv = new Ajv2020({ strict: false })

const validateManifest = ajv.compile(pluginManifestSchema)
const validatePermission = ajv.compile(permissionApprovalSchema)
const validateCompaction = ajv.compile(compactionProposalSchema)
const validateSnapshot = ajv.compile(runSnapshotSchema)

/** 深拷贝 + 定点变异，反例不污染权威样本。 */
function variant(sample, mutate) {
  const clone = structuredClone(sample)
  mutate(clone)
  return clone
}

function firstError(validator) {
  return validator.errors?.[0]
}

describe('A3 · 四份规范 Schema 的正向样本全部通过', () => {
  it('plugin-manifest.valid.json 通过 plugin-manifest.schema.json', () => {
    expect(validateManifest(pluginManifestValid), JSON.stringify(validateManifest.errors)).toBe(true)
  })

  it('permission-approval.valid.json 通过 permission-approval.schema.json', () => {
    expect(validatePermission(permissionApprovalValid), JSON.stringify(validatePermission.errors)).toBe(true)
  })

  it('compaction-proposal.valid.json 通过 compaction-proposal.schema.json', () => {
    expect(validateCompaction(compactionProposalValid), JSON.stringify(validateCompaction.errors)).toBe(true)
  })

  it('run-snapshot.valid.json 通过 run-snapshot.schema.json', () => {
    expect(validateSnapshot(runSnapshotValid), JSON.stringify(validateSnapshot.errors)).toBe(true)
  })
})

describe('A3 · 关键反例全部被拒绝（Issue #57 失败与边界场景）', () => {
  it('缺失绑定审批的 allow/approval_valid（既有反例文件）被拒绝且指向 approval', () => {
    expect(validatePermission(permissionApprovalInvalid)).toBe(false)
    const error = validatePermission.errors?.find((e) => e.keyword === 'required')
    expect(error?.params?.missingProperty).toBe('approval')
  })

  it('非法 schemaVersion 被四份 Schema 一致拒绝', () => {
    expect(validateManifest(variant(pluginManifestValid, (m) => { m.schemaVersion = '2.0.0' }))).toBe(false)
    expect(firstError(validateManifest)?.instancePath).toBe('/schemaVersion')
    expect(validatePermission(variant(permissionApprovalValid, (m) => { m.schemaVersion = '0.9.9' }))).toBe(false)
    expect(validateCompaction(variant(compactionProposalValid, (m) => { m.schemaVersion = '1.0.1-rc' }))).toBe(false)
    expect(validateSnapshot(variant(runSnapshotValid, (m) => { m.schemaVersion = '' }))).toBe(false)
  })

  it('waiting 状态缺失 waitingReason 被拒绝且指向 waitingReason', () => {
    const snapshot = variant(runSnapshotValid, (m) => { delete m.waitingReason })
    expect(validateSnapshot(snapshot)).toBe(false)
    const error = validateSnapshot.errors?.find((e) => e.keyword === 'required')
    expect(error?.params?.missingProperty).toBe('waitingReason')
  })

  it('终态缺失 terminalReason 被拒绝且指向 terminalReason（三种终态）', () => {
    for (const state of ['completed', 'failed', 'cancelled']) {
      const snapshot = variant(runSnapshotValid, (m) => {
        delete m.waitingReason
        m.state = state
      })
      expect(validateSnapshot(snapshot), `state=${state}`).toBe(false)
      const error = validateSnapshot.errors?.find((e) => e.keyword === 'required')
      expect(error?.params?.missingProperty, `state=${state}`).toBe('terminalReason')
    }
  })

  it('快照 durability 越界（durable，M3+ 预留）被拒绝', () => {
    const snapshot = variant(runSnapshotValid, (m) => { m.durability = 'durable' })
    expect(validateSnapshot(snapshot)).toBe(false)
    expect(firstError(validateSnapshot)?.instancePath).toBe('/durability')
  })

  it('非三值 decision 被拒绝', () => {
    const decision = variant(permissionApprovalValid, (m) => { m.decision = 'maybe' })
    expect(validatePermission(decision)).toBe(false)
    expect(firstError(validatePermission)?.instancePath).toBe('/decision')
  })

  it('绑定审批 diffHash 非 sha256 形态被拒绝', () => {
    const decision = variant(permissionApprovalValid, (m) => {
      m.approval.target.diffHash = 'md5:zz'
    })
    expect(validatePermission(decision)).toBe(false)
    expect(firstError(validatePermission)?.instancePath).toBe('/approval/target/diffHash')
  })

  it('空 contributions（minItems 1）被拒绝', () => {
    const manifest = variant(pluginManifestValid, (m) => { m.contributions = [] })
    expect(validateManifest(manifest)).toBe(false)
    const error = validateManifest.errors?.find((e) => e.keyword === 'minItems')
    expect(error?.instancePath).toBe('/contributions')
  })

  it('Compaction 提案丢弃受保护义务（缺 pendingApprovalIds）被拒绝', () => {
    const proposal = variant(compactionProposalValid, (m) => {
      delete m.protectedObligations.pendingApprovalIds
    })
    expect(validateCompaction(proposal)).toBe(false)
    const error = validateCompaction.errors?.find((e) => e.keyword === 'required')
    expect(error?.params?.missingProperty).toBe('pendingApprovalIds')
  })
})

describe('A3 · TS 镜像样本与 JSON 权威样本逐字段等同', () => {
  it('PLUGIN_MANIFEST_VALID ≡ plugin-manifest.valid.json', () => {
    expect(PLUGIN_MANIFEST_VALID).toEqual(pluginManifestValid)
  })

  it('PERMISSION_APPROVAL_VALID ≡ permission-approval.valid.json', () => {
    expect(PERMISSION_APPROVAL_VALID).toEqual(permissionApprovalValid)
  })

  it('PERMISSION_APPROVAL_INVALID ≡ permission-approval.invalid.json（unknown 反例载荷）', () => {
    expect(PERMISSION_APPROVAL_INVALID).toEqual(permissionApprovalInvalid)
  })

  it('COMPACTION_PROPOSAL_VALID ≡ compaction-proposal.valid.json', () => {
    expect(COMPACTION_PROPOSAL_VALID).toEqual(compactionProposalValid)
  })

  it('RUN_SNAPSHOT_VALID ≡ run-snapshot.valid.json', () => {
    expect(RUN_SNAPSHOT_VALID).toEqual(runSnapshotValid)
  })
})

describe('A3 · plugin-sdk definePlugin 与权威样本一致', () => {
  it('从镜像样本输入构造的 Manifest 复现样本且通过 Schema', () => {
    const { schemaVersion: _schemaVersion, ...input } = PLUGIN_MANIFEST_VALID
    const manifest = definePlugin({ ...input, runtime: { node: input.runtime.node } })
    expect(manifest).toEqual(PLUGIN_MANIFEST_VALID)
    expect(validateManifest(manifest), JSON.stringify(validateManifest.errors)).toBe(true)
  })
})
