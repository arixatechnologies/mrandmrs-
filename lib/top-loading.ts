// Lightweight shared activity store. No fetch/history patching: background polls,
// exports and cancelled checkout navigation must not start the page indicator.
const tasks = new Set<symbol>();
const listeners = new Set<() => void>();
let finishNavigation: (() => void) | undefined;
let navigationTimeout: ReturnType<typeof setTimeout> | undefined;

function notify(previous: boolean) {
  if (previous !== (tasks.size > 0)) for (const listener of listeners) listener();
}

export function beginTopLoading() {
  const previous = tasks.size > 0, task = Symbol('page-load');
  tasks.add(task); notify(previous);
  return () => {
    const previous = tasks.size > 0;
    tasks.delete(task); notify(previous);
  };
}

export function subscribeTopLoading(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const isTopLoading = () => tasks.size > 0;
export const serverTopLoading = () => false;

export function completeTopNavigation() {
  if (navigationTimeout) clearTimeout(navigationTimeout);
  navigationTimeout = undefined;
  finishNavigation?.(); finishNavigation = undefined;
}

export function startTopNavigation(href: string, currentHref: string) {
  // Next calls this for real router transitions, after navigation guards allow it.
  let target: URL, current: URL;
  try { current = new URL(currentHref); target = new URL(href, current); }
  catch { return; }
  const samePage = target.pathname === current.pathname && target.search === current.search;
  if (target.origin !== current.origin || samePage) { completeTopNavigation(); return; }
  // Start the replacement first so rapid navigation never flashes the bar off.
  const finish = beginTopLoading();
  completeTopNavigation(); finishNavigation = finish;
  // A cancelled/failed router transition has no commit event. Do not leave a
  // permanent overlay in that case; this timeout does not claim a successful load.
  navigationTimeout = setTimeout(completeTopNavigation, 30_000);
}
