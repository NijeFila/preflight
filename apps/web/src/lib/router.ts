import { useEffect, useState } from 'preact/hooks';

export type Route = 'home' | 'advisor' | 'analyze';

const ROUTES: Readonly<Record<string, Route>> = { '#/advisor': 'advisor', '#/analyze': 'analyze' };

function current(): Route {
  return ROUTES[location.hash] ?? 'home';
}

export function href(route: Route): string {
  return route === 'home' ? '#/' : `#/${route}`;
}

export function navigate(route: Route): void {
  location.hash = href(route);
}

/** Hash routing, so a static deployment under any sub-path needs no server fallback. */
export function useRoute(): Route {
  const [route, setRoute] = useState(current);
  useEffect(() => {
    const update = (): void => setRoute(current());
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return route;
}
