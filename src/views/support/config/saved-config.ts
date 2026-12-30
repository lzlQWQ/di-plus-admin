import { configApi, type ConfigVO } from '/@/api/support/config-api';
import type { Id } from '/@/types/id';

export function isConfigId(value: unknown): value is Id {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value);
}

/** 主键和参数键均须匹配，避免改名后沿用旧参数或串到同名新记录。 */
export async function readSavedConfig(id: Id, key: string): Promise<ConfigVO> {
  if (!isConfigId(id)) throw new Error('保存结果缺少配置主键');
  // 特殊键无法作为单段路径传给详情端点。仍只使用写入响应中的主键定位。
  const reserved = /^(?:page|\.{1,2})$|[\\/]/.test(key);
  const data = reserved
    ? (await configApi.queryList({ configKey: key, pageNum: 1, pageSize: 50 })).data.list.find((row) => row.id === id)
    : (await configApi.queryByKey(key)).data;
  if (data?.id !== id || data.configKey !== key || typeof data.configValue !== 'string') {
    throw new Error('保存后的配置详情不匹配');
  }
  return data;
}
