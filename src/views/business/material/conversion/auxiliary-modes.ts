import type { AuxiliaryMode } from '/@/api/business/material/item/item-api';

/** 档案试算与单据换算共用同一组可选公式。空差含义由用户显式指定，禁止根据数值推断。 */
export function auxiliaryModes(purchase: string, auxiliary: string, visible: (field: string) => boolean) {
  const options: { value: AuxiliaryMode; label: string }[] = [];
  const kg = ['公斤', '千克', 'kg'].includes(purchase);
  const lb = ['磅', 'lb', 'lbs'].includes(purchase);
  const yard = ['码', '碼', 'yd', 'yds'];
  const metre = ['米', 'm'];
  if (metre.includes(auxiliary) && visible('spaceDiff')) {
    if (yard.includes(purchase)) {
      options.push({ value: 'YARD_FACTOR', label: '码米换算（空差为系数）' }, { value: 'YARD_PERCENT', label: '码米换算（空差为百分比）' });
    }
    if (metre.includes(purchase)) options.push({ value: 'METRE_FACTOR', label: '米制空差系数' });
  }
  if (kg && ['gramWeight', 'fabricWidth', 'clothWeight', 'spaceDiff'].every(visible)) {
    if (metre.includes(auxiliary)) options.push({ value: 'NET_METRE', label: '按卷扣空差（米）' });
    if (yard.includes(auxiliary) && visible('paperPot')) options.push({ value: 'NET_YARD', label: '按卷扣空差和纸筒（码）' });
  }
  if ((lb || kg) && yard.includes(auxiliary) && visible('gramWeight')) {
    options.push({ value: 'GRAM_PER_YARD', label: '按每码克重' });
    if (lb && visible('fabricWidth')) options.push({ value: 'INCH_ALLOWANCE', label: '磅码换算（加宽两英寸）' });
    if (kg && visible('fabricWidth')) options.push({ value: 'INCH_YARD_KG', label: '公斤码换算（英寸系数）' });
  }
  return options;
}
