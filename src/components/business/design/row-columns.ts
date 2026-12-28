import { inject, provide, type InjectionKey } from 'vue';
import Decimal from 'decimal.js';
import { designKey, changedValues, extensionLabel, fieldIssue, rowLabel, type Values, type Visible } from './page-design';

export type DetailRow = { id?: string; factoryId?: string; rowExtensions?: Values };
const identity = (group:string,r:DetailRow) => group === 'factories' ? r.factoryId : r.id;
type SheetContext = { current:()=>object; writable:(group:string)=>boolean; original?:()=>object|undefined };
export const sheetKey:InjectionKey<SheetContext> = Symbol('row-sheet');
export function provideRowSheet(current:()=>object, writable:(group:string)=>boolean, original?:()=>object|undefined) {
  provide(sheetKey, {current,writable,original});
}

export function groupFields(fields: Visible[], group: string) {
  return fields.filter(f => f.field.active && f.field.anchor === 'rows.' + group);
}

export function compareNumber(left: unknown, right: unknown) {
  const numeric = (v: unknown): v is string => typeof v === 'string' && /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v);
  return numeric(left) && numeric(right) ? new Decimal(left).cmp(right) : undefined;
}

export function mayEditCell(row:DetailRow, field:Visible, group:string, original?:object) {
  const existing = group === 'factories'
    ? original && (Reflect.get(original,group) as DetailRow[] | undefined)?.some(r=>r.factoryId === row.factoryId)
    : row.id;
  return existing ? field.edit : field.create;
}

export function writeCell(rows: DetailRow[], field:Visible, value:string[], group:string, original?:object) {
  for (const r of rows) {
    if (!mayEditCell(r,field,group,original)) continue;
    r.rowExtensions = { ...r.rowExtensions, [field.field.code]: [...value] };
  }
}

export function useRowColumns(own?: ReturnType<typeof import("./page-design").provideDesign>) {
  const design = own ?? inject(designKey, undefined);
  const fields = (group:string) => groupFields(design?.rowFields?.value ?? [], group);
  const all = (group:string) => group === 'lines' ? [...fields('poRows'),...fields(group)] : fields(group);
  function columns(group:string) {
    return fields(group).map(item => ({
      key: item.field.code, dataIndex: item.field.code, title: item.field.name + (item.field.required ? ' *' : ''),
      width: ['MULTI','USERS'].includes(item.field.kind) ? 228 : 168, dynamic: item, headerQuery: 'resize' as const,
      headerValue: item.field.searchable ? (row: DetailRow) => extensionLabel(item, row.rowExtensions) : undefined,
      headerCompare: item.field.searchable && item.field.kind === 'NUMBER' ? compareNumber : undefined,
    }));
  }
  function copy(group:string, source:object, target:object) {
    const src = (source as DetailRow).rowExtensions;
    delete (target as DetailRow).rowExtensions;
    if (!src) return;
    const result = changedValues(all(group), src, {}, true);
    if (Object.keys(result).length) (target as DetailRow).rowExtensions = JSON.parse(JSON.stringify(result));
  }
  function patch(group:string, current:object, before:object|undefined, output:object) {
    const values = changedValues(all(group), (current as DetailRow).rowExtensions ?? {},
      (before as DetailRow | undefined)?.rowExtensions ?? {}, !before);
    delete (output as DetailRow).rowExtensions;
    if (!Object.keys(values).length) return false;
    (output as DetailRow).rowExtensions = values;
    return true;
  }
  function missing(current:object, original:object|undefined, writable:(group:string)=>boolean) {
    for (const f of design?.rowFields?.value ?? []) {
      const section = f.field.anchor.slice(5);
      const group = section === 'poRows' ? 'lines' : section;
      if ((!f.field.required && !f.field.rule) || !writable(group)) continue;
      const rows:DetailRow[] = Reflect.get(current,group) ?? [];
      const old:DetailRow[] = original ? Reflect.get(original,group) ?? [] : [];
      const previous = new Map(old.map(r => [identity(group,r),r]));
      for (const [index,row] of rows.entries()) {
        const key=identity(group,row);
        const prior=key ? previous.get(key) : undefined;
        const issue = fieldIssue([f],row.rowExtensions ?? {},prior?.rowExtensions ?? {},!prior);
        if (issue) {
          return {group,section,code:f.field.code,message:rowLabel(design!.resource,section)+'第 '+(index+1)+' 行 '+issue.message};
        }
      }
    }
  }
  function prepare(group:string, draft:object, initial:object|undefined, submitted:object[]) {
    const previous:DetailRow[]=initial ? Reflect.get(initial,group) ?? [] : [];
    const before=new Map(previous.map(r => [identity(group,r),r]));
    const source:DetailRow[]=Reflect.get(draft,group) ?? [];
    submitted.forEach((target,i)=>{
      const row=source[i];
      if (!row) return;
      const key=identity(group,row);
      const item=key ? before.get(key) : undefined;
      const output={...target} as DetailRow;
      if (item?.id) output.id=item.id;
      else delete output.id;
      patch(group,row,item,output);
      submitted[i]=output;
    });
  }
  function resetCopy(target:object, groups:string[]) {
    for (const key of groups) for(const row of Reflect.get(target,key) ?? []) {
      delete row.id;
      copy(key,{...row},row);
    }
  }
  return { fields, columns, copy, patch, missing, prepare, resetCopy };
}
