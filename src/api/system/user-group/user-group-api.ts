/*
 * 用户分组管理端接口封装
 *
 * @author lzl
 * @date 2026-12-09
 */
import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type {
  UserGroupAddDTO,
  UserGroupMemberAddDTO,
  UserGroupMemberQueryDTO,
  UserGroupMemberVO,
  UserGroupQueryDTO,
  UserGroupUpdateDTO,
  UserGroupVO,
} from './user-group-model';

export const userGroupApi = {
  /** 分页查询用户分组列表。 */
  queryPage: (params: UserGroupQueryDTO): Promise<ResponseModel<PageResultModel<UserGroupVO>>> => {
    return getRequest('/admin/system/user-groups/page', params) as unknown as Promise<ResponseModel<PageResultModel<UserGroupVO>>>;
  },

  /** 查询启用用户分组下拉候选。 */
  queryOptions: (): Promise<ResponseModel<SelectOption[]>> => {
    return getRequest('/admin/system/user-groups/options') as unknown as Promise<ResponseModel<SelectOption[]>>;
  },

  /** 新增用户分组。 */
  create: (data: UserGroupAddDTO): Promise<ResponseModel<Id>> => {
    return postRequest('/admin/system/user-groups', data) as unknown as Promise<ResponseModel<Id>>;
  },

  /** 更新用户分组。 */
  update: (data: UserGroupUpdateDTO): Promise<ResponseModel<void>> => {
    return putRequest('/admin/system/user-groups', data) as unknown as Promise<ResponseModel<void>>;
  },

  /** 仅更新用户分组启用状态。 */
  updateStatus: (id: Id, status: number) => putRequest('/admin/system/user-groups/status', { id, status }),

  /** 删除空用户分组。 */
  delete: (id: Id): Promise<ResponseModel<void>> => {
    return deleteRequest(`/admin/system/user-groups/${id}`) as unknown as Promise<ResponseModel<void>>;
  },

  /** 分页查询指定分组成员列表。 */
  queryMembersPage: (id: Id, params: UserGroupMemberQueryDTO): Promise<ResponseModel<PageResultModel<UserGroupMemberVO>>> => {
    return getRequest(`/admin/system/user-groups/${id}/members/page`, params) as unknown as Promise<
      ResponseModel<PageResultModel<UserGroupMemberVO>>
    >;
  },

  /** 批量添加分组成员（后端幂等去重，返回本次实际新增成员数）。 */
  addMembers: (id: Id, data: UserGroupMemberAddDTO): Promise<ResponseModel<number>> => {
    return postRequest(`/admin/system/user-groups/${id}/members`, data) as unknown as Promise<ResponseModel<number>>;
  },

  /** 移出指定分组成员。 */
  removeMember: (id: Id, userId: Id): Promise<ResponseModel<void>> => {
    return deleteRequest(`/admin/system/user-groups/${id}/members/${userId}`) as unknown as Promise<ResponseModel<void>>;
  },
};
