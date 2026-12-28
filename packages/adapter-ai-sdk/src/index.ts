/** \@agent-harness/adapter-ai-sdk — Vercel AI SDK 单步适配器（ACL）占位（M0 骨架）。
 *
 * architecture §2.5：本包是唯一允许导入 `ai` 的包。M0 仅在 package.json 锁版安装；
 * 公开 API 的防腐层映射由 M1 落地——届时公开返回值必须映射为 `contracts` 逻辑类型，
 * `.d.ts` 不得泄露 `ai` / `@ai-sdk/*` 供应商类型（api-extractor 监测）。
 */

/** 适配器契约一致性占位（M0 公开面不含任何 `ai`/`@ai-sdk/*` 供应商类型）。 @public */
export const ADAPTER_AI_SDK_SCHEMA_VERSION = '0.1.0' as const
