// Marks that nobody was signed in the last time, so that the schedules in this
// browser are added to the account that signs in next. It's saved, because the
// page can be closed or reloaded while it is still connecting to the account.
const GUEST_LOCAL_STORAGE_KEY = 'was-signed-out';

export function markGuest(): void {
  try {
    window.localStorage.setItem(GUEST_LOCAL_STORAGE_KEY, 'true');
  } catch {
    // Local storage is blocked, so there are no schedules in it either
  }
}

export function isMarkedAsGuest(): boolean {
  try {
    return window.localStorage.getItem(GUEST_LOCAL_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function unmarkGuest(): void {
  try {
    window.localStorage.removeItem(GUEST_LOCAL_STORAGE_KEY);
  } catch {
    // It wasn't set either
  }
}
