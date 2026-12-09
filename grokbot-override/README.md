# Grokbot Override

A chat-app Bot Mode screen for Hermes Desktop: a roster sidebar, the bot's chat with a floating name pill,
and a profile panel with scheduled jobs. It runs on the Hermes engine and opens the **same** Bot Chat
Hermes Bot Mode opens, so history is shared both ways.

<p align="center">
  <img src="screenshots/light.png" alt="The override in light mode: three pinned bots, the open chat, and the profile panel with Scheduled, Slack Connected and the Model row" width="420">
  <img src="screenshots/dark.png" alt="The same window in dark mode" width="420">
</p>
<p align="center"><em>Demo bots and demo text, rendered from the preview harness (<code>dev/</code>).</em></p>

The look follows Hermes's light and dark themes. Each bot wears a simple shape (blob, cloud, clover, flower,
heart, hexagon, house, sparkle, square, star, teardrop or pebble) in its own colour, chosen from its exact
route key; a bot with a photo shows the photo. Your bubbles, the send button and switches take the open
bot's colour; the bot's bubbles are one flat grey. A turn that used tools shows one quiet row, **Worked for 2m 14s · 6 steps**;
tap it to see that turn's thinking, tool rows and "Background task finished" lines (it stays open while you read). The
palette's **Grokbot Override: show work rows** shows every row expanded (the same command folds them again; a background line never prints the command's path, which is in its tooltip). Work the bot hands off is a
small card that is never folded: a **Helper** card per delegated task (its goal, Working / Done / Failed with the time,
**Stop** while it runs, the answer behind a fold) and a **Message to <bot>** card with that bot's avatar when it
messages another bot. Files the bot wrote or patched in a turn show as file cards after its reply. A thin red **NEW** line marks the first bot message you have not
seen when you open a chat. The sidebar footer shows your initials and name (this computer's account name, the only
one Hermes gives plugins; "You" without it) and a round button that opens Hermes Settings. The transcript stays put
while you scroll past live cards, and message actions float beside the message on hover. At the bottom it stays at the
bottom while images, cards and code blocks finish sizing; **Show earlier messages** keeps your place; scrolled up, a
round jump-to-latest button appears when a newer message arrives. Code blocks in a bot's reply show in full (a
long one folds behind **Show more**) with a **Copy** button. A file the bot sends (a `MEDIA:` line naming a
document, not an image or a recording) is a card under its bubble: a tile by type (a green sheet for spreadsheets,
PDF, image, document), the name, its size and a download button. Clicking the card opens a large viewer over the
chat: spreadsheets (`.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv`) as a grid with sheet tabs where you can select cells
with the mouse or arrow keys (Shift extends) and copy them with ⌘C; PDFs in the built-in PDF viewer; images fit to
the window (click to zoom); text and markdown with **Copy all**; anything else, or a file over 25 MB, with
**Download**. Escape closes it. When a bot chooses not to reply
(it answers with `[SILENT]` or `NO_REPLY`), nothing is shown: no bubble, no preview line, no unread dot.

<p align="center">
  <img src="screenshots/new-line.png" alt="The NEW line above the first unread bot message" width="300">
  <img src="screenshots/footer.png" alt="The sidebar footer with a demo name and the settings button" width="300">
</p>

Hermes Bot Mode is never removed or disabled. The override hides the stock **Bots** tab while it is on and
does the chat itself: creating a Bot Chat, answering questions and password prompts, slash commands and
skills, @mentions, tool detail, media, choice cards for the bot's questions, live `::card` and `::preview`
widgets, edit / regenerate / rewind, reactions, voice input, chats side by side, unread dots and gateway
group chats. The palette toggle is the escape hatch back to stock; **Open in
Hermes Bot Mode** shows up only in error states. The full capability list is in [PARITY.md](PARITY.md).

The main pane is the override's chat tab at start-up and after a reload. After that, a session you open through
Hermes (session search, a notification, a cron run, ⌘N, an artifact link) is not undone: a bot's Bot Chat opens
in the override with that bot selected, and any other session or new chat stays in Hermes's own view until you
go back to the override's tab or roster.

On Hermes v1.0.0 and newer, turn off **Settings → Appearance → Redesigned interface** for the look shown
above: the redesign adds a navy frame and a global menu around the override.

## Use

- Command palette → **Grokbot Override: toggle**. On: the override's **Bots** tab replaces the stock
  **Bots** tab in the sidebar; clicking a bot opens its chat in a main-area tab captioned with the bot's
  name (it follows the bot you switch to). Off: stock Bot Mode is back at once. The override stays off in
  Hermes's HUD window (`?win=hud`), which has no sidebar.
- **Grokbot Override: open Hermes Bot Mode for this bot**: shows the stock Bots tab and opens this
  bot's Bot Chat there, always with the bot's exact connection route. A bot whose route is not known
  yet (a remote row still loading) is refused with a message instead: Hermes given only a profile name
  opens a same-named profile on this machine. Clicking the override's **Bots** tab again hides the
  stock tab.
- Rows on an SSH connection that is not the live gateway (`connect-on-demand`) are available, as in
  Bot Mode; only a source Bot Mode marks unavailable or removed is dimmed.
- A bot on another connection shows the avatar its own gateway holds (`has_avatar`), which stock Bot
  Mode only does for the active connection's bots. It is read once per app session over the bot's own
  route (re-checked every 15 minutes); the generated shape shows until it arrives or if it cannot be read.
- A bot on an SSH connection that is not the live gateway shows the name (and look) its own gateway
  holds. Hermes lists such a machine without asking it, so its rows carry no name; the override reads
  the name from replies it gets anyway over a route that is up (the per-machine avatar list, a save, a
  chat being opened) and keeps it in its plugin storage per connection and profile, so the right name
  shows at start and after a reload, also while that machine is not connected. It never dials a
  machine just for a name.
- **Pin to top** (row menu) puts up to four bots as big avatars above the roster; the pins live in the
  override's own plugin storage and never touch Bot Mode's data.
- **Sections.** **+ → New section…** adds a named section (an emoji in the name is just text). Right-click a
  section header to **Rename…**, **Move up / Move down** or **Delete section…** (its bots go back to their
  default section; you are asked first only when it has bots); click it to collapse. Right-click a bot →
  **Move to section →** a section or **Default**. Bots in no section of yours are grouped as before (Bot
  Mode's sections, else by connection). Sections live in the override's own plugin storage; a layout made
  with the retired Bot Sections plugin is copied in once on the first run and its own data is left as it
  was.
- The profile panel's **Slack** card shows whether the bot is in Slack. **Test connection** asks Slack
  itself (`auth.test`) through the optional [slack-check](../slack-check/README.md) backend plugin;
  when the backend does not have it, the card shows a short hint in place of the button. If the bot token
  lacks a required Slack permission (today `reactions:write`, for the emoji acknowledgement), the result
  reads "Works, but a Slack permission is missing" in amber with what the bot cannot do and how to repair it.
- **One-click Add to Slack** (optional add-on, [slack-connect](../slack-connect/README.md)): pick the
  workspace and click **Connect**, click **Allow** in your browser, and the window says **Connected**; the bot
  sends you a welcome DM and the Slack card reads Connected. **Remove from Slack** deletes the app again in
  one click. It needs an always-on Hermes host with a public HTTPS address and one Slack configuration token
  per workspace; without it, the paste-two-tokens window still works.

<p align="center">
  <img src="screenshots/slack-strip.png" alt="Add to Slack in three steps: the Add to Slack window with the Acme Team workspace and Connect, the Connected to Acme Team Slack window, and the Slack card reading Connected" width="860">
</p>
- Right-click a bot (or its ⋯) for **Mark as read** / **Mark as unread** (kept in the override's own storage,
  across restarts), pin, hide, edit profile, skills / tools / model, groups, duplicate,
  delete, a new chat or a second override chat tab beside the first. **+** creates a bot (its Bot Chat is
  born with the intro, as in Bot Mode) or a gateway group chat. The filter button narrows the roster by
  kind (bots / group chats), activity and gateway; hidden bots sit in a **Hidden** section at the bottom.
- A bot that is **waiting on you** says so in its row instead of its last message: `Waiting for approval`,
  `Waiting for your answer`, `Waiting for a secret`, `Waiting for a password` or `Waiting to connect` for the
  open chat; `Waiting for you` for a bot whose chat is not open (found by a light read-only check per
  machine every 45 s, paused while Hermes is hidden). It clears once answered, here or anywhere else.
- **`/btw <question>`** asks the bot a side question about the chat. The answer shows in a dashed card marked
  "Not part of the chat" (dismiss it with its X); it is never added to the conversation.
- **Group chats** (gateway-owned rooms) are listed under the bots and open as their own tab. A member's
  failed group turn puts the needs-attention badge on its row, like a failed Bot Chat turn.
- The profile panel creates, edits, runs and deletes scheduled jobs, opens the bot's computer (live screen
  with take over / hand back; opening it wakes a screen that is asleep, and a dropped stream reconnects by
  itself; the collapse icon top right closes it), lists the group chats the bot is in, and shows the bot's model in one
  **Model** row. It opens the model sheet at once: **Provider**, **Model**, **Effort** (reasoning effort) and
  **Speed** (Standard / Fast / Ultrafast), offering only what the picked model supports (others greyed out:
  "Not supported by this model"); **Default** removes the setting; one Save writes all four to the bot's own
  Hermes profile. The model lists load in the background, once per machine. A changed **personality**
  (SOUL) applies from the Bot Chat's next message (Hermes's `sessions refresh-prompts`, where the bot's
  Hermes has it). The open chat's context and cost
  meter is in the status bar.
- Replies are **formatted live while they stream**: bold, lists, headings, links, inline code and code blocks
  (with Copy) appear as the bot types, through the same renderer and the same bubble markup as a finished
  reply, so settled formatting does not jump when the reply completes. A half-typed `**`, link, table row,
  `MEDIA:` tag or list marker waits a moment until it is complete; an open code block shows and grows; a card
  still streaming shows a quiet placeholder line. Some endings are ambiguous until the next character (a line
  with a `|` that may become a table, a final `!`, a final literal `*`), so they appear with the next chunk or
  when the reply completes (PARITY C7, known limits).
- The composer keeps **what you typed per bot**: switch to another bot and back and the draft is still there
  (text only, for this app session; a send clears it). A message Hermes refuses comes back into that bot's
  composer, below anything you typed since.
- While Hermes is in the background, the open chat sends a **native notification** when a reply finishes, an
  approval is waiting or the bot needs your input (never for a silent reply, and the text is a generic line,
  never the reply or a secret prompt). Clicking it opens that bot. Hermes's *Plugin notifications* setting
  turns them off.
- **Source links**: a link in a bot's reply to a Slack message, a Gmail email, a GitHub PR, a Google doc and
  about 25 other services draws as the service's small logo plus the link's short text (other public sites get
  a plain globe). A bare URL gets a short label ("Slack message", "GitHub PR #12"), never the whole URL. A click
  opens it in your browser (a Slack permalink hands off to the Slack app at that message); hovering shows the
  full URL. Logos are bundled (Simple Icons, CC0): nothing is fetched. The agent-cards skill tells bots to end
  a line about something they read with a short `[label](permalink)`.
- Bot Chats opened here are **desktop sessions** (as in stock Desktop), so the bot knows markdown, files and
  cards render. A chat whose session started before you installed or updated the override keeps its old mode
  until that session restarts.
- Palette doors: **new bot**, **edit this bot's profile**, **this bot's skills, tools and model**, **new
  scheduled job for this bot**, **open this bot's computer**.
- The override's actions are also listed in Hermes's **shortcuts panel** (⌘/), unbound, so you can give any of
  them a key there.
- Turning the override **on** switches Hermes's *Redesigned interface* off (the Grokbot look needs the classic
  one), live, through Hermes's own shared preference; turning it **off** puts back what you had, unless you
  changed that setting yourself in between. This holds across several Hermes windows: they share one record
  of what you had, and it is cleared only once your setting is back. A Hermes that gives plugins no way to do this gets a one-time
  banner with **Open Appearance** instead.
- **Your bubbles** render markdown (bold, italics, lists, `>` quotes, code) through the same safe renderer as
  the bot's replies, keeping your line breaks and the bubble's colours; a path you type stays plain text.
- **Hidden-instruction warnings**: when Hermes flags a tool's output (a web page, search result, browser or
  MCP read) as possibly carrying hidden instructions, that tool's row gets a small red ⚠ with Hermes's reason
  in plain words, and the turn's **Worked for** row shows **⚠ N warnings** while its rows are closed. Nothing
  is opened or blocked (Hermes already tells the bot to treat such output as data). Hermes does not save the
  flag, so it shows while the chat stays open, not after a reload.
- Three collapsed sections in the profile panel, each with a count and everything over the bot's own
  connection (a bot that can't be reached says so, never another machine's data):
  - **Triggers** (above Scheduled): the bot's webhook routes: name, source, what it runs, on/off, when it was
    made; create (stock's fields), on/off, delete, Copy URL. The signing secret is shown once, right after
    create, with Copy. A name already in use is refused (Hermes would silently replace that route). Webhooks off: **Turn on** changes the bot's config only; the receiver starts with the
    bot's gateway's next start (Hermes is never restarted).
  - **Permissions** (under Approval mode): **Allowed without asking** and **Always blocked** in plain English
    (the raw rule in the tooltip); add (with **Check**: Hermes's own dry run says what it does with that
    command today) and remove, one change at a time. If the list changed since you looked (an *Always* answer,
    another window), the change is refused and the list reloads: try again. Applies to the bot's next command.
  - **Memory**: what the bot keeps *about the work* and *about you* as plain sentences, marked **NEW** since
    you last opened the section (the override stores only Hermes's fingerprints, never the text); **Keep** ✓,
    **Edit**, **Forget**; and the skills it learned with **View** and **Archive** (restorable with
    `hermes curator restore`). A bot that also uses an external memory provider names it. An edit you have
    open survives a reload; if that memory changed or was removed meanwhile, your text stays with **Save as
    new…** (puts “Please remember this: …” in the bot's message box for you to send; Hermes has no direct add)
    or **Discard**. Saving an edit clears NEW only on that entry.
- **Grokbot Override: self-check (read-only)**: reads the roster, one bot's Bot Chat registry and history
  tail, and its cron list, then writes counts (never message text) to the plugin's data folder as
  `self-check.json`. Its `contract` block probes every private Hermes detail the override relies on
  (`src/core/contract.js`); if a required one disappears after a Hermes update, the override shows one quiet
  notice per app session, and any window-chrome rule whose anchor is gone is simply not applied.

A bot that has never been opened has no Bot Chat yet. Clicking it creates one exactly as Bot Mode does
(registry first, adopt the existing chat on a conflict, so the two can never make two); a chat tab that
merely restores the last bot offers **Start Bot Chat** instead.

## Cards

<p align="center">
  <img src="screenshots/cards-light.png" alt="A question card the bot asked, answered Friday, then an approval card with Book it and Not yet" width="320">
  <img src="screenshots/cards-dark.png" alt="The same cards in dark mode" width="320">
</p>

In the override's chat a bot can show cards instead of describing things in prose.

- **Question cards work out of the box.** They come from Hermes's built-in `clarify` tool: the question,
  lettered choices, a typed answer in the composer, multi-select with **Answer**. Several questions come one
  at a time, like Grok Bot: a click picks a row, **Next** moves on, **Back** goes back, **Skip** skips that
  question, and **Done** on the last one sends every answer.
- **Hermes's own approvals work out of the box.** A command ("May I run this?"), a sandbox's folder
  ("Folder access needed": the folder, read only or read and write, the risk) or site ("Website access
  needed") request, and on a Hermes with NousResearch/hermes-agent#158289 a model-made job ("Schedule this
  job?" / "Change this job?"). Folder and site cards offer **Allow** (until the sandbox is switched off),
  **Always allow** and **Deny**.
- **Approval, task and email-draft cards need the agent-cards skill.** The bot writes a small `card.v1` JSON
  file in its working directory and puts one `::card{…}` line in its reply; the card updates live as the bot
  rewrites the file, and a button click goes back to the bot as a hidden message. The skill that teaches
  this is [`skills/agent-cards/SKILL.md`](skills/agent-cards/SKILL.md); it also tells the bot to send long text the
  user will copy (a handoff, a prompt, a spec) as a `.md` file card instead of a giant code block. Install it with the kit's root `install.sh`, from a clone
  (off by default):

  ```bash
  KIT_CARDS_SKILL=1 bash install.sh                                # the default profile and every profile
  KIT_CARDS_SKILL=1 KIT_CARDS_PROFILES=default,helper bash install.sh
  KIT_CARDS_SKILL=remove bash install.sh                           # remove it again (installs nothing)
  ```

  It goes to `<profile-home>/skills/agent-cards/SKILL.md`. An `agent-cards` skill you wrote yourself is
  left alone. The `::preview{file="page.html"}` line (a small HTML page in a sandboxed frame) works the same
  way and needs no skill beyond a bot that writes the file. A preview has **no network** (its frame carries
  the policy `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:;
  font-src data:; media-src data: blob:`), so a page must be self-contained: inline styles and scripts,
  images as `data:` URLs. Scripts (`.js`, `.mjs`) and stylesheets (`.css`) the page loads from its own
  folder or below (`<script src="chart.js">`, `<link rel="stylesheet" href="css/look.css">`; no `..`, no
  absolute or web addresses; at most 8 files, 5 MB together) are read from the bot's machine and put inline.
  A page's `window.hermes.send` / `data-hermes-send` message never goes out by itself: the exact text waits
  under the frame with **Send** and **Dismiss**. After **Send**, a line under the page says `Sending…` (or, while
  the bot is busy, `Waiting for <bot> to finish…` with **Dismiss**), then `Sent "…"`, then
  `Updating…` while the bot works on it, then `Updated` once the page has been read again and redrawn in
  place. When Hermes cannot say which turn the send started, the line stays `Sent "…"` (never `Updated`) and
  the page is read again after every turn for 10 minutes. Text with hidden or control characters (or starting with `[system:`) is refused, not offered.
- **Email drafts need the kit's `email-drafts` agent plugin** ([`../email-drafts`](../email-drafts/README.md),
  per profile). A bot's `email_draft_create` result becomes a card like Grok Bot's, even with work rows hidden:
  the subject, From, "In reply to", editable To and Cc (placeholder `name@example.com`), the editable body with
  the bot's signature under it, attachments as file cards (click one to open the file viewer), and a footer with the rules menu (**Allow
  recipient**, **Needs approval**, **Disable drafts for <bot>**, **Manage rules**) on the left and **Discard**
  / **Send** on the right. **Send** sends what the card shows, once (a double click, a lost reply or a bot
  edit in between never sends twice); then "Sent · <time>", read-only. A failure shows the error with
  **Retry**. The card reads and writes the draft on the bot's own gateway and route (a remote bot's mail is
  sent by its machine): `plugin.email-drafts.api`, or `/email-drafts api …` through `slash.exec` on a gateway
  without plugin RPC. Without the plugin the bot has no draft tool, and the agent-cards `draft-email` card
  (below) still works.
- **What bot output can do on its own.** A card row shows the message it sends under its label when the two
  differ. A web image in a reply (`![…](https://…)`) is not fetched until you click **Load** on its
  "Image from <host>" placeholder; files from the bot's own machine show at once. A connection's
  **Sign in** opens only `https:` links (and `http:` to this machine); any other link is shown as text.
- **Toolsets.** For Desktop chat a bot needs the **`file`** toolset (to write card files) and the
  **`clarify`** toolset (to ask question cards). Check them under **Skills, tools and model** in the
  profile panel.
- **Running chats.** A chat started before you installed the override or the skill keeps its old mode until
  its session restarts (start a new chat, or restart the bot).

To make a bot use cards well, add this to its `SOUL.md`:

```text
When to show a card (Hermes Desktop chat only):
1. A choice or a yes/no confirmation: ask with the clarify tool (a question card).
2. Before anything outward or irreversible (sending, posting, paying, booking, deleting): an approval card, then wait.
3. A job that takes more than about a minute: one task card, kept up to date.
4. Everything else: plain text. On Slack, Telegram or the CLI, never write a ::card line.
```

Cards are drawn only in the open Bot Chat of this override. Group rooms, other surfaces and other channels
show the `::card` line as plain text.

## Supported Hermes version

Built and checked against **Hermes Agent `2bd378ed1b`** (Desktop plugin SDK, gateway contract and Bot
Mode source at that commit). It reads private Bot Mode details (its roster cache key, the stock tab's DOM attribute and pane id; once,
the retired Bot Sections plugin's storage to copy a layout in) and classifies gateway errors (`prompt.submit`, steer, slash
commands, rewind, title) from that commit's gateway source, all in one module (`src/core/outcomes.js`):
only a documented refusal raised before anything ran authorizes a fallback or a second write. There is no pinned upstream contract suite yet, so
on any other Hermes version treat it as unverified: turn it off (palette toggle) if Bot Mode misbehaves.
It is a preview, not live-qualified (see [PARITY.md](PARITY.md)). Every Hermes-facing change is tested by
loading the built `plugin.js` the way Hermes's runtime loader does (`test/hermes-loader.mjs`, one harness
for every `test/loader-*.test.mjs`): a smoke test renders every surface, with and without the SDK's dialog
and menu parts, and a click-through drives roster → chat → bot switches → profile → every dialog.

## Sending: never twice

Every message carries a submission id, as Bot Mode's do. A message is sent again only after Hermes
definitely refused it (the draft comes back to the composer, or the bubble offers **Retry**), or, when the
outcome is unknown, under the **same** submission id, which Hermes recognises and never runs twice. A
gateway that does not take submission ids gets the message once without one; if that outcome is unknown,
the override never offers to send it again: it reads the chat history for it (read-only, also via **Check
again**). Group-chat posts follow the same rule with their event id.

## Background work and the 30-minute cap

A chat on a pooled (secondary) connection holds that connection open with one lease while its Chat tab
shows it. Closing the tab or switching bots releases it at once when nothing is running. A send in flight
or a running turn keeps the chat attached in the background until it settles, **at most 30 minutes**; then
it is disposed even if the turn is still running. This is a resource cap, not a promise: releasing the
last lease on a pooled connection can let the gateway reap the runtime, so work that runs past the cap
after you closed its tab may stop. Keep the Chat tab open (or use Hermes Bot Mode) for long jobs. Turning
the override off disposes every chat at once.

## Install

The kit's root `install.sh` installs it with the other desktop plugins (skip it with `KIT_SKIP_GROKBOT=1`)
as `~/.hermes/desktop-plugins/grokbot-override/plugin.js`, switched **on**: it is the kit's main plugin.
**Grokbot Override: toggle** switches back to stock Bot Mode and the choice is remembered in the
override's plugin storage, so a toggle you have already set wins over the default (an install from before
2026-11-10, which started off, stays off if you switched it off; one never toggled starts on). Reload
plugins or restart Hermes Desktop after installing.

By hand: copy `plugin.js` to `~/.hermes/desktop-plugins/grokbot-override/plugin.js`. The folder name must
stay `grokbot-override` (it is the plugin id).

`plugin.js` is self-contained for licensing too: its leading `/*!` comment carries the full MIT texts (this
kit, Hermes Agent and the layout CSS in `src/ui/styles-ref.ts`), the full Apache License 2.0 text and the
Rakazo attribution and modification note, so copying the one file passes on everything its recipients are
owed. The same texts sit beside it in this folder (`LICENSE-APACHE-2.0`, `LICENSE-HERMES-AGENT-MIT`,
`LICENSE-THIRD-PARTY-MIT`, `NOTICE.md`) and the kit's root `LICENSE`.

## Build and test

```bash
cd grokbot-override
npm ci                 # esbuild, react and react-dom (dev only)
npm run build          # src/ -> plugin.js (commit it)
npm run check          # fails if it is stale
npm test               # node:test; the render, app-layer and loader smoke tests need `npm ci`
node dev/preview.mjs out/   # fixture-data preview pages (HTML + SVG)
node dev/preview.mjs out/ --live   # framed like the live window, plus avatars-sheet.html
```

The pictures in `screenshots/` are screenshots of `--live` pages with demo data: `light-hero.html` and
`dark-hero.html` (`light.png`, `dark.png`), `light-cards-demo.html` / `dark-cards-demo.html` (the cards),
`light-new-line.html` and `dark-new-line.html` (the NEW line and footer), and `light-slack-connect-new.html`,
`light-slack-connect-connected.html` and `light-slack-connected.html` (the Add to Slack strip).

`node build.mjs --out <file>` writes the bundle to another file. `--probe` additionally runs the
read-only self-check once, six seconds after load.

## Licences

MIT, except the Rakazo-derived palette, type scale and colour maths (Apache-2.0, see `NOTICE.md` and
`LICENSE-APACHE-2.0`), small ports from Hermes Agent (MIT, Nous Research, see `LICENSE-HERMES-AGENT-MIT`)
and the layout CSS in `src/ui/styles-ref.ts` (MIT, see `LICENSE-THIRD-PARTY-MIT`). The avatar shapes are
original to this kit.
`build.mjs` embeds all of these texts in `plugin.js`.
