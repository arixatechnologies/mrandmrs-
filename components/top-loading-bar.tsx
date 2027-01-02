"use client";

import { Suspense, useEffect, useSyncExternalStore } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { completeTopNavigation, isTopLoading, serverTopLoading, subscribeTopLoading } from '@/lib/top-loading';

function NavigationComplete() {
  const pathname = usePathname(), search = useSearchParams().toString();
  useEffect(() => { completeTopNavigation(); }, [pathname, search]);
  return null;
}

export function TopLoadingBar() {
  const loading = useSyncExternalStore(subscribeTopLoading, isTopLoading, serverTopLoading);
  return <>
    <div className={'top-loading-bar' + (loading ? ' is-loading' : '')} role="progressbar" aria-label="Loading page" aria-hidden={!loading}><span /></div>
    <Suspense fallback={null}><NavigationComplete /></Suspense>
  </>;
}
