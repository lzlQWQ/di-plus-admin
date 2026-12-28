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
