// Server-side render of the profile panel's batch 43 sections (Triggers,
// Permissions, Memory) and their actions on the fake SDK (test/insight-*.test.mjs).
// Not part of plugin.js.

import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { setSectionOpen } from '../src/ui/InsightSection'
import { insight, sectionKey } from '../src/ui/insightActions'
import { TriggersSection } from '../src/ui/Triggers'
import { PermissionsSection } from '../src/ui/Permissions'
import { MemorySection } from '../src/ui/Memory'

export * as insightApi from '../src/ui/insightActions'

const SECTIONS: Record<string, (props: { bot: any }) => React.ReactElement> = {
  triggers: ({ bot }) => <TriggersSection bot={bot} />,
  permissions: ({ bot }) => <PermissionsSection bot={bot} />,
  memory: ({ bot }) => <MemorySection bot={bot} />
}

/** One section for `bot`, open or closed, with its state seeded. */
export function renderSection(section: string, bot: any, state: any, { open = true } = {}) {
  setSectionOpen(section, open)
  insight.set(all => ({ ...all, [sectionKey(section, bot)]: state }))
  const Section = SECTIONS[section]
  return renderToStaticMarkup(<Section bot={bot} />)
}
export { app } from '../src/ui/app'
export { setSectionOpen, TriggersSection, PermissionsSection, MemorySection }
export { draftOwnerKey, draftTexts } from '../src/core/drafts.js'
export * as memoryApi from '../src/core/memory.js'
