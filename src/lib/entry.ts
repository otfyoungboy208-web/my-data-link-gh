// Decides where the root address sends a visitor.
// The Supabase session is the only thing that proves someone is signed in. The browser
// marker below never grants access: it only picks which of the two public account pages
// a logged-out visitor sees first, and each page links to the other.
const VISITED_KEY = "mdl:visited";

export type EntryDestination = "/SignUp" | "/SignIn" | "/dashboard" | "/admin";

export function entryDestination(visitor: { signedIn: boolean; isAdmin: boolean; visitedBefore: boolean }): EntryDestination {
  if (visitor.signedIn) return visitor.isAdmin ? "/admin" : "/dashboard";
  return visitor.visitedBefore ? "/SignIn" : "/SignUp";
}

export function hasVisitedBefore(): boolean {
  try { return window.localStorage.getItem(VISITED_KEY) !== null; } catch { return false; }
}

export function rememberVisit(): void {
  try { window.localStorage.setItem(VISITED_KEY, "1"); } catch { /* private browsing: the visitor is simply treated as new */ }
}
