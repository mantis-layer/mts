import { defineConfig } from 'vitest/config'

// M0 骨架测试拓扑（vitest 4 `projects`，`workspace` 文件自 3.2 起弃用）：
// - packages/*：每包自带占位测试，验证导出面与跨包 DAG 解析。
// - gate：根 tests/ 下 A3 依赖门禁与声明门禁反例套件（先红后绿）。
//
// pool 固定为 threads：默认的 forks 池在架构 §1 Node 下限 22.0.0（Windows）
// 会触发 `ChildProcess.kill` EPERM 竞态使 `pnpm test` 崩溃退出 1（22.0.0 的
// child_process 对已退出进程 kill 抛错，后续 22.x 才放宽；实测 threads 池在
// 22.0.0 与 24 均全绿）。测试内 spawnSync 子进程不受 worker 线程限制。
export default defineConfig({
  test: {
    pool: 'threads',
    projects: [
      'packages/*',
      {
        test: {
          name: 'gate',
          include: ['tests/**/*.test.mjs'],
        },
      },
    ],
  },
})
