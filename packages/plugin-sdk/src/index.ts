/** \@agent-harness/plugin-sdk — 插件贡献协议占位（M0 骨架）。
 *
 * architecture §2.2：本包仅依赖 `contracts`；外部 Loop/Compaction 插件只依赖本包。
 */

import { CONTRACTS_SCHEMA_VERSION } from '@agent-harness/contracts'

/** contracts 契约版本透传（外部插件经本包获取契约面）。 @public */
export { CONTRACTS_SCHEMA_VERSION }

/** 插件声明辅助占位（M1 落地 definePlugin/defineLoop/defineCompaction/defineTool）。 @public */
export const PLUGIN_SDK_CONTRACT_VERSION = CONTRACTS_SCHEMA_VERSION
