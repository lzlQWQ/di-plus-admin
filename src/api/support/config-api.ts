/*
 * 系统配置接口封装
 *
 * @author lzl
 * @date 2026-08-19
 */
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';

/** 系统配置分页查询参数。 */
export interface ConfigQueryDTO {
  configKey?: string;
  pageNum: number;
  pageSize: number;
}

/** 系统配置新增请求参数。 */
export interface ConfigAddDTO {
  configKey: string;
  configValue: string;
  configName: string;
  remark?: string;
}

/** 系统配置修改请求参数。 */
export interface ConfigUpdateDTO extends ConfigAddDTO {
  id: Id;
}

/** 系统配置列表与详情展示对象。 */
export interface ConfigVO {
  id: Id;
  configKey: string;
  configValue: string;
  configName: string;
  remark?: string | null;
  createTime?: string;
  updateTime?: string;
}

export const configApi = {
  /** 分页查询系统配置。 */
  queryList: (param: ConfigQueryDTO): Promise<ResponseModel<PageResultModel<ConfigVO>>> => {
    return getRequest('/admin/support/config/page', param) as unknown as Promise<ResponseModel<PageResultModel<ConfigVO>>>;
  },
  /** 添加配置参数。 */
  create: (param: ConfigAddDTO): Promise<ResponseModel<Id>> => {
    return postRequest('/admin/support/config', param) as unknown as Promise<ResponseModel<Id>>;
  },
  /** 修改配置参数。 */
  update: (param: ConfigUpdateDTO): Promise<ResponseModel<string | null>> => {
    return putRequest('/admin/support/config', param) as unknown as Promise<ResponseModel<string | null>>;
  },
  /** 查询配置详情。 */
  queryByKey: (param: string): Promise<ResponseModel<ConfigVO>> => {
    return getRequest(`/admin/support/config/${encodeURIComponent(param)}`) as unknown as Promise<ResponseModel<ConfigVO>>;
  },
};
