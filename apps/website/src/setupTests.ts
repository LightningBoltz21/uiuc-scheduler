// Runs before each test file.

// Every browser has `matchMedia`, but the test environment doesn't.
// This stands in for a screen that no media query matches.
window.matchMedia = (media): MediaQueryList => ({
  media,
  matches: false,
  onchange: null,
  addEventListener: (): void => undefined,
  removeEventListener: (): void => undefined,
  addListener: (): void => undefined,
  removeListener: (): void => undefined,
  dispatchEvent: (): boolean => false,
});

export {};
