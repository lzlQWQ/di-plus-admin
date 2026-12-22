import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
/* * 分页查询你参数 * @author lzl * @date 2026-08-19 */ import { SortItemModel } from './sort-item-model';
/** * * @export * @interface PageResultDto */ export interface PageParamModel extends HeaderQuery {
  /**   * 页码(不能为空)   * @type {number}   * @memberof ClueUserQueryForm   */ pageNum: number;
  /**   * 每页数量(不能为空)   * @type {number}   * @memberof ClueUserQueryForm   */ pageSize: number;
  /**   * 排序字段集合   * @type {Array<SortItemDto>}   * @memberof ClueUserQueryForm   */ sortItemList?: Array<SortItemModel>;
}
