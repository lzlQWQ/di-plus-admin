/*
 * 用户分组数据模型定义
 *
 * @author lzl
 * @date 2026-12-09
 */
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Id } from '/@/types/id';

/** 用户分组分页查询入参。 */
export interface UserGroupQueryDTO extends PageParamModel {
  groupName?: string;
  status?: number;
}

/** 用户分组列表与详情视图对象。 */
export interface UserGroupVO {
  id: Id;
  groupName: string;
  remark?: string | null;
  sortOrder: number;
  status: number;
  memberCount: number;
  createTime?: string | null;
  updateTime?: string | null;
}

/** 新增用户分组入参。 */
export interface UserGroupAddDTO {
  groupName: string;
  remark?: string;
  sortOrder?: number;
  status?: number;
}

/** 更新用户分组入参。 */
export interface UserGroupUpdateDTO {
  id: Id;
  groupName: string;
  remark?: string;
  sortOrder?: number;
  status: number;
}

/** 用户分组成员分页查询入参。 */
export interface UserGroupMemberQueryDTO extends PageParamModel {
  keywords?: string;
}

/** 用户分组成员视图对象。 */
export interface UserGroupMemberVO {
  id: Id;
  userGroupId: Id;
  userId: Id;
  nickName?: string | null;
  actualName?: string | null;
  phone?: string | null;
  status?: number | null;
  createTime?: string | null;
}

/** 批量添加分组成员入参。 */
export interface UserGroupMemberAddDTO {
  userIds: Id[];
}
