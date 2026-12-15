// The "shared tablet" setting lives only in this browser, so other devices never change.
export type TabletKid = { login: string; name: string; emoji: string; theme: string };
const key = 'pip.sharedTablet';

/** The kids shown on this tablet, or null when this device is not a shared tablet. */
export function tabletKids(): TabletKid[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    return Array.isArray(saved) ? saved : null;
  } catch {
    return null;
  }
}
export function saveTabletKids(kids: TabletKid[] | null) {
  try {
    if (kids) localStorage.setItem(key, JSON.stringify(kids));
    else localStorage.removeItem(key);
  } catch {}
}
