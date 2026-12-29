/*
 * 往来单位分类与加工类型管理端接口
 *
 * @author lzl
 * @since 2026-12-23
 */
import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type {
  PartnerArchiveType,
  PartnerCategoryAddDTO,
  PartnerCategoryDeleteDTO,
  PartnerCategoryMoveDTO,
  PartnerCategoryOrderDTO,
  PartnerCategoryUpdateDTO,
  PartnerCategoryVO,
  PartnerConfigurationVO,
  PartnerFactoryTypeAddDTO,
  PartnerFactoryTypeDeleteDTO,
  PartnerFactoryTypeUpdateDTO,
  PartnerFactoryTypeVO,
} from './category-model';

/** 往来单位分类与加工类型接口（严格按固定身份分发至显式字面量路径） */
export const categoryApi = {
  /** 读取指定分类身份的页面生效配置 */
  queryConfiguration: (type: PartnerArchiveType): Promise<ResponseModel<PartnerConfigurationVO>> => {
    if (type === 'factory') {
      return getRequest('/admin/partner/factory/category/configuration') as unknown as Promise<ResponseModel<PartnerConfigurationVO>>;
    }
    return getRequest('/admin/partner/supplier/category/configuration') as unknown as Promise<ResponseModel<PartnerConfigurationVO>>;
  },

  /** 查询指定分类身份的整棵有效分类树平铺节点列表 */
  queryTree: (type: PartnerArchiveType): Promise<ResponseModel<PartnerCategoryVO[]>> => {
    if (type === 'factory') {
      return getRequest('/admin/partner/factory/category/tree') as unknown as Promise<ResponseModel<PartnerCategoryVO[]>>;
    }
    return getRequest('/admin/partner/supplier/category/tree') as unknown as Promise<ResponseModel<PartnerCategoryVO[]>>;
  },

  /** 新建分类节点，返回新建分类主键 */
  create: (type: PartnerArchiveType, data: PartnerCategoryAddDTO): Promise<ResponseModel<Id>> => {
    if (type === 'factory') {
      return postRequest('/admin/partner/factory/category', data) as unknown as Promise<ResponseModel<Id>>;
    }
    return postRequest('/admin/partner/supplier/category', data) as unknown as Promise<ResponseModel<Id>>;
  },

  /** 编辑分类节点属性，分类身份和上级不能通过普通编辑修改。 */
  update: (type: PartnerArchiveType, data: PartnerCategoryUpdateDTO): Promise<ResponseModel<void>> => {
    if (type === 'factory') {
      return putRequest('/admin/partner/factory/category', data) as unknown as Promise<ResponseModel<void>>;
    }
    return putRequest('/admin/partner/supplier/category', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 移动分类节点及其整棵子树至目标上级（移至一级传 parentId: null） */
  move: (type: PartnerArchiveType, data: PartnerCategoryMoveDTO): Promise<ResponseModel<void>> => {
    if (type === 'factory') {
      return putRequest('/admin/partner/factory/category/parent', data) as unknown as Promise<ResponseModel<void>>;
    }
    return putRequest('/admin/partner/supplier/category/parent', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 同级上移或下移分类节点 */
  changeOrder: (type: PartnerArchiveType, data: PartnerCategoryOrderDTO): Promise<ResponseModel<void>> => {
    if (type === 'factory') {
      return putRequest('/admin/partner/factory/category/order', data) as unknown as Promise<ResponseModel<void>>;
    }
    return putRequest('/admin/partner/supplier/category/order', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 逻辑删除无下级、无档案引用的分类节点 */
  delete: (type: PartnerArchiveType, data: PartnerCategoryDeleteDTO): Promise<ResponseModel<void>> => {
    if (type === 'factory') {
      return deleteRequest('/admin/partner/factory/category', data) as unknown as Promise<ResponseModel<void>>;
    }
    return deleteRequest('/admin/partner/supplier/category', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 查询加工厂专管加工类型有序列表（固定路由，不接收分类身份） */
  queryTypes: (): Promise<ResponseModel<PartnerFactoryTypeVO[]>> =>
    getRequest('/admin/partner/factory/type/list') as unknown as Promise<ResponseModel<PartnerFactoryTypeVO[]>>,

  /** 新增加工类型项 */
  createType: (data: PartnerFactoryTypeAddDTO): Promise<ResponseModel<Id>> =>
    postRequest('/admin/partner/factory/type', data) as unknown as Promise<ResponseModel<Id>>,

  /** 编辑加工类型项 */
  updateType: (data: PartnerFactoryTypeUpdateDTO): Promise<ResponseModel<void>> =>
    putRequest('/admin/partner/factory/type', data) as unknown as Promise<ResponseModel<void>>,

  /** 删除无有效加工厂引用的加工类型项 */
  deleteType: (data: PartnerFactoryTypeDeleteDTO): Promise<ResponseModel<void>> =>
    deleteRequest('/admin/partner/factory/type', data) as unknown as Promise<ResponseModel<void>>,
};

/** 别名导出，便于按模块前缀统一引用 */
export const partnerCategoryApi = categoryApi;
