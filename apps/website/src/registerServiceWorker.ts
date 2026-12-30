// The schedule only shows up a while after the page has loaded.
// Saving can wait until then, so that it doesn't slow down this visit.
const DELAY_MS = 5000;

/**
 * Saves the scripts and styles that this visit used for the service worker,
 * including the ones that were only downloaded later on (like Firestore).
 * It can't save those itself, since it isn't in charge of the first visit.
 * It could save the others, but Safari would then download them again.
 */
async function saveStaticFiles(): Promise<void> {
  const cache = await window.caches.open('website');
  const staticUrl = new URL('static/', document.baseURI).href;
  const urls = performance
    .getEntriesByType('resource')
    .map(({ name }) => name)
    .filter((url) => url.startsWith(staticUrl));
  await Promise.all(Array.from(new Set(urls), (url) => cache.add(url)));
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
  window.addEventListener('load', () => {
    setTimeout(() => {
      register().catch(() => {
        // The website works the same without it, just not as fast
      });
    }, DELAY_MS);
  });
}
