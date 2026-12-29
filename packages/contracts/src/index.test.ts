import { describe, expect, it } from 'vitest'

import { CONTRACTS_SCHEMA_VERSION, type HarnessId } from './index.js'

describe('@agent-harness/contracts 骨架导出面', () => {
  it('导出契约版本占位', () => {
    expect(CONTRACTS_SCHEMA_VERSION).toBe('0.1.0')
  })

  it('HarnessId 语义身份占位可用', () => {
    const id: HarnessId = { kind: 'run', id: 'run_001' }
    expect(id.kind).toBe('run')
  })
})
