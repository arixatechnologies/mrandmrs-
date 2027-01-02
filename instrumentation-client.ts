import { startTopNavigation } from './lib/top-loading';

export function onRouterTransitionStart(url: string) {
  startTopNavigation(url, window.location.href);
}
