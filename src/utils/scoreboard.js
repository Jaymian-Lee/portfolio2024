export function readScoreboard(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved) ?? fallback();
  } catch {
    // Invalid or unavailable local storage should still allow a new game.
  }
  return fallback();
}
