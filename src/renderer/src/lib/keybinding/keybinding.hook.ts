import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useAppInfo } from '~/lib/app';
import { useBrowserStore } from '~/lib/browser';
import { isMarkdownPath, isSvgPath, useEditorStore } from '~/lib/editor';
import { useFilePickerStore } from '~/lib/file-picker';
import { useSettingsStore } from '~/lib/settings';
import { useSidebarStore, type SidebarModule } from '~/lib/sidebar';
import { useWindowStore } from '~/lib/window';
import { chordOfEvent, commandFor } from './keybinding.service';
import type { CommandId, CommandResult } from './keybinding.def';

/**
 * What each command actually does.
 *
 * One table, built from the stores, so that the thing a key runs and the thing
 * a palette will run are the same thing. Nothing here reaches into a
 * component: every command is a call into a store, which is what makes them
 * runnable from a key, a menu item, or a search field without caring which.
 */
export function useCommands(): Record<CommandId, () => CommandResult> {
  const focusedId = useWindowStore((state) => state.focusedId);
  const closeActiveTab = useWindowStore((state) => state.closeActiveTab);
  const split = useWindowStore((state) => state.split);
  const swap = useWindowStore((state) => state.swap);
  const openGit = useWindowStore((state) => state.openGit);
  const openTerminal = useWindowStore((state) => state.openTerminal);
  const openAgent = useWindowStore((state) => state.openAgent);
  const openPicker = useFilePickerStore((state) => state.openPicker);
  const openSettings = useSettingsStore((state) => state.openSettings);
  const requestSave = useEditorStore((state) => state.requestSave);
  const requestFind = useEditorStore((state) => state.requestFind);
  const toggleMarkdownSource = useEditorStore(
    (state) => state.toggleMarkdownSource
  );
  const toggleSvgPicture = useEditorStore((state) => state.toggleSvgPicture);
  const requestReload = useBrowserStore((state) => state.requestReload);
  const setModule = useSidebarStore((state) => state.setModule);
  const toggleCollapsed = useSidebarStore((state) => state.toggleCollapsed);

  /**
   * Shows a sidebar module, opening the panel if it was hidden. What all three
   * of the `mod+shift` sidebar chords do.
   *
   * It only ever shows. Pressing the chord for the module already on screen
   * leaves it there rather than collapsing the panel, because `mod+b` is how
   * the panel goes away and a key with two meanings is a key you have to look
   * at the screen to use. The rail buttons do toggle — a click on the thing
   * you are already looking at has nothing else it could mean.
   */
  const showModule = useCallback(
    (module: SidebarModule) => {
      setModule(module);
      // Asking for a module while the sidebar is collapsed means asking for
      // the sidebar too. Reading `collapsed` through the store rather than
      // subscribing to it keeps this command out of the re-render path of
      // every drag of the sidebar's edge.
      if (useSidebarStore.getState().collapsed) toggleCollapsed();
    },
    [setModule, toggleCollapsed]
  );

  /**
   * Asks the focused window to write its tab out.
   *
   * Only an editor has anything to write, and the type is read through
   * `getState` rather than subscribed to — a command that re-ran every time a
   * pane changed shape would rebuild this table for nothing. An unaddressed
   * request would also sit on the store forever, since no editor would ever
   * come along to consume it.
   */
  const save = useCallback(() => {
    const { windows } = useWindowStore.getState();
    const focused = windows.find((window) => window.id === focusedId);
    // A window with no tab open has nothing to write, and the request would
    // sit on the store until a file *was* opened there — and then save it the
    // instant it appeared.
    if (focused?.type === 'editor' && focused.activeFile) {
      requestSave(focusedId);
    }
  }, [focusedId, requestSave]);

  /**
   * Asks the focused window to open its find bar.
   *
   * Guarded exactly as `save` is, and for the second of its two reasons: a
   * request addressed to a terminal would sit on the store until an editor
   * came along, and then open a find bar in a window nobody asked about. The
   * chord does nothing in a shell, which is the right answer — there is
   * nothing in one to search.
   */
  const findInFile = useCallback(() => {
    const { windows } = useWindowStore.getState();
    const focused = windows.find((window) => window.id === focusedId);
    if (focused?.type === 'editor' && focused.activeFile) {
      requestFind(focusedId);
    }
  }, [focusedId, requestFind]);

  /**
   * Flips the focused window between a markdown page and its source, or an
   * SVG's code and its picture.
   *
   * Only for a window showing one of those. Elsewhere it is a toggle with
   * nothing to show for it, and the next markdown file opened in that pane
   * would arrive as source for a reason nobody could see.
   */
  const toggleMarkdown = useCallback(() => {
    const { windows } = useWindowStore.getState();
    const focused = windows.find((window) => window.id === focusedId);
    if (focused?.type !== 'editor') return;
    if (isMarkdownPath(focused.activeFile)) toggleMarkdownSource(focusedId);
    else if (isSvgPath(focused.activeFile)) toggleSvgPicture(focusedId);
  }, [focusedId, toggleMarkdownSource, toggleSvgPicture]);

  /**
   * Another shell in a focused terminal, another conversation in a focused
   * agent tile — always in *that* tile, never routed elsewhere.
   *
   * Declined everywhere else rather than given a fallback. The only fallback
   * on offer was to open a terminal or a conversation somewhere, and a chord
   * whose result depends on where you happen to be should do nothing where it
   * means nothing; `false` lets the key through to the page instead.
   */
  const newTab = useCallback((): CommandResult => {
    const { windows } = useWindowStore.getState();
    const focused = windows.find((window) => window.id === focusedId);
    if (focused?.type === 'terminal') openTerminal(focusedId);
    else if (focused?.type === 'agent') openAgent(focusedId);
    else return false;
  }, [focusedId, openTerminal, openAgent]);

  /**
   * Asks the page on screen in the focused browser window to reload.
   *
   * Parked on the browser store by tab, the way `save` parks a request for
   * an editor: the `<webview>` is held by a ref inside the view that made it,
   * and no store can reach it. Only for a browser window — anywhere else the
   * chord does nothing, which beats what it did before the menu gave it up,
   * reloading the whole IDE and every unsaved file in it.
   */
  const reloadPage = useCallback(() => {
    const { windows } = useWindowStore.getState();
    const focused = windows.find((window) => window.id === focusedId);
    if (focused?.type === 'browser' && focused.activeTab) {
      requestReload(focused.activeTab);
    }
  }, [focusedId, requestReload]);

  return useMemo(
    () => ({
      'file.save': save,
      'editor.find': findInFile,
      'editor.toggleMarkdown': toggleMarkdown,
      'tab.close': () => closeActiveTab(focusedId),
      'tab.new': newTab,
      'picker.open': () => openPicker(),
      'sidebar.toggle': () => toggleCollapsed(),
      'sidebar.explorer': () => showModule('EXPLORER'),
      'sidebar.search': () => showModule('SEARCH'),
      'sidebar.boards': () => showModule('BOARDS'),
      'sidebar.worktrees': () => showModule('WORKTREES'),
      'sidebar.agents': () => showModule('AGENTS'),
      'git.open': () => openGit(),
      'agent.new': () => void openAgent(),
      // No section named, so the dialog reopens on the page it was last left
      // on — the chord is for going back to settings, and the places that
      // mean a *particular* setting pass one.
      'settings.open': () => openSettings(),
      // A no-op when the window is too small to halve that way, which is
      // `split`'s own answer and not something a shortcut should second-guess.
      'window.splitRight': () => split(focusedId, 'right'),
      'window.splitDown': () => split(focusedId, 'down'),
      // Also no-ops at the edge of the workbench.
      'window.moveLeft': () => swap(focusedId, 'left'),
      'window.moveRight': () => swap(focusedId, 'right'),
      'window.moveUp': () => swap(focusedId, 'up'),
      'window.moveDown': () => swap(focusedId, 'down'),
      // Main makes the window; there is nothing in a store to update, because
      // the new window is a whole second renderer with stores of its own.
      'app.newWindow': () => void window.frodon.window.open(),
      'browser.reload': reloadPage,
    }),
    [
      save,
      findInFile,
      toggleMarkdown,
      closeActiveTab,
      newTab,
      focusedId,
      openPicker,
      toggleCollapsed,
      showModule,
      openGit,
      openAgent,
      openSettings,
      split,
      swap,
      reloadPage,
    ]
  );
}

/**
 * Listens for chords and runs what they are bound to. Mount this ONCE near the
 * app root.
 *
 * On `window`, in the **capture** phase, which is the only placement that
 * works: a global binding has to be seen before anything in the page can
 * swallow it, and two things in this app swallow keys for a living — xterm,
 * which forwards them to a shell, and CodeMirror, which has a keymap of its
 * own. Capture means the registry decides first and the page sees the key only
 * when nothing claimed it.
 *
 * No global shortcut is registered in main. One registered there fires even
 * when the app is in the background, which is right for a media key and wrong
 * for "close tab". The one chord main *had* to give up is Cmd+W, and it gave
 * it up by not putting it in the menu — see `main/app/menu.service.ts`. Main
 * does watch the keys going into a web page, which this listener cannot hear,
 * and hands the ones in the table back here — see `main/browser/`.
 */
export const useKeybindingEffect = (): void => {
  const commands = useCommands();
  const platform = useAppInfo()?.platform;
  const mac = platform === 'darwin';

  // The listener is attached once per platform rather than once per command
  // table, which changes identity whenever a window is focused or opened.
  // Reading the current table through a ref keeps the two apart.
  const commandsRef = useRef(commands);
  useEffect(() => {
    commandsRef.current = commands;
  }, [commands]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Holding a chord down should not run it forty times. Every command
      // here is discrete — nothing is bound to a key worth repeating.
      if (event.repeat) return;

      const chord = chordOfEvent(event, mac);
      if (!chord) return;

      const command = commandFor(chord);
      if (!command) return;

      // Only once something has claimed the chord: an unclaimed key must
      // reach the editor underneath untouched. A command can decline a chord
      // it has no meaning for where focus is — `tab.new` outside a terminal
      // or an agent tile — and that counts as unclaimed. Running it before
      // deciding costs nothing: a declining command has done nothing.
      if (commandsRef.current[command]() === false) return;
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [mac]);

  // The same commands, for a chord pressed while a web page had the focus.
  // That key went to the guest — another process — and never reached the
  // listener above; main caught it in `before-input-event` and says which
  // command it was. Looked up before running, since an event is a payload
  // like any other.
  useEffect(
    () =>
      window.frodon.keybinding.onCommand((command) => {
        const run = commandsRef.current[command];
        if (typeof run === 'function') run();
      }),
    []
  );
};
