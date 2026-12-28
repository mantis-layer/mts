import { describe, expect, it } from 'vitest'

import { PLUGIN_SDK_CONTRACT_VERSION } from './index.js'

describe('@agent-harness/plugin-sdk 骨架导出面', () => {
  it('仅依赖 contracts 并透传契约版本', () => {
    expect(PLUGIN_SDK_CONTRACT_VERSION).toBe('0.1.0')
  })
})
