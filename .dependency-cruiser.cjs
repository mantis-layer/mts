/**
 * A3 依赖门禁 —— `.scd/architecture.md` §2 强制单向依赖 DAG。
 *
 * 六条边界规则展开为 9 条 error 规则（反例套件 `tests/a3-forbidden-edges.test.mjs`
 * 逐条验证检出能力；先红后绿 ATDD，无规则时违规漏过为红）。
 *
 * 另有 8 条补充规则堵独验（PR #64 首验至五轮复验）观察到的漏边：
 * - a3-2b / a3-3b：plugin-sdk、presets 的生产面零外部 npm 依赖（§2.2/§2.3
 *   "仅依赖"约束原先只匹配 `packages/` 内部路径，外部包经 node_modules 漏过）。
 * - a3-2c / a3-3c：plugin-sdk、presets 的生产面禁 Node 内置模块（二轮复验：
 *   `node:path` 解析为 core 裸名后不经 node_modules，上述外部规则放行）。
 * - a3-7：core `fs` 只允许 workspace-local 依赖（§2.6 本地受管 FS 唯一归属；
 *   `node:fs` 被扫描器解析为 core `fs`，须按 dependencyTypes+裸名双匹配）。
 * - a3-8：全树零循环（§2 DAG 单向；同包内双文件互引也会被 `circular` 捕获）。
 * - a3-9：外部插件来源只依赖 plugin-sdk 的内部包侧（四轮复验：外部 Loop 夹具
 *   导入 core/contracts 均退出 0——七包之外的目录没有对应方向规则）。
 * - a3-10：外部插件来源零第三方 npm 生产依赖（五轮复验：外部 Loop/Compaction
 *   夹具把 dependency-cruiser 写入生产 dependencies 并导入，解析为真实
 *   node_modules 路径却退出 0——a3-9 只覆盖内部包方向）。
 *
 * 校准说明（dependency-cruiser 18.9.1 实测）：规则的 to.path 匹配依赖的 resolved
 * 路径 —— 工作区依赖解析为 `packages/<pkg>/...`；外部 npm 依赖为
 * `node_modules/.pnpm/<pkg>@<ver>/...`；未解析依赖为裸名。因此外部包模式统一写成
 * `(^|node_modules/)<name>(/|$)`，同时命中裸名与 realpath。
 */

/** 外部模型 SDK（仅 adapter-ai-sdk 可依赖，§2.5）。 */
const MODEL_SDK = '(^|node_modules/)(ai|@ai-sdk/[^/]+)(/|$)'
/** 校验实现库（contracts 禁入，§2.1；@standard-schema/spec 为纯类型协议，不在列）。 */
const VALIDATION_IMPL =
  '(^|node_modules/)(zod|ajv|valibot|arktype|yup|superstruct|io-ts|effect)(/|$)'
/** 内存 FS（仅 workspace-local 可依赖，§2.6）。 */
const MEMFS = '(^|node_modules/)(memfs)(/|$)'
/** 生产面文件（排除测试文件）：包边界约束管生产品的依赖面，测试工具链（vitest）不算运行时依赖。 */
const PRODUCTION_SRC = '(?!.*\\.test\\.[cm]?[jt]sx?$)'

module.exports = {
  forbidden: [
    {
      name: 'a3-1a-contracts-internal',
      severity: 'error',
      comment: '§2.1 contracts 不依赖任何内部包（含自身包内文件间的合法自引用豁免）',
      from: { path: '^packages/contracts(/|$)' },
      to: { path: '^packages/', pathNot: '^packages/contracts(/|$)' },
    },
    {
      name: 'a3-1b-contracts-node-io',
      severity: 'error',
      comment: '§2.1 contracts 不依赖 Node 内置 IO（fs/path 等 core 模块）',
      from: { path: '^packages/contracts(/|$)' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'a3-1c-contracts-model-sdk',
      severity: 'error',
      comment: '§2.1 contracts 不依赖模型 SDK（ai / @ai-sdk/*）',
      from: { path: '^packages/contracts(/|$)' },
      to: { path: MODEL_SDK },
    },
    {
      name: 'a3-1d-contracts-validation-impl',
      severity: 'error',
      comment: '§2.1 contracts 不依赖校验实现库（zod/ajv/valibot/arktype/yup/superstruct/io-ts/effect）',
      from: { path: '^packages/contracts(/|$)' },
      to: { path: VALIDATION_IMPL },
    },
    {
      name: 'a3-2-plugin-sdk-only-contracts',
      severity: 'error',
      comment: '§2.2 plugin-sdk 仅依赖 contracts（外部 Loop/Compaction 插件只依赖 plugin-sdk）',
      from: { path: '^packages/plugin-sdk(/|$)' },
      to: {
        path: '^packages/(?!contracts(/|$))',
        pathNot: '^packages/plugin-sdk(/|$)',
      },
    },
    {
      name: 'a3-2b-plugin-sdk-no-external',
      severity: 'error',
      comment:
        '§2.2 plugin-sdk 生产面零外部 npm 依赖（to.path 原只匹配 packages/ 内部路径，' +
        '外部包（如 dependency-cruiser）经 node_modules 漏过；测试文件的 vitest 工具链豁免）',
      from: { path: '^packages/plugin-sdk/' + PRODUCTION_SRC },
      to: { path: 'node_modules/' },
    },
    {
      name: 'a3-2c-plugin-sdk-no-core',
      severity: 'error',
      comment:
        '§2.2 plugin-sdk 仅依赖 contracts —— 生产面禁 Node 内置模块' +
        '（node:path 等被扫描器解析为 core 裸名，不在 node_modules 路径下）',
      from: { path: '^packages/plugin-sdk/' + PRODUCTION_SRC },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'a3-3-presets-only-plugin-sdk',
      severity: 'error',
      comment: '§2.3 presets 仅依赖 plugin-sdk，零 harness-core 私有依赖',
      from: { path: '^packages/presets(/|$)' },
      to: {
        path: '^packages/(?!plugin-sdk(/|$))',
        pathNot: '^packages/presets(/|$)',
      },
    },
    {
      name: 'a3-3b-presets-no-external',
      severity: 'error',
      comment:
        '§2.3 presets 生产面零外部 npm 依赖（与 a3-2b 同因：外部包经 node_modules 漏过）',
      from: { path: '^packages/presets/' + PRODUCTION_SRC },
      to: { path: 'node_modules/' },
    },
    {
      name: 'a3-3c-presets-no-core',
      severity: 'error',
      comment: '§2.3 presets 仅依赖 plugin-sdk —— 生产面禁 Node 内置模块（与 a3-2c 同因）',
      from: { path: '^packages/presets/' + PRODUCTION_SRC },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'a3-4-core-no-adapter-ws-presets',
      severity: 'error',
      comment: '§2.4 harness-core 不依赖 adapter-ai-sdk / workspace-local / presets',
      from: { path: '^packages/harness-core(/|$)' },
      to: { path: '^packages/(adapter-ai-sdk|workspace-local|presets)(/|$)' },
    },
    {
      name: 'a3-5-only-adapter-imports-ai',
      severity: 'error',
      comment: '§2.5 adapter-ai-sdk 是唯一允许导入 ai / @ai-sdk/* 的包',
      from: { path: '^(?!packages/adapter-ai-sdk(/|$))' },
      to: { path: MODEL_SDK },
    },
    {
      name: 'a3-6-only-ws-imports-memfs',
      severity: 'error',
      comment: '§2.6 workspace-local 是唯一允许依赖 memfs 的包',
      from: { path: '^(?!packages/workspace-local(/|$))' },
      to: { path: MEMFS },
    },
    {
      name: 'a3-7-only-ws-core-fs',
      severity: 'error',
      comment:
        '§2.6 core fs（含 node:fs / fs/promises）仅 workspace-local 可依赖 —— ' +
        '工作区外 FS 边（扫描器把 node:fs 解析为 core 裸名 fs）',
      from: { path: '^(?!packages/workspace-local(/|$))' },
      to: { dependencyTypes: ['core'], path: '^(node:)?fs(/|$)' },
    },
    {
      name: 'a3-8-no-circular',
      severity: 'error',
      comment:
        '§2 单向依赖 DAG 零循环 —— 含同包内文件级实环（双文件互引的两条边均为 circular）',
      from: {},
      to: { circular: true },
    },
    {
      name: 'a3-9-external-plugin-only-plugin-sdk',
      severity: 'error',
      comment:
        '§2.2 外部 Loop/Compaction 插件只依赖 plugin-sdk —— 扫描范围内七个工作区包' +
        '之外的来源（如示例/外部插件目录）不得导入其余内部包（core/contracts 等）',
      from: {
        path: '^packages/(?!(contracts|plugin-sdk|harness-core|presets|workspace-local|adapter-ai-sdk|sdk)(/|$))',
      },
      to: {
        path: '^packages/(contracts|harness-core|presets|workspace-local|adapter-ai-sdk|sdk)(/|$)',
      },
    },
    {
      name: 'a3-10-external-plugin-no-external-npm',
      severity: 'error',
      comment:
        '§2.2 外部 Loop/Compaction 插件只依赖 plugin-sdk —— 第三方 npm 生产依赖同样' +
        '禁止（与 presets「完全平权」：presets 的外部 npm 依赖由 a3-3b 拒绝）。' +
        '不限定具体包名；测试文件的工具链导入（vitest）与指向 plugin-sdk/相对模块的边不受影响',
      from: {
        path:
          '^packages/(?!(contracts|plugin-sdk|harness-core|presets|workspace-local|adapter-ai-sdk|sdk)(/|$))' +
          PRODUCTION_SRC,
      },
      to: { path: 'node_modules/' },
    },
  ],
  options: {
    // 外部依赖只留依赖端点，不再下钻其内部依赖图。
    doNotFollow: { path: 'node_modules' },
    // 连类型级（import type）依赖也计入，防类型侧绕过边界。
    tsPreCompilationDeps: true,
  },
}
