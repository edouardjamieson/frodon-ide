/**
 * The IDE's shortcuts, while a web page has the focus.
 *
 * The keybinding registry listens on the renderer's `window`, in the capture
 * phase, and that is enough for everything the IDE draws itself — xterm and
 * CodeMirror included. It is not enough for a `<webview>`. The guest is its
 * own `WebContents` in its own process, and a key pressed while it has the
 * focus is delivered to the guest and only to the guest: the embedder's
 * document never sees a `keydown`, captured or otherwise. So with a page
 * focused, `mod+w` did nothing, `mod+p` did nothing, and the only way out of
 * the tile was the mouse.
 *
 * `before-input-event` on the guest is the one place that key can be seen
 * before the page gets it. Main matches it against the shared table, keeps a
 * chord that is one of ours from the page, and tells the window holding the
 * page which command to run. Everything else goes through untouched — a page
 * keeps its own shortcuts for every chord the IDE has not claimed, which is
 * the same rule the registry follows for the editor.
 *
 * This adds no capability to the guest. It is a listener main attaches to a
 * `WebContents` main already owns, it reads keys the page never had a say
 * in, and the message goes to the host window, never to the page.
 */
import { type Input, type WebContents } from 'electron';
import {
  commandFor,
  normalizeKey,
  type Chord,
  type CommandId,
} from '@shared/keybinding.def';

/** `mod` is Cmd on macOS and Ctrl elsewhere — the same split as the renderer. */
const MAC = process.platform === 'darwin';

/**
 * Catches the table's chords on their way into `guest`, and runs them in
 * `host` — the window whose document holds the `<webview>`.
 *
 * `leave` names commands whose chords the guest keeps. A web page leaves
 * none; the DevTools leave the two whose chords they use themselves — see
 * `devtools.service.ts`.
 */
export function forwardShortcuts(
  guest: WebContents,
  host: WebContents,
  leave: readonly CommandId[] = []
): void {
  guest.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;

    const chord = chordOfInput(input);
    if (!chord) return;

    const command = commandFor(chord);
    if (!command || leave.includes(command)) return;

    // Swallowed even when it is a repeat, so holding `mod+w` does not run it
    // once and then hand the page forty of them. Only the first press is
    // forwarded, as the registry does with `event.repeat`.
    event.preventDefault();
    if (input.isAutoRepeat) return;

    // The window can be closing with the guest still attached for a frame.
    if (host.isDestroyed()) return;
    host.send('keybinding:command', { command });
  });
}

/**
 * Electron's `Input` as a chord — `chordOfEvent` in the renderer, for the
 * other shape a key arrives in. The same rules: the other platform's modifier
 * disqualifies a match, and `key` is the letter printed on the key.
 */
function chordOfInput(input: Input): Chord | null {
  if (MAC ? input.control : input.meta) return null;

  return {
    mod: MAC ? input.meta : input.control,
    shift: input.shift,
    alt: input.alt,
    key: normalizeKey(input.key),
  };
}
