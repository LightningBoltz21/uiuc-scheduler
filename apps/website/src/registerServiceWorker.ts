/**
 * Lets the browser keep a copy of the website, so that it opens right away
 * the next time. See `public/service-worker.js` for how it works.
 */
export default function registerServiceWorker(): void {
  if (process.env.NODE_ENV !== 'production') return;
  if (!('serviceWorker' in navigator)) return;
  // Wait until everything has loaded, so that it doesn't slow down this visit
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${process.env.PUBLIC_URL}/service-worker.js`)
      .catch(() => {
        // The website works the same without it, just not as fast
      });
  });
}
