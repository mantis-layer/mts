/**
 * A3 依赖门禁 —— `.scd/architecture.md` §2 强制单向依赖 DAG。
 *
 * 六条边界规则展开为 9 条 error 规则（反例套件 `tests/a3-forbidden-edges.test.mjs`
 * 逐条验证检出能力；先红后绿 ATDD，无规则时违规漏过为红）。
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
  ],
  options: {
    // 外部依赖只留依赖端点，不再下钻其内部依赖图。
    doNotFollow: { path: 'node_modules' },
    // 连类型级（import type）依赖也计入，防类型侧绕过边界。
    tsPreCompilationDeps: true,
  },
}
