<!--
  * 往来单位档案受控操作日志页签组件
  *
  * @author lzl
  * @since 2026-12-23
  -->
<template>
  <a-empty v-if="!archiveId" description="保存档案后可查看操作日志" />
  <a-empty v-else-if="!canQueryLogs" description="暂无操作日志查看权限" />
  <DataChangeLog v-else :target-data-id="archiveId" :business-type="businessType" :query-page="handleQueryPage" />
</template>

<script setup lang="ts">
  import { computed, watch } from 'vue';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import { partnerArchiveApi } from '/@/api/business/partner/archive/archive-api';
  import type { PartnerArchiveType, PartnerLogQueryModel, PartnerLogVO } from '/@/api/business/partner/archive/archive-model';
  import type { PageParamModel } from '/@/api/base-model/page-param-model';
  import type { PageResultModel } from '/@/api/base-model/page-result-model';
  import type { ResponseModel } from '/@/api/base-model/response-model';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{
    archiveType: PartnerArchiveType;
    archiveId?: Id | null;
  }>();

  const userStore = useUserStore();

  // 按固定身份解析对应的数据变更审计业务类型编码
  const businessType = computed(() =>
    props.archiveType === 'factory'
      ? DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PARTNER_FACTORY.value
      : DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PARTNER_SUPPLIER.value
  );

  // 按固定身份解析对应操作日志权限码，禁止跨身份复用权限
  const logPermission = computed(() => (props.archiveType === 'factory' ? 'partner:factory:logQuery' : 'partner:supplier:logQuery'));

  const canQueryLogs = computed(() => userStore.hasPermission(logPermission.value));

  // 请求代次在切换身份或档案 ID 时递增，用于丢弃换档后的迟到响应
  let requestSeq = 0;

  watch(
    () => [props.archiveType, props.archiveId] as const,
    () => {
      requestSeq += 1;
    }
  );

  /**
   * 按当前档案身份与 ID 发起受控日志查询，并丢弃换档或切换会话后的迟到响应。
   */
  async function queryLogs(id: Id, query: PageParamModel & Partial<PartnerLogQueryModel>): Promise<ResponseModel<PageResultModel<PartnerLogVO>> | undefined> {
    if (!id || !canQueryLogs.value) {
      return undefined;
    }
    const currentType = props.archiveType;
    const seq = ++requestSeq;
    const session = captureSession();
    const params: PartnerLogQueryModel = {
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      keywords: query.keywords,
      operatorUserId: query.operatorUserId,
      operatorUserName: query.operatorUserName,
      changeAction: query.changeAction,
      sourceType: query.sourceType,
      startDate: query.startDate,
      endDate: query.endDate,
    };
    const response = await partnerArchiveApi.queryLogs(currentType, id, params);
    // 响应到达时复核请求顺序、当前身份、当前档案主键与当前登录会话，不符则直接丢弃
    if (seq !== requestSeq || props.archiveType !== currentType || props.archiveId !== id || !isCurrentSession(session)) {
      return undefined;
    }
    return response;
  }

  /**
   * 适配公共 DataChangeLog 组件的 queryPage 回调契约。
   */
  async function handleQueryPage(
    param: Record<string, unknown>
  ): Promise<ResponseModel<PageResultModel<Record<string, unknown>>> | undefined> {
    const id = props.archiveId;
    if (!id) {
      return undefined;
    }
    const result = await queryLogs(id, {
      pageNum: Number(param.pageNum || 1),
      pageSize: Number(param.pageSize || 10),
      keywords: typeof param.keywords === 'string' && param.keywords ? param.keywords : undefined,
    });
    return result as unknown as ResponseModel<PageResultModel<Record<string, unknown>>> | undefined;
  }

  defineExpose({ queryLogs });
</script>
