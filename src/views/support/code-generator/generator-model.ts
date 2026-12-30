import { inject, onBeforeUnmount, watch } from 'vue';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import type { JsonFieldConfig } from './code-generator-util';

export interface GeneratorTable {
  tableName: string;
  tableComment: string;
  createTime: string | Date;
  updateTime?: string;
}

export function useGeneratorTable() {
  const table = inject<GeneratorTable>('tableInfo');
  if (!table) throw new Error('缺少代码生成器表信息');
  return table;
}

export interface GeneratorColumn {
  columnName: string;
  columnComment: string;
  dataType: string;
  nullableFlag: boolean;
  primaryKeyFlag: boolean;
  autoIncreaseFlag: boolean;
}

export interface GeneratorField {
  columnName: string;
  fieldName?: string;
  label?: string;
  javaType?: string;
  jsType?: string;
  jsonConfig?: JsonFieldConfig | null;
  dict?: string | null;
  enumName?: string | null;
  requiredFlag?: boolean;
  insertFlag?: boolean;
  updateFlag?: boolean;
  frontComponent?: string;
  showFlag?: boolean;
  width?: number | null;
  ellipsisFlag?: boolean;
}

export interface GeneratorQuery {
  columnNameList: string | string[] | null;
  fieldName: string;
  label: string;
  queryTypeEnum: string;
  width: string;
}

export interface GeneratorConfig {
  basic?: {
    moduleName?: string;
    javaClassName?: string;
    parentMenuNo?: string;
    description?: string;
    frontLanguage?: string;
    javaPackageName?: string;
    frontAuthor?: string;
    backendAuthor?: string;
    frontDate?: string;
    backendDate?: string;
  };
  fields?: GeneratorField[];
  tableFields?: GeneratorField[];
  queryFields?: GeneratorQuery[];
  insertAndUpdate?: {
    fieldList?: GeneratorField[];
    isSupportInsertAndUpdate?: boolean;
    pageType?: string;
    width?: number;
    countPerLine?: number;
  };
  deleteInfo?: { isSupportDelete: boolean; isPhysicallyDeleted?: boolean; deleteEnum?: string };
}

// 同表回读时按稳定键复用行，保留勾选和定位。结果集变化时仍交给列表清理失效选择。
export function refreshGeneratorRows<T extends object>(current: T[], next: T[], key: keyof T): T[] {
  if (current.length !== next.length || next.some((row, index) => !row[key] || row[key] !== current[index][key])) return next;
  if (new Set(next.map((row) => row[key])).size !== next.length) return next;
  current.forEach((row, index) => {
    for (const name of Object.keys(row)) {
      if (!Object.hasOwn(next[index], name)) Reflect.deleteProperty(row, name);
    }
    Object.assign(row, next[index]);
  });
  return current;
}

export function hasGeneratorConfig(config?: GeneratorConfig | null) {
  return !!config?.basic && Array.isArray(config.fields) && config.fields.length > 0;
}

// 生成器包含表结构和源码。页面存活期间只接受打开该页面的登录会话。
export function useGeneratorAccess(user: { hasPermission: (code: string) => boolean }, reset: () => void) {
  const session = captureSession();
  let mounted = true;
  const canManage = () => mounted && isCurrentSession(session) && user.hasPermission('support:codeGenerator:manage');
  watch(canManage, (allowed) => {
    if (!allowed) reset();
  }, { flush: 'sync' });
  onBeforeUnmount(() => {
    mounted = false;
    reset();
  });
  return canManage;
}
