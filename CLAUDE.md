# Agent Harness 项目指引

本项目已于 `archive/go-mts-v3`（`66fbb1db2e9be9b1e4265dd8cfbd988c4788a21b`）归档原 Go 版 Mantis Forge v3，主分支现为全新的 **TypeScript 无 UI 嵌入式 Agent Harness（M0–M2）**。

> 原 `mts-gitbook-docs` VitePress 文档站自动同步规则已随 Go 版归档停用。

## 权威来源

- 产品基线：`.scd/product/prd.md`（v1，`approved`）
- 领域模型与 S0 不变量：`.scd/domain.md`（v1，`ready`）
- 顶层架构与单向依赖规则：`.scd/architecture.md`（v1，`ready`）
- 跨边界机器可读契约：`contracts/*.schema.json` 与 `contracts/examples/`
- GitHub 跟踪器：Initiative `#55`（Delivery Issues `#56`–`#63`）

## 工程约束

- 运行时与工具链：Node.js `>=22.0.0`（架构 §1 下限；`.npmrc` `engine-strict=true` 全量校验引擎，工具链与传递依赖版本选定须让 22.0.0 下限的冻结安装可过，已在 22.0.0 与 24 实测）、ESM-only、TypeScript strict、`pnpm` workspace、`vitest`、`changesets`。
- 临时占位 scope：`@agent-harness/*`，全部 `private: true`，暂不发布 npm。
- 边界门禁：后续代码须保持 `.scd/architecture.md` §2 单向依赖（由 `dependency-cruiser` 与 `@microsoft/api-extractor` 强制校验）。
- 外部依赖边界（架构 §1/§2）：`ai` / `@ai-sdk/*` 仅 `adapter-ai-sdk` 可依赖，且公开 `.d.ts` 不泄露供应商类型；`memfs` 仅 `workspace-local`；`@standard-schema/spec` 是架构 §1 批准的纯类型协议，仅由 `contracts` 依赖并再导出 `StandardSchemaV1`（允许出现在 `contracts` 公开面，锁版记录与 `packages/contracts/dist/index.d.ts` 均以此为准），不得穿透其他包。

## 常用命令

- 安装：`pnpm install`（Node.js `>=22.0.0` 且引擎检查开启（`engine-strict=true`）；`packageManager` 钉住 pnpm `10.34.10`，直接调用 `pnpm` 自动切版。若升级工具链，须复跑 Node 22.0.0 冻结安装自测，防止传递依赖抬高 engines 下限）。
- 类型检查：`pnpm typecheck`（strict，同时发射声明到 `dist/` 供 api-extractor 消费）。
- 测试：`pnpm test`（vitest `projects`：各包占位测试 + `tests/a3-forbidden-edges.test.mjs` 依赖门禁反例 + `tests/public-declarations.test.mjs` 声明门禁反例）。
- 依赖门禁：`pnpm lint:deps`（`.dependency-cruiser.cjs`，§2 六禁边 + 外部依赖/core FS/循环补充规则共 13 条 error 规则；改动依赖或包结构后必须复跑反例套件）。
- API 基线与声明门禁：`pnpm api-extract`（报告在 `packages/*/etc/*.api.md`；公开面变更须同步更新基线；末尾的 `scripts/check-public-types.mjs` 独立于基线拒绝公开面泄露 `ai`/`@ai-sdk/*` 供应商类型——更新基线不能绕过，可单独跑 `pnpm lint:api`）。
- 变更集：`pnpm changeset`（全部包 `private: true`）。
- 外部依赖精确锁定版本与官方文档核对记录：[`docs/dependency-locks.md`](docs/dependency-locks.md)。
