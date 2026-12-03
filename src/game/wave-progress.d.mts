export function waveProgress(total: number, incoming: number, enemies: readonly { on: boolean }[], breakSeconds: number): {
  total: number;
  remaining: number;
  cleared: number;
  seconds: number;
};
