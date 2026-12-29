/**
 * Saves the scripts and styles of this page for the service worker.
 * It would do this itself, but Safari would then download them again.
 */
async function saveStaticFiles(): Promise<void> {
  const cache = await window.caches.open('website');
  const urls = [
    ...Array.from(document.scripts, ({ src }) => src),
    ...Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
      ({ href }) => href
    ),
  ].filter((url) => url.startsWith(new URL('static/', document.baseURI).href));
  await Promise.all(urls.map((url) => cache.add(url)));
}

async function register(): Promise<void> {
  if (navigator.serviceWorker.controller === null) await saveStaticFiles();
  await navigator.serviceWorker.register(
    `${process.env.PUBLIC_URL}/service-worker.js`
  );
}

/**
 * Lets the browser keep a copy of the website, so that it opens right away
 * the next time. See `public/service-worker.js` for how it works.
 */
export default function registerServiceWorker(): void {
  if (process.env.NODE_ENV !== 'production') return;
  if (!('serviceWorker' in navigator)) return;
  // Wait until everything has loaded, so that it doesn't slow down this visit
  window.addEventListener('load', () => {
    register().catch(() => {
      // The website works the same without it, just not as fast
    });
  });
}
