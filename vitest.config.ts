import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const repoRoot = dirname(fileURLToPath(import.meta.url))

// M0 骨架测试拓扑（vitest 4 `projects`，`workspace` 文件自 3.2 起弃用）：
// - packages：各包占位测试（packages/*/src/**/*.test.ts），验证导出面与跨包 DAG 解析。
// - gate：根 tests/ 下 A3 依赖门禁与声明门禁反例套件（先红后绿）。
//
// resolve.alias：包的运行时入口已指向构建产物 dist/index.js（A2 四轮返修：
// Node 22.0.0 无原生 TS 加载，裸包名导入须落到 JS 产物），测试始终解析到
// 各包 src/index.ts 源码——避免 dist 产物过期时测试跑到旧字节码。
//
// pool 必须逐项目显式 threads（A2 返修二轮）：默认 forks 池在架构 §1 Node 下限
// 22.0.0（Windows）触发 `ChildProcess.kill` EPERM（-4048）竞态使 `pnpm test` 崩溃
// 退出 1；且 glob 项目（'packages/*'）不继承根级 `test.pool` —— 独验实测根为
// threads 时八个包项目实际仍是 forks。因此项目改为内联并在根与每个项目都声明
// `pool: 'threads'`，不依赖继承语义。测试内 spawnSync 子进程不受 worker 线程限制。
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@agent-harness\/(contracts|plugin-sdk|harness-core|presets|workspace-local|adapter-ai-sdk|sdk)$/,
        replacement: join(repoRoot, 'packages/$1/src/index.ts'),
      },
    ],
  },
  test: {
    pool: 'threads',
    projects: [
      {
        test: {
          name: 'packages',
          include: ['packages/*/src/**/*.test.ts'],
          pool: 'threads',
        },
      },
      {
        test: {
          name: 'gate',
          include: ['tests/**/*.test.mjs'],
          pool: 'threads',
        },
      },
    ],
  },
})
