/*
 * 往来单位银行目录管理端接口（加工厂档案与供应商档案共用）
 *
 * @author lzl
 * @since 2026-12-23
 */
import { deleteRequest, getRequest, postRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PartnerBankAddDTO, PartnerBankDeleteDTO, PartnerBankQueryDTO, PartnerBankVO } from './bank-model';

/** 往来单位银行目录接口 */
export const bankApi = {
  /** 分页查询银行目录 */
  queryPage: (params: PartnerBankQueryDTO): Promise<ResponseModel<PageResultModel<PartnerBankVO>>> =>
    getRequest('/admin/partner/bank/page', params) as unknown as Promise<ResponseModel<PageResultModel<PartnerBankVO>>>,

  /** 新增银行目录项，返回新建主键 ID */
  create: (data: PartnerBankAddDTO): Promise<ResponseModel<Id>> =>
    postRequest('/admin/partner/bank', data) as unknown as Promise<ResponseModel<Id>>,

  /** 删除银行目录项（请求体提交主键与乐观锁版本号） */
  delete: (data: PartnerBankDeleteDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/partner/bank', data) as unknown as Promise<ResponseModel<void>>,
};

export const partnerBankApi = bankApi;
