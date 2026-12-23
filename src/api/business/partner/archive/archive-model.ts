/*
 * 往来单位档案共用接口契约模型
 *
 * @author lzl
 * @since 2026-12-23
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

/** 往来单位档案路由身份（由固定菜单路由决定，禁止由请求体动态切换） */
export type PartnerArchiveType = 'factory' | 'supplier';

/** 往来单位持久化身份数值常量，与后端 PartnerArchiveEnum 一致 */
export const PARTNER_ARCHIVE_TYPE_VALUE = {
  SUPPLIER: 1,
  FACTORY: 2,
} as const;

/** 档案乐观锁定位参数，包含主档与身份扩展两级版本号 */
export interface PartnerTargetModel {
  id: Id;
  version: number;
  extensionVersion?: number;
}

/** 往来单位其他联系人结构，保留原始槽位号不压缩历史空位 */
export interface PartnerContactModel {
  slot: number;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  position?: string | null;
  remark?: string | null;
}

/** 往来单位档案受控操作日志查询参数 */
export interface PartnerLogQueryModel extends PageParamModel {
  keywords?: string;
  operatorUserId?: Id;
  operatorUserName?: string;
  changeAction?: number;
  sourceType?: number;
  startDate?: string;
  endDate?: string;
}

/** 往来单位档案受控操作摘要视图，不含原始快照或敏感字段详情 */
export interface PartnerLogVO {
  id: Id;
  targetDataId: Id;
  businessType: number;
  changeAction?: number | null;
  sourceType?: number | null;
  occurTime?: string | null;
  createTime?: string | null;
  operation?: string | null;
  changeSummary?: string | null;
  operatorUserId?: Id | null;
  operatorUserName?: string | null;
}

/** 往来单位页面生效配置视图，与后端 PartnerConfigurationVO 契约一致 */
export interface PartnerConfigurationVO {
  autoCodeEnabled: boolean;
  allowDuplicateName: boolean;
  useIntl: boolean;
  certificateEnabled: boolean;
  importEnabled: boolean;
  translationImportEnabled: boolean;
  importTemplateVersion?: string | null;
  importColumns: string[];
  importRequiredColumns: string[];
  translationTemplateVersion?: string | null;
  translationColumns: string[];
  translationRequiredColumns: string[];
}

/** 普通当前页受控导出请求体，仅提交查询条件、当前页行主键与有序可见列键 */
export interface PartnerExportRequestModel<Q = Record<string, unknown>> {
  query: Q;
  rowIds: Id[];
  columnKeys: string[];
}
