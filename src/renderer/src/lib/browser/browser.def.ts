/**
 * The browser module: what a tab is, and what a `<webview>` looks like from
 * here.
 *
 * Two things are worth reading before the types.
 *
 * **Why the state is a store and not component state.** A tab's facts — its
 * title, whether it is loading — are drawn in the window's header, and the
 * page itself is drawn in the window's body. Those are two components with a
 * window frame between them, so the facts have to live somewhere both can
 * reach. Keeping them on the window (the way an editor's `files` live there)
 * was the other option and is the wrong one: a page load rewrites the title,
 * the url and three flags, and doing that on the window store would hand a new
 * `windows` array to `useWindowRows` — re-rendering every pane in the
 * workbench because one page finished loading.
 *
 * **Why the element is typed here rather than imported.** The renderer has no
 * Electron typings and is not getting any: `tsconfig.web.json` lists
 * `vite/client` and nothing else, and an `import type { WebviewTag } from
 * 'electron'` in a renderer file is a line away from an import that isn't a
 * type. So the slice of the tag this module actually touches is written out
 * below. It is a shorter list than it looks like it should be, which is the
 * point — anything not on it is a capability the browser module does not have.
 */

/**
 * A fixed size to render a page at, in CSS pixels.
 *
 * `null` anywhere a `Viewport` is optional means "fill the tile", which is the
 * normal case and the one a tab starts in. A fixed viewport is the device
 * preview: the page is laid out at exactly this width, so its media queries
 * see the device it is pretending to be and not the pane it is sitting in.
 */
export interface Viewport {
  width: number;
  height: number;
}

/** A named size in the picker. The sizes are CSS pixels, not device pixels. */
export interface ViewportPreset extends Viewport {
  id: string;
  label: string;
}

/**
 * One tab's state.
 *
 * Split in two halves by who writes it. `draft` and `viewport` are the
 * person's: they come from the address bar and the size picker. Everything
 * else is the guest's, reported by the page as it loads and navigates — the
 * renderer never guesses at them, because a page can redirect, and an address
 * bar that shows where you *asked* to go rather than where you *are* is how a
 * phishing page gets to keep a bank's URL on screen.
 */
export interface BrowserTab {
  id: string;
  /** Where the guest actually is. `about:blank` until something is loaded. */
  url: string;
  /**
   * What the address bar is showing while it is being typed in, or null when
   * it should just show `url`. Cleared when a navigation commits, so the bar
   * snaps back to the truth the moment the page moves.
   */
  draft: string | null;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  /** null fills the tile; a size pins the page to a device. */
  viewport: Viewport | null;
  /** The last load failure, as the guest described it. Cleared on success. */
  error: string | null;
  /**
   * The page's own icon, already resolved to a `data:` URL, or null for the
   * generic globe.
   *
   * A `data:` URL and not the remote one the guest reported, because the
   * renderer cannot load a remote one: the IDE's CSP is
   * `img-src 'self' data:`. Main fetches it on the guest's session and hands
   * back bytes — see `browser:favicon`. Storing the resolved form means the
   * tab chip is an `<img src>` and nothing else, with no fetching in a
   * component that renders once per tab.
   */
  favicon: string | null;
  /**
   * Whether the page's DevTools are docked under it.
   *
   * Kept here rather than asked of the guest: with its DevTools drawn into a
   * view of main's, a guest's `isDevToolsOpened()` answers false while they
   * are open in front of you. Presentation, so it is not restored — a
   * reopened project brings its pages back, not their inspectors.
   */
  devtools: boolean;
}

/** The fields the guest reports. Everything a page is allowed to tell us. */
export type BrowserReport = Partial<
  Pick<
    BrowserTab,
    | 'url'
    | 'title'
    | 'loading'
    | 'canGoBack'
    | 'canGoForward'
    | 'error'
    | 'favicon'
  >
>;

/** Where a tab should start, for a tab that is not starting from nothing. */
export interface BrowserTabSeed {
  url: string;
  viewport: Viewport | null;
}

export interface BrowserStore {
  /** Keyed by tab id. A tab exists here from mount to unmount, and no longer. */
  tabs: Record<string, BrowserTab>;

  /**
   * The page each tab opens on, for tabs restored with a project.
   *
   * Separate from `tabs` rather than written into it, because `dropTab` would
   * take it straight back out: React mounts twice in development, so the
   * seeded tab would be dropped and re-created blank between the restore and
   * the first paint. This map is what `openTab` consults, and the only thing
   * that empties it is the next restore.
   *
   * It outlives the view, which is the one place this module lets anything do
   * that — and it means a browser window that is remounted (splitting the
   * grid moves it in the React tree, which reloads its guest) comes back on
   * the page it was restored onto instead of on `about:blank`. That is a
   * better wrong answer than the one it replaces, not a right one: a tab
   * navigated somewhere else since the restore still snaps back.
   */
  restored: Record<string, BrowserTabSeed>;

  /**
   * Seeds a tab. Idempotent, because it is called from the view's mount
   * effect and React may mount twice in development.
   */
  openTab: (id: string) => void;
  /** Forgets a tab. Called when the view holding its page unmounts. */
  dropTab: (id: string) => void;
  /**
   * Hands over where a project's restored tabs should open, replacing
   * whatever the last project left. Called once, before the windows holding
   * them are put on screen.
   */
  restoreTabs: (seeds: Record<string, BrowserTabSeed>) => void;

  /** The address bar, mid-edit. Null hands the bar back to `url`. */
  setDraft: (id: string, draft: string | null) => void;
  /** Pins a tab to a device size, or hands it back to the tile with null. */
  setViewport: (id: string, viewport: Viewport | null) => void;
  /** Docks the page's DevTools under it, or puts them away. */
  setDevtools: (id: string, open: boolean) => void;

  /**
   * Guest facts, in one write.
   *
   * One action rather than a setter per field: a single `did-navigate` moves
   * the url, the title, both history flags and the error at once, and five
   * `set` calls would be five renders of the same tab.
   */
  report: (id: string, patch: BrowserReport) => void;

  /**
   * The tab that has been asked to reload, or null.
   *
   * Parked here and consumed by the view holding that tab's `<webview>`, the
   * way `pendingSave` is for an editor: `mod+r` names a tab, and only the
   * view that created the element holds a reference to it. A tab id rather
   * than a window id, because every tab in a browser window stays mounted
   * and the request has to wake exactly one of them.
   */
  pendingReload: string | null;
  requestReload: (id: string) => void;
  /** Dropped by the view that has taken the request. */
  clearReload: () => void;
}

/**
 * The part of Electron's `<webview>` this module uses.
 *
 * Structural, so the element can be created with `document.createElement` and
 * cast once, at the one place it is made — see `browser.hook.ts`.
 */
export interface WebviewElement extends HTMLElement {
  src: string;
  partition: string;
  allowpopups: boolean;
  webpreferences: string;

  loadURL(url: string): Promise<void>;
  getURL(): string;
  getTitle(): string;
  reload(): void;
  stop(): void;
  goBack(): void;
  goForward(): void;
  canGoBack(): boolean;
  canGoForward(): boolean;
  /**
   * The guest's `WebContents` id, which is how main is told which page's
   * DevTools to dock. Throws until the guest has attached.
   */
  getWebContentsId(): number;
}

/** `page-title-updated`. */
export interface TitleEvent extends Event {
  title: string;
}

/** `did-navigate` and `did-navigate-in-page`. */
export interface NavigateEvent extends Event {
  url: string;
  isMainFrame?: boolean;
}

/**
 * `page-favicon-updated`. Absolute URLs, in document order.
 *
 * A page can declare several — a `.ico`, a couple of PNG sizes, an
 * `apple-touch-icon`. The first is taken, because document order puts the
 * one the author wrote first first, and a tab chip is drawing it at 14
 * pixels where the difference between a 32px and a 180px source is nothing.
 */
export interface FaviconEvent extends Event {
  favicons: string[];
}

/**
 * `did-fail-load`. Sub-frames fail constantly on a normal page — a blocked
 * tracker is a failed load — so `isMainFrame` is what separates a broken page
 * from a page that is fine.
 */
export interface FailLoadEvent extends Event {
  errorCode: number;
  errorDescription: string;
  validatedURL: string;
  isMainFrame: boolean;
}
