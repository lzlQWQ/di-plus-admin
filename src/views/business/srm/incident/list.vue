<template>
  <section v-if="active" class="incidents">
    <ArchiveTabBar
      label="供应商异常类型"
      :tabs="available.map((item) => item.label)"
      :model-value="current?.label ?? ''"
      @update:model-value="switchTab"
    />
    <p class="hint">{{ current?.hint }}</p>
    <ReviewList v-if="active === 'unclaimed' || active === 'noticeFailed'" :key="active" ref="source" :incident="active" />
    <RelationList v-else-if="active === 'scan'" ref="source" scan-failed />
    <MigrationList v-else-if="active === 'migration'" ref="source" failed-only />
    <SelectionList v-else-if="active === 'selection'" exceptions-only />
  </section>
  <a-result v-else-if="user.permissionsReady" status="403" title="没有可查看的异常类型" sub-title="请核对异常中心和来源业务的查询、字段权限。" />
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, shallowRef, watch } from 'vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import { canReadIncident } from '/@/api/business/srm/incident/incident-model';
  import { canReadReport } from '/@/api/business/srm/selection/selection-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { canReference } from '/@/views/business/srm/relation/change';

  defineOptions({ name: 'SrmIncidentList' });
  const ReviewList = defineAsyncComponent(() => import('/@/views/business/srm/review/list.vue'));
  const RelationList = defineAsyncComponent(() => import('/@/views/business/srm/relation/list.vue'));
  const MigrationList = defineAsyncComponent(() => import('/@/views/business/srm/migration/list.vue'));
  const SelectionList = defineAsyncComponent(() => import('/@/views/business/srm/selection/list.vue'));
  const user = useUserStore();
  const tabs = [
    { key: 'unclaimed', label: '评估待认领', hint: '先核对供货组合的维护人和评估中心人员，再为所选任务重新匹配接收人。' },
    { key: 'noticeFailed', label: '评估提醒失败', hint: '核对接收人后，可重新发送所选任务的站内提醒。' },
    { key: 'scan', label: '评估补扫失败', hint: '核对供货组合和评估周期后，可单独补建该组合缺失的评估任务。' },
    { key: 'migration', label: '迁移与对账异常', hint: '仅显示含异常行的批次。打开详情核对差异，按原批次权限处理。' },
    { key: 'selection', label: '选商异常', hint: '按来源核对物料和采购记录。历史选商依据只供查阅。' },
  ] as const;
  type Tab = (typeof tabs)[number]['key'];
  const available = computed(() => {
    if (!user.permissionsReady || !user.hasPermission('srm:incident:query')) return [];
    return tabs.filter(({ key }) => {
      if (key === 'selection') return canReadReport('EXCEPTION', undefined, 'MATERIAL') || canReadReport('EXCEPTION', undefined, 'PURCHASE');
      return canReadIncident(key) && (key !== 'scan' || canReference(user));
    });
  });
  const active = shallowRef<Tab>();
  const current = computed(() => available.value.find((item) => item.key === active.value));
  const source = shallowRef<{ requestClose: () => boolean | Promise<boolean> }>();
  watch(available, (items) => {
    if (!items.some((item) => item.key === active.value)) active.value = items[0]?.key;
  }, { immediate: true });
  let switching = false;
  async function switchTab(label: string) {
    if (label === current.value?.label || switching) return;
    switching = true;
    const session = captureSession();
    try {
      if (source.value && !(await source.value.requestClose())) return;
      const next = available.value.find((item) => item.label === label);
      if (next && isCurrentSession(session)) active.value = next.key;
    } finally {
      switching = false;
    }
  }
</script>
<style scoped>
  .incidents {
    --record-border: var(--di-border);
    --record-primary: var(--di-link);
    container: incident / inline-size;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    height: 100%;
  }
  .hint {
    color: var(--di-secondary);
    margin: 8px 0 12px;
  }
  @container incident (max-width: 420px) {
    /* 窄屏下给表头、正文和翻行的分页留位，长筛选与工具区各自滚动。 */
    .incidents :deep(.query-form) {
      max-height: clamp(144px, 24dvh, 224px);
      overflow: auto;
    }
    .incidents :deep(.table-btn-block > .table-operate-block) {
      max-height: 80px;
      overflow: auto;
    }
  }
</style>
