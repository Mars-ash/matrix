export const AUTH_TOKEN_KEY = "matrix_auth_token";
export const AUTH_USER_KEY = "matrix_auth_user";

// Must match PROJECTS_CACHE_KEY in store.tsx. Duplicated on purpose to avoid an import cycle.
const PROJECTS_CACHE_KEY = "matrix_projects_cache";

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

/**
 * True when the signed-in user (as stored at login) is a customer account. Read straight
 * from storage so code outside React (trial storage, reducers) can check it too.
 */
export function isCustomerSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY);
    return raw ? JSON.parse(raw)?.role === "customer" : false;
  } catch {
    return false;
  }
}

let sessionSwitching = false;

/**
 * Called on a successful login, which always ends in a full page load (app/login/page.tsx).
 * Drops the cached project list and, until that load, stops the outgoing page from writing
 * its in-memory data (the previous account's projects and trial drafts) back to storage,
 * where the new account would pick it up.
 */
export function beginSessionSwitch(): void {
  sessionSwitching = true;
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(PROJECTS_CACHE_KEY);
  } catch {
    // storage unavailable
  }
}

/** True between a login and the page load that follows it: write nothing to storage. */
export function isSessionSwitching(): boolean {
  return sessionSwitching;
}

export function clearAuthStorage(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    localStorage.removeItem(PROJECTS_CACHE_KEY);
  } catch {
    // storage unavailable
  }
  document.cookie = "matrix_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
}
