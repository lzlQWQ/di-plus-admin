export type VariantOption = { code: string; name: string };

/** 计划与阶梯损耗按同一款号的色码档案归并，名称重名时不能猜测所属编码。 */
export function sameVariant(expected: string | undefined, value: string | undefined, options: VariantOption[] = []) {
  if (!expected) return true;
  if (!value) return false;
  const resolve = (key: string) => {
    const codes = new Set(options.filter((o) => o.code && (o.code === key || o.name === key)).map((o) => o.code));
    if (codes.size > 1) throw new Error('款色或款码重名，请核对');
    return [...codes][0];
  };
  const current = resolve(value),
    target = resolve(expected);
  return current && target ? current === target : expected === value;
}
