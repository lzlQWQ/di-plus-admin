import { describe, expect, it } from 'vitest';
import { eligible, linePatch } from '/@/api/business/product/label/label-model';

describe('条码打印单', () => {
  it('同一审批周期首打和重打互斥，状态不可见时不显示', () => {
    const row = {id:'101',version:0,approved:true};
    expect(eligible(row,'print')).toBe(false);
    expect(eligible({...row,printed:false},'print')).toBe(true);
    expect(eligible({...row,printed:true},'print')).toBe(false);
    expect(eligible({...row,printed:true},'reprint')).toBe(true);
    expect(eligible(row,'clear')).toBe(false);
    expect(eligible({...row,approved:false},'clear')).toBe(true);
  });
  it('保留零张及未编辑行标识，不提交只读来源', () => {
    const rows = [{id:'1',barcode:'009',quantity:23},{id:'2',barcode:'010',quantity:1}];
    expect(linePatch(rows,rows,()=>false)).toBeUndefined();
    expect(linePatch([{...rows[0],quantity:0},rows[1]],rows,()=>false)).toEqual([{id:'1',quantity:0},{id:'2'}]);
    expect(linePatch([{skuId:'3',skuVersion:0,quantity:5,barcode:'011'}],rows,()=>false)).toEqual([{skuId:'3',skuVersion:0,quantity:5}]);
  });
});
