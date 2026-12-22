export const MIN_WIDTH = 540;
export const MOBILE = 760;
export function panelWidth(viewport: number, width = viewport * 0.6) {
  if (viewport <= MOBILE) return viewport;
  return Math.round(Math.max(MIN_WIDTH, Math.min(width, viewport - 380)));
}
export function resizeIntent(viewport: number, raw: number) {
  if (raw < MIN_WIDTH) return 'close';
  if (raw > Math.max(MIN_WIDTH, viewport - 380)) return 'full';
  return 'resize';
}
