# 外部依赖锁版与官方文档核对（A4 · Issue #56；#57 增补 ajv）

- 核对日期：2026-12-28（返修更新同日）；2026-12-29（Issue #57 增补 `ajv`）
- 版本来源：npm registry（registry.npmjs.org）实时查询；`pnpm-lock.yaml` 精确锁定并经真实 `pnpm install` 验证。
- 锁版规则：全部精确版本（无 `^`/`~`；`.npmrc` 设 `save-exact=true`）。升级须经 changesets 流程并复跑 `tests/a3-forbidden-edges.test.mjs` 依赖门禁反例。
- Node 下限兼容（A2 返修一/二轮，架构 §1 `>=22.0.0`）：`engine-strict=true` 下 pnpm 会校验**每个**安装包的 `engines.node`；另须注意 22.0.0 无 `require(esm)`。工具链按「22.0.0 下限冻结安装与 CLI 可用」选定：`vitest` 5.x 链（vite 8/rolldown 要求 `>=22.12`）降为 4.1.12 + vite 6.4.6，且**根与每个 vitest 项目显式 `pool: 'threads'`**（glob 项目不继承根级 pool；forks 池在 22.0.0 触发 `ChildProcess.kill EPERM` 使默认 `pnpm test` 崩溃，`tests/a2-test-entry.test.mjs` 回归防护）；`@changesets/cli` 3.2.0（要求 `^22.11||^24||>=26`，含 `@pnpm/deps.graph-sequencer@1100.0.1` 要求 `>=22.13`）降为无 engines 限制的 2.31.1，其传递依赖 `human-id` 经 overrides 钉 2.0.1（CJS；4.x 为 ESM-only，`@changesets/write` 0.4.0 以 CJS require 加载会在 22.0.0 抛 `ERR_REQUIRE_ESM`）；`dependency-cruiser` 18.9.1 的 `commander@15`（`>=22.12`）与 `watskeburt@6`（`>=22.13`）经 `pnpm-workspace.yaml` overrides 钉为 14.0.3（`>=20`）与 4.2.3（`^18||>=20`）。已在官方 Node v22.0.0 与 v24 两版实测冻结安装、test、changeset 与四命令。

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
| `@changesets/cli` | `2.31.1` | root devDep | MIT | https://github.com/changesets/changesets | engines 无限制（3.2.0 要求 `^22.11||^24||>=26` 且引入要求 `>=22.13` 的 `@pnpm/deps.graph-sequencer`，Node 22.0.0 冻结安装 ERR_PNPM_UNSUPPORTED_ENGINE，故取 2.x 末版）；传递依赖 `human-id` 钉 2.0.1（CJS，4.x ESM-only 会在 22.0.0 抛 ERR_REQUIRE_ESM 使 `changeset` CLI 无法启动）；`--help`/`--version` 已在 22.0.0 与 24 实测退出 0；全部包 `private: true`，配置 `privatePackages.version: true` |
| `ajv` | `8.21.0` | root devDep（仅 gate 测试面，Issue #57 A3） | MIT | https://ajv.js.org/ | JSON Schema draft 2020-12 校验（`ajv/dist/2020.js` 入口，CJS 经 ESM 互操作）；无 exports 限制映射，深路径可入；`engines` 字段为空（无 Node 下限上抬），传递依赖 `fast-uri@3.0.6` / `fast-deep-equal@3.1.5` / `require-from-string@2.0.2`（`>=0.10.0`）/ `json-schema-traverse@1.0.0` 均无 CJS/ESM 兼容风险；核心不含 format 校验器，Schema 中 `format: "date-time"` 按规范作注解（反例不依赖）；**禁止进入任何 `packages/*` 生产面**——`.dependency-cruiser.cjs` `a3-1d` 将 ajv 列入 contracts 禁入的校验实现库，仅根 `tests/*.test.mjs` 使用 |

## 反向验证（A3 / 声明门禁关联）

- `pnpm lint:deps` 在合法树退出码 0（45 模块 / 56 依赖，零违规；17 条 error 规则含外部依赖、内置模块、core FS、循环与外部插件边界补充规则）。
- 依赖门禁反例（`tests/a3-forbidden-edges.test.mjs`）先红后绿实证：无规则时违规漏过（退出码 0），配置后每条禁边（含首验四漏边 plugin-sdk/presets → 外部包、sdk → core fs、sdk 内双文件实环；二轮两漏边 plugin-sdk/presets 生产面 → `node:path`；四轮两漏边外部插件 → 内部包；五轮两漏边外部 Loop/Compaction 插件 → 第三方 npm 生产依赖（dependency-cruiser 实例，规则不限具体包名））退出码非 0 且命中规则名；合法对照树（contracts 纯类型、plugin-sdk 测试文件导入 vitest、workspace-local 导入 node:fs、harness-core 导入 node:path（其无 core 禁边）、外部插件的相对内部导入、外部 → plugin-sdk）零违规。
- 声明门禁反例（`tests/public-declarations.test.mjs` 单测 + `tests/public-declarations-e2e.test.mjs` 端到端）：预造与真实 TS 入口两条路径下，公开 `ai.LanguageModel`、`ai/test` 子路径（`Experimental_MockSpeechTranslationModelV4`）、`@ai-sdk/*`、越界 `memfs`/`@standard-schema/spec` 在「基线已更新接受」形态下均退出 1；内部类型穿透在仓库式 extractor 配置下基线更新本身退出非 0（`ae-forgotten-export` 与 `ae-incompatible-release-tags` 升 error 且 `addToApiReportFile: false`——默认 true 会把警告埋进报告绕过 logLevel），容忍式配置下由 `check-public-types.mjs` 扫报告警告兜底退出 1；三轮补充：显式再导出的 `@internal` 对象被 `@public` 别名引用时，落盘报告按 `@internal` 标记与 `ae-incompatible-release-tags` 拒绝，隐藏（未导出）内部类型在 `--local` 退出 1 仍落盘的基线按悬空类型引用拒绝（不依赖 extractor 退出码）；四轮重构：`check-public-types.mjs` 的声明/悬空/说明符识别改用仓库 TypeScript 6.0.3 AST 解析（原文本正则在识别导出声明名后提前结束该行，漏掉类型别名右侧与函数返回位置的类型引用，又把属性类型位置的字符串字面量误当悬空名）——悬空检测现覆盖属性、别名右侧、函数返回等全部类型位置，字符串字面量类型（`kind: "acceptance-control"` 形）不再误报；contracts 的 `StandardSchemaV1` 再导出（含 `HarnessId` 与公开别名 `HarnessAlias`）与 workspace-local 的 `memfs.Volume` 占位合法退出 0。
- 包入口（A2 四轮返修）：七包 `exports.default`/`main` 指向 `./dist/index.js`（`pnpm typecheck` 发射），Node 22.0.0（无原生 TS 加载）与 24 的裸包名导入均实测退出 0。**勘误（#57 实证，2026-12-29）**：vitest `test.projects` 内联项目**不继承**根级 `resolve.alias`——`packages` 项目内裸包名导入（如 plugin-sdk 源码导入 `@agent-harness/contracts`）实际经 node_modules 包入口解析到 `dist/`，删除 contracts `dist/` 后相关测试即报 "Failed to resolve entry"（探查证据见 Issue #57 交付说明）；因此跑 `pnpm test` 前需先 `pnpm typecheck` 产出 dist。根 `tests/` 下 gate 测试按相对路径直导各包 `src/`，不受影响。
- Node 版本矩阵：官方 Node v22.0.0 与本机 v24.18.1 下 `pnpm install --frozen-lockfile`、`typecheck`、`test`（原样入口，threads 池）、`lint:deps`、`api-extract`、`lint:api`、`changeset --help/--version` 全部退出 0（引擎检查开启）。
