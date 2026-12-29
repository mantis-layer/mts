// A2 测试入口回归防护（Issue #56 返修二轮）。
//
// 独验实测：根配置 `pool: 'threads'` 时，glob 项目（'packages/*'）不继承该值，
// 八个项目实际仍解析为 forks；Node 22.0.0（Windows）下 forks 池的
// `ChildProcess.kill` EPERM（-4048）竞态让默认 `pnpm test` 两次崩溃退出 1。
// vitest.config.ts 因此改为内联项目并在根与每个项目显式声明 threads。
// 本用例在池内执行并断言自身位于 worker 线程（threads 池）而非子进程
// （forks 池下 isMainThread 为 true）——回退到 forks 时此断言变红。

import { isMainThread } from 'node:worker_threads'
import { describe, expect, it } from 'vitest'

describe('T-A2-entry：默认 pnpm test 在 threads 池执行（Node 22.0.0 EPERM 回归防护）', () => {
  it('测试进程位于 worker 线程（forks 池会让 isMainThread 为 true）', () => {
    expect(isMainThread).toBe(false)
  })
})
