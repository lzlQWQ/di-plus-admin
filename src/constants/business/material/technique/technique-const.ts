export const techniqueTypes = [
  { value: 'TYPE', desc: '面料类型' },
  { value: 'EFFECT', desc: '颜色效果' },
  { value: 'INGREDIENT', desc: '面料成分' },
  { value: 'ELASTIC', desc: '弹性属性' },
  { value: 'CUSTOM', desc: '自定义属性' },
] as const;

export type TechniqueKind = (typeof techniqueTypes)[number]['value'];
export const kindOptions = techniqueTypes.map((item) => ({ ...item }));
export const isKind = (value?: string): value is TechniqueKind => techniqueTypes.some((item) => item.value === value);
