/*
 * 款工艺路线管理端 REST 接口（对应后端 /admin/product/item-route）
 *
 * @author lzl
 * @since 2026-12-24
 */
import { getDownload, getRequest, postRequest, putRequest, request, type SessionRequestConfig } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type {
  ProductItemRouteAuditDTO,
  ProductItemRouteCopyDTO,
  ProductItemRouteDetailVO,
  ProductItemRouteHeaderVO,
  ProductItemRouteItemQueryDTO,
  ProductItemRouteItemSummaryVO,
  ProductItemRouteLogQueryDTO,
  ProductItemRouteLogVO,
  ProductItemRouteSaveDTO,
} from './item-route-model';

/** 款工艺路线管理端 REST 接口集合 */
export const itemRouteApi = {
  /** 分页查询左侧款号摘要列表（按 PRODUCT_ITEM 数据范围过滤） */
  queryItemPage: (params: ProductItemRouteItemQueryDTO): Promise<ResponseModel<PageResultModel<ProductItemRouteItemSummaryVO>>> =>
    getRequest('/admin/product/item-route/items/page', params) as unknown as Promise<ResponseModel<PageResultModel<ProductItemRouteItemSummaryVO>>>,

  /** 查询指定款号的完整工艺路线、审核头与授权裁剪候选 */
  queryDetail: (itemId: Id): Promise<ResponseModel<ProductItemRouteDetailVO>> =>
    getRequest(`/admin/product/item-route/${itemId}`) as unknown as Promise<ResponseModel<ProductItemRouteDetailVO>>,

  /** 整款原子保存工艺路线（新增、差异编辑与删除项） */
  save: (data: ProductItemRouteSaveDTO): Promise<ResponseModel<ProductItemRouteDetailVO | void>> =>
    putRequest('/admin/product/item-route', data) as unknown as Promise<ResponseModel<ProductItemRouteDetailVO | void>>,

  /** 从另一源款号复制工艺路线（追加或覆盖） */
  copy: (data: ProductItemRouteCopyDTO): Promise<ResponseModel<void>> =>
    postRequest('/admin/product/item-route/copy', data) as unknown as Promise<ResponseModel<void>>,

  /** 审核款工艺路线（要求至少 1 条未删除路线） */
  audit: (data: ProductItemRouteAuditDTO): Promise<ResponseModel<ProductItemRouteHeaderVO | void>> =>
    putRequest('/admin/product/item-route/audit', data) as unknown as Promise<ResponseModel<ProductItemRouteHeaderVO | void>>,

  /** 撤消审核款工艺路线并解锁编辑 */
  unaudit: (data: ProductItemRouteAuditDTO): Promise<ResponseModel<ProductItemRouteHeaderVO | void>> =>
    putRequest('/admin/product/item-route/unaudit', data) as unknown as Promise<ResponseModel<ProductItemRouteHeaderVO | void>>,

  /** 通过业务鉴权受控流式读取图片/PDF 内容 Blob（供 FilePreviewModal 预览并及时释放 ObjectURL） */
  fetchFileBlob: async (fileId: Id, config?: SessionRequestConfig): Promise<Blob> => {
    const response = (await request({
      ...config,
      url: `/admin/product/item-route/files/${fileId}/content`,
      method: 'get',
      responseType: 'blob',
    })) as unknown as { data: Blob };
    return response.data;
  },

  /** 通过业务鉴权受控流式下载附件 */
  downloadFile: (fileId: Id): Promise<void> =>
    getDownload(`/admin/product/item-route/files/${fileId}/content`, { download: true }) as Promise<void>,

  /** 分页查询款工艺路线受控变更记录 */
  queryLogs: (itemId: Id, params: ProductItemRouteLogQueryDTO): Promise<ResponseModel<PageResultModel<ProductItemRouteLogVO>>> =>
    getRequest(`/admin/product/item-route/${itemId}/logs`, params) as unknown as Promise<ResponseModel<PageResultModel<ProductItemRouteLogVO>>>,
};
