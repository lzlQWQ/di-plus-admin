import Decimal from 'decimal.js';
import type { useUserStore } from '/@/store/modules/system/user';

/** 公司自动化参数由服务端按查看权下发。选项、数值和引用主键在编辑及提交时保留原字符串。 */
export interface AutomationItem {
  code: string;
  group: string;
  title: string;
  description: string;
  type: 'BOOLEAN' | 'CHOICE' | 'DECIMAL' | 'REFERENCE' | 'PAY_TYPE';
  value: string;
  defaultValue: string;
  options: { label: string; value: string; parentValue?: string }[];
  parentCode?: string;
  requires: string[];
  editable: boolean;
  min?: string;
  max?: string;
  scale?: number;
}

export interface AutomationConfig {
  version: number;
  items: AutomationItem[];
}

export interface AutomationUpdate {
  version: number;
  changes: Pick<AutomationItem, 'code' | 'value'>[];
}

/** 多写的小数尾零不影响筛选和变更判断，格式或精度非法的草稿保留给表单校验。 */
export function sameValue(item: AutomationItem, value: string | undefined, baseline: string) {
  if (value === baseline) return true;
  if (item.type !== 'DECIMAL' || !value || !/^(?:0|[1-9]\d{0,17})(?:\.\d{1,12})?$/.test(value)) return false;
  if (item.scale != null && (value.split('.')[1]?.length || 0) > item.scale) return false;
  return new Decimal(value).eq(baseline);
}

/** 权限目录使用规范字段编码，配置读写接口仍用业务原键。 */
type User = ReturnType<typeof useUserStore>;
export function canView(user: User, item: AutomationItem) {
  return user.permissionsReady && user.hasPermission('automation:query') && user.canViewField('automation', 'ext_' + item.code);
}
export function canWrite(user: User, item: AutomationItem) {
  return (
    item.editable &&
    canView(user, item) &&
    user.canEditField('automation', 'ext_' + item.code) &&
    user.hasPermission(item.type === 'BOOLEAN' ? 'automation:toggle' : 'automation:update')
  );
}

export function displayValue(item: AutomationItem, value: string) {
  if (item.type === 'BOOLEAN') return value === 'true' ? '启用' : '禁用';
  if (item.type === 'DECIMAL' || item.type === 'PAY_TYPE') return value || '未设置';
  if (!value) return '未设置';
  return item.options.find((option) => option.value === value)?.label || '选项不可用';
}
