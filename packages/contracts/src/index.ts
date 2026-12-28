/** \@agent-harness/contracts — 跨边界最小公共类型与协议占位（M0 骨架）。
 *
 * architecture §2.1：本包不依赖任何内部包、Node IO、模型 SDK 或校验实现库；
 * 允许的唯一外部依赖是纯类型协议 `@standard-schema/spec`。
 */

import type { StandardSchemaV1 } from '@standard-schema/spec'

/** Standard Schema 协议类型再导出（工具与结构化输出契约的校验协议面）。 @public */
export type { StandardSchemaV1 }

/** 跨边界契约版本（与 contracts/*.schema.json 的 schemaVersion 演进对齐）。 @public */
export const CONTRACTS_SCHEMA_VERSION = '0.1.0' as const

/** 跨边界实体最小语义身份占位（M1 起细化为 Run/Step/Operation/Attempt/Artifact）。 @public */
export interface HarnessId {
  readonly kind: string
  readonly id: string
}
