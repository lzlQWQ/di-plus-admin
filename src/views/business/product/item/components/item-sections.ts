import type { ItemFields } from '/@/api/business/product/item/item-model';
type Field = keyof ItemFields;
export const itemGroups: { section: string; title: string; fields: Field[] }[] = [
  {
    section: 'base',
    title: '款号资料',
    fields: [
      'code',
      'name',
      'categoryId',
      'styleId',
      'sizeGroupId',
      'unitId',
      'setFlag',
      'splitBrandFlag',
      'productYear',
      'seasonId',
      'seriesId',
      'waveId',
      'genderId',
      'theme',
      'sampleStageId',
    ],
  },
  { section: 'prices', title: '价格（元）', fields: ['tagPrice', 'outPrice', 'costPrice', 'processingPrice', 'developmentPrice', 'bulkPrice'] },
  { section: 'prices', title: '设计与译名', fields: ['designNo', 'designer', 'designDescription', 'nameEn', 'nameTw', 'nameVi', 'nameJa'] },
  {
    section: 'production',
    title: '生产与面料',
    fields: [
      'productionType',
      'productionMinutes',
      'volume',
      'technologistId',
      'markerMakerId',
      'patternMakerId',
      'draftsmanId',
      'fabricSeriesId',
      'composition1',
      'composition2',
      'composition3',
      'washing',
      'executionStandard',
      'safetyCategory',
    ],
  },
  { section: 'production', title: '其他资料', fields: ['referenceUrl', 'description', 'remark'] },
];

export const extraSections = [
  { key: 'prices', title: '价格与设计' },
  { key: 'production', title: '生产与面料' },
];
export const technicalSections = [
  { key: 'measurements', title: '尺寸表', fields: ['measurements'] },
  { key: 'tech', title: '工艺', fields: ['crafts', 'operations'] },
  { key: 'attachments', title: '技术附件', fields: ['attachments'] },
];
export function sectionOf(key: string) {
  return (
    technicalSections.find((section) => section.fields.includes(key))?.key ??
    itemGroups.find((group) => group.fields.some((field) => field === key))?.section
  );
}
