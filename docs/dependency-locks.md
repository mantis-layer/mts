# 外部依赖锁版与官方文档核对（A4 · Issue #56）

- 核对日期：2026-12-28
- 版本来源：npm registry（registry.npmjs.org）实时查询；`pnpm-lock.yaml` 精确锁定并经真实 `pnpm install` 验证。
- 锁版规则：全部精确版本（无 `^`/`~`；`.npmrc` 设 `save-exact=true`）。升级须经 changesets 流程并复跑 `tests/a3-forbidden-edges.test.mjs` 依赖门禁反例。

## 运行时依赖（Issue #56 A4 指定核对项）

| 依赖 | 锁定版本 | 所属包 | 许可证 | 官方文档出处 | 核对结论 |
| --- | --- | --- | --- | --- | --- |
| `ai` | `7.1.21` | `@agent-harness/adapter-ai-sdk`（唯一，§2.5） | Apache-2.0 | https://ai-sdk.dev/docs/introduction | v7 为当前文档线；`import { generateText } from "ai"`；engines `node>=22`；ESM。M0 仅锁版安装（公开面不含供应商类型），防腐层映射由 M1 落地 |
| `@standard-schema/spec` | `1.1.0` | `@agent-harness/contracts`（唯一，§2.1 允许的纯类型协议） | MIT | https://standardschema.dev | `type: module` 纯类型协议包；`StandardSchemaV1` 由 contracts 再导出 |
| `memfs` | `4.80.1` | `@agent-harness/workspace-local`（唯一，§2.6） | Apache-2.0 | https://github.com/streamich/memfs | in-memory Node `fs` API 实现；main 为 CJS（经 ESM 互操作导入）；M0 以 `createMemFsVolume` 占位证明依赖解析 |

## 工具链依赖（Issue #56 范围内核对项）

| 依赖 | 锁定版本 | 位置 | 许可证 | 官方文档出处 | 核对结论 |
| --- | --- | --- | --- | --- | --- |
| `pnpm` | `10.34.10` | `packageManager` 字段 | MIT | https://pnpm.io/ | 架构 §1 规定 pnpm `10.x`；直接调用 `pnpm` 会按字段自动切版（递归脚本勿经 corepack 直调） |
| `typescript` | `6.0.3` | root devDep | Apache-2.0 | https://www.typescriptlang.org/ | 与 `@microsoft/api-extractor@7.61.2` 内部钉住的编译器版本一致；TS 7.x（原生编译器）暂不采用 |
| `vitest` | `5.1.2` | root devDep | MIT | https://vitest.dev/ | engines `node ^22.12 \|\| ^24 \|\| >=26`；`workspace` 文件自 3.2 弃用，根 config 用 `test.projects` |
| `dependency-cruiser` | `18.9.1` | root devDep | MIT | https://github.com/sverweij/dependency-cruiser | engines `node ^22\|\|^24\|\|>=26`；bin 为 `bin/dependency-cruiser.mjs`；无配置须 `--no-config`；违规位于 `summary.violations`，json 输出模式进程退出码恒 0——门禁以默认 err 输出的真实退出码为准 |
| `@microsoft/api-extractor` | `7.61.2` | root devDep | MIT | https://api-extractor.com/ | 入口必须是 `.d.ts`（`dist/index.d.ts`）；报告基线在 `packages/*/etc/*.api.md` |
| `@changesets/cli` | `3.2.0` | root devDep | MIT | https://github.com/changesets/changesets | 全部包 `private: true`，配置 `privatePackages.version: true` |

## 反向验证（A3 关联）

- `pnpm lint:deps` 在合法树退出码 0（31 模块 / 33 依赖，零违规）。
- 六禁边反例（`tests/a3-forbidden-edges.test.mjs`）先红后绿实证：无规则时违规漏过（退出码 0），配置后每条禁边退出码非 0 且命中规则名。
