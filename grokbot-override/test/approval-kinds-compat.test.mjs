// The doctor's approval-kind check (scripts/check-hermes-compat.py KIT_APPROVAL_KINDS) and the
// kinds the card draws (src/core/approvals.js APPROVAL_KINDS) must be the same list.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { APPROVAL_KINDS } from '../src/core/approvals.js'

test('KIT_APPROVAL_KINDS in check-hermes-compat.py matches APPROVAL_KINDS', () => {
  const py = readFileSync(new URL('../../scripts/check-hermes-compat.py', import.meta.url), 'utf8')
  const m = py.match(/^KIT_APPROVAL_KINDS = \(([^)]*)\)/m)
  assert.ok(m, 'KIT_APPROVAL_KINDS not found')
  const kinds = [...m[1].matchAll(/'([\w-]+)'/g)].map(x => x[1])
  assert.deepEqual(kinds, [...APPROVAL_KINDS])
})
