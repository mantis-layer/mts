import { defineConfig } from 'vitest/config'

// M0 骨架测试拓扑（vitest 5 `projects`，`workspace` 文件自 3.2 起弃用）：
// - packages/*：每包自带占位测试，验证导出面与跨包 DAG 解析。
// - gate：根 tests/ 下 A3 依赖门禁反例套件（六禁边先红后绿）。
export default defineConfig({
  test: {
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
