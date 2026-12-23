export const PRODUCT_PRODUCTION_ENUM = {
  INTERNAL: { value: 1, desc: '自制' },
  SUBCONTRACT: { value: 2, desc: '外发加工' },
  PURCHASE: { value: 3, desc: '外购' },
};

export const PRODUCT_DICT = {
  unitId: 'product_unit',
  seasonId: 'product_season',
  seriesId: 'product_series',
  waveId: 'product_wave',
  genderId: 'product_gender',
  theme: 'product_theme',
  sampleStageId: 'product_sample_stage',
  fabricSeriesId: 'product_fabric_series',
};

export const ITEM_IMAGES = [
  { type: 1, title: '正面', limit: 1 },
  { type: 2, title: '背面', limit: 1 },
  { type: 3, title: '其他图片', limit: 20 },
];
