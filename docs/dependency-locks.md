# 外部依赖锁版与官方文档核对（A4 · Issue #56）

- 核对日期：2026-12-28（返修更新同日）
- 版本来源：npm registry（registry.npmjs.org）实时查询；`pnpm-lock.yaml` 精确锁定并经真实 `pnpm install` 验证。
- 锁版规则：全部精确版本（无 `^`/`~`；`.npmrc` 设 `save-exact=true`）。升级须经 changesets 流程并复跑 `tests/a3-forbidden-edges.test.mjs` 依赖门禁反例。
- Node 下限兼容（A2 返修，架构 §1 `>=22.0.0`）：`engine-strict=true` 下 pnpm 会校验**每个**安装包的 `engines.node`。工具链按「22.0.0 下限冻结安装可过」选定：`vitest` 5.x 链（vite 8/rolldown 要求 `>=22.12`）降为 4.1.12 + vite 6.4.6；`@changesets/cli` 3.2.0（要求 `^22.11||^24||>=26`，含 `@pnpm/deps.graph-sequencer@1100.0.1` 要求 `>=22.13`）降为无 engines 限制的 2.31.1；`dependency-cruiser` 18.9.1 的 `commander@15`（`>=22.12`）与 `watskeburt@6`（`>=22.13`）经 `pnpm-workspace.yaml` overrides 钉为 14.0.3（`>=20`）与 4.2.3（`^18||>=20`）。已在官方 Node v22.0.0 与 v24 两版实测冻结安装与四命令。

## 运行时依赖（Issue #56 A4 指定核对项）

| 依赖 | 锁定版本 | 所属包 | 许可证 | 官方文档出处 | 核对结论 |
| --- | --- | --- | --- | --- | --- |
| `ai` | `7.1.21` | `@agent-harness/adapter-ai-sdk`（唯一，§2.5） | Apache-2.0 | https://ai-sdk.dev/docs/introduction | v7 为当前文档线；`import { generateText } from "ai"`；engines `node>=22`；ESM。M0 仅锁版安装（公开面不含供应商类型，`scripts/check-public-types.mjs` 独立门禁），防腐层映射由 M1 落地 |
| `@standard-schema/spec` | `1.1.0` | `@agent-harness/contracts`（唯一，§1 允许的纯类型协议） | MIT | https://standardschema.dev | `type: module` 纯类型协议包；`StandardSchemaV1` 由 contracts 再导出（允许且仅允许出现在 contracts 公开面） |
| `memfs` | `4.80.1` | `@agent-harness/workspace-local`（唯一，§2.6） | Apache-2.0 | https://github.com/streamich/memfs | in-memory Node `fs` API 实现；main 为 CJS（经 ESM 互操作导入）；M0 以 `createMemFsVolume` 占位证明依赖解析（公开面 `memfs.Volume` 为基线已批准占位，仅限本包） |

## 工具链依赖（Issue #56 范围内核对项）

| 依赖 | 锁定版本 | 位置 | 许可证 | 官方文档出处 | 核对结论 |
| --- | --- | --- | --- | --- | --- |
| `pnpm` | `10.34.10` | `packageManager` 字段 | MIT | https://pnpm.io/ | 架构 §1 规定 pnpm `10.x`；直接调用 `pnpm` 会按字段自动切版（递归脚本勿经 corepack 直调）；overrides 写在 `pnpm-workspace.yaml`（package.json 的 `pnpm` 字段已弃用） |
| `typescript` | `6.0.3` | root devDep | Apache-2.0 | https://www.typescriptlang.org/ | 与 `@microsoft/api-extractor@7.61.2` 内部钉住的编译器版本一致；TS 7.x（原生编译器）暂不采用；engines 无 Node 上抬 |
| `vitest` | `4.1.12` | root devDep | MIT | https://vitest.dev/ | engines `node ^20 || ^22 || >=24`（22.0.0 可用；5.x 要求 `^22.12||^24||>=26` 故不取）；`workspace` 文件自 3.2 弃用，根 config 用 `test.projects`；传递依赖 `vite` 经 overrides 钉 `6.4.6`（engines `^18||^20||>=22`，8.x 要求 `>=22.12`） |
| `dependency-cruiser` | `18.9.1` | root devDep | MIT | https://github.com/sverweij/dependency-cruiser | engines `node ^22||^24||>=26`；bin 为 `bin/dependency-cruiser.mjs`；无配置须 `--no-config`；违规位于 `summary.violations`，json 输出模式进程退出码恒 0——门禁以默认 err 输出的真实退出码为准。传递依赖 `commander`/`watskeburt` 经 overrides 钉 14.0.3 / 4.2.3（官方 15.x/6.x 要求 `>=22.12`/`>=22.13`；17.x 虽链路兼容但无法解析无 tsconfig 的 TS fixture 且 `doNotFollow` 下漏检，故不降级） |
| `@microsoft/api-extractor` | `7.61.2` | root devDep | MIT | https://api-extractor.com/ | 入口必须是 `.d.ts`（`dist/index.d.ts`）；报告基线在 `packages/*/etc/*.api.md`；基线校验只保证「与基线一致」，供应商类型禁令由 `scripts/check-public-types.mjs` 独立执行 |
| `@changesets/cli` | `2.31.1` | root devDep | MIT | https://github.com/changesets/changesets | engines 无限制（3.2.0 要求 `^22.11||^24||>=26` 且引入要求 `>=22.13` 的 `@pnpm/deps.graph-sequencer`，Node 22.0.0 冻结安装 ERR_PNPM_UNSUPPORTED_ENGINE，故取 2.x 末版）；全部包 `private: true`，配置 `privatePackages.version: true` |

## 反向验证（A3 / 声明门禁关联）

- `pnpm lint:deps` 在合法树退出码 0（31 模块 / 33 依赖，零违规；13 条 error 规则含外部依赖、core FS 与循环补充规则）。
- 依赖门禁反例（`tests/a3-forbidden-edges.test.mjs`）先红后绿实证：无规则时违规漏过（退出码 0），配置后每条禁边（含 plugin-sdk/presets → 外部包、sdk → core fs、sdk 内双文件实环四个独验漏边）退出码非 0 且命中规则名；合法对照树（contracts 纯类型、plugin-sdk 测试文件导入 vitest、workspace-local 导入 node:fs）零违规。
- 声明门禁反例（`tests/public-declarations.test.mjs`）：公开 `ai.LanguageModel` / `@ai-sdk/*` 在「基线已更新接受」形态下仍退出 1；contracts 的 `StandardSchemaV1` 再导出与 workspace-local 的 `memfs.Volume` 占位合法退出 0。
- Node 版本矩阵：官方 Node v22.0.0 与本机 v24.18.1 下 `pnpm install --frozen-lockfile`、`typecheck`、`test`、`lint:deps` 全部退出 0（引擎检查开启）。
