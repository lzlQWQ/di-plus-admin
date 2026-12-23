/*
 * 往来单位银行目录接口模型定义
 *
 * @author lzl
 * @since 2026-12-23
 */
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

/** 往来单位银行目录展示视图。受控字段无查看权时服务端省略对应键。 */
export interface PartnerBankVO {
  id: Id;
  version: number;
  bankName?: string | null;
  bankCode?: string | null;
  bankNumber?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 往来单位银行目录分页查询参数 */
export interface PartnerBankQueryDTO extends PageParamModel {
  bankName?: string;
  bankCode?: string;
  bankNumber?: string;
}

/** 往来单位银行目录新增参数 */
export interface PartnerBankAddDTO {
  bankName?: string | null;
  bankCode?: string | null;
  bankNumber?: string | null;
}

/** 往来单位银行目录删除定位参数 */
export interface PartnerBankDeleteDTO {
  id: Id;
  version: number;
}

/** 银行目录选择弹窗向收款账户草稿返回的获准银行信息 */
export interface PartnerBankPickResult {
  id: Id;
  bankName?: string | null;
  bankCode?: string | null;
  bankNumber?: string | null;
}
