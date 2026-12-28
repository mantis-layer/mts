/** \@agent-harness/harness-core — 微内核与受管 Host 占位（M0 骨架）。
 *
 * architecture §2.4：本包不依赖 adapter-ai-sdk、workspace-local、presets、`ai` 或 `memfs`，
 * 保障无模型 Workflow 零模型依赖启动。
 */

import { CONTRACTS_SCHEMA_VERSION } from '@agent-harness/contracts'
import { PLUGIN_SDK_CONTRACT_VERSION } from '@agent-harness/plugin-sdk'

/** contracts 契约版本透传。 @public */
export { CONTRACTS_SCHEMA_VERSION }

/** plugin-sdk 贡献协议版本透传。 @public */
export { PLUGIN_SDK_CONTRACT_VERSION }

/** 核心契约一致性占位（M1 落地 Run/Permission/Tool/Context-Compaction Host）。 @public */
export const HARNESS_CORE_SCHEMA_VERSION = CONTRACTS_SCHEMA_VERSION
