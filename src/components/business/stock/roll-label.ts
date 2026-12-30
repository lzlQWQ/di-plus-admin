import { canView, type DocumentRow } from '/@/api/business/stock/stock-api';
import { displayDecimal } from '/@/lib/decimal';
import { canPrintRoll } from './document-permissions';

export type RollLabel = { code: string; material: string; description: string; quantity: string };

// 保留卷号原文，尤其是前导零。打印内容只取允许查看的明细字段，不使用未保存的输入。
export function rollLabels(detail: DocumentRow, current: DocumentRow): RollLabel[] {
  return previewLabels(detail, current).map(card => card.label);
}

// 材料键只用于屏幕批读，打印输出严格沿用原卷标白名单，不按卷号或数组位置推断来源。
export type LabelPreview = { label: RollLabel; materialId?: string };
export function previewLabels(detail: DocumentRow, current: DocumentRow): LabelPreview[] {
  if (
    !canPrintRoll() ||
    !current.id ||
    current.version == null ||
    detail.id !== current.id ||
    detail.version !== current.version ||
    current.status !== 'POSTED' ||
    detail.status !== 'POSTED' ||
    !detail.lines?.length
  )
    return [];
  const cards: LabelPreview[] = [];
  for (const line of detail.lines) {
    if (typeof line.barcode !== 'string' || !line.barcode.trim()) return [];
    const text = (field: string, key = field) => (canView('roll', field, line) && typeof line[key] === 'string' ? line[key] : '');
    const label = {
      code: line.barcode,
      material: text('materialId', 'materialName'),
      description: [text('color'), text('spec')].filter(Boolean).join(' · '),
      quantity:
        canView('roll', 'quantity', line) && line.quantity != null ? [displayDecimal(line.quantity), text('unit')].filter(Boolean).join(' ') : '',
    };
    const materialId = label.material && line.materialType === 'fabric' && !line.styleId && typeof line.materialId === 'string'
      ? line.materialId : undefined;
    cards.push({ label, materialId });
  }
  return cards;
}

// 隔离打印页面，不复制管理后台的壳、遮罩、样式或隐藏明细。标签作为整体分页，最后一张不强制换页。
export function printLabels(labels: RollLabel[], preview: HTMLElement) {
  const codes = preview.querySelectorAll('svg');
  if (!labels.length || codes.length !== labels.length) throw new Error('卷标未准备好');
  const frame = document.createElement('iframe');
  frame.title = '卷标打印';
  frame.style.cssText = 'position:fixed;left:-200vw;top:0;width:1px;height:1px;border:0';
  document.body.append(frame);
  const remove = () => frame.remove();
  try {
    const page = frame.contentDocument;
    const target = frame.contentWindow;
    if (!page || !target) throw new Error('打印窗口不可用');
    page.title = '面料卷标';
    const style = page.createElement('style');
    style.textContent =
      '@page {margin: 5mm} body {margin:0; color:black; font:11pt/1.4 sans-serif} article {display:inline-flex; vertical-align:top; align-items:center; box-sizing:border-box; width:95mm; max-width:100%; padding:3mm; border:0.2mm dashed #999; break-inside:avoid} svg {width:26mm; height:26mm; flex:none; margin-right:4mm} div {overflow-wrap:anywhere; min-width:0} strong {font-size:13pt}';
    page.head.append(style);
    labels.forEach((label, index) => {
      const article = page.createElement('article');
      const content = page.createElement('div');
      for (const [key, value] of Object.entries(label)) {
        if (!value) continue;
        const el = page.createElement(key === 'code' ? 'strong' : 'div');
        el.textContent = value;
        content.append(el);
      }
      article.append(page.importNode(codes[index], true), content);
      page.body.append(article);
    });
    target.addEventListener('afterprint', remove, { once: true });
    target.print();
    if (frame.isConnected) window.setTimeout(remove, 60000);
  } catch (error) {
    remove();
    throw error;
  }
}
