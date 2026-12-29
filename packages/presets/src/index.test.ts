import { describe, expect, it } from 'vitest'

import { PRESETS_SCHEMA_VERSION } from './index.js'

describe('@agent-harness/presets 骨架导出面', () => {
  it('仅依赖 plugin-sdk 并透传版本', () => {
    expect(PRESETS_SCHEMA_VERSION).toBe('1.0.0')
  })
})
