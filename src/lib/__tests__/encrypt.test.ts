import { describe, expect, it } from 'vitest';
import { AES, decryptData, encryptData } from '../encrypt';

describe('接口加解密', () => {
  it('默认 16 字节密钥支持 SM4 字符串与对象加解密往返', () => {
    const encryptedPassword = encryptData('Admin@123');
    expect(typeof encryptedPassword).toBe('string');
    expect(encryptedPassword).not.toBe('Admin@123');
    expect(decryptData(encryptedPassword)).toBe('Admin@123');

    const payload = { username: 'admin', loginDevice: 1 };
    const encryptedPayload = encryptData(payload);
    const decrypted = decryptData(encryptedPayload);
    if (decrypted === null) throw new Error('解密结果为空');
    expect(JSON.parse(decrypted)).toEqual(payload);
  });

  it('默认 16 字节密钥支持 AES 加解密往返', () => {
    const encrypted = AES.encryptData('Admin@123');
    expect(AES.decryptData(encrypted)).toBe('Admin@123');
  });

  it('空值入参返回 null', () => {
    expect(encryptData('')).toBeNull();
    expect(decryptData('')).toBeNull();
  });
});
