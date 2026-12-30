export const MIN_WIDTH = 540;
export const MOBILE = 760;
// 为列表本身、内边距和纵向滚动条保留空间，左侧导航不计入其中。
const LIST_SPACE = 380;
export function canDock(workspace: number) {
  return workspace >= MIN_WIDTH + LIST_SPACE;
}
export function panelWidth(viewport: number, width = viewport * 0.6, workspace = viewport) {
  if (!canDock(workspace)) return viewport;
  return Math.round(Math.max(MIN_WIDTH, Math.min(width, workspace - LIST_SPACE)));
}
export function resizeIntent(workspace: number, raw: number) {
  if (raw < MIN_WIDTH) return 'close';
  if (raw > workspace - LIST_SPACE) return 'full';
  return 'resize';
}
