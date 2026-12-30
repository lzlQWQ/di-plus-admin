/*
 * 往来单位收款账户管理端接口，按固定工厂/供应商路由分发，严禁由请求体指定身份
 *
 * @author lzl
 * @since 2026-12-23
 */
import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PartnerArchiveType } from '/@/api/business/partner/archive/archive-model';
import type {
  PartnerAccountAddDTO,
  PartnerAccountDeleteDTO,
  PartnerAccountStatusDTO,
  PartnerAccountUpdateDTO,
  PartnerAccountVO,
} from './account-model';

/** 往来单位收款账户接口 */
export const accountApi = {
  /** 按固定身份与档案主键查询本档全部有效收款账户 */
  queryList: (type: PartnerArchiveType, archiveId: Id): Promise<ResponseModel<PartnerAccountVO[]>> => {
    if (type === 'factory') {
      return getRequest(`/admin/partner/factory/${archiveId}/accounts`) as unknown as Promise<ResponseModel<PartnerAccountVO[]>>;
    }
    return getRequest(`/admin/partner/supplier/${archiveId}/accounts`) as unknown as Promise<ResponseModel<PartnerAccountVO[]>>;
  },

  /** 原文单独授权并逐户读取。 */
  plaintext: (type: PartnerArchiveType, archiveId: Id, accountId: Id): Promise<ResponseModel<PartnerAccountVO>> =>
    (type === 'factory'
      ? getRequest(`/admin/partner/factory/${archiveId}/accounts/${accountId}/plaintext`)
      : getRequest(`/admin/partner/supplier/${archiveId}/accounts/${accountId}/plaintext`)) as unknown as Promise<ResponseModel<PartnerAccountVO>>,

  /** 返回与提交行顺序一致的收款账户主键。 */
  create: (type: PartnerArchiveType, data: PartnerAccountAddDTO): Promise<ResponseModel<Id[]>> => {
    if (type === 'factory') {
      return postRequest('/admin/partner/factory/accounts', data) as unknown as Promise<ResponseModel<Id[]>>;
    }
    return postRequest('/admin/partner/supplier/accounts', data) as unknown as Promise<ResponseModel<Id[]>>;
  },

  /** 按固定身份批量保存（更新或混合新增）收款账户 */
  update: (type: PartnerArchiveType, data: PartnerAccountUpdateDTO): Promise<ResponseModel<void>> => {
    if (type === 'factory') {
      return putRequest('/admin/partner/factory/accounts', data) as unknown as Promise<ResponseModel<void>>;
    }
    return putRequest('/admin/partner/supplier/accounts', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 按固定身份批量逻辑删除收款账户 */
  delete: (type: PartnerArchiveType, data: PartnerAccountDeleteDTO): Promise<ResponseModel<void>> => {
    if (type === 'factory') {
      return deleteRequest('/admin/partner/factory/accounts', data) as unknown as Promise<ResponseModel<void>>;
    }
    return deleteRequest('/admin/partner/supplier/accounts', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 按固定身份批量切换收款账户启停状态 */
  changeStatus: (type: PartnerArchiveType, data: PartnerAccountStatusDTO): Promise<ResponseModel<void>> => {
    if (type === 'factory') {
      return putRequest('/admin/partner/factory/accounts/status', data) as unknown as Promise<ResponseModel<void>>;
    }
    return putRequest('/admin/partner/supplier/accounts/status', data) as unknown as Promise<ResponseModel<void>>;
  },
};

export const partnerAccountApi = accountApi;
