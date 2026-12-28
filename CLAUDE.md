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

- 运行时与工具链：Node.js `>=22`（ESM-only）、TypeScript strict、`pnpm` workspace、`vitest`、`changesets`。
- 临时占位 scope：`@agent-harness/*`，全部 `private: true`，暂不发布 npm。
- 边界门禁：后续代码须保持 `.scd/architecture.md` §2 单向依赖（由 `dependency-cruiser` 与 `@microsoft/api-extractor` 强制校验）。
- 外部依赖（`ai`、`@standard-schema/spec`、`memfs`）只允许出现在对应隔离包中，不得穿透 `contracts` / `plugin-sdk` / `harness-core`。
