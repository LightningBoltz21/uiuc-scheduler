/**
 * Resolves once the page is visible: right away if the user is looking at it,
 * otherwise when they come back to its tab.
 * Used to avoid refreshing data in tabs that were left open in the background.
 */
export default async function waitUntilVisible(): Promise<void> {
  if (!document.hidden) return;
  await new Promise<void>((resolve) => {
    const listener = (): void => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', listener);
      resolve();
    };
    document.addEventListener('visibilitychange', listener);
  });
}
