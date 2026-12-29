// A3 依赖门禁反例套件（P0 · 先红后绿 ATDD）。
//
// 目标：证明 `.dependency-cruiser.cjs` 真实检出 `.scd/architecture.md` §2 六条
// 强制边界的每条禁边（a3-1a…a3-6），外加独验观察到的八个漏边（首验四条：
// a3-2b/a3-3b 外部 npm 依赖、a3-7 工作区外 core fs、a3-8 包内/跨包循环；
// 二轮两条：a3-2c/a3-3c plugin-sdk 与 presets 生产面导入 node:path 被
// 解析为 core 裸名后放行；四轮两条：a3-9 外部插件导入内部包；五轮两条：
// a3-10 外部 Loop/Compaction 插件的第三方 npm 生产依赖），而不是
// "规则写了但检不出"的纸面门禁。
//
// 红：无规则文件时（或规则漏检时）本套件在目标断言上精准失败 —— depcruise
//     正常运行（非环境错误）却报出 0 违规、退出码 0，违规漏过。
// 绿：每条禁边 fixture 退出码非 0，且违规命中对应规则名；合法对照树零违规。
//
// fixture 在系统临时目录中构建（运行时可用 MTS56_TEMP_ROOT 覆盖），模拟仓库
// `packages/*` 布局与相对导入；`ai` / `memfs` 经 junction 指回仓库内的真实安装，
// 使外部依赖解析与真实树一致。

import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const depcruiseJs = join(
  repoRoot,
  'node_modules',
  'dependency-cruiser',
  'bin',
  'dependency-cruiser.mjs',
)
const rulesConfig = join(repoRoot, '.dependency-cruiser.cjs')

const baseTemp = process.env.MTS56_TEMP_ROOT ?? tmpdir()
const fixtureRoot = mkdtempSync(join(baseTemp, 'a3-gate-'))

const symlinkType = process.platform === 'win32' ? 'junction' : 'dir'

function writeTree(rootDir, files) {
  for (const [relPath, content] of Object.entries(files)) {
    const abs = join(rootDir, relPath)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content)
  }
}

function linkExternal(rootDir, linkPath, repoTarget) {
  const abs = join(rootDir, linkPath)
  mkdirSync(dirname(abs), { recursive: true })
  symlinkSync(join(repoRoot, repoTarget), abs, symlinkType)
}

/** 夹具内链接：目标相对夹具根（模拟 pnpm workspace 的 node_modules 符号链接，
 * 使裸包名导入解析为夹具内的 `packages/<pkg>/...` 真实路径）。 */
function linkLocal(rootDir, linkPath, fixtureTarget) {
  const abs = join(rootDir, linkPath)
  mkdirSync(dirname(abs), { recursive: true })
  symlinkSync(join(rootDir, fixtureTarget), abs, symlinkType)
}

/** 构建一个只含合法边（contracts ← plugin-sdk ← harness-core/presets 链头）的对照树。 */
function buildCleanFixture(rootDir) {
  writeTree(rootDir, {
    'packages/contracts/src/index.ts':
      "export const CONTRACTS_SCHEMA_VERSION = '0.1.0'\n",
    'packages/plugin-sdk/src/index.ts':
      "import { CONTRACTS_SCHEMA_VERSION } from '../../contracts/src/index.ts'\n" +
      'export const PLUGIN_SDK_CONTRACT_VERSION = CONTRACTS_SCHEMA_VERSION\n',
    // 合法对照（a3-2b/a3-3b）：测试文件的 vitest 工具链导入不算生产面外部依赖。
    'packages/plugin-sdk/src/index.test.ts':
      "import { expect, it } from 'vitest'\n" +
      "import { PLUGIN_SDK_CONTRACT_VERSION } from './index.js'\n" +
      'it("legal", () => expect(PLUGIN_SDK_CONTRACT_VERSION).toBeTruthy())\n',
    // 合法对照（a3-7）：workspace-local 是唯一可依赖 core fs 的包。
    'packages/workspace-local/src/index.ts':
      "import { readFileSync } from 'node:fs'\n" +
      'export const WS_CAN_TOUCH_FS = typeof readFileSync\n',
    // 合法对照（a3-2c/a3-3c 边界界定）：harness-core 无 core 禁边，
    // 其生产文件导入 node:path 不构成违规（§2.4 只禁 adapter/ws/presets）。
    'packages/harness-core/src/index.ts':
      "import { join } from 'node:path'\n" +
      'export const CORE_CAN_USE_PATH = typeof join\n',
    // 合法对照（a3-9）：外部插件来源只依赖 plugin-sdk 是 §2.2 允许的边。
    'packages/acceptance-external/src/index.ts':
      "import '@agent-harness/plugin-sdk'\n" +
      "import { HELPER_FLAG } from './helper.js'\n" +
      'export const EXTERNAL_PLUGIN_OK = true && HELPER_FLAG\n',
    // 合法对照（a3-10）：外部插件夹具的相对内部导入不受影响。
    'packages/acceptance-external/src/helper.ts': 'export const HELPER_FLAG = true\n',
    // 合法对照（a3-10）：外部插件的测试文件导入工具链（vitest）豁免（与 a3-2b/a3-3b 同构）。
    'packages/acceptance-external/src/index.test.ts':
      "import { expect, it } from 'vitest'\n" +
      "import { EXTERNAL_PLUGIN_OK } from './index.js'\n" +
      'it("legal", () => expect(EXTERNAL_PLUGIN_OK).toBe(true))\n',
    'packages/plugin-sdk/package.json':
      '{"name":"@agent-harness/plugin-sdk","version":"0.0.0","private":true,"type":"module","main":"./src/index.ts"}\n',
  })
  linkLocal(rootDir, 'node_modules/@agent-harness/plugin-sdk', 'packages/plugin-sdk')
}

/** 逐禁边 fixture：from 包内一个文件 import 禁止的目标。 */
function buildViolations() {
  const cases = []

  // §2.1 contracts 不依赖任何内部包 / Node IO / 模型 SDK / 校验实现库
  cases.push({
    id: 'edge1a-internal',
    rule: 'a3-1a-contracts-internal',
    files: {
      'packages/contracts/src/leak-internal.ts':
        "import { PLUGIN_SDK_CONTRACT_VERSION } from '../../plugin-sdk/src/index.ts'\n" +
        'export const LEAK = PLUGIN_SDK_CONTRACT_VERSION\n',
      'packages/plugin-sdk/src/index.ts': 'export const PLUGIN_SDK_CONTRACT_VERSION = "x"\n',
    },
  })
  cases.push({
    id: 'edge1b-node-io',
    rule: 'a3-1b-contracts-node-io',
    files: {
      'packages/contracts/src/leak-fs.ts':
        "import { readFileSync } from 'node:fs'\n" +
        'export const LEAK_FS = typeof readFileSync\n',
    },
  })
  cases.push({
    id: 'edge1c-model-sdk',
    rule: 'a3-1c-contracts-model-sdk',
    files: {
      'packages/contracts/src/leak-ai.ts':
        "import { generateText } from 'ai'\n" + 'export const LEAK_AI = typeof generateText\n',
    },
    external: { 'node_modules/ai': 'packages/adapter-ai-sdk/node_modules/ai' },
  })
  cases.push({
    id: 'edge1d-validation-impl',
    rule: 'a3-1d-contracts-validation-impl',
    files: {
      'packages/contracts/src/leak-zod.ts':
        "import { z } from 'zod'\n" + 'export const LEAK_ZOD = typeof z\n',
    },
  })

  // §2.2 plugin-sdk 仅依赖 contracts
  cases.push({
    id: 'edge2-plugin-sdk',
    rule: 'a3-2-plugin-sdk-only-contracts',
    files: {
      'packages/plugin-sdk/src/leak-core.ts':
        "import { HARNESS_CORE_SCHEMA_VERSION } from '../../harness-core/src/index.ts'\n" +
        'export const LEAK = HARNESS_CORE_SCHEMA_VERSION\n',
      'packages/harness-core/src/index.ts': 'export const HARNESS_CORE_SCHEMA_VERSION = "x"\n',
    },
  })

  // §2.3 presets 仅依赖 plugin-sdk
  cases.push({
    id: 'edge3-presets',
    rule: 'a3-3-presets-only-plugin-sdk',
    files: {
      'packages/presets/src/leak-core.ts':
        "import { HARNESS_CORE_SCHEMA_VERSION } from '../../harness-core/src/index.ts'\n" +
        'export const LEAK = HARNESS_CORE_SCHEMA_VERSION\n',
      'packages/harness-core/src/index.ts': 'export const HARNESS_CORE_SCHEMA_VERSION = "x"\n',
    },
  })

  // §2.4 harness-core 不依赖 adapter-ai-sdk / workspace-local / presets（ai/memfs 由 5/6 全局禁）
  cases.push({
    id: 'edge4-core-presets',
    rule: 'a3-4-core-no-adapter-ws-presets',
    files: {
      'packages/harness-core/src/leak-presets.ts':
        "import { PRESETS_SCHEMA_VERSION } from '../../presets/src/index.ts'\n" +
        'export const LEAK = PRESETS_SCHEMA_VERSION\n',
      'packages/presets/src/index.ts': 'export const PRESETS_SCHEMA_VERSION = "x"\n',
    },
  })

  // §2.5 ai 仅 adapter-ai-sdk 可导入
  cases.push({
    id: 'edge5-only-adapter-ai',
    rule: 'a3-5-only-adapter-imports-ai',
    files: {
      'packages/harness-core/src/leak-ai.ts':
        "import { generateText } from 'ai'\n" + 'export const LEAK_AI = typeof generateText\n',
    },
    external: { 'node_modules/ai': 'packages/adapter-ai-sdk/node_modules/ai' },
  })

  // §2.6 memfs 仅 workspace-local 可依赖
  cases.push({
    id: 'edge6-only-ws-memfs',
    rule: 'a3-6-only-ws-imports-memfs',
    files: {
      'packages/sdk/src/leak-memfs.ts':
        "import { Volume } from 'memfs'\n" + 'export const LEAK_MEMFS = typeof Volume\n',
    },
    external: { 'node_modules/memfs': 'packages/workspace-local/node_modules/memfs' },
  })

  // §2.2 plugin-sdk 生产面零外部 npm 依赖（独验漏边：plugin-sdk → dependency-cruiser）
  cases.push({
    id: 'edge7-plugin-sdk-external',
    rule: 'a3-2b-plugin-sdk-no-external',
    files: {
      'packages/plugin-sdk/src/leak-external.ts':
        "import { cruise } from 'dependency-cruiser'\n" +
        'export const LEAK_EXTERNAL = typeof cruise\n',
      'packages/contracts/src/index.ts': 'export const CONTRACTS_SCHEMA_VERSION = "0.1.0"\n',
    },
    external: { 'node_modules/dependency-cruiser': 'node_modules/dependency-cruiser' },
  })

  // §2.2 plugin-sdk 生产面禁 Node 内置模块（二轮独验漏边：node:path 解析为 core path）
  cases.push({
    id: 'edge11-plugin-sdk-core-path',
    rule: 'a3-2c-plugin-sdk-no-core',
    files: {
      'packages/plugin-sdk/src/leak-path.ts':
        "import { join } from 'node:path'\n" +
        'export const LEAK_PATH = typeof join\n',
    },
  })

  // §2.3 presets 生产面零外部 npm 依赖（独验漏边：presets → dependency-cruiser）
  cases.push({
    id: 'edge8-presets-external',
    rule: 'a3-3b-presets-no-external',
    files: {
      'packages/presets/src/leak-external.ts':
        "import { cruise } from 'dependency-cruiser'\n" +
        'export const LEAK_EXTERNAL = typeof cruise\n',
      'packages/plugin-sdk/src/index.ts': 'export const PLUGIN_SDK_CONTRACT_VERSION = "x"\n',
    },
    external: { 'node_modules/dependency-cruiser': 'node_modules/dependency-cruiser' },
  })

  // §2.3 presets 生产面禁 Node 内置模块（二轮独验漏边：node:path 解析为 core path）
  cases.push({
    id: 'edge12-presets-core-path',
    rule: 'a3-3c-presets-no-core',
    files: {
      'packages/presets/src/leak-path.ts':
        "import { join } from 'node:path'\n" +
        'export const LEAK_PATH = typeof join\n',
    },
  })

  // §2.6 core fs 仅 workspace-local 可依赖（独验漏边：sdk → node:fs 解析为 core fs）
  cases.push({
    id: 'edge9-sdk-core-fs',
    rule: 'a3-7-only-ws-core-fs',
    files: {
      'packages/sdk/src/leak-fs.ts':
        "import { readFileSync } from 'node:fs'\n" +
        'export const LEAK_FS = typeof readFileSync\n',
    },
  })

  // §2 单向 DAG 零循环（独验漏边：sdk 内双文件实环，两边 circular=true 却无违规）
  cases.push({
    id: 'edge10-sdk-internal-cycle',
    rule: 'a3-8-no-circular',
    files: {
      'packages/sdk/src/leak-cycle-a.ts':
        "import { B_SIDE } from './leak-cycle-b.ts'\nexport const A_SIDE = () => B_SIDE\n",
      'packages/sdk/src/leak-cycle-b.ts':
        "import { A_SIDE } from './leak-cycle-a.ts'\nexport const B_SIDE = () => A_SIDE\n",
    },
  })

  // §2.2 外部插件只依赖 plugin-sdk（四轮独验漏边：外部 Loop 夹具 → core）
  cases.push({
    id: 'edge13-external-plugin-core',
    rule: 'a3-9-external-plugin-only-plugin-sdk',
    files: {
      'packages/acceptance-external/src/index.ts':
        'import "@agent-harness/harness-core";\nexport const acceptanceEdge = true;\n',
      // 带 package.json 的桩包：裸包名导入经 node_modules 链接解析为
      // packages/harness-core/src/index.ts（与真实 pnpm workspace 拓扑一致）。
      'packages/harness-core/package.json':
        '{"name":"@agent-harness/harness-core","version":"0.0.0","private":true,"type":"module","main":"./src/index.ts"}\n',
      'packages/harness-core/src/index.ts':
        'export const HARNESS_CORE_SCHEMA_VERSION = "0.1.0"\n',
    },
    externalLocal: { 'node_modules/@agent-harness/harness-core': 'packages/harness-core' },
  })

  // §2.2 外部插件只依赖 plugin-sdk（四轮独验漏边：外部 Loop 夹具 → contracts）
  cases.push({
    id: 'edge14-external-plugin-contracts',
    rule: 'a3-9-external-plugin-only-plugin-sdk',
    files: {
      'packages/acceptance-external/src/index.ts':
        'import "@agent-harness/contracts";\nexport const acceptanceEdge = true;\n',
      'packages/contracts/package.json':
        '{"name":"@agent-harness/contracts","version":"0.0.0","private":true,"type":"module","main":"./src/index.ts"}\n',
      'packages/contracts/src/index.ts': 'export const CONTRACTS_SCHEMA_VERSION = "0.1.0"\n',
    },
    externalLocal: { 'node_modules/@agent-harness/contracts': 'packages/contracts' },
  })

  // §2.2 外部 Loop 插件零第三方 npm 生产依赖（五轮独验漏边：
  // dependency-cruiser 写入生产 dependencies 并导入，真实解析却退出 0）
  cases.push({
    id: 'edge15-external-loop-npm',
    rule: 'a3-10-external-plugin-no-external-npm',
    files: {
      'packages/acceptance-external-loop/package.json':
        '{"name":"acceptance-external-loop","version":"0.0.1","private":true,"type":"module","main":"./src/index.ts","dependencies":{"dependency-cruiser":"18.9.1"}}\n',
      'packages/acceptance-external-loop/src/index.ts':
        "import { cruise } from 'dependency-cruiser'\nexport const probe = typeof cruise\n",
    },
    external: { 'node_modules/dependency-cruiser': 'node_modules/dependency-cruiser' },
  })

  // §2.2 外部 Compaction 插件零第三方 npm 生产依赖（同上，Compaction 夹具形态）
  cases.push({
    id: 'edge16-external-compaction-npm',
    rule: 'a3-10-external-plugin-no-external-npm',
    files: {
      'packages/acceptance-compaction-plugin/package.json':
        '{"name":"acceptance-compaction-plugin","version":"0.0.1","private":true,"type":"module","main":"./src/index.ts","dependencies":{"dependency-cruiser":"18.9.1"}}\n',
      'packages/acceptance-compaction-plugin/src/index.ts':
        "import { cruise } from 'dependency-cruiser'\nexport const probe = typeof cruise\n",
    },
    external: { 'node_modules/dependency-cruiser': 'node_modules/dependency-cruiser' },
  })

  return cases.map((c) => {
    const rootDir = join(fixtureRoot, c.id)
    writeTree(rootDir, c.files)
    if (c.external) {
      for (const [link, target] of Object.entries(c.external)) {
        linkExternal(rootDir, link, target)
      }
    }
    if (c.externalLocal) {
      for (const [link, target] of Object.entries(c.externalLocal)) {
        linkLocal(rootDir, link, target)
      }
    }
    return { ...c, rootDir }
  })
}

const cleanFixtureRoot = join(fixtureRoot, 'clean')
buildCleanFixture(cleanFixtureRoot)
const violationFixtures = buildViolations()

function cruiseArgs(cwdJsonOutput) {
  const args = []
  if (existsSync(rulesConfig)) {
    args.push('--config', rulesConfig)
  } else {
    // 无门禁状态（红阶段）：cruise-only，不做任何规则校验。
    args.push('--no-config')
  }
  // json 输出：结构化违规与 advisedExitCode（此模式下进程退出码恒 0）。
  // err 输出（默认）：进程退出码真实反映违规，用于验证 CLI 门禁本身会挡构建。
  args.push('packages', '--output-type', cwdJsonOutput ? 'json' : 'err')
  return args
}

function runGateJson(cwd) {
  return spawnSync(process.execPath, [depcruiseJs, ...cruiseArgs(true)], {
    cwd,
    encoding: 'utf8',
    timeout: 120000,
  })
}

function runGateErr(cwd) {
  return spawnSync(process.execPath, [depcruiseJs, ...cruiseArgs(false)], {
    cwd,
    encoding: 'utf8',
    timeout: 120000,
  })
}

function violationsOf(run) {
  let parsed
  try {
    parsed = JSON.parse(run.stdout)
  } catch {
    throw new Error(`depcruise JSON 输出解析失败：${String(run.stdout).slice(0, 400)}`)
  }
  // dependency-cruiser 18.x：违规在 summary.violations。
  return parsed?.summary?.violations ?? parsed?.violations ?? []
}

afterAll(() => {
  rmSync(fixtureRoot, { recursive: true, force: true })
})

describe('T-A3-rules：门禁规则文件覆盖 §2 六条禁边 + 8 条补充漏边（17 条 error 规则）', () => {
  it('规则文件存在且包含全部规则名', () => {
    expect(existsSync(rulesConfig)).toBe(true)
    const text = readFileSync(rulesConfig, 'utf8')
    for (const expected of [
      'a3-1a-contracts-internal',
      'a3-1b-contracts-node-io',
      'a3-1c-contracts-model-sdk',
      'a3-1d-contracts-validation-impl',
      'a3-2-plugin-sdk-only-contracts',
      'a3-2b-plugin-sdk-no-external',
      'a3-2c-plugin-sdk-no-core',
      'a3-3-presets-only-plugin-sdk',
      'a3-3b-presets-no-external',
      'a3-3c-presets-no-core',
      'a3-4-core-no-adapter-ws-presets',
      'a3-5-only-adapter-imports-ai',
      'a3-6-only-ws-imports-memfs',
      'a3-7-only-ws-core-fs',
      'a3-8-no-circular',
      'a3-9-external-plugin-only-plugin-sdk',
      'a3-10-external-plugin-no-external-npm',
    ]) {
      expect(text).toContain(expected)
    }
  })
})

describe('T-A3-counter：六禁边与补充漏边逐条反例必须报违规', () => {
  for (const fixture of violationFixtures) {
    it(
      `反例 ${fixture.id} 被 ${fixture.rule} 检出（JSON 结构化违规 + err 退出码非 0）`,
      { timeout: 120000 },
      () => {
        const jsonRun = runGateJson(fixture.rootDir)
        const violations = violationsOf(jsonRun)
        expect(violations.length).toBeGreaterThan(0)
        const names = violations.map((v) => v?.rule?.name)
        expect(names).toContain(fixture.rule)
        // err 输出模式：进程退出码必须真实非 0（门禁挡构建）。
        const errRun = runGateErr(fixture.rootDir)
        expect(errRun.status).not.toBe(0)
        expect(errRun.stdout).toContain(fixture.rule)
      },
    )
  }

  it(
    '合法对照树零违规且退出码为 0',
    { timeout: 120000 },
    () => {
      const jsonRun = runGateJson(cleanFixtureRoot)
      expect(violationsOf(jsonRun)).toHaveLength(0)
      const errRun = runGateErr(cleanFixtureRoot)
      expect(errRun.status).toBe(0)
    },
  )
})
