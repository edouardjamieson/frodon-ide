# Decision log

Every decision with a consequence for the architecture, newest first.

A decision belongs here when undoing it would mean changing more than one file
— a boundary, an ownership rule, a file format, a dependency, a refusal. Not
every design choice: the ones a future reader would otherwise re-litigate
because the reasoning is not visible in the code.

**Writing an entry.** Copy the template at the bottom, put it directly under
this paragraph, and give it the next number. Keep the four fields. A decision
that is later reversed is not deleted — its status becomes `superseded by
ADR-NNNN` and the new entry says what changed.

Entries 0001–0027 were reconstructed on 2026-10-17 from the docs, the source
comments and the git history. Their dates are the commit that introduced them;
their reasoning is the reasoning recorded at the time, not reconstructed.

---

### ADR-0055 — A markdown page's width is the file's, kept in the user config by path

**When** 2026-12-06 · **Status** active · **Touches** editor, settings

**What.** Each markdown file remembers how wide its page runs — readable,
wide or full — as `markdownWidths` in `~/.frodon/config.json`, a map from
absolute path to width. Only choices are stored, the newest two hundred.

**Why.** The width a page wants belongs to the page: a changelog reads best
in the measure, a doc of wide tables wants the tile. One switch for every
page was the first shape and was rejected, because it had to be flipped back
whenever the other kind of file came up. A per-window flag like
`markdownSource` would not survive a restart or follow the file to another
pane. A project setting would put one person's reading habits in a pull
request. A file of its own under `~/.frodon/` (ADR-0023) would have needed a
channel, a reader and a writer, where the user config already has a
sanitizer, a debounced save and a restore — and a width is a choice like the
others there.

**How.** `sanitizeMarkdownWidths` in `shared/config.def.ts` drops anything
that is not a path and a width, drops the default, and keeps the last
`MAX_REMEMBERED_PAGE_WIDTHS` entries. `useMarkdownWidth(path)` in
`lib/config` re-adds a choice at the end of the map so the cap drops the
oldest. The editor sets `--md-page-width` on its host element from
`MARKDOWN_PAGE_WIDTHS`, and `editor.theme.ts` reads it as the column's
`max-width`. Main never opens these paths.

**Cost.** A file renamed or moved forgets its width, and the same file in two
worktrees is two entries. There is no default width for files never chosen.
The user config grows by a path per widened file, which is why it is capped.

---

### ADR-0054 — A renamed conversation's name is written into the agent's own record

**When** 2026-12-06 · **Status** active · **Touches** agent

**What.** A conversation renamed from its tab, and not a favorite, has the
name written into the agent's store through the driver's `rename` — for
Claude, the `custom-title` entry its own `/rename` appends. It is the one
thing Frodon writes there. A favorite's name stays Frodon's, in
`agent-favorites.json`, and is not written through.

**Why.** A name held only in the renderer's store dies with the tab: a
conversation closed and found again in Recent would come back under
Claude's generated title, and a rename that does not survive the tab
closing reads as broken. Keeping a second file of names keyed by session
was the alternative, and was rejected for ADR-0044's reason — a second
store to disagree with the agent's, and one the terminal's `claude --resume`
would never read. Writing a favorite's name through as well was rejected:
the favorite is Frodon's curation, and its rename in the sidebar should not
be a write into another program's files.

**How.** `AgentDriver.rename(cwd, session, name)`, called by
`renameConversation` in `main/agent/agent.service.ts` from `agent:rename`,
which names the conversation by its tab id so no session token crosses.
Claude's driver checks `getSessionInfo` first: a conversation nothing has
been said in has no file, and appending would create one holding only a
title. Main keeps such a name as `unwrittenName` and writes it when the
first turn ends.

**Cost.** Frodon now writes into `~/.claude/projects/`, which until this it
only read — and appends to a file the running CLI is appending to as well.
Each append is one line, which is what makes that safe enough; a driver for
an agent whose record is not append-only would have to be more careful. A
name cleared in the tile stays in the agent's record, which has no unset.

---

### ADR-0054 — A page's DevTools are a native view laid over its tile

**When** 2026-12-06 · **Status** active · **Touches** browser

**What.** The DevTools button docks a page's DevTools in an empty pane under
the page instead of opening a window. Main creates a `WebContentsView` per
opening, points the guest's DevTools at it with `setDevToolsWebContents`,
and adds it to the OS window; the renderer measures the pane every frame and
tells main where to put the view, or to hide it.

**Why.** A detached DevTools window is the wrong shape beside a tile, and a
guest cannot use the docked modes. The design that would have kept this in
the renderer — a second `<webview>` for the DevTools, as Electron's docs
show — loads the front end and never connects it (learned.md). A
`WebContentsView` does connect, and it is a main-process object, so main
owns it and the renderer only says where. Moving the page itself into a
`WebContentsView` too was not considered worth it: the page as a DOM element
is what lets the device preview scale it, the bookmark drawer slide over
it, and every overlay in the IDE draw on top of it.

**How.** `main/browser/devtools.service.ts` — `openDevtools`,
`placeDevtools`, `closeDevtools` behind three `browser:devtools-*` channels,
which name the guest by its `WebContents` id and are honoured only for a
`webview` guest of the asking window. The pane and its frame loop are in
`components/modules/browser/browser.hook.ts`; `visibleBounds` hit-tests a
3×3 grid of points across the pane and reports null when anything else is
on top — a dialog, the picker, a menu, a tab in front. A click in the view
is sent back as `browser:devtools-focused` so the tile takes the focus, and
the IDE's chords are forwarded from it as from a page, except `mod+f` and
`mod+p`, which the DevTools use themselves.

**Cost.** A native view is drawn over every DOM element, so anything the IDE
draws over the pane has to make the DevTools disappear rather than sit on
top of them; a partial overlap that misses all nine points draws under the
view. While open, the pane costs a measurement and nine hit-tests a frame.
Bounds lag the DOM by one IPC hop, which can show while a splitter is being
dragged. The pane's height is fixed at 45% of the tile.

---

### ADR-0053 — The keybinding table is shared, and main catches its chords in web pages

**When** 2026-12-06 · **Status** active · **Touches** keybindings, browser

**What.** `DEFAULT_KEYBINDINGS`, `CommandId` and the chord matching moved from
`renderer/src/lib/keybinding/` to `shared/keybinding.def.ts`. Main listens to
`before-input-event` on every `<webview>` guest, swallows a key that matches
the table, and sends the window `keybinding:command` with the command it
names; the window runs it from `useCommands`.

**Why.** A key pressed while a page has the focus is delivered to the guest
`WebContents` alone — the embedder's document never gets a `keydown`, so the
capture-phase registry of [ADR-0021](#adr-0021--one-capture-phase-listener-named-commands-and-a-hand-built-menu)
cannot hear it, and every shortcut died the moment you clicked into a page.
`before-input-event` is the only hook that sees the key first, and it is
synchronous: whether the page gets the key has to be decided before the
handler returns. Forwarding every key to the renderer and letting it decide
was rejected for that reason — by the time it answered, the page would have
had the key — and for the cost, an IPC message per keystroke typed into any
form. Registering the chords as menu accelerators was the other way, and was
rejected because a menu accelerator fires everywhere in the window and would
take the keys away from the registry for the IDE's own document, which is the
problem ADR-0021 solved by building the menu by hand.

**How.** `forwardShortcuts` in `main/browser/shortcut.service.ts`, attached in
`did-attach-webview` beside `routePopups`. `chordOfInput` reads Electron's
`Input` the way `chordOfEvent` reads a DOM event. The renderer modules
re-export the shared table, so nothing outside `lib/keybinding/` moved.

**Cost.** The table is now in a file both bundles compile, so a binding that
ever needs something renderer-only to decide whether it applies cannot be
expressed there. A page loses every chord the IDE claims, including ones it
would have used itself — a web app's own `mod+p` or `mod+s` is gone while it
is in a tile. And a command runs on the window's `focusedId`, which a guest
updates through its `focus` event; a chord pressed in a page that never took
DOM focus would act on whichever tile had it before.

---

### ADR-0052 — A development build keeps its own `~/.frodon-dev`

**When** 2026-12-06 · **Status** active · **Touches** settings, project, boards, bookmarks, workbench, updates

**What.** Under `pnpm dev`, everything [ADR-0023](#adr-0023--everything-that-outlives-a-window-lives-under-frodon-owned-by-main)
put in `~/.frodon/` goes to `~/.frodon-dev/` instead — config, recents,
layouts, bookmarks, agent favorites, local boards, downloaded updates. The
first launch with no such directory copies the five JSON files across. The
app also names itself "Frodon Dev". Worktrees and the in-project `.frodon/`
stay shared.

**Why.** Frodon is developed from inside Frodon, so two versions run at once
and wrote the same files. The user config is the one that lost: its
sanitizer drops keys it does not know, so a save from either build erased
whatever only the other build understood, and the theme and the icon kept
resetting. The userData directory was already split for the single-instance
lock (learned.md); this finishes the job. Teaching the sanitizer to keep
unknown keys was the other way, and was rejected — it fixes the config and
leaves the layouts and recents with two writers, and it weakens the rule that
a write only writes what it understands. Copying on first launch rather than
starting empty is so `pnpm dev` opens onto your projects and theme, not a
stranger's Frodon.

**How.** `frodonHome()` in `main/home/` is the one place the directory is
chosen, from `is.dev`; every reader of the home directory joins onto it.
`FRODON_DIRNAME` still names the in-project directory. `seedDevHome` runs in
`main/index.ts` before `whenReady`, so it lands before the first reader.
`worktreesRoot` deliberately stays on `~/.frodon/worktrees`: a worktree is a
checkout git knows by its path, and removal is only allowed under that root.

**Cost.** A dev build is no longer a preview of your real setup: a setting
changed in one does not reach the other, and the copy goes stale from the
first day. Deleting `~/.frodon-dev` is the only way to refresh it. A local
board drawn in dev stays in dev.

---

### ADR-0051 — The agent's own list of conversations is offered, in a tab of its own

**When** 2026-11-22 · **Status** active · **Touches** agent, sidebar

**What.** The Agents view has a Recent tab listing the conversations the
agent kept for the project, newest first, asked of the agent on every
listing through `agent:recent`. Frodon still keeps no list of its own. Any
row can be reopened, and made a favorite from its menu.

**Why.** [ADR-0044](#adr-0044--a-favorite-conversation-is-a-pointer-into-the-agents-own-store)
built this list under the favorites and dropped it: every terminal `claude`
in the project is on it, and mixed in with the favorites it was the clutter
they exist to avoid. Two things changed. ADR-0050 made Stop a normal act,
and a conversation stopped without being marked first had no way back but
`claude --resume`. And the view gained tabs, so the list can sit behind its
own instead of between the favorites. Keeping a list of Frodon's own
conversations in `~/.frodon/` was the other way, and was rejected for
ADR-0044's reason: it would be a second record disagreeing with the agent's,
and would leave out what was had in a terminal.

**How.** `AgentDriver.recent(cwd, limit)`; Claude's calls the SDK's
`listSessions` with `includeWorktrees: false`, since `history` looks in
`cwd` only and could not reopen what another checkout filed. `listRecent` in
`main/agent/agent.service.ts` merges the drivers and cuts to `RECENT_LIMIT`.
The renderer's `useRecentConversations` asks again when a conversation here
starts, ends a turn or stops, or the favorites change.

**Cost.** Every listing reads the agent's folder for the project, which
grows with every session ever had there; `listSessions` is bounded by the
limit but not by how much it reads to sort. The list is as throwaway as
ADR-0044 said — it is behind a tab, not cleaned up. A conversation had in a
terminal appears only when something here prompts a new listing.

### ADR-0050 — A conversation outlives its tab; the window decides when it ends

**When** 2026-11-22 · **Status** active · **Touches** agent, workbench, sidebar

**What.** Closing an agent tab hides the conversation and leaves its agent
running. A conversation starts when its id first appears in a tab and ends on
a Stop, on its window closing, on the window changing project, or — when
nothing was said in it, or it was asleep or already ended — with the last tab
that showed it. The transcript stays in the renderer's agent store
throughout, and the sidebar's Agents view lists every running conversation.

**Why.** A tab's mount was the conversation's lifetime, `useTerminal`'s shape,
which made closing a tab the only way to put an agent out of sight and also a
way of killing one halfway through a change. Several agents at once only
works if one can be set aside without being lost. Two places for the
lifetime were considered. **Main**, keeping each live conversation's events
so any window could draw it, would also let a conversation outlive its
window — and would reverse "Frodon stores no transcript" for a second copy of
everything every agent said, held in the process that does the file IO. **The
renderer's store**, which already held the transcript of every tab, needed
only the decision moved out of a component: no new channel, no copy. Chosen
for now, because the next step planned — switching worktrees inside one
window — makes outliving the window matter less.

**How.** `beginConversation`, `endConversation` and `worthKeeping` in
`renderer/src/lib/agent/agent.hook.ts`; `useConversationLifetimeEffect`,
`useShowConversation` and `useStopConversation` in
`renderer/src/lib/window/window.hook.ts`, which is where both stores are in
reach. `openAgent` takes an existing id, to put a running conversation back in
a tab. The Agents view is `components/modules/workbench/sidebar/agents/`.
Main's registry is keyed by `keyOf(senderId, id)`, because the lifetime
change made a collision between two windows' `c1` easier to reach — see
[learned.md](learned.md).

**Cost.** A conversation still dies with its OS window, tab or no tab, and
the Agents view shows only its own window's. A running conversation with no
tab is a process nobody is looking at: the rail's dot is the only signal it
is waiting, and only while Frodon is in front. An agent that was not a
favorite and is stopped is reachable again only through the Recent list —
see [ADR-0051](#adr-0051--the-agents-own-list-of-conversations-is-offered-in-a-tab-of-its-own).

### ADR-0049 — A split's shares live in the tree, not in the panel library

**When** 2026-11-22 · **Status** active · **Touches** workbench

**What.** Each split in `WindowTree` carries `sizes`, the percentage each
child holds, and the saved layout carries the same array. Every tree
operation decides what happens to the shares; `react-resizable-panels` is
handed them as a `defaultLayout` and reports a finished drag back through
`resize`. Absent means equal shares, so a layout written before this opens as
it always did. This revises the sentence of ADR-0048 that left sizing to the
library.

**Why.** The library keys sizes by panel id, and a panel's id is derived from
what is in it: a window `w2` is the panel `w2`, and once it is split it is
`split-w2`. A group that finds a panel set it has never sized gives every
panel an equal share, so splitting the narrow window of a 70/30 pair put the
pair back at 50/50. Keeping panel ids stable across a split was the smaller
fix and only covers half the cases — a window dropped on a left edge makes a
split whose first window is the new one, and its key changes regardless — and
it still could not say what a split *should* do to sizes: halve the window
being split, not rebalance its row. With the shares in the tree, that is
written once, in `normalizeTree`, where a split flattened into its parent
hands its children the slice it held. Saving them came free, which closes the
gap the workbench doc had listed: splitters now survive a quit.

**How.** `WindowSplit.sizes` in `lib/window/window.def.ts`, read through
`sharesOf`. `normalizeTree` scales a flattened split's shares into its
parent's; `closeGaps` gives a removed child's share to the sibling before it,
and is shared by `filterTree` and `snapshotOf`. `insertBeside` makes a
`[50, 50]` split, `insertAtEdge` gives a window joining a same-axis split an
equal share, matching the drop outline. `Slots` in
`window-manager.component.tsx` keys each group by its panels so a changed set
remounts at the tree's shares, and writes back only `isUserInteraction`
layouts. `sanitizeSizes` in `main/layout/` keeps shares only when every child
survived, rescaled to 100.

**Cost.** A splitter drag now changes the store, so it re-renders the slot
tree once at the end of the drag and triggers a layout save — once per drag,
not per frame, because `onLayoutChanged` waits for the pointer to lift. Every
new tree operation has to think about shares, or it falls back to equal ones
by way of `sharesOf`; nothing fails to compile if it forgets. A group whose
panel set changes remounts, which is free only because the panels are empty
(ADR-0041).

### ADR-0048 — Windows sit in a split tree, and splitting is limited by size

**When** 2026-11-12 · **Status** active · **Touches** workbench, keybindings

**What.** Where the windows sit is a tree, `WindowTree` in
`lib/window/window.def.ts`: a leaf names a window, a split divides its box
among two or more children along one axis. It sits on the store as `tree`,
beside `windows`, which stays a flat list of what each tile holds. No window
carries a position. A window can be split when both halves would be at least
`MIN_TILE_WIDTH` by `MIN_TILE_HEIGHT` — 320 by 180 pixels — and the workbench
holds at most `MAX_WINDOWS`, sixteen. The saved layout is the same tree,
version 2 of `layouts.json`.

**Why.** [ADR-0008](#adr-0008--windows-are-a-flat-rowcol-list-and-the-layout-is-derived)
gave each window a `row` and a `col`, and `rowsOf` drew every row full width.
That model has no way to say "split this window downwards": splitting the left
of two side-by-side windows down made a new full-width row, and the right one
lost half its height for a split it had nothing to do with. Raising the caps
would not have helped — the model could split a row into columns and never a
column into rows. A per-layout orientation flag ("columns of rows") fixes the
two-window case and breaks again at the third level of nesting.
`react-resizable-panels`' own `Grid` was rejected too: its cells span shared
gridlines, so a splitter moves an edge across the whole grid rather than
between two neighbours. The tree is what tmux, i3 and VS Code use, and it
maps one split to one panel group with nothing left over.

The size limit replaces a shape limit for the same reason. Three columns was a
judgement about how narrow a line of code can get, written in a unit that
only held on one screen size; a pixel minimum says it directly, lets a big
monitor hold more and a small window hold fewer. The count ceiling is for the
file, not for the screen: a hand-edited layout with two hundred tiles in it.

The windows stay out of the tree's leaves because their order is
load-bearing: the tile layer draws them in that order, and a tile moved in the
DOM reloads its page ([ADR-0041](#adr-0041--windows-are-drawn-in-one-flat-layer-over-empty-panels)).
That layer is also what made the tree affordable at all — the panels are
empty, so rebuilding them after a split or a move remounts nothing worth
keeping.

**How.** `window-tree.service.ts` holds the pure arithmetic: `splitInTree`,
`removeFromTree`, `moveInTree` and `planMove`, `heirOf` for where focus goes
on a close, `spawnSite` for where a routed `open*` puts a new window, and
`minExtent` for each panel's pixel `minSize`. Every change runs through
`normalizeTree` — no split of one, no split inside a split of the same axis —
rather than each operation keeping the tree normal by hand. Room to split is
measured in `useTileLayout` and kept as booleans in `window-size.store.ts`,
written only when one flips; the same pass keeps each tile's box outside the
store for `windowBeside`, which now finds the keyboard's neighbour by
geometry. Main validates the tree node by node and migrates a version 1 entry
— rows top to bottom, each a split of its windows — in `migrateRows`.

**Cost.** Layout logic is recursion over a tree where it was arithmetic on two
integers, and "the window above" is a geometric question asked of measured
boxes, so it has no answer before the first paint. Whether a window can split
depends on pixels, so the same layout allows a split on one monitor and
refuses it on another, and an OS window shrunk after the fact can leave
panels whose minimums no longer fit — the library clamps them until it grows
back. A drop on a window's edge asks that window's room before the dragged
one leaves, so a drop that would just have fitted is sometimes refused.
Splitter positions are still not stored; the tree is now the place they
would go.

---

### ADR-0047 — An agent in a tile reaches the workbench through an in-process MCP server, and only its own window

**When** 2026-11-09 · **Status** active · **Touches** agent, editor, workbench

**What.** A conversation's driver registers Frodon's own tools with the agent
as an SDK MCP server living in main's process: `editor_state` (the tabs, the
focused pane and the selection in the conversation's window) and `open_file`
(show the person a project file at a line). Both are pre-allowed. Each
conversation gets its own server, bound to its own window and project.

**Why.** ADR-0027 parked an MCP server for agents in a *terminal* because
reaching them meant a socket with a lifecycle, a fourth build output and a
shipped dependency. A tile's agent is driven by the SDK in main, which takes
an in-process server as an option: none of those costs exist on this path.
And the value is different here. In a terminal, `open_file` saved `mod+p`;
beside a conversation, "what does this do" with a block selected is the most
natural question there is, and without the tool the agent cannot see what
"this" is. Pushing the selection to main on every move was rejected: a
structured clone per keystroke for something read a few times a
conversation. So main asks the window when the agent asks main.

**How.** `workbenchServer` in `agent-claude.service.ts` defines the tools
against `AgentHost.workbench`, which the registry implements with
`agent-workbench.service.ts`: `readWorkbench` sends
`agent:workbench-request` to the conversation's window and waits for
`agent:workbench`, accepting the answer only from that window and cleaning
it field by field; `showFile` resolves the agent's path against the project,
refuses anything outside it or not a file, and sends `agent:open-file`. In
the renderer, `useAgentWorkbenchEffect` answers from the window store and
`selectionOf`, which reads each editor tile's CodeMirror state through a
reader the tile registered with `provideSelection`.

**Cost.** Main now asks a window a question and waits for the answer — a
shape the IPC layer did not have, with a timeout to tune and a window that
may be busy. The tools are worded for Claude and pre-allowed, so a driver
for another agent has to offer its own equivalent or go without. Boards and
terminals are not reachable yet; each would be another tool and another
thing for the window to answer. (Since 2026-11-09 they are: `terminal_output`,
`show_in_git`, `list_boards`, `read_board` and `draw_on_board` join the two,
over the same question-and-answer, now typed by `AgentWorkbenchAsk`.)

### ADR-0046 — A reply is parsed by the editor's markdown parser and drawn as React elements

**When** 2026-11-08 · **Status** active · **Touches** agent, editor, theme

**What.** An agent's reply is parsed with `@lezer/markdown` (GitHub's
dialect) and its syntax tree is turned into React elements by hand. No HTML
string is produced or injected at any point, and no markdown library is added.
Code blocks are highlighted with the editor's grammars, through the same tag
table the editor colors with.

**Why.** The usual answer is `react-markdown` with `remark-gfm`: a dozen
packages of unified/micromark for something the bundle already contains,
since CodeMirror's markdown mode is built on `@lezer/markdown`. The other
usual answer, `marked` into `dangerouslySetInnerHTML`, puts the agent's words
— and whatever web page it quoted — one sanitizer bug away from markup in the
window that holds the preload bridge. Walking the tree means an unknown node,
raw HTML included, can only ever come out as its source text. Sharing the
parser also means a reply and a `.md` file opened in the editor agree on what
a table or a task list is.

**How.** `components/modules/agent/agent-markdown.service.ts` holds the parser
(`parser.configure(GFM)`), the highlighter and `grammarFor`, which finds a
fence's grammar in `@codemirror/language-data`.
`agent-markdown.component.tsx` walks the tree: block nodes to elements, the
text between inline nodes as text, marks to nothing. `SYNTAX_TAGS` in
`lib/theme/theme.constant.ts` is the one map from highlight tags to the ten
syntax groups; the editor turns it into a `HighlightStyle` with the theme's
colors, a code block into classes over `--fd-syntax-*`. Links never navigate:
a web address goes through `window.open` to the person's browser, a path to
the editor.

**Cost.** Every node the dialect has needs a case written for it, and a
construct nobody wrote one for shows as its source rather than degrading
gracefully into something close. Lezer's tree is a parse for editing, not for
rendering — table alignment, reference-style links and HTML entities beyond a
handful are not handled, and each would be more code here rather than a
version bump of a library that already does it.

### ADR-0045 — A message attaches project paths, or images handed over, and nothing else

**When** 2026-10-31 · **Status** active · **Touches** agent

**What.** An agent message can carry two kinds of attachment: a file or
folder inside the project, sent as a path for the agent to read, and an
image pasted or dropped into the composer, sent as base64 in an image
block. Paths outside the project are never attached, and there is no
system file dialog.

**Why.** A native picker was the first plan and was dropped before it was
built: it offers the whole disk, it reads as a different app's window, and
reading a file main was told about by the renderer would have needed tokens
minted in main to keep the rule that the renderer never names a path main
reads. Limiting paths to the project removes that problem — main reads
nothing, it only checks the path resolves inside the project and passes it
on — and matches what an agent working in the project can use. Images are
the exception that earns its own shape: a screenshot has no path, and the
agent seeing it is the point. Inlining file contents was rejected because
the agent already reads files with its own tools, and a folder cannot be
inlined at all.

**How.** `AgentAttachment` in `shared/agent.def.ts`; `agent:send` carries a
list, cleaned by `cleanAttachments` in `main/agent/agent-attachment.service.ts`
against the asking window's root; `AgentRun.send` takes the cleaned list,
and Claude's `contentOf` turns it into a text block and image blocks. The
composer's picker is `AttachPicker`, over `collectFiles` with folders.

**Cost.** Something outside the project — a log in `/tmp`, a design export
in Downloads — can only be shown as an image or copied in first. Images
cross IPC as base64, up to 5 MB each and twenty attachments a message, and
are held in the transcript store for the life of the tab.

---

### ADR-0044 — A favorite conversation is a pointer into the agent's own store

**When** 2026-10-31 · **Status** active, its refusal of a recent list revised by [ADR-0051](#adr-0051--the-agents-own-list-of-conversations-is-offered-in-a-tab-of-its-own) · **Touches** agent, workbench

**What.** Frodon stores no transcripts. A conversation the person marks a
favorite is recorded as `{ kind, session, name, addedAt }` in
`~/.frodon/agent-favorites.json`, filed by project root; `session` is the
driver's own token, opaque to everything but that driver. Reopening one
starts the agent with that token and replays its history from the agent's
store. Nothing is a favorite unless somebody marks it, and a session is
open in at most one tab across every window.

**Why.** Claude Code already writes every conversation to disk, so a copy
in Frodon would be a second store to disagree with the first and a second
place for something private to sit. Saving every conversation by default
was rejected because the agent's list is long and mostly throwaway, and the
point of a favorite is the curation; offering the agent's own recent list
under the favorites was built and dropped for the same reason — it filled
with every terminal session in the project. Putting tokens in the layout
file, restoring whichever tabs were open, was rejected as the first step:
it would start an agent per tab on every launch. The file is in the home
directory rather than the project's `.frodon/`: a token points into this
machine's `~/.claude`, and committed it would point a teammate at nothing.
"Open at most once" is main's to enforce because only main sees every
window's conversations; two tabs on one session are two agents writing over
each other.

**How.** `AgentDriver` gains `lastActive(cwd, session)` and
`history(cwd, session)`; `AgentRun` gains `session`, which Claude's driver
picks itself (`sessionId`, or `resume`) so it is known before the first
reply. `startConversation` takes `resume`, asks `history` in the asking
window's project, emits it ahead of `started`, and refuses a session another
conversation holds. `revealConversation` and the `agent:reveal` handler
bring forward and raise the window holding one. The list lives in
`main/agent/agent-favorite.service.ts`, and every change is broadcast as
`agent:favorites-changed`. `isSessionToken` in `shared/agent.def.ts` bounds
what a token can be on both sides.

**Cost.** A favorite lives only as long as the agent keeps it — Claude's
default is 30 days — and is then shown as gone, with no way back. Reopening
a long conversation replays all of it across IPC at once, and its first new
turn is uncached and so costs more than a fresh one. Open tabs still do not
survive a restart. A conversation never marked can only be reopened from a
terminal.

---

### ADR-0043 — An agent is found on the machine, never shipped with the app

**When** 2026-10-29 · **Status** active · **Touches** agent, updates

**What.** Frodon drives the agent the person already installed — `claude` on
their login shell's `PATH` — and packages no agent binary of its own. The
Agent SDK is a devDependency, bundled into main as JavaScript, and is pointed
at the installed executable with `pathToClaudeCodeExecutable`.

**Why.** The SDK's own binary is 276 MB on arm64 and 287 MB on x64, against
an app of roughly 250 MB; Codex's is 363 MB. Bundling would double the app,
and because the updater downloads the whole zip, every Frodon release would
re-download the agent too. It would also tie the agent's version to Frodon's
release cadence — the SDK was at 0.3.312 when this was written — and the
release job cross-packages x64 on an arm64 runner, where pnpm installs only
the host's optional binary. Using the installed copy means the tile runs the
same agent, login and settings as `claude` in a terminal tile. Rejected for
now rather than forever: a copy Frodon downloads into
`~/.frodon/agents/<kind>/<version>/` from the npm platform package, verified
against its sha512 and pinned to the SDK's version — which would also fix the
version-drift cost below. The resolution order planned for it is an explicit
user setting, then `PATH` if compatible, then the managed copy.

**How.** `locate` in each driver, over `findExecutable` and the
`loginEnvironment` probe in `main/agent/agent-environment.service.ts`. The SDK
sits in `devDependencies`, so `externalizeDepsPlugin` leaves it to Vite and
electron-builder never sees its optional binaries. Main's bundle grows from
120 KB to 1.2 MB.

**Cost.** Without `claude` installed, the tile can only say so — a fork of
Frodon needs Claude Code to use it. The SDK and the installed CLI are
versioned separately and talk a protocol, so an update on either side can
break the other. Since 2026-11-09 `locate` compares the installed version
with the SDK's `claudeCodeVersion`, read at build time, and the tile warns
when they are a major or minor apart; it warns, and does not refuse, since a
newer CLI usually still speaks an older protocol. Installing an agent into a
directory new to `PATH` needs a restart, because the shell is asked once.

---

### ADR-0042 — The chat tile speaks one vocabulary; each agent gets a driver

**When** 2026-10-29 · **Status** active · **Touches** agent, workbench

**What.** Conversations with coding agents cross the boundary as
`AgentEvent`s from `shared/agent.def.ts`, which describe what happened — text,
an action and its result, an approval, a turn ending — and never which agent
did it. Each agent has a driver in `main/agent/` that translates its protocol
into that vocabulary, and nothing else in the app knows an agent's names.

**Why.** Claude Code is the first agent and Codex is the obvious second, and
they disagree on everything a tile would draw: Claude edits with `Edit` and
`Write` and asks per call, Codex applies patches under an approval policy.
Rendering either protocol directly means a tile per agent or a tile full of
`if (kind === …)`. Rejected: calling a model API directly and owning the tool
loop, which would make Frodon a coding agent rather than a host for one —
every tool, context management and transcript storage to build — and would
drift from the `claude` people already run in a terminal tile. Rejected too:
carrying each protocol's events through "in case", which makes every future
driver fill in fields nothing reads.

**How.** `AgentDriver` (`locate`, `start`) and `AgentHost` (`emit`, `ask`) in
`main/agent/agent.def.ts`; `DRIVERS: Record<AgentKind, AgentDriver>` in
`agent.service.ts`, which owns everything driver-independent — the registry,
window ownership, 16 ms batching, approvals as promises. The Claude driver is
`agent-claude.service.ts`, over the Agent SDK. The renderer reduces events
into a transcript in `lib/agent/` and never imports a driver's types.

**Cost.** The vocabulary is a lowest common denominator by construction.
Anything one agent does that the five action kinds cannot express is shown as
`other` until the vocabulary grows, and growing it is a change to every
driver. A change is two strings rather than a diff, because that is what
every agent can produce without parsing. Claude-specific features —
subagent transcripts, slash commands, permission modes — have nowhere to go
without first being given a name every agent could fill.

---

### ADR-0041 — Windows are drawn in one flat layer over empty panels

**When** 2026-10-29 · **Status** active · **Touches** workbench

**What.** The resizable panels hold nothing. Every window is a tile in one
flat layer above them, keyed by id, rendered in store order, and positioned
over its panel by writing its style. Moving a window changes its coordinates
and never its place in the DOM.

**Why.** Windows can be moved now — dragged onto each other, or swapped by
keyboard. Rendered inside its row, a window that changes rows changes parent
and React remounts it, which kills its shells; even reordering inside a row
moves the element, which reloads a `<webview>`. Moving a window would cost the
two things in it most worth keeping. Rejected: a portal into a node created
once per window and appended to the panel, which only relocates the problem —
`appendChild` is still a move and the guest still reloads. Rejected too:
moving only the contents between fixed windows, which remounts the bodies just
the same. It also fixed an older bug: rows are keyed by position, so closing
the only window in a row remounted every row below it.

**How.** `window-manager.component.tsx` renders the panel tree with an empty
slot per window and the tile layer beside it. `useTileLayout` in
`window-manager.hook.ts` measures the slots in a layout effect after every
grid change and in a `ResizeObserver` for splitters and window resizes, and
writes left/top/width/height directly so a splitter drag re-renders nothing.
`moveWindow` in `window.service.ts` keeps the array's order.

**Cost.** Positioning the browser used to do for free is done by hand, and a
new thing that changes a slot's place without changing its size or the grid
would leave a tile behind until the next resize. The tiles sit outside the
panels, so anything that reaches for a window's panel from inside the window
will not find it. And the order of `windows` is now load-bearing: sorting it
anywhere upstream of the tile layer reloads pages.

---

### ADR-0040 — Feedback becomes a GitHub issue the person submits, not a message Frodon sends

**When** 2026-10-25 · **Status** active · **Touches** settings, feedback

**What.** The feedback form does not send anything. Its button opens the
repository's `issues/new` page in the person's browser, with the title, the
details and a block of versions already filled in, and the person submits it
there under their own account. The renderer hands main the three fields; main
builds the URL.

**Why.** There is no server behind Frodon, and the form's Send button had been
disabled since it was drawn because there was nowhere for it to go. An email
relay or an endpoint would be the largest piece of infrastructure the project
owns, built to receive a handful of reports, with a key in the app to abuse.
The issue tracker already exists, notifies, lets someone answer, and is where a
fork's own users would expect to go. Prefilling it keeps the part the form was
good for — the versions nobody remembers to include — and the person sees every
word before it becomes public. The URL is built in main because a channel that
took a URL would open whatever the page asked it to in the system browser.

**How.** `app:report-issue` in `shared/ipc.def.ts` takes a `FeedbackReport`
(`shared/feedback.def.ts`). `main/feedback/feedback.service.ts` re-checks it,
builds `environment()` — the version, `describeUpdate`, platform, Electron,
Chromium, Node, all read in main — trims the details until the URL fits
`MAX_ISSUE_URL_LENGTH`, and calls `shell.openExternal`. The URL opens one of
the issue forms in `.github/ISSUE_TEMPLATE/` (`bug.yml`, `idea.yml`, named by
`ISSUE_TEMPLATES`) and fills its fields by id — `details` and `environment`,
named by `ISSUE_FIELDS` — so a report from the app and one typed on GitHub
arrive in the same shape. The forms declare their own labels, which GitHub
applies to every issue opened from them; a `labels` query parameter would only
be honoured for people with triage rights. The repository is `RELEASE_REPO`
from `main/update/`, so a fork that changes where updates come from changes
where reports go in the same line.

**Cost.** Reporting needs a GitHub account and leaves the app for the browser.
The field ids are a contract between two files in different languages, and
renaming one on either side leaves that field empty with no error. A fork that
deletes the forms gets a blank issue with only the title filled. A long report
is cut to fit GitHub's URL limit, with a note asking for the rest to be pasted
in by hand.

---

### ADR-0039 — A project's `exclude` replaces the defaults, and main applies it as soon as it is saved

**When** 2026-10-25 · **Status** active · **Touches** settings, project, explorer, search, file picker

**What.** `exclude` in `.frodon/config.json` is the whole list of patterns the
tree walk and the watcher skip. Absent, it is `DEFAULT_EXCLUDE`; written, it
replaces that list rather than adding to it. `ALWAYS_EXCLUDED` (`.git`,
`node_modules`, `.DS_Store`, `Thumbs.db`) applies either way. Saving the list
rebuilds the project's matcher and rescans at once, in main.

**Why.** Additive was the alternative, and it leaves a project that ships its
`dist` on purpose with no way to see it short of a negation syntax nobody would
find. Replacing is the rule `absent means derived` already implies: the field
is either the derivation or a choice, never a patch on one. The settings page
starts from the defaults, so the common case — the defaults plus one more — is
still one click, and an edit that lands back on exactly the defaults removes
the key so the project keeps following them. Applying in main rather than
asking the renderer to filter follows from ADR-0005: the tree, search and the
file picker all read the one list main walked, so one matcher change reaches
all of them.

**How.** `excludesOf` and the sanitizer in `shared/config.def.ts`.
`main/session/` creates a project's watcher with
`excludesOf(readProjectConfigSync(root))` — synchronous, so the first tree
already honours it — and `config:save-project` calls `setProjectExcludes`
after a successful write. `setExcludes` in `main/project/project.service.ts`
compares the list first, because every save of the name comes through there,
then swaps `watch.isIgnored` and calls `rescan`. The watcher reads the matcher
through the handle, so it follows the change without being re-armed.

**Cost.** A project with its own list does not pick up a default added later.
Main reads the project's config file synchronously once per project opened.
The recursive watch still covers the whole root — only the filter moves — so an
excluded directory full of writes still costs FSEvents traffic, just not
rescans. There is no personal exclude list yet; it waits for the `.local` layer
in [migration.md](migration.md).

---

### ADR-0038 — A markdown page is decorations over the file, not a block editor beside it

**When** 2026-10-24 · **Status** active · **Touches** editor, keybindings

**What.** A markdown file opens as a page: every block drawn rendered, the
block under the cursor drawn as its source, a `/` menu for inserting blocks.
It is built as CodeMirror decorations over the file's own text in the same
view every other file uses — not as a separate editor with a block model of
its own. `mod+e` flips a window between the page and the plain source.

**Why.** The Notion-shaped alternative — a list of block components, each
holding a fragment of the file and serialising back on save — would have
needed its own answer to every question the editor already answers: one state
per tab, undo, the star, saving, a file rewritten on disk, find, a jump from
project search. And a markdown file round-tripped through a model is a file
reformatted by it: lists renumbered, emphasis normalised, blank lines
collapsed — a diff nobody asked for in a repository. Decorations change what
is drawn and nothing else, so the bytes on disk are only ever what was typed.

Revealing a whole block rather than the cursor's line (Obsidian's unit) is the
block-editor half kept: a paragraph that wraps across four screen lines is
one thing to edit, and so is a table or a fence.

**How.** `editor-markdown.service.ts` (the grammar, the `preview` state field,
`markdownPage`), `editor-markdown-widget.service.ts`,
`editor-markdown-slash.service.ts`, `editor-markdown-html.service.ts`,
`editor-markdown-picture.service.ts` and `editor-markdown.constant.ts` in
`components/modules/editor/`; a `mode` compartment in `editor.hook.ts` that
holds either the page or the code chrome; `markdownTheme` in `editor.theme.ts`;
`markdownSource` in the editor store and `editor.toggleMarkdown` in the
registry. See [features/editor.md](features/editor.md#a-markdown-file-is-a-page).

HTML in the file is drawn as elements, through `DOMParser` and an allowlist
of tags and attributes, never through `innerHTML`. A page is also how you read
a README somebody else wrote, and the renderer holds the preload bridge; the
CSP would stop an inline handler, but an allowlist means nothing has to be
stopped.

**Cost.** The page can only draw what markdown can say: no drag handles, no
blocks moved by the mouse, no columns, and nothing stored that the file does
not hold. Revealing a block shifts its text by the width of its syntax, which a
true block editor never does. The decorations are a state field and walk the
whole tree on each rebuild — see [learned.md](learned.md). And two new
dependencies, `@codemirror/lang-markdown` and `@codemirror/autocomplete`, were
already in the tree through `language-data` but are now ours to keep current.

---

### ADR-0037 — Frodon updates itself by swapping its own bundle, not through Squirrel

**When** 2026-10-24 · **Status** active · **Touches** updates, packaging

**What.** Releases are GitHub releases built by CI on a version tag, and a
running copy updates itself with code of its own in `main/update/`: it reads
a `latest.json` from the latest release, downloads and verifies the zip for
its arch, unpacks it under `~/.frodon/updates/`, and on request quits into a
detached script that swaps the bundles and reopens the app. The build is
ad-hoc signed and not notarized.

**Why.** The obvious tool is `electron-updater`, and on macOS it is a wrapper
around Squirrel.Mac — which refuses any update whose signature does not
satisfy the running app's designated requirement. An ad-hoc signature's
requirement is its own code hash, which no other build can match, so every
update to an unsigned app fails, and only once there is a second version to
update to. The alternative that makes Squirrel work is a paid Apple Developer
account, signing and notarization in CI; that is the right answer for a
product and too much ceremony for an app built for one person's use.

What Squirrel does for an unsigned app comes down to "move a folder once the
process has exited", which is a twenty-line script. The manifest is our own
JSON rather than electron-builder's `latest-mac.yml`, because that file is
only written when electron-builder publishes, and CI publishes with
`gh release create` to keep tokens out of build config.

**How.** `electron-builder.yml` (ad-hoc, `npmRebuild: false`, node-pty
unpacked), `scripts/release.mjs`, `.github/workflows/release.yml`,
`scripts/write-manifest.mjs`; `startUpdateChecks`, `installUpdate` and
`rootsToReopen` in `main/update/update.service.ts`, started from
`main/index.ts`; `UpdateState` across one channel pair and one event. See
[features/updates.md](features/updates.md).

**Cost.** Every person installing has to clear the quarantine flag by hand
once, because Gatekeeper calls an unnotarized download damaged. Updates are
full downloads with no deltas. The releases repository must be public. There
is no Windows or Linux update path, and adding one means a second mechanism
rather than another target. And the swap is ours to get right: a bug in the
script is a bug that can leave someone without an app, which is why it moves
the old bundle aside rather than deleting it first.

---

### ADR-0036 — A project has two roots: where its files are, and where its identity comes from

**When** 2026-10-24 · **Status** active · **Touches** project, worktrees, session, app icon

**What.** `project:tree` answers with a `ProjectTree`: the files, and an
`identityRoot`. Everything path-shaped uses the project root — the tree, the
layout key, where a new file lands. The name, the hue and the icon use the
identity root, which is the project root everywhere except a linked worktree,
where it is the repository's own working tree.

**Why.** "Absent means derived" resolves a project's name from its folder, and
a worktree's folder is named after a branch —
`~/.frodon/worktrees/frodon/web-browser` opened as a project called
*web-browser*, with a hue hashed from that string and an icon reading *W*.
Three wrong answers beside a window giving the right ones for the same
project, which
[ADR-0034](#adr-0034--worktrees-are-git-worktrees-and-every-ignored-file-is-cloned-into-one)
had already decided is one project.

Two cheaper fixes were available and both are worse. **Writing the name into
the worktree's `.frodon/config.json`** stores a derivation, which
[ADR-0025](#adr-0025--settings-are-two-files-and-absent-means-derived) refuses
— and that file is tracked, so it would arrive in a pull request. **Reading
the parent's config instead of the worktree's** fixes the name and moves the
problem: `config:save-project` would then write outside the checkout you are
in, showing up as a modification in a *different* worktree. The identity root
leaves both files alone and changes only which directory the existing
resolvers are pointed at.

A path and not a resolved name, because **no derivation crosses the
boundary** — the rule in `docs/features/project.md`. Main says which directory
to ask about; the renderer runs the same three resolvers it runs on the five
projects in the launcher.

**How.** `ProjectTree` in `@shared/project.def`, resolved by `primaryWorktree`
in `main/worktree/` from `--git-common-dir`, whose parent is the checkout that
owns the shared `.git`. Both answers come from one `rev-parse`, the same one
that decides whether to record a recent. Main keeps it on the session —
`identityRootOf` — because the Dock tile is painted there. In the renderer
only `useProjectIdentity` reads `identityRoot`; everything else reads `root`.
Both arrive in the one call so the header never draws a branch slug for a
frame before correcting itself.

**Cost.** A second root is a second thing to pick correctly, and picking the
wrong one fails silently in a direction nobody notices until they open a
worktree — `root` for identity gives a branch's name, `identityRoot` for a
file path writes into the wrong checkout. The rule lives in a comment on the
store field and in this entry, which is weaker than a type would be. And two
windows on one project are now identical by construction: same name, same
icon, same accent, with only the branch to tell them apart.

---

### ADR-0035 — A window in a worktree does not switch branches

**When** 2026-10-23 · **Status** active · **Touches** worktrees, git, workbench

**What.** In a linked worktree the header's branch control stops being a
switcher and the git window's **Branches** tab is not drawn. `checkout` in
`main/git/` refuses regardless of either. The fact comes from
`GitStatus.linkedWorktree`, resolved in main.

**Why.** A worktree exists to hold one branch still while you work on another
somewhere else. Switching inside one defeats that directly: at best it moves
the branch the window was opened to hold, and at worst git refuses because the
branch being asked for is checked out in the window you came from — so the
control's two actions are an own goal and an error message. `New branch…` goes
with it rather than being kept, because it is `checkout -b`: it creates *and*
switches.

The tab is **hidden rather than disabled**. That view's entire purpose is
switching, so a disabled one is a tab that exists to be refused; hiding it is
the honest version. The header control keeps its label, its change dots and
its tooltip, because reading which branch you are on is the half that still
makes sense.

**Fetch is kept** inside it, which is the one deviation from "read-only" and
the one that earns itself. It touches no working tree — it moves
remote-tracking refs in the object store both checkouts share — and it is the
app's only route to one, since the header's pull button reports a `behind`
count that nothing else refreshes. A fully inert control would have left
worktree windows permanently unable to learn they were behind.

**How.** `GitStatus.linkedWorktree`, published with the snapshot, so every
window has it from the first tick. Deriving it in the renderer from the
worktree list was the obvious alternative and is wrong: that list is only
loaded while the Worktrees panel is open, and a rule this load-bearing cannot
depend on a panel being visible. The test is git's own — a linked worktree's
`--absolute-git-dir` is `<repo>/.git/worktrees/<name>` while its
`--git-common-dir` is `<repo>/.git` — folded into the `rev-parse` that already
resolves `repoRoot`, so it costs no extra subprocess and is resolved once per
repository rather than once per tick. `useIsWorktree` reads it;
`main/git/`'s `checkout` guard is the second, independent check.

**Cost.** One more field on the snapshot that `sameStatus` has to compare and
both processes have to agree about. A worktree window cannot create a branch
at all, even one it would immediately be entitled to — making a branch without
switching to it is a thing git can do and this control cannot. And the rule is
invisible until you are in a worktree, so the first encounter with it is a
control that is not where it was yesterday; the tooltip is the whole of the
explanation.

---

### ADR-0034 — Worktrees are git worktrees, and every ignored file is cloned into one

**When** 2026-10-23 · **Status** active · **Touches** worktrees, git, project, session

**What.** Working on two branches at once means `git worktree add`, not a copy
of the folder. Afterwards Frodon copies every path `git ls-files --ignored`
reports into the new checkout, using copy-on-write where the filesystem has
it. Worktrees live at `~/.frodon/worktrees/<project>/<branch-slug>`.

**Why.** A linked worktree shares the original's object store, which buys three
things a copy cannot. Creating one is a checkout rather than a clone — 0.1
seconds and a few hundred kilobytes of refs on this repository. A commit made
in it is in the original's database immediately, so the two windows are two
views of one repository rather than two repositories that have to be kept in
sync by pushing. And **git refuses to check a branch out in two worktrees at
once**, including the branch the main window is on, so "opening a worktree
never moves the checkout you were in" is guaranteed a layer below anything
this code could get wrong. A literal copy gives two unrelated folders, which
is a different and much worse feature.

What git does not do is carry ignored files, and a checkout with no
`node_modules` is one you cannot run — the install it would need is the time
the worktree was supposed to save. Copying only a declared list (`.env` and
friends) was the alternative and it solves the small half of the problem while
leaving the expensive half; running an install command instead solves it
slowly, and needs the `actions` port that has not happened. Copying everything
ignored is only reasonable because of copy-on-write: measured here, 626MB of
`node_modules` in 2.6 seconds **with no change in free disk space**. Symlinks
are preserved rather than followed, without which a pnpm `node_modules` would
drag in the whole store.

`~/.frodon/worktrees`, beside the recents, the layouts and the local boards,
through the same `FRODON_DIRNAME` they all import.

This was `~/frodon/worktrees` first, on the argument that
[ADR-0023](#adr-0023--everything-that-outlives-a-window-lives-under-frodon-owned-by-main)
is about app state while a worktree is source code. The distinction is real
and the conclusion was still wrong: the *files* are source, but the
**directory** is not. Frodon creates it, Frodon deletes it, and recreating it
costs a checkout and a clone of the ignored files — which is a cache, and
squarely what ADR-0023 covers. Against that, two directories named after the
app in one home directory, one hidden and one not, is worse than either alone,
and ADR-0023 says in as many words that one is enough.

Three of the four reasons originally given for the visible directory do not
survive inspection. Time Machine backs up dot-directories without complaint;
Finder shows them on `Cmd+Shift+.`; `cd` completes them once the dot is typed.
Only Spotlight was true, and it is the cost this decision now carries rather
than the argument it was used as.

**How.** `main/worktree/`, over `runGit`/`operateGit`/`validateBranch` exported
from `main/git/` so there is one way to spawn git rather than two. The listing
is `git worktree list --porcelain`, which is also why **no worktree registry
file exists** — the repository already records which branch is where, and a
second copy of that could only ever be the one that is wrong. `cp -c` on
macOS, `cp --reflink=auto` on Linux, `fsp.cp` when neither works. Removal
never passes `--force`, refuses a worktree open in a window, refuses anything
Frodon did not create, and asks in main first.

**Cost.** Spotlight does not index inside a dot-directory, so a worktree's
contents will not appear in a system-wide search; the project search in the
app is unaffected, because it walks the tree main already holds rather than
asking macOS. A worktree dies with its parent repository — the shared object
store is the whole point and also the dependency. The fast carry is tied to
APFS and btrfs/XFS; elsewhere it is a real byte copy with no way to opt out
yet, so a project with a large ignored data directory will feel it. Creating
one blocks with no progress, because one recursive copy has no granularity to
report.
And both windows wear the same accent, since `.frodon/config.json` is tracked
and resolves the same hue in both checkouts.

---

### ADR-0033 — The Dock icon follows the focused window

**When** 2026-10-22 · **Status** active · **Touches** app icon, project, session

**What.** With several windows open on several projects, the Dock tile shows
the project of the **focused** window. `refreshAppIcon` takes a root and
defaults to the focused window's; `browser-window-focus` repaints.

**Why.** [ADR-0031](#adr-0031--the-app-icon-is-a-user-setting-and-the-default-is-generated-from-the-projects-hue)
made the generated icon the color of the open project, which was unambiguous
while there was one. `app.dock.setIcon` is app-wide on macOS and there is no
per-window equivalent — `setRepresentedFilename` puts a proxy icon in a title
bar, not a tile — so with two projects open there is no arrangement that shows
both. Three answers were possible: the first window's project, which makes the
tile a fact about history; a neutral icon whenever more than one is open, which
throws the feature away exactly when there is most to tell apart; or the window
you are looking at. The third is the only one that is ever *useful*, because
the question the tile answers is "which project am I in", and the answer is the
one in front of you.

**How.** `focusedRoot()` in `main/icon/icon.service.ts` resolves
`BrowserWindow.getFocusedWindow()` through `rootOf` in `main/session/`.
`app.on('browser-window-focus')` in `main/index.ts` repaints. The `applied`
comparison that was already there is what makes alt-tabbing free: two windows
on the same project produce the same key and paint nothing. A window closing
deliberately does *not* repaint unless it was the last one — for the moment
between one window closing and the next taking focus nothing is focused, and
repainting then would flash the tile grey.

**Cost.** The icon is now a fact about focus rather than about the app, so it
moves while you work rather than only when you open something. Two windows on
two projects repaint the tile on every switch between them — cheap, because of
the comparison, but it is a million pixels on the first switch each way. And
the setting's promise got narrower: "the app is the color of your project" is
now "the app is the color of the project you are looking at".

---

### ADR-0032 — Main is keyed by root and ref-counted by window; the no-root channels resolve from the sender

**When** 2026-10-22 · **Status** active · **Touches** project, git, search, boards, bookmarks, settings, terminal, workbench

**What.** Main holds several projects at once. `main/session/` maps each
window's `WebContents` to a project and each project to one filesystem watcher
and one git poller, shared by every window on it and released when the last of
them goes. The channels that take no root — `git:*`, `config:project`,
`board:*`, `bookmark:*`, `search:*`, `file:create|rename|delete` — resolve it
from `event.sender` instead of from a module global.

**Why.** `project.service.ts` and `git.service.ts` each held a `let root` and
broadcast to every open window, so opening a second project meant closing the
first. That blocks two things worth having on their own — a second window on a
second project, and a second window on the *same* project — and it is the hard
blocker under worktrees, where the entire point is two branches of one
repository on screen at once.

Several OS **processes** was the other way to get there and is the wrong one:
two Dock tiles, two pollers against the same object store, two watchers, and
two writers racing on `recents.json` and `layouts.json` — a race
[ADR-0023](#adr-0023--everything-that-outlives-a-window-lives-under-frodon-owned-by-main)
already names as a cost. `app.requestSingleInstanceLock()` now refuses it
outright.

Keyed by **root** rather than by window because of
[ADR-0011](#adr-0011--git-is-polled-once-in-main-with-porcelain-v2-and-never-fetches-on-its-own):
nine windows onto one project must not run `git status` nine times. Per-window
services would have been simpler to write and would have broken that rule the
first time anyone split a project across two windows.

Resolving from `event.sender` is strictly *more* of what
[ADR-0015](#adr-0015--a-name-typed-by-a-person-never-crosses-as-a-path) is
about, not a weakening of it. The renderer still never names a directory main
then reads or writes files in; main derives it from which window asked, which
the invoke event carries and the page cannot forge. `window:open` is the one
channel that takes a root and is not `project:tree`, and it reads and writes
nothing — the root is handed to the new window, which opens it through
`project:tree` like any other open.

**How.** `attachWindow` / `detachWindow` / `rootOf` / `sessionOf` in
`main/session/session.service.ts`. `project.service.ts` and `git.service.ts`
lost their module state for a handle passed as the first argument —
`ProjectWatch` and `GitRepo` — created with an `onChange` the session routes,
so neither module knows which windows exist any more. Both take
`handle | null`, because "this window has no project" is an ordinary answer and
that keeps the guards beside the comments explaining them rather than in the
handlers. A closure factory wrapping each file was the alternative and was
rejected on diff alone: `git.service.ts` is 900 lines and re-indenting all of
them would have made the change unreviewable.

Three things that were app-wide and had to stop being: `killSessionsOf` in
`main/terminal/` ends one window's shells on close, where `disposeTerminals`
ends every shell and is for quitting; the search generation moved onto the
session, keyed by window, so two panels do not cancel each other; and
`prune` in `main/layout/` takes the root it is pruning for rather than reading
whatever is open.

**Cost.** Every handler that was a one-liner now resolves a session first, and
a channel added without one silently answers for no project. A bug in the
ref-count either leaks a poller or kills a live one, and neither is visible on
screen. Two windows on one project share a layout entry, so the last to settle
wins — the arrangement of the second window overwrites the first's. And
`window` now means two things in this codebase: a tile in the workbench
(`renderer/src/lib/window/`) and an OS window (`main/app/window.service.ts`),
which is why the new command is `app.newWindow` and not `window.new`.

---

### ADR-0031 — The app icon is a user setting, and the default is generated from the project's hue

**When** 2026-10-18 · **Status** active · **Touches** settings, project, theme

**What.** Nine icons. Eight were drawn; the ninth, `auto`, is painted in main
from the open project's hue and is the default. The choice is `appIcon` on
`UserConfig` — `~/.frodon/config.json`, never the project's — and the renderer
names a **key from a closed set**, never a path. Only the Dock tile changes.
The icon in Finder is `build/icon.png`, picked once, and nothing at runtime
touches it.

**Why.** Three decisions in one, each with an alternative that was rejected.

*User scope, not project.* Which icon you like is a fact about your machine.
In `<root>/.frodon/config.json` it would arrive in a pull request and change
the Dock of everyone who cloned the repository.

*A key, not a path.* A path chosen in the renderer is a path main then reads —
the thing [ADR-0015](#adr-0015--a-name-typed-by-a-person-never-crosses-as-a-path)
exists to refuse. A key from `APP_ICONS` needs no `join`, no containment check
and no trust: an unknown one is not in the table. The renderer sends no image
either, which keeps the trust direction of
[ADR-0029](#adr-0029--main-fetches-remote-content-for-the-renderer-the-csp-stays-shut)
pointing the way it points.

*Generated by default.* The app has no accent of its own — it borrows the open
project's, which is the whole argument in `theme.def.ts`. An icon that shipped
a fixed brand color would be the one surface arguing with that. Pre-rendering a
hue wheel was the alternative and it quantizes the color; asking the renderer
to rasterize it was the other, and it sends an image across the boundary.

**How.** `main/icon/`. `refreshAppIcon` reads the user config and, for `auto`,
`resolveProjectHue` — now in `@shared/project.def` so main reaches the same
number the focus ring is drawn with. `generate` composites three layers into
one BGRA buffer: a 256-entry OKLCH ramp running from a fixed near-black grey into
the project's hue, interpolated per pixel, the mark
overlay, and the squircle as an alpha mask — premultiplied on the way out,
because that is what `createFromBitmap` reads. `nativeImage.toBitmap`/`createFromBitmap` are
both halves of the round trip, so there is no image library. Called from
`app.whenReady`, `project:tree` and both config writes; a `applied` key makes a
repeat free. The assets come from `scripts/build-icons.mjs`, which owns the
geometry so the generated tile cannot sit a pixel off the designed ones.

**Cost.** Painting is about a million pixels on the main thread, on project
open — fast, but it is the process that also serves the tree and git, so it is
deliberately not awaited anywhere. The gradient's two OKLCH stops are now
defined in `@shared/icon.def` and read by both processes, so a change to the
icon's color is a change two bundles see. And the setting can never move the
Finder icon, which has to be explained in the dialog rather than demonstrated.

---

### ADR-0030 — Discarding asks in main, trashes an untracked file, and refuses a conflict

**When** 2026-10-18 · **Status** active · **Touches** git, explorer

**What.** A changed file's row can discard its unstaged changes. Main asks
first, in a native modal, as it does for `file:delete`
([ADR-0019](#adr-0019--a-rename-compares-inodes-a-delete-goes-to-the-trash-after-main-asks)).
A tracked file is `git restore`d from the index; an **untracked** one goes to
the **Trash** rather than being unlinked; a **conflicted** one has no discard
at all. `git:discard` takes one path, not a list.

**Why.** Discarding destroys work *unrecoverably*: the Trash gets a copy of a
deleted file and the reflog gets a copy of a bad commit, but nothing anywhere
keeps an uncommitted edit. So the confirmation register is the strictest one
available, and the dialog says which of two different outcomes is coming —
"these changes will be lost" and "it will be moved to the Trash" are
different promises and only one of them is true at a time.

It is not the only unrecoverable thing here. `search:replace` rewrites and
saves every matching file with no confirmation at all, which is the same
class of act at a larger scale. That is a gap in that feature rather than an
argument for leaving a gap in this one, and it is recorded as such below.

The Trash for untracked files rather than git's `clean -f` is the one place
this deliberately departs from git. `clean` unlinks, and a file git has never
seen is precisely the file with no other copy; the explorer already promises
the Trash for a delete, and making the harsher path the recoverable one costs
nothing.

Refusing a conflicted file is a refusal rather than a gap. Discarding a
conflict means choosing `--ours`, `--theirs` or `--merge`; a single button
cannot ask which, and picking one silently is how a merge is lost.

One path rather than a list because the dialog names the file. "Discard 14
files?" is a sentence people click past.

**How.** `discardKind` in `main/git/git.service.ts` reads main's own
snapshot to classify — never a flag from the renderer, which could otherwise
get a tracked file trashed. The handler calls it for the wording;
`discardChange` calls it again before acting, so the sentence and the act
cannot drift. `restore` is run **without** `--staged`, which restores the
worktree from the index and so preserves a partially staged file's staged
half. The untracked path is trashed with a containment check against the
**repository** root rather than `deleteEntry`'s project root, because the
repository can sit above the project.

**Cost.** Four.

The confirmation is main's, so the renderer cannot style it — the same cost
ADR-0019 pays. A cancel and a no-op are indistinguishable to the renderer
(`{ ok: true }` for both), which is fine only because nothing in the UI has
to react to the difference; the moment something does, this needs a
`discarded` field. There is no bulk discard, so cleaning up twenty files is
twenty dialogs. A conflicted file now has a visible hole in the row's
affordances, which will look like an oversight until conflict resolution
exists.

And the app is now inconsistent about destroying work: discarding one file
asks, while replace-all across forty files does not. This decision makes the
smaller act the more careful one, which is the wrong way round — the fix is
a confirmation on `search:replace`, not the removal of this one.

---

### ADR-0029 — Main fetches remote content for the renderer; the CSP stays shut

**When** 2026-10-18 · **Status** active · **Touches** browser, bookmarks

**What.** The renderer's CSP stays `img-src 'self' data:` and is not widened.
When something from the open web has to be drawn in the IDE's own chrome,
main fetches it **on the guest's session** and hands back a `data:` URL.
Favicons are the first case and the channel is `browser:favicon`.

This restates the browser module's channel rule as a test rather than a
count, superseding the count in [ADR-0028](#adr-0028--bookmarks-are-two-scoped-files-in-the-browsers-first-channel):
a channel exists for what the renderer **cannot reach** — the disk, or the
network — and never for what it can already draw.

**Why.** A favicon URL is a string the page chose, and the renderer is the
process holding the preload bridge. `img-src https:` would have been one line
in `index.html`; it would also have handed every string that reaches an
`<img>` there a way out to the network, which is the exact thing the header's
comment says it exists to prevent. The second cost is quieter and worse: that
request would go out on the IDE's **default** session, so a site would learn
the IDE had visited it, with the IDE's cookies rather than the browsing
session's.

Fetching in main keeps the privileged renderer off the network entirely and
puts the request where the page already is.

**How.** `main/browser/favicon.service.ts`. `session.fromPartition(…).fetch`
rather than `net.fetch`, because `net.fetch` always issues from the default
session and the session's own method is the only way to pick another. The
response is bounded at `MAX_FAVICON_BYTES`, and its type comes from
`sniffImageType` reading the magic bytes rather than from the server's
header — more permissive, because servers mislabel `favicon.ico` (one in a
five-site sample, MDN's, is a PNG called `image/x-icon`), and stricter,
because a lying server cannot get a non-image labelled as one.
`file:` is refused as a favicon scheme although it is a valid page scheme: a
page must not choose which local file main reads. Answers are cached in main,
misses included.

**Cost.** Four.

An icon now costs an IPC round trip and a base64 string across the boundary,
where a `<img src="https://…">` would have cost nothing in our code. Main
holds a cache with a memory ceiling to reason about. The sniffer is a list of
magic numbers that will not recognise the next image format the web adopts,
and the failure mode is a generic globe rather than an error. And the pattern
generalises in a direction worth watching: every future "just show this image
from the web" becomes a channel, which is more friction than relaxing a
header — deliberately, because the friction is the point.

---

### ADR-0028 — Bookmarks are two scoped files, in the browser's first channel

**When** 2026-10-18 · **Status** active · **Touches** bookmarks, browser, boards

**What.** Bookmarks live in `<root>/.frodon/bookmarks.json` and
`~/.frodon/bookmarks.json` — the project/local split boards and the config
files already make. A bookmark is `{ id, url, title, group? }`; a *group* is
that free string and nothing else, with no table of groups anywhere. Two
channels, `bookmark:list` and `bookmark:save`, which are the first IPC the
browser module has. (A third followed — see ADR-0029 — which is why the rule
below is stated as a test rather than a count.)

**Why.** Three choices, each with a rejected alternative.

*Both scopes rather than one.* The pages an IDE's browser is pointed at are
mostly the project's own — the dev server, the staging deploy, the dashboard
— and those are worth a teammate getting on clone. Local-only would have made
`localhost:5173` a thing every person on a team retypes; project-only would
have put a personal page into a pull request. The split already existed and
cost one `scope` field on the way out of main.

*A group as a string rather than a record.* A group has no color, no order
and no description, so a table of them would be a table of names — and the
join would buy nothing but the possibility of a bookmark pointing at a group
that no longer exists.

*A channel at all, in the module whose rule was that it adds none.* The
browser's lockdown (ADR-0017) holds because a `<webview>` is a DOM element and
nothing about a live tab needs main. Bookmarks are the one part that outlives
the window, and the renderer cannot read a file. The rule is narrowed rather
than dropped: these two channels, nothing else.

**How.** `shared/bookmark.def.ts` holds the shape, the limits and the
sanitizers; `main/bookmark/bookmark.service.ts` reads both files and writes
one. Unlike `resolveBoardPath` there is no path to resolve — the filename is
a constant and the renderer contributes no segment — so the care goes into
content instead: a url is checked against `BROWSER_SCHEMES` on the way out of
main and again by `normalizeUrl` before it loads. The renderer lists once, at
the app shell, and every mutation writes a scope whole and re-reads both.

**Cost.** Three.

Merging two files means a group can span them, so the menu cannot say which
file a row came from without a column it does not have the width for — the
start page says it instead. Writing a scope whole means moving a bookmark
between scopes is two calls, and a failure between them leaves the disk in a
state only a re-read can describe. And the project file is committed, which
makes a bookmarks list something a merge conflict can mangle:
`sanitizeBookmarkDocument` drops duplicate ids and bad urls rather than
refusing the file, so a bad merge loses entries silently instead of loudly.

---

### ADR-0027 — The MCP server is parked, and two pieces of it are kept

**When** 2026-10-17 · **Status** parked · **Touches** terminal, workbench

**What.** An MCP server in main, letting an agent in a Frodon terminal open a
file at a line, paste into a visible terminal, open the git window, read and
draw on boards. Designed to the point of costing something, then not built.

**Why.** The daily value is small and the cost is front-loaded. `open_file`
saves `mod+p` and three characters against a picker that already ranks the
whole project as you type. Against that: a third IPC shape, a socket with a
lifecycle and a Windows equivalent, a fourth build output, a shipped dependency
in main, and a board write-conflict story. The config layer, the command
palette and LSP each change more about a working day than all seven tools
together.

**How.** Not built. The design is written down in
[migration.md](migration.md#parked) so picking it up later is a decision rather
than a rediscovery — including the discovery-free socket (`FRODON_SOCK`
inherited down the process tree) that made it tempting.

**Cost.** Two pieces were kept because they earn their place alone: commands
with arguments and a target window (which the palette needs anyway), and the
env stamp in `createSession`.

Still parked for agents in a terminal. An agent in an agent tile reaches the
workbench another way, without the socket — ADR-0047.

---

### ADR-0026 — No theme has an accent; the project's hue is the accent

**When** 2026-10-16 · **Status** active · **Touches** theme, project, settings

**What.** `ThemeDefinition` cannot express an accent at all. `accent`,
`accentMuted`, `accentStrong` and `accentSubtle` are generated from the open
project's hue; a theme that writes one is told why it was ignored.

**Why.** A focus ring, a cursor and a selected row should be the color of the
project you are in — that is what tells two sibling checkouts apart at a
glance. A theme shipping a brand color would be a second accent arguing with
that one.

**How.** The theme keeps what it is good at: how bright that hue should be
against *this* background, and which way the washes go. That is `ACCENT_RAMP`,
four steps in oklch, because `accentSubtle` and `accentStrong` sit behind body
text and must reverse between light and dark. With no project open the chroma
is zero and the accent is grey.

**Cost.** A theme author cannot brand the app. A hue out of sRGB has its chroma
reduced until it fits rather than its channels clipped.

---

### ADR-0025 — Settings are two files, and absent means derived

**When** 2026-10-16 · **Status** active · **Touches** settings, project

**What.** `<root>/.frodon/config.json` and `~/.frodon/config.json`. Every field
is optional; an absent field means the UI derives the value.

**Why.** One of these files turns up in a pull request and the other does not,
which is the only thing about a setting that a person needs to be told. And a
derivation written into a file is frozen at the moment somebody happened to
open a dialog — renaming a folder should still rename the project.

**How.** `shared/config.def.ts` holds the types and the sanitizers, checked on
both sides. `main/config/` reads forgivingly (every failure is `{}`) and writes
narrowly. Clearing a field removes the key. A failed write is reported, unlike
`layouts.json` — a choice that silently did not take is the worst outcome
available.

**Cost.** Nothing re-reads a config file while the app runs, so a hand edit in
another window is overwritten by the next dialog change.

---

### ADR-0024 — A saved layout is its own file format, and shells do not come back

**When** 2026-10-15 · **Status** active · **Touches** workbench, terminal, browser

**What.** `~/.frodon/layouts.json`, keyed by project root, holding
`shared/layout.def.ts` — not `WindowState`.

**Why.** The live model carries ids that mean nothing in the next run, session
ids naming live PTYs, and tab ids naming DOM elements. Writing it down would
be writing down things the restore cannot honor. And the "type and position
only" version of this feature is strictly worse: it gives back a grid of
welcome screens.

**How.** `snapshotOf` converts through an exhaustive switch, so a new window
type fails to compile until someone decides what is worth remembering. Contents
that are strings come back — paths, board keys, urls. A shell is a process, it
is gone, and the tile returns with one fresh shell. Main prunes paths and board
keys before answering; the renderer normalizes a tree a hand edit could have
made illegal. Since [ADR-0048](#adr-0048--windows-sit-in-a-split-tree-and-splitting-is-limited-by-size)
the windows are saved in the leaves of the split tree they sat in, and a
version 1 file of rows and columns is migrated on read.

**Cost.** Splitter positions are not remembered — that would mean storing a
size, which neither the row/col model nor the tree that replaced it does. A browser tab's back stack dies with the guest.

---

### ADR-0023 — Everything that outlives a window lives under `~/.frodon/`, owned by main

**When** 2026-10-14 · **Status** active · **Touches** project, boards, workbench

**What.** `recents.json`, `layouts.json` and local boards all live in one
directory in the user's home, written by main.

**Why.** The launcher is the one page with no project behind it, so a list that
outlives every window cannot live in any of them. `localStorage` would have
tied it to a renderer origin rather than to the user. And `.frodon/` in the
project is for things worth reviewing and diffing, which is right for boards
and wrong for someone else's terminal arrangement.

**How.** One constant, `FRODON_DIRNAME`, imported rather than spelled twice, so
there is exactly one answer to where Frodon keeps things. (Since ADR-0052 a
development build keeps the same files in `~/.frodon-dev/`.) All three readers are
forgiving: missing, truncated, hand-edited or future-versioned is "nothing
saved", never an error the UI has to render.

**Cost.** Three files to migrate if the shape ever changes. Two windows writing
at once can duplicate a row, which is repaired on the next read rather than
locked against.

---

### ADR-0022 — An external change sends the fact, not the payload

**When** 2026-10-14 · **Status** active · **Touches** editor, explorer

**What.** `file:changed` carries a path and a boolean. The editor compares
three texts — disk now, disk when the tab opened, and the document — and
decides for itself.

**Why.** Sending contents would be a structured clone of every open file on
every save. And only the renderer knows whether that tab has been typed into:
without the middle text there is no difference between a tab nobody touched and
a tab full of unsaved work, so every external change is either a silent clobber
or a question nobody can answer.

**How.** `main/watch/` is fed by the project's existing recursive watch — a
second watcher would double the FSEvents traffic to learn nothing new — and
keeps mtime and size for the paths each window registered. A clean tab adopts
the change through `minimalChange`, keeping cursor and scroll; an edited one
keeps what it has and offers a Reload. A save of our own needs no special case.

**Cost.** One extra `file:read` per tab that wants the new contents. The
baseline has to be held as CodeMirror `Text` rather than a string, because the
comparison runs per keystroke.

---

### ADR-0021 — One capture-phase listener, named commands, and a hand-built menu

**When** 2026-10-14 · **Status** active · **Touches** keybindings, workbench

**What.** `lib/keybinding/` listens once on `window` in the capture phase.
Chords are strings in a table; commands are names, not closures. The
application menu is built by hand with no `close` item.

**Why.** xterm forwards keys to a shell and CodeMirror has its own keymap —
both would swallow a chord before a bubbling listener saw it. A menu
accelerator is handled *before* the page, so Electron's default menu owns
Cmd+W outright. And a palette is this same list with a search field over it, so
commands needed names either way.

**How.** `DEFAULT_KEYBINDINGS` is written in the shape a config file will hand
over. `preventDefault` only once something claimed the chord. The menu keeps
Electron's roles minus `close`, because dropping the menu would also take
Cmd+Q, Cmd+C and Cmd+V, which on macOS are accelerators rather than Chromium
behaviour.

**Cost.** Any chord the menu already owns has to be freed there too. Nothing is
registered as a global shortcut in main, so no chord works while the app is in
the background — which is correct for "close tab".

---

### ADR-0020 — Use `@codemirror/language-data` instead of porting the language map

**When** 2026-10-14 · **Status** active · **Touches** editor

**What.** The TUI's 556-entry extension → language table was not ported.
`LanguageDescription.matchFilename` against the upstream registry replaced it.

**Why.** The port would have meant hand-mapping every value from a refractor id
to a CodeMirror package and then maintaining the result. The registry is the
same table, written by the people who ship the grammars, with the lazy
`import()` already in it — and it beats an extension table on files that have
no extension to look up: `Dockerfile`, `CMakeLists.txt`, `.babelrc`.

**How.** One chunk per grammar, fetched on first use, cached at module scope.
The fetch is awaited in the same `Promise.all` as `file:read`, so a document is
built once already highlighted. Verified to work from `file://` under
`script-src 'self'`, which was the thing that would have failed only in a
packaged build.

**Cost.** Languages the registry does not carry — Svelte, Elixir, Zig, Nix —
need community packages registered alongside it.

---

### ADR-0019 — A rename compares inodes; a delete goes to the Trash after main asks

**When** 2026-10-14 · **Status** active · **Touches** explorer

**What.** `file:rename` refuses to replace an existing entry, comparing inodes
rather than paths. `file:delete` moves to the Trash, after a native modal in
main.

**Why.** `rename(2)` replaces its target silently, so a mistyped name is a way
to lose a file. But on a case-insensitive filesystem `Foo.ts` and `foo.ts` are
one entry, and a path check would refuse the one rename that most needs to
work. Deleting is the one destructive thing the explorer can do, and a modal
the window cannot be clicked past is the right register for it.

**How.** A new file uses the `wx` flag, so refusing an existing one is atomic
rather than a `stat` and a hope. A refusal comes back as `deleted: false` with
no error — not a failure, and the tabs must be left alone.

**Cost.** The confirmation is main's, so the renderer cannot style it.

---

### ADR-0018 — A pinned viewport is a layout size, not a zoom

**When** 2026-10-13 · **Status** active · **Touches** browser

**What.** Pinning a tab to 393 × 852 sizes the frame the guest fills to exactly
that, then CSS-transform-scales it down to the tile — never up.

**Why.** The point of a device preview is that the page's media queries answer
for a phone. A zoom would shrink the pixels and leave the layout answering for
the pane.

**How.** `fitScale` is the one line that matters. The toolbar shows the
percentage, so a small-looking page is never mistaken for a design problem.

**Cost.** A pinned tab in a small tile is genuinely small. The viewport rides
along in the saved layout, because pinning is a decision the person made.

---

### ADR-0017 — Remote pages run in a `<webview>` that main clamps

**When** 2026-10-13 · **Status** active · **Touches** browser, security

**What.** A browser tab is a `<webview>`: its own process, its own persistent
storage partition, no preload, no Node, no bridge. Every one of those is set by
main in `will-attach-webview`. The module adds no IPC channel.

**Why.** The attributes on the element are written by renderer code, and
renderer code is the thing being defended against —
`webpreferences="contextIsolation=yes"` on the tag is a comment until main says
the same thing. `webviewTag: true` buys the ability to *ask* for a guest and
nothing more.

**How.** Preferences overwritten rather than defaulted or merged, so a wrongly
built element becomes a safe one rather than a rejected one. `allowpopups`
removed rather than set to `'false'` — it is read by presence. The `src`
checked against the shared scheme list, which excludes `javascript:`.

**Cost.** The renderer's meta CSP does not reach a guest, by Chromium's design.
That is what lets the IDE keep `default-src 'self'` with the open web three
pixels away, and also why the guest's isolation has to be real.

---

### ADR-0016 — Board sessions are keyed by board, not by window

**When** 2026-10-13 · **Status** active · **Touches** boards, workbench

**What.** Two windows showing the same board show the same elements, the same
selection and the same undo history. `openBoard` focuses the window that
already holds it rather than opening a second copy.

**Why.** The opposite of an editor, deliberately. The same file in two panes is
two cursors and two undo histories, which is the point of a window manager; a
drawing open in two tiles should be one drawing.

**How.** Sessions are keyed by `boardKey`. Autosave is therefore not a React
effect — two windows would mount two copies and write the file twice on every
stroke — so `useBoardAutosaveEffect` is mounted once at the app shell and
watches the store directly.

**Cost.** One more thing that is mounted once at the shell rather than where it
is used. The same shape `useLayoutSaveEffect` and `useConfigSaveEffect` have.

---

### ADR-0015 — A name typed by a person never crosses as a path

**When** 2026-10-13 · **Status** active · **Touches** boards, explorer, security

**What.** Channels that act on something a person named take a **parent and a
name**. Main joins them and then checks the resolved path has not left the
directory it was supposed to land in.

**Why.** Every other filesystem call in the app acts on a path main itself
produced, from a scan or a native dialog. A board name and a new filename come
from a text field, and that name becomes a path segment. A renderer that could
send a path could send `../../../.ssh/id_rsa`.

**How.** Two independent checks: a grammar in `shared/`, then the resolved-path
test. The second is redundant if the first is right, which is exactly why it is
there — a traversal should take two mistakes. The two grammars differ on
purpose: a board name is an **allowlist**, because the app chooses the shape of
its own files; a filename cannot be, because `.gitignore`, `[slug].tsx` and
`icon@2x.png` are ordinary, so it denies separators, dot segments and control
characters instead.

**Cost.** No `src/lib/thing.ts` in the new-file field — creating directories
along the way widens exactly the surface this narrows, so it waits to be asked
for.

---

### ADR-0014 — A board stores a color slot, not a hex

**When** 2026-10-13 · **Status** active · **Touches** boards, theme

**What.** An element stores `stroke: 'red'`. The hex comes from the theme at
paint time.

**Why.** Otherwise a board is the only part of the app a theme switch cannot
reach: a drawing made at midnight in `frodon-dark` would be unreadable at noon
in `frodon-light`, with files on disk to migrate.

**How.** The slots line up with the ANSI layer rather than a new set of roles,
because every theme already ships that layer in full and it is already chosen
to be readable against the theme's own background. Seven inks — ANSI minus
black and white, the two guaranteed to collide — plus `default`, the theme's
foreground, so the common case needs no choice at all.

**Cost.** No arbitrary colors on a board. `board.theme.ts` becomes the second
and last legitimate caller of `useTheme()`.

---

### ADR-0013 — There is one git window

**When** 2026-10-12 · **Status** active · **Touches** git, workbench

**What.** `openGit` focuses the window that exists instead of spawning a
second.

**Why.** There is one repository open, and every tab in the window — history,
branches, staging — is a view of it. A grid of three identical copies is a way
of running out of room, not a feature.

**How.** Nothing breaks if a split makes another one; they read the same store.
Which tab a git window shows lives on the window rather than in the git store,
because that is where you are looking, not a fact about the repository.

**Cost.** None found. The rule is a routing choice, not an invariant anything
depends on.

---

### ADR-0012 — Search walks the tree main already holds, and everything is capped

**When** 2026-10-12 · **Status** active · **Touches** search

**What.** `searchProject` flattens the project scan rather than descending
directories itself. Results are capped per file, per result set and per file
size, and the panel says when a cap was hit.

**Why.** The tree was built with exclusions applied, so a search never enters
`node_modules` because the tree never did — and the exclusion rules can only be
configured in one place. Each match also costs a line of text through
structured clone, so a careless query (a single `e` across a monorepo) would
clone a megabyte of lines into the renderer.

**How.** `invoke` has no cancel, so an `AbortSignal` has nothing to thread
through: a new query increments a generation counter and the older walk gives
up at its next file, answering `superseded`. Previews are windowed in main.
Replace reads, rewrites and saves in main, because the renderer holds previews
and never contents.

**Cost.** Still JS, not `ripgrep`. The contract is deliberately engine-shaped —
a request in, a bounded result set out — so swapping it never touches the
renderer.

---

### ADR-0011 — Git is polled once in main, with porcelain v2, and never fetches on its own

**When** 2026-10-11 · **Status** active · **Touches** git

**What.** One poller in main for the whole app, pushing a snapshot only when
`sameStatus` says something actually changed.

**Why.** The TUI polled from a hook, so every component that wanted repository
state had its own interval and its own subprocesses. Opening nine windows onto
one project must not run `git status` nine times. And a background fetch is a
network call made on the user's behalf against a remote that may want
credentials.

**How.** Porcelain v2 `--branch` carries the oid, the branch, the upstream and
the ahead/behind pair, so a tick is one subprocess instead of four. `-z`
removes v1's path quoting. HEAD's commit is read only when the oid moves. An
idle repo costs one subprocess every few seconds and no IPC at all. The log,
the branch details and a diff are read on demand and never polled.

**Cost.** `behind` is only as current as the last explicit fetch. Conflicted
files needed a fourth `GitFileStatus` — the TUI called them staged, which is
backwards.

---

### ADR-0010 — The PTY lives in main; output is batched, input is not

**When** 2026-10-11 · **Status** active · **Touches** terminal

**What.** The shell, its PTY, its signals and its process tree live in main.
Output is pooled for 8ms or 64KB before it crosses; keystrokes cross one per
`invoke`.

**Why.** A build log is thousands of small writes a second, and one message per
write would spend more time in structured clone than in the terminal. A
keystroke is a few bytes at human speed, so it keeps the typed round trip.

**How.** node-pty's `forkpty` gives the child a real controlling terminal,
which deleted two whole features the TUI had hand-rolled: Ctrl+C (the line
discipline turns `0x03` into SIGINT, and raw mode still gets the byte) and
SIGWINCH (`resize()` is an ioctl on a master with a foreground group).
Teardown stayed and got harder — job control is now *on*, so background jobs
escape a group kill and `pgrep` has to walk the real tree, before the shell
dies.

**Cost.** `scripts/fix-spawn-helper.mjs` on every install. Electron's
`will-quit` does not fire for a signal, so signal handlers are installed on the
first spawn. Each of these leaked a process until it was fixed.

---

### ADR-0009 — A window owns its contents

**When** 2026-10-11 · **Status** active · **Touches** workbench

**What.** `WindowState` is a discriminated union; an editor's tabs are a
property of the editor window.

**Why.** The TUI kept `editorFiles`, `terminalSessions` and `dirtyFiles` as
arrays keyed by window id, each scanned per render. Here a window's state is
one lookup, and closing a window drops its contents with it rather than leaking
rows that belong to nothing.

**How.** Adding a window type is a member on the union, a module file, two
cases in `window.component.tsx` and one in `snapshotOf` — TypeScript points at
each. `closeActiveTab` lives on the window store, because "the thing in front"
is a statement about windows and nothing else should have to know that an
editor calls it a file and a board a key.

**Cost.** Components must take narrow selectors: a pane subscribed to the whole
store re-renders the workbench every time one tab changes.

---

### ADR-0008 — Windows are a flat row/col list, and the layout is derived

**When** 2026-10-11 · **Status** superseded by [ADR-0048](#adr-0048--windows-sit-in-a-split-tree-and-splitting-is-limited-by-size) · **Touches** workbench

**What.** A window knows its row and its column. Nothing knows a width. Rows
are derived by `rowsOf` and sized by nested resizable panel groups.

**Why.** The model came over from the TUI intact; what did not was
`useCalculateLayout`, which turned coordinates into percentage geometry by hand
because a terminal has no layout engine. The browser has one. Dragging a
splitter then changes no application state at all.

**How.** `rowsOf` assumes rows contiguous from 0 and columns contiguous within
each row; everything that builds windows maintains that, and `packWindows`
repairs a layout read back from a file a person could have edited.

**Cost.** Splitter positions cannot be remembered without storing a size, which
is the one thing this model does not do. See [ADR-0024](#adr-0024--a-saved-layout-is-its-own-file-format-and-shells-do-not-come-back).

---

### ADR-0007 — Colors are roles and CSS custom properties, never values in JS

**When** 2026-10-11 · **Status** active · **Touches** theme

**What.** palette → roles → `--fd-*` on `:root` → `@theme inline` → utility
classes. A component writes `bg-sidebar` and never reads a color.

**Why.** The indirection is what makes a light theme possible — nothing in the
UI knows that `bg` happens to be dark. And a theme switch becomes one write to
`document.documentElement` with **zero React re-renders**, which is what makes
previewing a theme as you arrow through a list free.

**How.** Adding a color means adding a *role*: `ThemeRoles` → `ROLE_DEFAULTS` →
`@theme inline`. TypeScript catches the first two; the third is on you.
`syntax` and `ansi` sit beside the roles rather than under them, because
neither is a surface, and neither derives from the other.

**Cost.** `useTheme()` exists for the two places CSS cannot reach —
`editor.theme.ts` and `board.theme.ts`. Anywhere else it is a mistake. The
`styles.css` list cannot be type-checked.

---

### ADR-0006 — Keep the TUI's module convention

**When** 2026-10-11 · **Status** active · **Touches** everything

**What.** Every feature is a folder of single-responsibility files sharing a
name prefix — `*.component.tsx`, `*.hook.ts`, `*.store.ts`, `*.service.ts`,
`*.def.ts`, `*.constant.ts` — re-exported through a barrel.

**Why.** It worked in the TUI and it is the one thing an agent or a newcomer
can infer the whole repository from after reading one folder. App state lives
in zustand, not `useState`, for the same reason.

**How.** Imports cross features through the barrel and a path alias. `~/*`,
`@main/*`, `@shared/*`.

**Cost.** Small features have more files than they would otherwise. That is the
trade, knowingly.

---

### ADR-0005 — Main owns facts; the renderer owns views of facts

**When** 2026-10-11 · **Status** active · **Touches** everything

**What.** Anything that touches disk, spawns a process or outlives a window
lives in main. The renderer holds a replica and reconciles from pushes.

**Why.** It is the only division that survives the sandbox without exceptions
accumulating. The alternative — the renderer asking for what it needs when it
needs it — turns every feature into a cache invalidation problem.

**How.** Three recurring patterns: compare before you push, send the fact
rather than the payload, derive lookups once rather than per row. Presentation
state (expansion, focus, the active theme) never crosses.

**Cost.** One exception, the saved workbench, which follows the rule by putting
the *file* in main. See [ADR-0024](#adr-0024--a-saved-layout-is-its-own-file-format-and-shells-do-not-come-back).

---

### ADR-0004 — The preload is emitted as CommonJS

**When** 2026-10-11 · **Status** active · **Touches** build, security

**What.** `electron.vite.config.ts` pins the preload output to `cjs`
(`out/preload/index.cjs`), against a `package.json` that is `"type": "module"`.

**Why.** A sandboxed preload is the one bundle Electron will not load as ESM.

**How.** An explicit format override in the preload's Vite config.

**Cost.** It fails *quietly* if changed: the preload throws `Cannot use import
statement outside a module`, `window.frodon` is never defined, and the renderer
dies on its first hook with an error that points nowhere near the cause. See
[learned.md](learned.md).

---

### ADR-0003 — One typed IPC contract, and a preload that is a written-out list

**When** 2026-10-11 · **Status** active · **Touches** everything, security

**What.** Channel strings live once, in `shared/ipc.def.ts`. The preload
exposes a flat list of named methods, never `invoke(channel, payload)`.

**Why.** Left unmanaged, a process boundary becomes dozens of stringly-typed
calls whose payloads drift from their handlers until something fails at runtime
in a build you already shipped. And a passthrough would grant the renderer
every channel main ever registers, including ones added later for something
unrelated — **the exposed surface is the security boundary**, so widening it
must be a visible act.

**How.** Four edits per channel, in order, with TypeScript failing the build
between each. `handle()` is typed against the contract and logs the real stack,
because an exception crosses as an opaque `Error invoking remote method`.

**Cost.** Four edits per channel. That is the point.

---

### ADR-0002 — Three processes, and the renderer never gets Node

**When** 2026-10-11 · **Status** active · **Touches** everything, security

**What.** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`,
forever. The preload is the only privileged script.

**Why.** The renderer renders file contents, git output, web pages and
eventually language-server responses — none of it trustworthy input.

**How.** If a feature appears to need Node in the renderer, the feature belongs
in main. The preload throws if isolation is ever disabled. A meta CSP blocks
remote script and network connections outright.

**Cost.** Everything crossing the boundary is structured-cloned: plain data
only, no class instances, no functions, no stores. Every system capability
needs a channel, which is four edits.

---

### ADR-0001 — Rewrite on Electron rather than continue the TUI

**When** 2026-10-11 · **Status** active · **Touches** everything

**What.** Frodon was a terminal IDE on OpenTUI, used on real work long enough
to learn which of its problems were its own and which were the terminal's.
Enough were the terminal's that starting over on Electron was less work than
continuing to hack around the cell grid.

**Why.** Three things the terminal was never going to give: a real text editor
(CodeMirror does cursors, undo, folding, multi-cursor — 829 hand-rolled lines
deleted), a Command key that can be told from Ctrl, and **LSP**, which is the
actual argument for the whole migration.

**How.** `docs/migration.md` is the ledger: what came over, what is waiting,
what was deliberately dropped. Large parts of `main/` are ports —
`fs`, `ignore`, `theme`, the window model, the terminal registry's process-tree
kill.

**Cost.** A process boundary where there was none, which is what
[ADR-0002](#adr-0002--three-processes-and-the-renderer-never-gets-node) through
[ADR-0005](#adr-0005--main-owns-facts-the-renderer-owns-views-of-facts) are
about. The terminal version is preserved and finished at
[`frodon-tui`](https://github.com/edouardjamieson/frodon-ide).

---

## Template

```markdown
### ADR-00NN — <the decision, as a statement>

**When** YYYY-MM-DD · **Status** active · **Touches** <features>

**What.** What was decided, in two or three sentences. State it as a rule, not
as a story.

**Why.** The reason, including what was rejected and what it would have cost.
This is the field a future reader actually needs.

**How.** How it is implemented, and where. Name the files and functions that
carry it.

**Cost.** What this makes harder, slower or impossible. An entry with no cost
is usually an entry that has not been thought through.
```
