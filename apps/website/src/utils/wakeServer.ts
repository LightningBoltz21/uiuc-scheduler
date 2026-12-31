// Google and Azure turn a server off after 15 to 20 minutes without requests
const STAYS_AWAKE_MS = 10 * 60 * 1000;

const wokenAt = new Map<string, number>();

async function sendEmptyRequest(url: string): Promise<void> {
  // We don't need the answer, and aren't always allowed to read it ("no-cors").
  // Our cloud functions turn this down (401) before they do anything else.
  await fetch(url, { method: 'HEAD', mode: 'no-cors' });
}

/**
 * Wakes a server that will probably be needed soon, if it may be off.
 * Its first answer would take 2 to 4 seconds longer then.
 */
export default function wakeServer(url: string): void {
  if (Date.now() - (wokenAt.get(url) ?? -Infinity) < STAYS_AWAKE_MS) return;
  wokenAt.set(url, Date.now());
  // Without this, everything still works, just not as fast
  sendEmptyRequest(url).catch(() => undefined);
}
