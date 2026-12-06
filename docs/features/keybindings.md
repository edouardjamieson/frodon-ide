# Keybindings

One listener, on `window`, in the capture phase. A table of chords, a table of
named commands, and nothing else in the renderer binds a key.

## Goal

Chords that work everywhere in the app — including inside a shell and inside
CodeMirror, both of which swallow keys for a living — written in the shape a
config file will hand over, and named in the shape a command palette will read.

## Where it lives

| Path | What it holds |
| --- | --- |
| `shared/keybinding.def.ts` | `DEFAULT_KEYBINDINGS`, `CommandId`, `Chord`, `commandFor` — the table and its matching, parsed once at load, in both processes |
| `lib/keybinding/keybinding.constant.ts` | `COMMAND_LABELS`, and the table re-exported |
| `lib/keybinding/keybinding.service.ts` | `chordOfEvent` — a DOM event as a chord |
| `main/browser/shortcut.service.ts` | `forwardShortcuts` — the same chords, pressed in a web page |
| `lib/keybinding/keybinding.hook.ts` | `useCommands`, and the one listener |
| `main/app/menu.service.ts` | the menu, built by hand so it does not take a chord |

## How it works

```
DEFAULT_KEYBINDINGS      'mod+shift+g' -> 'git.open'    parsed once, at load
   ↓ commandFor(chord)
CommandId                                               a name, not a closure
   ↓ useCommands()
a call into a store                                     never into a component
```

**`mod` is the platform's command key** — Cmd on macOS, Ctrl elsewhere,
resolved from `app:info` rather than sniffed. The other platform's modifier
disqualifies a match outright, so Cmd+Ctrl+W is not `mod+w`. This is the one
distinction the TUI could never make: a terminal sees `ctrl+w` as a control
byte and has no idea a Command key exists.

**Capture phase, or it does not work.** xterm forwards keys to a shell and
CodeMirror has its own keymap; both would swallow a chord before a bubbling
listener saw it. The registry decides first, and the page sees the key only
when nothing claimed it. `preventDefault` is called **only once something has
claimed the chord** — an unclaimed key must reach the editor underneath
untouched.

**Commands are named, not closures.** A palette is this same list with a search
field over it, and a config layer rebinding a key needs something to name on
the other side of the arrow. Adding one is a member on `CommandId` and a
handler in `useCommands`; TypeScript points at the one you forgot.
`COMMAND_LABELS` is a `Record`, so a new command fails to compile until it has
a name a person can read.

**Composite actions belong to the store that owns the model.** `mod+w` calls
`closeActiveTab`, which lives on the window store, because "the thing in front"
is a statement about windows.

**What a key cannot reach, it asks for.** `mod+s` needs the text inside a
CodeMirror view and `mod+f` needs a bar belonging to one pane. Both park a
request naming a window, which that window's editor consumes and clears. Both
are guarded on the focused window actually being an editor with a tab open —
an unaddressed request would sit on the store forever and fire the instant a
file was opened there.

### The application menu gets first refusal

A menu accelerator is handled **before** the key reaches the page. Electron's
default menu binds `File > Close Window` to `CommandOrControl+W`, so with that
menu in place the renderer never hears `mod+w` at all.

`main/app/menu.service.ts` builds the menu from Electron's own roles with one
omission — the `close` item — and that omission is the entire reason the file
exists. Dropping the menu altogether would have been shorter and would have
taken Cmd+Q, Cmd+C and Cmd+V with it: on macOS those are accelerators rather
than anything Chromium does by itself, and text fields stop working without
them.

**Binding any other chord the menu already owns means doing the same there.**
`mod+r` is the second time it was done: Electron's `viewMenu` role puts Reload
on `CommandOrControl+R`, which reloaded the whole IDE — unsaved buffers
included — so the View menu is written out by hand without that item, and the
chord reloads the page in the focused browser tile. Force Reload stays on
`mod+shift+r` for the IDE itself.

The New Window item is the worked example of the rule pointing the other way.
It is in the menu — it is exactly the kind of thing a Window menu should carry
— and it deliberately has **no accelerator on it**, because an accelerator
there would take `mod+shift+n` away from the registry. It is in the Dock
tile's context menu too, for the case the chord cannot cover at all: the app
in the background, with no window to press a key in. Three entry points, one
command, and `DEFAULT_KEYBINDINGS` stays the only file where a chord is
written down.

### A chord can mean something only where it is pressed

`mod+n` is a new tab — another shell in a focused terminal tile, another
conversation in a focused agent tile — and nothing anywhere else. Most apps
put New Window on that chord; here a second copy of the app is the rarer
want, and it keeps `mod+shift+n`.

A command whose meaning depends on the focused tile **declines** where it has
none, by returning `false` from its handler. The listener runs the command
before claiming the key, and a declined chord counts as unclaimed: no
`preventDefault`, and the page underneath sees it as if no binding existed.
The alternative was a fallback — open a terminal somewhere when `mod+n` is
pressed in an editor — and a chord that does something different depending
on where you are should do nothing where it means nothing. Every other
command returns nothing and claims its chord everywhere, as before. The cost:
on Windows and Linux `mod+n` is Ctrl+N, which a shell reads as next-history,
and a focused terminal now takes it — the same trade `mod+w` and `mod+f`
already make there. And a web page loses the chord whatever the renderer
would answer: main has to decide in `before-input-event`, synchronously,
before the renderer is asked, so `mod+n` over a page is swallowed and then
declined. A page that binds Cmd+N for itself is rare, since browsers keep it.

**`window.*` means a tile; `app.*` means an OS window.** `window.splitRight`
splits the workbench; `app.newWindow` opens a second copy of the whole app
window. The prefixes carry that distinction because the word does not — see
[ADR-0032](../decisions.md).

No global shortcut is registered in main. One registered there fires while
the app is in the background, which is right for a media key and wrong for
"close tab".

### A web page is the one place the listener cannot hear

A `<webview>` is a separate `WebContents`, and a key pressed in it is
delivered to the guest alone — the embedder's document gets no `keydown`,
capture phase or not. So main listens to `before-input-event` on every guest
(`main/browser/shortcut.service.ts`), matches the key against the same table,
swallows a chord that is ours and sends the window `keybinding:command` with
the command it names. The window runs it from `useCommands` like any other.

That is why the table lives in `shared/` rather than here: the event is
synchronous, so main has to decide on the spot whether the page gets the key,
and it can only do that holding the table itself. A chord is still written
down once. See [browser.md](browser.md) and ADR-0053.

## The current table

| Chord | Command | |
| --- | --- | --- |
| `mod+s` | `file.save` | not in the menu, on purpose |
| `mod+f` | `editor.find` | find in the file on screen |
| `mod+e` | `editor.toggleMarkdown` | a markdown file as a page or as source; an SVG as a picture or as code |
| `mod+w` | `tab.close` | the thing in front, then the window |
| `mod+n` | `tab.new` | a shell in a focused terminal, a conversation in a focused agent tile; declined elsewhere |
| `mod+p` | `picker.open` | |
| `mod+b` | `sidebar.toggle` | the only way the panel goes away |
| `mod+shift+e` | `sidebar.explorer` | shows, never toggles |
| `mod+shift+f` | `sidebar.search` | |
| `mod+shift+b` | `sidebar.boards` | |
| `mod+shift+w` | `sidebar.worktrees` | free: Close All Windows is `opt+cmd+w` |
| `mod+shift+h` | `sidebar.agents` | the Agents view; `h` for the heart it wore as Favorites. Hide is `cmd+h`, without shift |
| `mod+shift+g` | `git.open` | |
| `mod+shift+i` | `agent.new` | a new conversation tab, routed like a file; on Windows and Linux the View menu's DevTools item takes this chord first |
| `mod+,` | `settings.open` | no menu claims it |
| `mod+shift+right` | `window.splitRight` | the arrow points where it appears |
| `mod+shift+down` | `window.splitDown` | |
| `mod+alt+arrow` | `window.moveLeft` … `moveDown` | trades places with the neighbour that way |
| `mod+shift+n` | `app.newWindow` | an OS window, not a tile |
| `mod+r` | `browser.reload` | the page in the focused browser tile, focused page or not; the View menu's Reload was taken out to free it |

The five sidebar chords **show** rather than toggle. `mod+b` is how the panel
goes away, and a key with two meanings is a key you have to look at the screen
to use. The rail buttons do toggle — a click on the thing you are already
looking at has nothing else it could mean.

## Rules

- **Never attach a `keydown` listener in a component.** The registry listens
  once, on `window`, in the capture phase. A component listener is behind both
  xterm and CodeMirror.
- **A chord is written once**, as a string, in `DEFAULT_KEYBINDINGS` — in
  `shared/keybinding.def.ts`, because main reads it too.
- **A context-dependent command declines rather than falls back.** It
  returns `false` where it has no meaning, and the key reaches the page —
  except a web page, which main has already taken the chord from.
- **`event.repeat` is dropped.** Nothing here is bound to a key worth
  repeating.
- **A chord in the table works over a web page for free;** one handled
  anywhere else does not. Main matches page keys against the same table.
- **Check the menu before claiming a chord.** If Electron's roles own it, the
  page will never see it.
- **Board tool shortcuts are the one local exception**, scoped to a focused
  board window — single letters with no modifier, which the registry does not
  deal in.

## Not there yet

- Rebinding. The table is already in the shape a config file would hand over;
  the config layer is what is missing. The Shortcuts settings page is read-only
  until then.
- The command palette, which is this list with a search field over it.
- Commands with arguments and a target window. `CommandId` is nullary and acts
  on `focusedId`; the palette needs that widened, and it is a renderer-only
  refactor.

## See also

[workbench.md](workbench.md) · [editor.md](editor.md) ·
[settings.md](settings.md) · [migration.md](../migration.md)
