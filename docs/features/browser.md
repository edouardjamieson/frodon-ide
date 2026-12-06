# Browser

Web pages in a tile, each tab able to be pinned to a device size so a layout
can be previewed at a width the pane is not, with the pages worth keeping
saved as [bookmarks](bookmarks.md).

## Goal

See the thing you are building beside the code that makes it, without alt-
tabbing to a browser — and preview it at a phone's width in a pane that is
nothing like a phone.

This is the one place remote content enters the app, so most of the design is
about what a guest page is *not* allowed to be.

## Where it lives

| Path | What it holds |
| --- | --- |
| `main/browser/browser.service.ts` | `hardenWebviews` — the lockdown, and it is all refusal |
| `main/browser/favicon.service.ts` | `readFavicon` — fetching a page's icon on the guest's session |
| `main/browser/devtools.service.ts` | `openDevtools`, `placeDevtools` — a page's DevTools in a native view over its tile |
| `main/browser/shortcut.service.ts` | `forwardShortcuts` — the IDE's chords, caught on their way into a page |
| `shared/browser.def.ts` | the partition, the scheme list, `isAllowedBrowserUrl` |
| `renderer/src/lib/browser/browser.def.ts` | tabs, viewports, and the slice of the tag this module touches |
| `renderer/src/lib/browser/browser.store.ts` | tab state, and the seeds a restored layout left |
| `renderer/src/lib/browser/browser.service.ts` | `normalizeUrl`, `fitScale` |
| `components/modules/browser/` | the toolbar, the viewport, the element |
| `components/modules/bookmark/` | the star and the drawer's button in that toolbar, the drawer over the page, and the page a blank tab shows — see [bookmarks.md](bookmarks.md) |

## How it works

### It adds a channel only for what the renderer cannot reach

A `<webview>` is a DOM element, so the address bar, the history, the title
and the page itself all live in the renderer and cross nothing. Some
channels exist anyway, and all of them are about **reach** rather than
drawing:

| Channel | What the renderer cannot do |
| --- | --- |
| `bookmark:list` · `bookmark:save` | touch the disk — a saved page outlives the guest |
| `browser:favicon` | touch the network — the IDE's CSP forbids it |
| `browser:devtools-open` · `-place` · `-close` | make a native view — the one thing a page's DevTools can be drawn in |

Anything that seems to need another, for the tab in front of you, is asking
the renderer to do main's vetting or main to do the renderer's drawing. See
[bookmarks.md](bookmarks.md), ADR-0028 and ADR-0029.

Two events run the other way, and they are about reach too:
`keybinding:command` carries a shortcut pressed inside a page back to the
window, and `browser:devtools-focused` says a click landed in the DevTools —
see below.

### DevTools dock in the tile

The DevTools button splits the tile: the page above, its DevTools below at
45% of the height. A guest cannot use Electron's docked modes, so the
DevTools are drawn with `setDevToolsWebContents` into a view main owns — and
it is a `WebContentsView` laid over the window, not a second `<webview>`,
because a `<webview>` loads the DevTools front end and never connects it to
the page (learned.md, ADR-0056).

**The split moves.** The line between page and DevTools drags, and a
double-click puts it back at 45%; the button beside the DevTools toggle docks
them to the right or back below, drawn as where they would go. Both are
user settings (`browserDevtoolsLayout`, `browserDevtoolsSize`) and one choice
for every browser tile, because which way reads better depends on the shape
of the tile you keep a browser in — a fact about your screen, as the git
layouts are. The share is held in the hook while a drag is under way and
written once on release, rather than a config write a frame. It is bounded at
15% and 85%: past that one side is a sliver, and the page's side cannot be
dragged shut, since DevTools on a page you cannot see help little.

It is a flex row or column with a line of our own, not the resizable panels
the git view uses. Those are remounted to change direction, and a remount
here would remount the stage the guest lives in and throw the page away; as
it is, the stage is the first child whichever way the split runs and
whether or not the DevTools are open. The line is its own element beside the
pane, not an edge of it, because the native view covers the whole pane and
would take the drag.

**The DevTools are hidden for the length of a drag.** A native view takes
the mouse from the window, so a drag that crossed into it would stop
reporting and the line would stick. A cover is laid over the whole split
while the line is held: it keeps every move in the document, over the page's
guest too, and because the hit-test below then finds the cover on top of the
pane, the DevTools hide by the same rule that hides them under a dialog. They
come back at the new size on release. The cost is a grey pane while you drag,
in place of live DevTools.

That makes the pane under the page an empty div. The renderer measures it
every frame and tells main where it is (`browser:devtools-place`), only when
the answer changed — a frame loop rather than a `ResizeObserver`, because a
tile moves without resizing when a neighbour's splitter is dragged.

**A native view is drawn above every DOM element.** A dialog, the file picker
or a menu opened over the pane would sit *under* the DevTools. So
`visibleBounds` hit-tests a grid of nine points across the pane, and if
anything else is the topmost element at any of them the view is hidden until
it is not. That one test also hides the DevTools of a tab at the back, whose
pane is `visibility: hidden` and never the element hit. The outer points sit
16px in from the pane's edges, past the tile's rounded corners: Chromium
hit-tests that clip, and probes a pixel in from the corners found the slot
behind the tile on every frame, so the DevTools never showed.

- **The guest is named by its `WebContents` id,** read off the element.
  Main honours it only for a `webview` guest whose host is the asking
  window, so a renderer cannot point DevTools at the IDE or at another
  window's page.
- **Open is state the store keeps** (`BrowserTab.devtools`), because a guest
  whose DevTools are drawn this way says `isDevToolsOpened() === false`.
  It is not restored with the layout.
- **A view per opening,** destroyed on close, on the tab closing and on the
  window closing — closing DevTools does not destroy the view they were
  drawn in, so main does.
- **A click in the DevTools focuses the tile,** through
  `browser:devtools-focused`; the click lands on main's view and the
  renderer would not otherwise know. The IDE's chords work in there as over
  a page, except `mod+f` and `mod+p`, which the DevTools use for their own
  search and go-to-source. The IDE's find does nothing in a browser tile,
  and with the cursor in the DevTools, go-to-source is the file you meant.

### The IDE's shortcuts work while a page has the focus

A key pressed while a page has the focus is delivered to the guest — another
`WebContents`, in another process — and only to the guest. The renderer's
keybinding registry listens on its own `window` in the capture phase, which
beats xterm and CodeMirror, but the embedder's document never sees a
`keydown` meant for a guest at all. Before this, `mod+w`, `mod+p` and every
other chord did nothing once you had clicked into a page.

`forwardShortcuts` listens to `before-input-event` on every guest, in main —
the one place the key can be seen before the page gets it. It matches the key
against the keybinding table, which lives in `shared/keybinding.def.ts` for
exactly this reason, and for a chord that is one of ours it calls
`preventDefault` and sends the **command**, not the key, to the window
holding the page. The window runs it through the same `useCommands` table its
own listener uses.

- **The decision has to be made on the spot.** `before-input-event` is
  synchronous — there is no asking the renderer whether a key is wanted
  before the page gets it. That is why main holds the table, rather than the
  renderer forwarding every key and deciding afterwards.
- **Only claimed chords are swallowed.** A page keeps every shortcut the IDE
  has not bound, the same rule the registry follows for the editor. The cost
  is the other side of it: a page that binds `mod+p` or `mod+s` itself loses
  it, because the IDE's meaning wins.
- **The guest gets nothing new.** The listener is main's, on a `WebContents`
  main already owns, and the message goes to the host window, never into the
  page. The lockdown above is untouched.

### A favicon is fetched by main, on the guest's session

The guest reports its icon on `page-favicon-updated`, as a URL. The renderer
can do nothing with that URL: the IDE's CSP is `img-src 'self' data:`, which
exists so that a hostile string reaching the DOM — a filename, a branch name,
a language-server message — has nowhere to send anything.

**Relaxing it to `img-src https:` is the one-line fix and is the wrong one.**
It would give every string that reaches an `<img>` in the privileged renderer
a way out to the network, and put the request on the IDE's own session.

So `readFavicon` fetches it and answers with a `data:` URL, which the CSP
already allows. Three details carry the weight:

- **`guest.fetch`, not `net.fetch`.** `net.fetch` always issues from the
  default session. The request has to go out on `persist:frodon-browser` —
  the session the page is already on — or an intranet icon behind a login
  comes back as a 403 and everything else travels on the privileged session.
- **The server's content type is ignored and the bytes are sniffed.** This is
  both more permissive and stricter than trusting the header: MDN's
  `favicon.ico` is a PNG served as `image/x-icon`, and one mislabel in a
  five-site sample means the header cannot gate rendering. A server also
  cannot get something that is not an image past `sniffImageType`.
- **`file:` is not an allowed favicon scheme,** though it is an allowed page
  scheme. A page declares its own icon URL, so honouring a `file:` one would
  let the page choose which local file main reads and hands to the renderer.

Answers are cached in main, hits and misses alike — four tabs on one site ask
at the same moment, and a site with no icon would otherwise be re-asked on
every navigation. The icon is dropped on `did-navigate` and kept on
`did-navigate-in-page`: a route change inside a single-page app is the same
document, and showing the last site's mark on this one is the single thing a
favicon must never do.

### The lockdown is main's, not the renderer's

`main/browser/` clamps every preference in `will-attach-webview`, before the
guest exists:

- `preload` **deleted** — the only preload in this app is the bridge to main,
  and handing that to a page from the internet would hand it the filesystem
- `nodeIntegration`, `nodeIntegrationInSubFrames` off; `contextIsolation`,
  `sandbox`, `webSecurity` on; `allowRunningInsecureContent` and
  `experimentalFeatures` off
- the partition pinned to `persist:frodon-browser` — a storage boundary is not
  the renderer's call, and pinning it also keeps a login alive across tabs
- `allowpopups` **removed, not set to `'false'`**: it is an HTML boolean
  attribute, read by presence, so writing `'false'` into it is how you grant
  popups while believing you refused them
- the `src` checked against the scheme list, and an attach with anything else
  on it cancelled outright

Overwritten, not defaulted, and not merged — a `<webview>` built with the wrong
attributes becomes a safe one rather than a rejected one.

The renderer writes the same settings onto the element itself, which is
**documentation rather than defence**: the element's attributes are written by
the side being defended against.

`webviewTag: true` on the host window lets the renderer *ask* for a guest. It
decides nothing about what the guest is allowed to be.

**The renderer's meta CSP does not reach a guest page.** That is by design on
Chromium's part — the guest is its own `WebContents`, not a frame of our
document — and it is what lets the IDE keep `default-src 'self'` while a tab
three pixels away is on the open web. It is also why the guest's isolation has
to be real: the CSP is doing nothing to help it.

`javascript:` is the scheme worth naming out loud. Typed into an address bar it
executes in whatever page is already loaded, which is how a pasted "fix" for a
broken site turns into a session hijack. It is not on the list, and anything
not on the list is treated as a search query rather than a URL.

### The element is created by hand

A `<webview>` reloads its page when it is moved in the DOM, so a re-render of
an unrelated prop could throw away a page and a half-filled form. It is created
once in a mount effect and mutated through refs — the same shape
`terminal.hook.ts` has, for a related reason.

### A pinned viewport is a layout size, not a zoom

Pinning a tab to 393 × 852 sizes the frame the guest fills to exactly that, so
the page's media queries answer for a phone. It is then CSS-transform-scaled
**down** to whatever room the tile has, never up. The page is laid out at the
device and drawn at the pane — `fitScale` is the one line that matters, and the
percentage in the toolbar is there so a small-looking page is never mistaken
for a design problem.

### Tab state is a store, not window state

A tab's title and loading flag are drawn in the window's header, and the page
in its body: two components with a window frame between them. Keeping them on
the window store was the other option and is the wrong one — a page load
rewrites the title, the url and three flags, which would hand a new `windows`
array to `useWindowRows` and re-render every pane in the workbench because one
page finished loading.

**The address bar shows where the guest *is*, not where you asked to go.** A
page can redirect, and an address bar that shows the request is how a phishing
page keeps a bank's URL on screen. `draft` is what is being typed; it is
cleared the moment a navigation commits.

### Restored tabs

A url is a string that still means something tomorrow, so browser tabs do come
back — unlike a shell. The url goes on the element's `src` *before* it
attaches, so a tab opens on the right page rather than flashing `about:blank`
on the way, and its back stack starts empty instead of one entry deep.

That needed a `restored` map separate from `tabs`, because `dropTab` would
otherwise take the seed straight back out when React mounts the view twice in
development. The pinned viewport rides along, because pinning is a decision the
person made and not a fact the page reported. History does not: the back stack
lives in the guest process and dies with it.

A url read off `~/.frodon/layouts.json` is **input** — the file can be
hand-edited — so it is checked in `main/layout/` on read and again at
`will-attach-webview`. A url dropped on read is a tab that never existed; one
dropped at attach is a tab whose guest failed to load.

## User flows

### Opening a page

1. `openBrowser` routes to a browser window and always adds a new tab.
2. A new tab shows the bookmarks as a grid — the new-tab page — with the
   cursor already in the address bar.
3. Typing in the address bar: anything that parses as an allowed URL is
   navigated to; anything else becomes a search.
4. Back, forward, reload, and the guest's own title in the tab. `mod+r`
   reloads the page in the focused tile, whether the focus is on the page or
   on the toolbar — the chord is parked on the store by tab id
   (`pendingReload`) and taken by the view holding that tab's `<webview>`.

### Previewing a layout

1. The size picker offers presets in CSS pixels.
2. The page is laid out at that size and scaled down to fit the tile.
3. The toolbar shows the scale, so 61% is visibly a fit and not a bug.

## Rules

- **Every capability a guest has is set by main.** If a security property is
  only written on the element, it is not set.
- **A key pressed in a page is matched in main, against the shared table.**
  A chord added to `DEFAULT_KEYBINDINGS` works over a page with no further
  change; a key handled anywhere else does not.
- **A channel here is for reach, not for drawing.** The disk and the network
  are the two things the renderer cannot get to; everything about a live tab
  it can. A proposed channel that is neither is asking the renderer to do
  main's vetting, or main to do the renderer's drawing.
- **The renderer never loads remote content.** Not an icon, not a
  stylesheet, not an image. If something from the open web has to appear in
  the IDE's own chrome, main fetches it on the guest's session and hands
  over bytes. The CSP is the backstop, not the policy.
- **Nothing navigates the window holding the preload bridge.**
  `setWindowOpenHandler` denies every new window and sends http(s) to the
  user's real browser.

## Not there yet

- DevTools that stay drawn while the split is dragged.
- DevTools on the left or above, and a per-tab layout.
- A way to see or clear the shared session's cookies.
- Per-tab partitions, which would trade the shared login for isolation.

## See also

[bookmarks.md](bookmarks.md) · [workbench.md](workbench.md) ·
[architecture.md](../architecture.md) · [decisions.md](../decisions.md)
