import { inspectionDisplay, inspectionLabels, type inspectionAccess, type InspectionKind } from '/@/api/business/supply/quality-model';
import { inspectionGroups, inspectionLines, isInspectionGroup, lineKeys } from '/@/api/business/supply/quality-lines';
import type { SupplyRow } from '/@/api/business/supply/supply-api';
import { extensionLabel, type Visible } from '/@/components/business/design/page-design';
import { groupFields } from '/@/components/business/design/row-columns';

/** 打印只包含刚复核过的可见字段。图片只计张数，绝不把主键、文件地址或 JSON 打到纸面。 */
export function inspectionPaper(
  row: SupplyRow,
  kind: InspectionKind,
  access: ReturnType<typeof inspectionAccess>,
  shown: (field: string) => boolean,
  dynamic: Visible[],
) {
  const header = access.meta.read.filter(key => shown(key) && !isInspectionGroup(key) && key !== 'qualityPlanId')
    .map(key => ({ name: inspectionLabels[key], value: inspectionDisplay(row, key) }))
    .filter(item => item.name && item.value !== '—');
  const groups = inspectionGroups.flatMap(group => {
    if (!shown(group)) return [];
    const columns = lineKeys(kind, group).filter(key => access.lineView(group, key));
    const fields = groupFields(dynamic, group);
    const lines = inspectionLines(row[group]);
    if (!lines) throw new Error('检验明细格式异常，无法打印');
    const rows = lines.map(line => {
      const values = columns.flatMap(key => {
        const value = line[key];
        if (!value) return [];
        let text = value;
        if (key === 'flawImages') text = value.split(',').filter(Boolean).length + ' 张';
        if (key === 'rateMode') text = value === '0' ? '乘换算率' : '除换算率';
        if (key === 'inputUnit') text = value === 'MATERIAL' ? '物料单位' : '供应商单位';
        return [{ name: inspectionLabels[key], value: text }];
      });
      for (const field of fields) {
        const value = extensionLabel(field, line.rowExtensions);
        if (value) values.push({ name: field.field.name, value });
      }
      return values;
    }).filter(values => values.length);
    return rows.length ? [{ title: inspectionLabels[group], rows }] : [];
  });
  return { title: access.meta.title, header, groups };
}

export function printInspection(...args: Parameters<typeof inspectionPaper>) {
  printPaper(inspectionPaper(...args));
}

type PaperField = { name: string; value: string };

/** 面辅料、成品检验共用独立打印文档，只按纯文本写入字段，长卷单按行分页。 */
export function printPaper(paper: { title: string; header: PaperField[]; groups: { title: string; rows: PaperField[][] }[] }) {
  const frame = document.createElement('iframe');
  frame.title = '检验单打印';
  frame.style.cssText = 'position:fixed;left:-200vw;top:0;width:1px;height:1px;border:0';
  document.body.append(frame);
  const remove = () => frame.remove();
  try {
    const doc = frame.contentDocument;
    const target = frame.contentWindow;
    if (!doc || !target) throw new Error('打印窗口不可用');
    doc.title = paper.title;
    const style = doc.createElement('style');
    style.textContent = '@page{margin:14mm}body{font:10pt/1.6 sans-serif;color:#111}h1{font-size:16pt}h2{font-size:12pt;break-after:avoid}' +
      'section{display:flex;flex-wrap:wrap;border-top:1px solid #aaa;break-inside:avoid;padding:6px 0;gap:4px 18px}' +
      'span{overflow-wrap:anywhere;white-space:pre-wrap}b{font-size:9pt;margin-right:6px;color:#444}';
    doc.head.append(style);
    const heading = (tag: string, title: string) => {
      const node = doc.createElement(tag);
      node.textContent = title;
      doc.body.append(node);
    };
    const line = (values: typeof paper.header) => {
      const section = doc.createElement('section');
      for (const { name, value } of values) {
        const cell = doc.createElement('span');
        const label = doc.createElement('b');
        label.textContent = name;
        cell.append(label, value);
        section.append(cell);
      }
      doc.body.append(section);
    };
    heading('h1', paper.title);
    line(paper.header);
    for (const group of paper.groups) {
      heading('h2', group.title);
      group.rows.forEach(line);
    }
    target.addEventListener('afterprint', remove, { once: true });
    target.print();
    if (frame.isConnected) window.setTimeout(remove, 60000);
  } catch (error) {
    remove();
    throw error;
  }
}
