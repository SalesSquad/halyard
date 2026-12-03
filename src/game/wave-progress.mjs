/** Pure HUD projection; simulation remains the authority for spawning and clears. */
export function waveProgress(total, incoming, enemies, breakSeconds) {
  const active = enemies.reduce((n, enemy) => n + (enemy.on ? 1 : 0), 0);
  const remaining = Math.min(total, incoming + active);
  const seconds = Math.max(0, Math.ceil(breakSeconds));
  return { total, remaining, cleared: total - remaining, seconds };
}
