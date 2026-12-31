import { printQrLabels } from '/@/components/business/print/qr-labels';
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

// 只传卷标原白名单字段，沿用原打印标题和提示。
export function printLabels(labels: RollLabel[], preview: HTMLElement) {
  printQrLabels(labels, preview, { title: '面料卷标', frame: '卷标打印', missing: '卷标未准备好' });
}
