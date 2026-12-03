/** Present only simulation time, never background or paused wall time. */
export function summarizeFlight(flightSeconds, wavesCleared) {
  const seconds = Math.max(0, Math.floor(flightSeconds));
  const minutes = Math.floor(seconds / 60);
  return { timeLabel: `${minutes}:${String(seconds % 60).padStart(2, "0")}`, wavesCleared };
}
