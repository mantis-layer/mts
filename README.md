# Agent Harness（M0–M2）

无 UI、可嵌入现有应用的 TypeScript Agent Harness（Node.js `>=22`、ESM-only、TypeScript strict、`pnpm` workspace）。

> 原 Go 版 Mantis Forge v3 已归档至 tag 与分支 `archive/go-mts-v3`（`66fbb1db2e9be9b1e4265dd8cfbd988c4788a21b`）。主分支已清空旧 Go 代码，从零按新设计重建。

## 权威文档入口

- 产品契约（MVP v1 · M0–M2）：[`.scd/product/prd.md`](.scd/product/prd.md)
- 领域模型与 S0 不变量：[`.scd/domain.md`](.scd/domain.md)
- 顶层架构基线：[`.scd/architecture.md`](.scd/architecture.md)
- 规范机器可读契约（JSON Schema Draft 2020-12）：[`contracts/`](contracts/)
- 交付拓扑与进度：GitHub Initiative `#55`（https://github.com/mantis-layer/mts/issues/55）

## 当前状态

已完成 M0–M2 产品契约、顶层架构、规范契约与 GitHub DAG 建图（`#55`–`#63`）。`#56`（`m0-repo-bootstrap`）已落地 pnpm workspace 7 包骨架与依赖门禁：`dependency-cruiser` 强制 `.scd/architecture.md` §2 六条禁边（`tests/a3-forbidden-edges.test.mjs` 反例实证），`@microsoft/api-extractor` 维护各包公开 API 基线（`packages/*/etc/*.api.md`）。

## License

[MIT](LICENSE)
