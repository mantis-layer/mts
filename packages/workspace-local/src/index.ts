/** \@agent-harness/workspace-local — 可选工作区 Provider 占位（M0 骨架）。
 *
 * architecture §2.6：本包是唯一允许依赖 `memfs` 与本地受控 FS 的包。
 * `createMemFsVolume` 为依赖解析证明占位；M1 落地 MemFsWorkspace 与
 * LocalFsWorkspace（realpath 根 confinement、基线修订哈希、条件写入冲突检测）。
 */

import { Volume } from 'memfs'

import { CONTRACTS_SCHEMA_VERSION } from '@agent-harness/contracts'

/** contracts 契约版本透传。 @public */
export { CONTRACTS_SCHEMA_VERSION }

/** 工作区契约一致性占位。 @public */
export const WORKSPACE_LOCAL_SCHEMA_VERSION = CONTRACTS_SCHEMA_VERSION

/** memfs 内存卷构造占位（依赖解析证明；M1 落地 MemFsWorkspace）。 @public */
export const createMemFsVolume = (): Volume => new Volume()
