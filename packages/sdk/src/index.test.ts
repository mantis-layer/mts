import { describe, expect, it } from 'vitest'

import { harnessVersions } from './index.js'

describe('@agent-harness/sdk 骨架导出面', () => {
  it('组合 harness-core 与 presets 的装配占位', () => {
    const versions = harnessVersions()
    expect(versions.core).toBe('0.1.0')
    expect(versions.presets).toBe('0.1.0')
  })
})
