/**
 * A page's DevTools, docked in the tile that shows the page.
 *
 * A `<webview>` opens its DevTools in a window of their own — a guest cannot
 * use the docked modes — and a detached window is the wrong shape for a tile
 * you have sized beside your code. Electron's answer is
 * `setDevToolsWebContents`: hand the guest a `WebContents` to draw its
 * DevTools in.
 *
 * **That `WebContents` cannot be a second `<webview>`,** which is what
 * Electron's own documentation shows and what would have kept all of this in
 * the renderer. Measured on Electron 44: the DevTools front end loads into the
 * second guest and draws its tabs, but it is never connected to the page —
 * the Elements panel stays empty and every protocol request goes unanswered.
 * The same call into a `WebContentsView` or a `BrowserWindow` connects at
 * once. See learned.md.
 *
 * So the DevTools live in a `WebContentsView` main lays over the window, at
 * bounds the renderer measures from an empty pane it leaves under the page.
 * The renderer owns where; main owns the view. A native view is drawn above
 * every DOM element, so the renderer also hides it whenever something of its
 * own — a dialog, the file picker, a menu — is drawn over that pane.
 *
 * The guest is named by its `WebContents` id, which the renderer reads off
 * the element. An id from the renderer is input, so it is only honoured for a
 * `webview` guest whose host is the window that asked.
 */
import {
  BrowserWindow,
  WebContentsView,
  webContents,
  type WebContents,
} from 'electron';
import type { DevtoolsBounds } from '@shared/browser.def';
import { routePopups } from './browser.service';
import { forwardShortcuts } from './shortcut.service';

interface Docked {
  /** The window's renderer — the only one allowed to move or close these. */
  host: WebContents;
  view: WebContentsView;
  window: BrowserWindow;
  /** Last bounds applied, so an unchanged placement does no native work. */
  bounds: DevtoolsBounds | null;
}

/** Open DevTools by the id of the guest they inspect. */
const docked = new Map<number, Docked>();

/**
 * The guest `guestId` names, if it is a `<webview>` of `host`'s window.
 *
 * Both checks matter. Without the type, a renderer could name its own
 * `WebContents` — or another window's — and have main open DevTools on the
 * IDE itself; without the host, one window could reach into another's tabs.
 */
function guestOf(host: WebContents, guestId: number): WebContents | null {
  if (!Number.isInteger(guestId)) return null;
  const guest = webContents.fromId(guestId);
  if (!guest || guest.isDestroyed()) return null;
  if (guest.getType() !== 'webview') return null;
  if (guest.hostWebContents !== host) return null;
  return guest;
}

/**
 * Opens `guestId`'s DevTools into a new view on `host`'s window, hidden until
 * the renderer places it. Opening what is already open is a no-op.
 */
export function openDevtools(host: WebContents, guestId: number): boolean {
  const guest = guestOf(host, guestId);
  const window = BrowserWindow.fromWebContents(host);
  if (!guest || !window) return false;
  if (docked.has(guestId)) return true;

  // Default preferences, which are sandboxed with context isolation. The
  // DevTools front end needs nothing more: its bridge to the page is
  // Chromium's own, set up by `setDevToolsWebContents`, not a preload.
  const view = new WebContentsView();
  view.setVisible(false);
  window.contentView.addChildView(view);
  docked.set(guestId, { host, view, window, bounds: null });

  const devtools = view.webContents;
  // A link in the DevTools — a source URL, a "learn more" — goes where a
  // link in the page does: the real browser, never a window of ours.
  routePopups(devtools);
  // The IDE's chords work in here as they do over the page, except find and
  // go-to-file: the DevTools use both chords themselves, for searching the
  // Elements tree and opening a source. The IDE's find is a no-op in a
  // browser tile, and with the cursor in the DevTools, their go-to-source is
  // the file you meant.
  forwardShortcuts(devtools, host, ['editor.find', 'picker.open']);
  // A click in a native view is invisible to the renderer, so the tile has
  // to be told it now has the focus — or `mod+w` would close another one.
  devtools.on('focus', () => {
    if (!host.isDestroyed()) host.send('browser:devtools-focused', { guestId });
  });

  // Called once per view: a front end that has been used for one target is
  // not handed to another. Reopening makes a new view instead.
  guest.setDevToolsWebContents(devtools);
  guest.openDevTools();

  // The tab closed, or the whole window did. Closing the DevTools does not
  // destroy the view they were drawn in — that is the caller's job, and this
  // is the caller.
  guest.once('destroyed', () => closeDevtools(host, guestId));
  return true;
}

/** Lays `guestId`'s DevTools over `bounds`, or hides them with null. */
export function placeDevtools(
  host: WebContents,
  guestId: number,
  bounds: DevtoolsBounds | null
): void {
  const entry = docked.get(guestId);
  if (!entry || entry.host !== host || entry.window.isDestroyed()) return;

  if (!bounds || !validBounds(bounds)) {
    entry.bounds = null;
    entry.view.setVisible(false);
    return;
  }

  // The renderer measures in CSS pixels and a view is placed in the window's
  // points. They differ by the page zoom — View > Zoom In — which only main
  // can read.
  const zoom = host.getZoomFactor();
  const placed = {
    x: Math.round(bounds.x * zoom),
    y: Math.round(bounds.y * zoom),
    width: Math.round(bounds.width * zoom),
    height: Math.round(bounds.height * zoom),
  };
  if (entry.bounds && sameBounds(entry.bounds, placed)) return;

  entry.bounds = placed;
  entry.view.setBounds(placed);
  entry.view.setVisible(true);
}

/** Closes `guestId`'s DevTools and destroys their view. */
export function closeDevtools(host: WebContents, guestId: number): void {
  const entry = docked.get(guestId);
  if (!entry || entry.host !== host) return;
  docked.delete(guestId);

  // Not `guestOf`: this also runs from the guest's own `destroyed`, when the
  // guest can no longer be asked anything — and a stale id that is not in
  // the map has already returned above.
  const guest = webContents.fromId(guestId);
  if (guest && !guest.isDestroyed() && guest.hostWebContents === host) {
    guest.closeDevTools();
  }
  if (!entry.window.isDestroyed()) {
    entry.window.contentView.removeChildView(entry.view);
  }
  if (!entry.view.webContents.isDestroyed()) entry.view.webContents.close();
}

function validBounds(bounds: DevtoolsBounds): boolean {
  return (
    [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) &&
    bounds.width > 0 &&
    bounds.height > 0
  );
}

function sameBounds(a: DevtoolsBounds, b: DevtoolsBounds): boolean {
  return (
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  );
}
