/*
 * 往来单位档案共用接口（日志与页面生效配置）
 *
 * @author lzl
 * @since 2026-12-23
 */
import { getRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PartnerArchiveType, PartnerConfigurationVO, PartnerLogQueryModel, PartnerLogVO } from './archive-model';

/** 往来单位共用档案接口，严格按固定身份路由分发 */
export const partnerArchiveApi = {
  /** 按固定身份和档案 ID 分页查询受控操作摘要日志 */
  queryLogs: (type: PartnerArchiveType, id: Id, params: PartnerLogQueryModel): Promise<ResponseModel<PageResultModel<PartnerLogVO>>> => {
    if (type === 'factory') {
      return getRequest(`/admin/partner/factory/${id}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<PartnerLogVO>>>;
    }
    return getRequest(`/admin/partner/supplier/${id}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<PartnerLogVO>>>;
  },

  /** 按固定身份及入口类型读取页面生效配置与模板契约 */
  queryConfiguration: (type: PartnerArchiveType, category = false): Promise<ResponseModel<PartnerConfigurationVO>> => {
    if (type === 'factory') {
      return (category
        ? getRequest('/admin/partner/factory/category/configuration')
        : getRequest('/admin/partner/factory/configuration')) as unknown as Promise<ResponseModel<PartnerConfigurationVO>>;
    }
    return (category
      ? getRequest('/admin/partner/supplier/category/configuration')
      : getRequest('/admin/partner/supplier/configuration')) as unknown as Promise<ResponseModel<PartnerConfigurationVO>>;
  },
};
