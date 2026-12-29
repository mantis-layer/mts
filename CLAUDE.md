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

- 安装：`pnpm install`（Node.js `>=22.0.0` 且引擎检查开启（`engine-strict=true`）；`packageManager` 钉住 pnpm `10.34.10`，直接调用 `pnpm` 自动切版。若升级工具链，须复跑 Node 22.0.0 冻结安装与 test/changeset 自测，防止传递依赖抬高 engines 下限或引入 ESM-only 传递依赖——22.0.0 无 `require(esm)`，此类依赖会以 `ERR_REQUIRE_ESM` 挡住 CLI 启动，当前经 `pnpm-workspace.yaml` overrides 钉 `human-id 2.0.1`（CJS）规避）。
- 类型检查：`pnpm typecheck`（strict，同时发射声明到 `dist/` 供 api-extractor 消费）。
- 测试：`pnpm test`（vitest `projects`：`packages` 项目（各包占位测试）+ `gate` 项目（`tests/` 下 A3 依赖门禁反例、声明门禁单测与端到端、A2 池回归防护）。**根与每个项目都显式 `pool: 'threads'`**——glob 项目不继承根级 pool，而 forks 池在 Node 22.0.0（Windows）触发 `ChildProcess.kill EPERM` 使默认 `pnpm test` 崩溃；`tests/a2-test-entry.test.mjs` 断言测试运行于 worker 线程防回退。已在 22.0.0 与 24 实测原样退出 0）。
- 依赖门禁：`pnpm lint:deps`（`.dependency-cruiser.cjs`，§2 六禁边 + 外部 npm 依赖/内置模块/core FS/循环补充规则共 15 条 error 规则——plugin-sdk 与 presets 的生产面连 `node:path` 等内置模块也禁（§2.2/§2.3 仅依赖约束）；改动依赖或包结构后必须复跑反例套件）。
- API 基线与声明门禁：`pnpm api-extract`（报告在 `packages/*/etc/*.api.md`；公开面变更须同步更新基线。各包 api-extractor.json 把 `ae-forgotten-export` 与 `ae-incompatible-release-tags` 升为 error 且不写进报告（默认 `addToApiReportFile: true` 会绕过 logLevel）——公开面引用未导出的内部类型或 `@public` 符号签名引用 `@internal` 对象直接失败；末尾的 `scripts/check-public-types.mjs` 再独立拒绝：公开面泄露 `ai` 及其子路径（如 `ai/test`）、`@ai-sdk/*` 供应商类型，报告残留的 `ae-forgotten-export`/`ae-incompatible-release-tags` 警告、`@internal` 声明标记，以及「隐藏对象泄漏落盘」（报告类型位置引用了报告内未声明/未导入的内部类型名——extractor `--local` 退出 1 时仍会把实际签名写入基线，门禁不依赖 extractor 退出码）——更新基线不能绕过，可单独跑 `pnpm lint:api`）。
- 变更集：`pnpm changeset`（全部包 `private: true`；`--help`/`--version` 已在 22.0.0 与 24 实测可用）。
- 外部依赖精确锁定版本与官方文档核对记录：[`docs/dependency-locks.md`](docs/dependency-locks.md)。
