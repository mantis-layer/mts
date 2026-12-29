/** \@agent-harness/presets — 官方轻量预设占位（M0 骨架）。
 *
 * architecture §2.3：本包仅依赖 `plugin-sdk`，与外部插件完全平权，零 harness-core 私有依赖。
 */

import { PLUGIN_SDK_CONTRACT_VERSION } from '@agent-harness/plugin-sdk'

/** plugin-sdk 贡献协议版本透传。 @public */
export { PLUGIN_SDK_CONTRACT_VERSION }

/** 预设占位（M1 落地 workflow / react 及最小确定性压缩策略）。 @public */
export const PRESETS_SCHEMA_VERSION = PLUGIN_SDK_CONTRACT_VERSION
