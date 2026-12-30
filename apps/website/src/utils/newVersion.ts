/** Gets the name of the main script, which changes with every new version */
const findMainScript = (html: string): string | undefined =>
  /static\/js\/main\.[^"]+\.js/.exec(html)?.[0];

/**
 * Whether the website was updated after this page was made. That happens in
 * tabs that stay open, and when the service worker shows its saved page.
 * Such a page can't load any more code, because updates delete the old files.
 */
export async function isOutdated(): Promise<boolean> {
  try {
    const response = await fetch(window.location.pathname, {
      cache: 'no-store',
    });
    const newest = findMainScript(await response.text());
    const current = findMainScript(document.documentElement.outerHTML);
    // Without a script, this is some other page (like a login page for wifi)
    return newest !== undefined && newest !== current;
  } catch {
    return false;
  }
}

/** Opens the newest version of the website */
export async function openNewVersion(): Promise<void> {
  try {
    // Otherwise the service worker shows its saved page again
    // if the new one takes a moment. See `public/service-worker.js`.
    const cache = await window.caches.open('website');
    await cache.delete(window.location.pathname);
  } catch {
    // There is no saved page in this browser
  }
  window.location.reload();
}
