/* * 用户 * * @author lzl * @date 2026-08-19 */
import { getRequest, putEncryptRequest, postRequest, putRequest, deleteRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import { toId, toIdList, type Id, type IdInput, type IdListInput } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';

export interface UserQueryDTO {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  departmentId?: Id;
  disabledFlag?: boolean;
  [key: string]: unknown;
}

export interface UserCreateDTO {
  departmentId: Id;
  realName: string;
  username: string;
  phone: string;
  gender?: number;
  disabledFlag: boolean;
  roleIdList?: Id[];
  positionId?: Id;
  email?: string;
  remark?: string;
}

export interface UserUpdateDTO {
  id: Id;
  departmentId?: Id;
  realName?: string;
  username?: string;
  phone?: string;
  gender?: number;
  disabledFlag?: boolean;
  roleIdList?: Id[] | null;
  positionId?: Id | null;
  email?: string | null;
  remark?: string | null;
}

export interface UserVO {
  id: Id;
  departmentId?: Id;
  departmentName?: string;
  realName?: string;
  realNameManaged?: boolean;
  nickname?: string;
  avatar?: string;
  username?: string;
  usernameManaged?: boolean;
  phone?: string;
  email?: string;
  gender?: number;
  administratorFlag?: boolean;
  disabledFlag?: boolean;
  positionId?: Id;
  positionName?: string;
  roleIdList?: Id[];
  roleNameList?: string[];
  remark?: string;
  createTime?: string;
  updateTime?: string;
  [key: string]: unknown;
}

export interface UserBatchUpdateDepartmentDTO {
  userIdList: Id[];
  departmentId: Id;
}

export const userApi = {
  /** 查询所有用户 */
  queryAll: (params?: Record<string, unknown>) => {
    return getRequest('/admin/user/list', params);
  },
  /** 查询通用下拉用户选项 */
  queryOptions: (): Promise<ResponseModel<SelectOption[]>> => {
    return getRequest('/admin/user/options') as unknown as Promise<ResponseModel<SelectOption[]>>;
  },
  /** 用户管理分页查询 */
  queryPage: (params: UserQueryDTO | Record<string, unknown>) => {
    return getRequest('/admin/user/page', params);
  },
  /** 查询用户详情 */
  detail: (id: Id) => getRequest(`/admin/user/${id}`),
  /** 添加用户 */
  create: (params: UserCreateDTO) => {
    return postRequest('/admin/user', params);
  },
  /** 更新用户信息 */
  update: (params: UserUpdateDTO) => {
    return putRequest('/admin/user', params);
  },
  /** 更新用户个人中心信息 */
  updateCenter: (params: Record<string, unknown>) => {
    return putRequest('/admin/user/center', params);
  },
  /** 更新登录人头像 */
  updateAvatar: (params: { avatar: string }) => {
    return putRequest('/admin/user/avatar', params);
  },
  /** 批量删除用户 */
  batchDelete: (idList: IdListInput) => {
    return deleteRequest('/admin/user', toIdList(idList));
  },
  /** 批量调整用户所属部门 */
  batchUpdateUserDepartment: (param: UserBatchUpdateDepartmentDTO) => {
    return putRequest('/admin/user/department', param);
  },
  /** 重置用户密码 */
  resetPassword: (id: IdInput) => {
    return putRequest('/admin/user/defaultPassword', { id: toId(id) });
  },
  /** 修改密码 */
  updatePassword: (param: Record<string, unknown>) => {
    return putEncryptRequest('/admin/user/password', param);
  },
  /** 获取密码复杂度 */
  queryPasswordConfig: () => {
    return getRequest('/admin/user/password/config');
  },
  /** 更新用户禁用状态 */
  updateStatus: (id: IdInput) => {
    return putRequest('/admin/user/status', { id: toId(id) });
  },
  /** 强制注销指定账号的全部会话并清理权限缓存 */
  revokeSessions: (id: Id): Promise<ResponseModel<null>> => {
    return deleteRequest('/admin/user/sessions', { id }) as unknown as Promise<ResponseModel<null>>;
  },
};
