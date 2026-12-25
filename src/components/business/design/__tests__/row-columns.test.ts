import { describe, expect, it } from 'vitest';
import { groupFields, mayEditCell, writeCell, type DetailRow } from '../row-columns';
import type { Visible } from '../page-design';

const field = (anchor:string, code:string):Visible => ({
  field: {anchor, code, name:'包装方式', kind:'TEXT', active:true, searchable:true, inList:false}, create:true, edit:false, options:[],
});

describe('明细动态列', () => {
  it('配码批量赋值不串到其他尺码的独立列或已锁定的行', () => {
    const item = field('rows.poRows','ext_1');
    const rows:DetailRow[] = [{id:'1'}, {rowExtensions:{ext_2:['0']}}, {}];
    writeCell(rows, item, ['整箱'], 'poRows');
    expect(rows[0].rowExtensions).toBeUndefined();
    expect(rows[1].rowExtensions).toEqual({ext_1:['整箱'],ext_2:['0']});
    expect(rows[2].rowExtensions?.ext_1).not.toBe(rows[1].rowExtensions?.ext_1);
    expect(groupFields([item,field('rows.lines','ext_2')],'lines')).toHaveLength(1);
  });

  it('指定加工厂有工厂主键不等同于已有关系', () => {
    const item = field('rows.factories','ext_1');
    const initial = {factories:[{factoryId:'1'}]};
    expect(mayEditCell({factoryId:'2'},item,'factories',initial)).toBe(true);
    expect(mayEditCell({factoryId:'1'},item,'factories',initial)).toBe(false);
  });
});
