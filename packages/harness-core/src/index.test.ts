import { describe, expect, it } from 'vitest'

import { HARNESS_CORE_SCHEMA_VERSION, PLUGIN_SDK_CONTRACT_VERSION } from './index.js'

describe('@agent-harness/harness-core 骨架导出面', () => {
  it('依赖 contracts 与 plugin-sdk 的正边可用', () => {
    expect(HARNESS_CORE_SCHEMA_VERSION).toBe('1.0.0')
    expect(PLUGIN_SDK_CONTRACT_VERSION).toBe('1.0.0')
  })
})
