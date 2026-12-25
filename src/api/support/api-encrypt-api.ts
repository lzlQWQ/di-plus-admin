/** * 接口：加密、解密 * * @author lzl * @date 2026-08-19 */ import { postRequest, postEncryptRequest } from '/@/lib/axios';
export const encryptApi = {
  /**   * 测试 请求加密  @author lzl   */ testRequestEncrypt: (param: object): Promise<{ data: unknown; encryptData?: string }> => {
    return postEncryptRequest('/admin/support/apiEncrypt/request', param);
  },
  /**   * 测试 返回加密  @author lzl   */ testResponseEncrypt: (param: object): Promise<{ data: unknown; encryptData?: string }> => {
    return postRequest('/admin/support/apiEncrypt/response', param);
  },
  /**   * 测试 请求参数加密和解密、返回数据加密和解密  @author lzl   */ testDecryptAndEncrypt: (param: object): Promise<{ data: unknown; encryptData?: string }> => {
    return postEncryptRequest('/admin/support/apiEncrypt/content', param);
  },
  /**   * 测试 数组加解密  @author lzl   */ testArray: (param: object): Promise<{ data: unknown; encryptData?: string }> => {
    return postEncryptRequest('/admin/support/apiEncrypt/array', param);
  },
};
