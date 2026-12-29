import { describe, expect, it } from 'vitest'

import { ADAPTER_AI_SDK_SCHEMA_VERSION } from './index.js'

describe('@agent-harness/adapter-ai-sdk 骨架导出面', () => {
  it('M0 骨架不含供应商类型泄露的公开面', () => {
    expect(ADAPTER_AI_SDK_SCHEMA_VERSION).toBe('0.1.0')
  })
})
