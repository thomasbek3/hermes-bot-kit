// scripts/check-hermes-compat.py approval_kinds(): reads ApprovalKind values from a Hermes
// source; the doctor warns about kinds the override has no card for.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../../scripts/check-hermes-compat.py', import.meta.url))
const PROBE = `import importlib.util,sys
spec=importlib.util.spec_from_file_location('c', sys.argv[1]); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
print(','.join(m.approval_kinds(sys.argv[2])) + '|' + ','.join(m.undrawn_approval_kinds(sys.argv[2])))`

function kinds(body) {
  const root = mkdtempSync(join(tmpdir(), 'gbo-kinds-'))
  try {
    if (body !== null) {
      mkdirSync(join(root, 'tui_gateway/contracts'), { recursive: true })
      writeFileSync(join(root, 'tui_gateway/contracts/server_requests.py'), body)
    }
    return execFileSync('python3', ['-I', '-B', '-c', PROBE, SCRIPT, root], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }).trim()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const V0235 = `class ApprovalChoice(WireEnum):
    once = "once"


class ApprovalKind(WireEnum):
    command = "command"
    access = "access"
    network = "network"


class ApprovalAccessLevel(WireEnum):
    read = "read"
`

test('v0.23.5 shape: command, access, network; nothing undrawn', () => {
  assert.equal(kinds(V0235), 'command,access,network|')
})

test('older Hermes (no class, no file): command only, no warning', () => {
  assert.equal(kinds('class Other:\n    x = "y"\n'), '|')
  assert.equal(kinds(null), '|')
})

test('a comment after the class line, dotted values, no final newline, a new kind', () => {
  assert.equal(
    kinds('class ApprovalKind(WireEnum):  # what the card is about\n    command = "command"\n    # schedule cards\n    schedule = "schedule"\n    pay = \'pay.ment\''),
    'command,schedule,pay.ment|pay.ment'
  )
})
