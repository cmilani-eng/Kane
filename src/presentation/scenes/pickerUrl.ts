/**
 * Keep the address bar honest after `?game=` (the picker) or `?join=` (Kane's menu) has been used.
 * First load still acts on it; a refresh later does not do it again.
 */

/** Drop one query param without reloading. Hash and other params stay. */
export function clearSearchParam(
  name: string,
  href: string = typeof window === 'undefined' ? 'http://local/' : window.location.href,
  replace: (url: string) => void = (url) => {
    if (typeof history !== 'undefined' && typeof window !== 'undefined') {
      history.replaceState(null, '', url);
    }
  },
): string {
  const url = new URL(href, 'http://local/');
  if (!url.searchParams.has(name)) return url.pathname + url.search + url.hash;
  url.searchParams.delete(name);
  const next = `${url.pathname}${url.search}${url.hash}`;
  replace(next);
  return next;
}
