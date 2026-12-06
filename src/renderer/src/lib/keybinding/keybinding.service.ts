import { normalizeKey, type Chord } from '@shared/keybinding.def';

/**
 * Parsing and matching are in `shared/keybinding.def.ts`, beside the table,
 * so that main matches a key pressed in a web page against exactly what this
 * registry matches against. Reading a DOM event is the renderer's own half.
 */
export { commandFor, parseChord, sameChord } from '@shared/keybinding.def';

/**
 * The chord a key event represents, or null when it is not one we can match.
 *
 * Null for the *other* platform's modifier: Cmd+Ctrl+W on macOS is a chord
 * somebody meant for something else, and must not be mistaken for `mod+w`.
 *
 * `event.key` rather than `event.code`, so a binding follows the letter
 * printed on the key. On a layout where that moves, the binding moves with it
 * — which is the behaviour to want unless the key is being used positionally,
 * and none of these are.
 */
export function chordOfEvent(event: KeyboardEvent, mac: boolean): Chord | null {
  if (mac ? event.ctrlKey : event.metaKey) return null;

  return {
    mod: mac ? event.metaKey : event.ctrlKey,
    shift: event.shiftKey,
    alt: event.altKey,
    key: normalizeKey(event.key),
  };
}
