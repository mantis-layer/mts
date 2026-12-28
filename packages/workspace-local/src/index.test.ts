import { describe, expect, it } from 'vitest'

import { Volume } from 'memfs'

import { WORKSPACE_LOCAL_SCHEMA_VERSION, createMemFsVolume } from './index.js'

describe('@agent-harness/workspace-local 骨架导出面', () => {
  it('memfs 仅在本包解析并产出内存卷占位', () => {
    const vol = createMemFsVolume()
    expect(vol).toBeInstanceOf(Volume)
    expect(WORKSPACE_LOCAL_SCHEMA_VERSION).toBe('0.1.0')
  })
})
