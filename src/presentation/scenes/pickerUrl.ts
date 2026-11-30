/**
 * Keep the address bar honest after the picker has consumed `?game=`.
 * First load still auto-starts; refresh after ← Games no longer re-enters.
 */

/** Drop the `game` query param without reloading. Hash and other params stay. */
export function clearGameSearchParam(
  href: string = typeof window === 'undefined' ? 'http://local/' : window.location.href,
  replace: (url: string) => void = (url) => {
    if (typeof history !== 'undefined' && typeof window !== 'undefined') {
      history.replaceState(null, '', url);
    }
  },
): string {
  const url = new URL(href, 'http://local/');
  if (!url.searchParams.has('game')) return url.pathname + url.search + url.hash;
  url.searchParams.delete('game');
  const next = `${url.pathname}${url.search}${url.hash}`;
  replace(next);
  return next;
}
