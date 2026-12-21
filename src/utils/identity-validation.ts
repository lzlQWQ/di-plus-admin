/** 手机号、身份证规则契约 v1。格式校验不替代实名核验。 */
export const PHONE_PATTERN = /^1[3-9][0-9]{9}$/;
export const PHONE_MESSAGE = '请输入正确的11位手机号';
export const ID_CARD_MESSAGE = '请输入有效的18位身份证号';

export function normalizePhone<T extends string | null | undefined>(value: T): T {
  return (typeof value === 'string' ? value.trim() : value) as T;
}

export function normalizeIdCard<T extends string | null | undefined>(value: T): T {
  return (typeof value === 'string' ? value.trim().toUpperCase() : value) as T;
}

export function isValidPhone(value: string | null | undefined): boolean {
  return PHONE_PATTERN.test(normalizePhone(value) || '');
}

/** 使用固定 UTC+8，避免浏览器本地时区改变生日边界。 */
export function beijingToday(instant = new Date()): string {
  return new Date(instant.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export interface IdentityInfo {
  gender: 1 | 2;
  age: number;
  birthDate: string;
}

export function parseIdCard(value: string | null | undefined, today = beijingToday()): IdentityInfo | undefined {
  const idCard = normalizeIdCard(value) || '';
  if (!/^[1-9][0-9]{16}[0-9X]$/.test(idCard)) return undefined;
  const year = Number(idCard.slice(6, 10));
  const month = Number(idCard.slice(10, 12));
  const day = Number(idCard.slice(12, 14));
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > monthDays[month - 1]) return undefined;
  const birthDate = `${idCard.slice(6, 10)}-${idCard.slice(10, 12)}-${idCard.slice(12, 14)}`;
  if (birthDate > today) return undefined;
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checksum = weights.reduce((sum, weight, index) => sum + Number(idCard[index]) * weight, 0);
  if ('10X98765432'[checksum % 11] !== idCard[17]) return undefined;
  const age = Number(today.slice(0, 4)) - year - (today.slice(5) < birthDate.slice(5) ? 1 : 0);
  return { gender: Number(idCard[16]) % 2 === 1 ? 1 : 2, age, birthDate };
}

function numberRule(
  required: boolean,
  message: string,
  normalize: (value?: string | null) => string | null | undefined,
  valid: (value?: string | null) => boolean
) {
  return {
    required,
    validator: (_rule: unknown, value?: string | null): Promise<void> => {
      const normalized = normalize(value);
      return (!required && !normalized) || valid(normalized) ? Promise.resolve() : Promise.reject(new Error(message));
    },
  };
}

export function phoneRule(required = true) {
  return numberRule(required, PHONE_MESSAGE, normalizePhone, isValidPhone);
}

export function idCardRule(required = true) {
  return numberRule(required, ID_CARD_MESSAGE, normalizeIdCard, (value) => Boolean(parseIdCard(value)));
}
