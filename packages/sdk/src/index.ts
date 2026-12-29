/** \@agent-harness/sdk — 面向应用的组合入口占位（M0 骨架）。
 *
 * architecture §2 DAG：常规依赖 harness-core + presets；
 * 对 workspace-local / adapter-ai-sdk 的可选组合于 M1 经显式装配接入（虚线边）。
 * 本包只做组装委托，禁止出现绕过 harness-core 的第二套执行路径。
 */

import { HARNESS_CORE_SCHEMA_VERSION } from '@agent-harness/harness-core'
import { PRESETS_SCHEMA_VERSION } from '@agent-harness/presets'

/** harness-core 版本透传。 @public */
export { HARNESS_CORE_SCHEMA_VERSION }

/** presets 版本透传。 @public */
export { PRESETS_SCHEMA_VERSION }

/** 装配占位（M1 落地 createHarness / runOnce / createSession）。 @public */
export interface HarnessPlaceholder {
  readonly core: string
  readonly presets: string
}

/** 组装委托占位（只读版本快照，无第二执行路径）。 @public */
export const harnessVersions = (): HarnessPlaceholder => ({
  core: HARNESS_CORE_SCHEMA_VERSION,
  presets: PRESETS_SCHEMA_VERSION,
})
