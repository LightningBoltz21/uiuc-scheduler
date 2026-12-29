import { useLayoutEffect, useState } from 'react';

/**
 * Gets whether the given CSS media query is matched or not.
 * Runs a layout effect to synchronously update the media match state
 */
export default function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(
    () => window.matchMedia(query).matches
  );

  useLayoutEffect(() => {
    const media = window.matchMedia(query);
    const listener = (): void => setMatches(media.matches);
    listener();
    // Safari <14 only has the older `addListener`:
    // https://caniuse.com/mdn-api_mediaquerylist_addlistener
    if (media.addEventListener == null) {
      media.addListener(listener);
      return (): void => media.removeListener(listener);
    }
    media.addEventListener('change', listener);
    return (): void => media.removeEventListener('change', listener);
  }, [query]);

  return matches;
}
