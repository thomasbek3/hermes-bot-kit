// Server-render one approval card per kind (test/approval-kinds.test.mjs).
import { renderToStaticMarkup } from 'react-dom/server'

import { approvalFromPayload } from '../src/core/approvals.js'
import { ApprovalCard } from '../src/ui/Chat'

export function renderApproval(payload: any, patch: Record<string, unknown> = {}) {
  const approval = approvalFromPayload(payload)
  const item = { kind: 'approval', id: 'approval:x', at: 0, status: 'pending', ...approval, ...patch }
  return renderToStaticMarkup(<ApprovalCard item={item} onAnswer={() => {}} />)
}
