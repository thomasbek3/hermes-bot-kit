# Grokbot Override: notices

The override's own code is MIT (the kit's `LICENSE`, © Thomas Bekkers). Code and styles from the sources
below are included, each under its own licence.

## Rakazo (Apache License 2.0)

Source: https://github.com/elie222/rakazo at commit `c800ad5`. Copyright 2026 Rakazo contributors.
Licence text: `LICENSE-APACHE-2.0` in this folder. Rakazo ships no NOTICE file, so there is nothing to
carry forward under §4(d).

Modified 2026-11-08 by Thomas Bekkers. What was taken and how it was changed:

| Rakazo file | Used in | Kind | Change |
|---|---|---|---|
| `packages/ui-tokens/src/tokens.css` (dark and light palettes) | `src/ui/styles.ts` | Adapted tokens | Values kept; variable names prefixed `--gbo-`; scoped under the plugin root element `[data-gbo-root]` instead of `:root`. |
| `packages/ui-web/src/styles.css` (type scale, L8-40) | `src/ui/styles.ts` | Adapted CSS | Sizes and line heights kept as `--gbo-text-*` variables. |
| `packages/core/src/bot-avatar-colors.ts` (`chatUserBubbleColors` maths, `hexToOklch`, `oklchToHex`, `contrastRatio`, `expandHex`) | `src/core/colors.js` | Copied code, modified | Rakazo's colour list and avatar-string parsing removed; takes a hex colour directly. |
| `packages/ui-web/src/components/ui/{dialog,context-menu,dropdown-menu,switch,checkbox,input}.tsx` (look only) | `src/ui/stylesRoster.ts` | Adapted look | Rounded dialog with a muted footer strip, ringed menus with 6 px items: re-implemented as plain CSS on the `--gbo-*` tokens; no Rakazo code copied. |

Layout numbers (bubble radius and padding, roster row sizes, composer pill, header pill, time separator) and the
card and room layouts in `src/ui/Prompts.tsx` and `src/ui/Rooms.tsx` were read from Rakazo's `apps/web` and
re-implemented, not copied. The 2026-12-08 spacing pass compared the chat markdown spacing (list item
gap, the space around a heading, inline code and code-block edges, bubble padding) with Rakazo's
`packages/chat-ui/src/markdown.web.css` at commit `8dcadaa` and re-implemented the values in
`src/ui/styles-adapt.ts`; no Rakazo code was copied. Rakazo's NOTICE file at that commit covers its Grok Bot
importer only, which the override does not use. No Rakazo logos, icons, mascots, brand
images or names are used. Apache-2.0 grants no trademark rights (§6).

Every file that contains Rakazo material carries a header naming Rakazo, the licence and the modification.

## Hermes Agent (MIT)

Copyright (c) 2025 Nous Research. Licence text (copyright and permission notice): `LICENSE-HERMES-AGENT-MIT`
in this folder, copied from the Hermes Agent repository's `LICENSE`. Ports of small pure functions so the override behaves exactly like
Bot Mode:

| Hermes file | Used in |
|---|---|
| `apps/desktop/src/plugins/hermes-bots/routing.ts` (`resolveBotConnectionRoute`, `backendTargetProfile`, `scopedBotParams`, `requestForBot`) | `src/core/routing.js` |
| `apps/desktop/src/plugins/hermes-bots/canonical-chat.ts` (title registry lookup and its fail-closed rules) | `src/core/canonical.js` |
| `apps/desktop/src/plugins/hermes-bots/data.ts` (`mergeMultiSourceRoster`, without the offline-row retention) | `src/core/roster.js` |
| `apps/desktop/src/app/session/hooks/use-message-stream/segment-identity.ts` | `src/core/segments.js` |
| `hermes-bots/data.ts` (`saveBotMeta` CAS write, `$botAttention` classifier, `botSourceStatus`), `profile-ops.ts` (`mergeServerMeta`, `duplicateBot`, `deleteBot`), `group-membership.ts` | `src/core/botMeta.js`, `src/core/attention.js`, `src/core/rosterView.js`, `src/core/profileOps.js` |
| `hermes-bots/roster-pane-derivation.ts`, `row-helpers.ts`, `roster-sections.tsx` (filters, hidden section, gateway options) | `src/core/rosterView.js` |
| `hermes-bots/create-dialog.tsx`, `labels.ts`, `soul.ts`, `edit-profile-look.ts` | `src/core/profileOps.js` |
| `hermes-bots/cron.tsx` (schedule picker, add body, detail rows); `apps/desktop/src/api/cron.ts`, `app/cron/cron-job-model.ts` (edit and run) | `src/core/cronOps.js` |
| `hermes-bots/profile-config.tsx`, `model-picker.tsx`, `skills-hub.tsx`, `mcp-setup.tsx` | `src/core/profileConfig.js`, `src/ui/ProfileConfig.tsx` |
| `hermes-bots/screen-connection.ts`, `screen-state.ts`, `screen-pane.tsx` | `src/core/screen.js`, `src/ui/Screen.tsx` |
| `app/shell/hooks/use-statusbar-items.tsx`, `lib/statusbar.tsx` (context meter labels) | `src/core/usage.js` |
| Behaviour notes and small helpers named in each file's header | `src/core/{activity,create-chat,history,media,mentions,outcomes,rewind,rooms,slack,slash,voice}.js` |
| Batch 43: `apps/desktop/src/api/messaging.ts` (webhook request shapes), `app/webhooks/index.tsx` (create body, deliver / signature options), `i18n/en.ts` (their labels), `hermes_cli/web_routers/ops.py` (name and delivery rules) | `src/core/triggers.js` |
| Batch 43: `approval/provenance.py` (label wording), `approval/floors.py`, `approval/gate.py`, `hermes_cli/approvals_test.py` (verdict names) | `src/core/permissions.js` |
| Batch 43: `apps/desktop/src/api/skills.ts` (learning-node request shapes), `app/learning/archive-skill-confirm-dialog.tsx` (archive copy), `agent/learning_graph.py` (node / card shapes) | `src/core/memory.js` |
| Batch 43: `approval/threat_patterns.py` (finding ids, reworded in plain English), `tui_gateway/contracts/events.py` (`ToolOutputRiskPayload`) | `src/core/outputRisk.js` |
| Batch 43: `apps/desktop/src/store/shell-variant.ts` (the `agentShell` key and its values), `electron/ui-preferences.ts` (write payload) | `src/core/hostSettings.js` |
| `contrib/runtime-loader.ts` (import-specifier rewriting), `sdk/runtime.ts` (namespace shims) — test only | `test/hermes-loader.mjs` (the one loader replica every `test/loader-*.test.mjs` uses) |

Test fixtures in `test/fixtures/` copy event and payload shapes from Hermes's own tests (named in each
fixture file).

## noVNC (MPL-2.0) and pako (MIT)

The bot screen (`src/ui/Screen.tsx`) bundles the kit's vendored noVNC 1.7.0 `core/rfb.js`
(`../computer-viewer/vendor/novnc-rfb.mjs`; provenance and rebuild steps in that folder's `README.md`).
noVNC is Copyright (C) The noVNC authors, Mozilla Public License 2.0 (https://www.mozilla.org/MPL/2.0/);
its Source Code Form is carried unminified inside `plugin.js`, and upstream lives at
https://github.com/novnc/noVNC. The bundle includes pako (MIT, Copyright (C) 1995-2013 Jean-loup Gailly
and Mark Adler, (C) 2014-2017 Vitaly Puzrin and Andrey Tupitsin).

## SheetJS Community Edition (Apache License 2.0)

The file viewer (`src/ui/FileViewer.tsx`) reads spreadsheets in the renderer with SheetJS Community Edition
**0.20.3** (`src/core/sheetRead.js`), bundled unmodified into `plugin.js` (its module is the one headed
`/*! xlsx.js (C) 2013-present SheetJS -- http://sheetjs.com */`). Copyright (C) 2012-present SheetJS LLC,
Apache License 2.0; licence text: `LICENSE-APACHE-2.0` in this folder (the same text). SheetJS ships no NOTICE
file. Installed from SheetJS's official tarball (`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, pinned
with its sha512 integrity in `package-lock.json`): the `xlsx` package on the npm registry stopped at 0.18.5,
which has CVE-2023-30533 (prototype pollution, fixed in 0.19.3) and CVE-2024-22363 (ReDoS, fixed in 0.20.2).
0.20.3 has no known CVEs. It is a dev dependency: only the bundled copy ships. It makes no network requests and
uses no `eval` or `new Function`; the viewer loads it on first use (a lazy module inside `plugin.js`).

## Layout CSS (MIT)

`src/ui/styles-ref.ts` adapts the layout stylesheets (tokens, base, shell, chat, details, cards) of an
MIT-licensed project, Copyright (c) 2026 Nick Vasilescu. Its copyright and permission notice is in
`LICENSE-THIRD-PARTY-MIT` in this folder. The CSS is kept close to verbatim, scoped under the override root,
with renamed custom properties and keyframes and lengths rescaled for Hermes's 90% zoom (details in the
file's header). Nothing else from that project is used.

The avatar silhouettes in `src/ui/avatarShapes.ts` are original to this kit (MIT, the kit's `LICENSE`).

## Simple Icons (CC0 1.0)

`src/ui/brandMarks.ts` holds SVG paths and brand colours from Simple Icons 15.22.0
(https://simpleicons.org, https://github.com/simple-icons/simple-icons), dedicated to the public domain under
CC0 1.0 Universal: Slack, Gmail, Google Docs, Google Sheets, Google Slides, Google Drive, Google Calendar,
Google Meet, GitHub, Notion, Linear, Figma, Zoom, Dropbox, Zoho, Stripe, HubSpot, Airtable, Trello, Asana,
Calendly, Loom, YouTube and X. The Slack and Gmail marks are those paths split into their pieces and filled
with each brand's own colours. Outlook, Office 365 and LinkedIn are not in Simple Icons; their marks are
plain drawings original to this kit (a coloured tile with a simple glyph). The neutral globe is original too.
The T3 Code mark is T3 Code's own 32x32 favicon, embedded unchanged as a data: PNG to identify links to it.
Brand names and logos are trademarks of their owners; they appear only to identify the service a link opens,
and no endorsement is implied. CC0 grants no trademark rights.

## Hermes Bot by dantemoon1 (MIT)

Source: https://github.com/dantemoon1/hermes-bot at commit `5dc645a` (a Swift macOS app). Copyright (c) 2026
dantemoon1, MIT License. No code was copied: the ideas and protocol findings below were re-implemented in this
kit's own JavaScript, and each file that adapts one names the project in a header comment.

| Idea (their file) | Used in |
|---|---|
| A hidden widget/card intent is sent with `queued: true` so a busy bot keeps it hidden (`LiveChat.swift`); `gui` is the session authority's name for the desktop surface (`GatewayClient.swift` `interfaceKind`) | `src/core/session.js`, `src/core/create-chat.js` |
| Live inline pages: the app's own "Sent … / Updating… / Updated" line and an in-place re-read after the turn (`InlinePage.swift`, `ChatView.swift`); sibling scripts and stylesheets inlined, with the same path rules and the 8-file / 5 MB limits (`PageFiles.swift`) | `src/core/directives.js`, `src/ui/Directives.tsx` |
| The send check: what a page may send (`InlinePage.swift` `mayBeSent`) | `src/core/directives.js` `intentTextProblem` |
| A row says what its bot waits for, and chats at work are looked over for waiting ones (`RosterModel.swift` `waitingText`, `rowPreview`, `lookForQuestions`) | `src/core/waiting.js`, `src/ui/Roster.tsx` |
| A new soul taken up by the open chat on its next turn via Hermes's `sessions refresh-prompts` (`BotDetails.swift` `renewInstructions`) | `src/core/profileConfig.js`, `src/ui/rosterActions.ts` |
| `/btw` as a side question in a dashed card that is not part of the chat (`SlashCommands.swift` `askAside`, `SlashMenu.swift`) | `src/core/slash.js`, `src/core/session.js`, `src/ui/Chat.tsx` |
| Mark as read / Mark as unread in a bot's menu (`RosterModel.swift`) | `src/core/unreadStore.js`, `src/ui/app.ts`, `src/ui/RosterMenus.tsx` |

## The built file

`plugin.js` is installed and shared as a single file, so `build.mjs` copies the full text of the kit's MIT
`LICENSE`, `LICENSE-HERMES-AGENT-MIT`, `LICENSE-THIRD-PARTY-MIT` and `LICENSE-APACHE-2.0`, plus the Rakazo attribution and modification
note and the SheetJS attribution above, into its leading `/*!` comment. `test/build.test.mjs` fails the build if any of them is missing.
