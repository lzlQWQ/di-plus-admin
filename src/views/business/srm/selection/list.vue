<template>
  <div v-if="tab && query" class="selection-page">
    <a-tabs v-if="!exceptionsOnly" :active-key="tab" @change="activate">
      <a-tab-pane v-for="item in available" :key="item.key" :tab="item.title" />
    </a-tabs>
    <a-form class="query-form" @submit="search()">
      <a-row class="query-form-row">
        <a-form-item v-if="tab === 'EXCEPTION'" class="query-form-item" label="来源">
          <a-radio-group v-model:value="draft.scene" option-type="button" :options="scenes" @change="search()" />
        </a-form-item>
        <a-form-item v-if="tab === 'RATIO'" class="query-form-item" label="汇总层级">
          <a-radio-group v-model:value="draft.groupBy" option-type="button" :options="groups" @change="search()" />
        </a-form-item>
        <a-form-item v-if="tab !== 'DISTRIBUTION' && view('occurTime')" class="query-form-item" label="发生日期">
          <a-range-picker v-model:value="range" format="YYYY-MM-DD" style="width: min(252px, 100%)" @change="dates" />
        </a-form-item>
        <a-form-item
          v-if="tab !== 'DISTRIBUTION' && view('departmentName') && user.hasPermission('system:department:query')"
          class="query-form-item"
          label="部门"
        >
          <CommonSelect
            type="department"
            width="158px"
            placeholder="全部"
            :value="draft.departmentId"
            @update:value="draft.departmentId = single($event)"
          />
        </a-form-item>
        <a-form-item v-if="view('mainName')" class="query-form-item" label="主分类">
          <EnumSelect v-model:value="draft.mainName" width="115px" placeholder="全部" :options="mainNames" @change="mainChanged" />
        </a-form-item>
        <a-form-item v-if="view('firstName')" class="query-form-item" label="一级分类">
          <a-input v-model:value.trim="draft.firstName" allow-clear placeholder="一级分类名称" style="width: 145px" :maxlength="100" />
        </a-form-item>
        <a-form-item v-if="view('categoryId') && canQueryDirectory(user)" class="query-form-item" label="二级分类">
          <CategorySelect
            include-disabled
            :main-name="draft.mainName || categoryScope"
            width="198px"
            :value="draft.categoryId"
            placeholder="全部二级分类"
            @change="categoryChanged"
          />
        </a-form-item>
        <a-form-item v-if="view('archiveId')" class="query-form-item" :label="kind === 'factory' ? '加工厂' : '供应商'">
          <div style="width: min(188px, 100%)">
            <ReferenceSelect
              :key="kind"
              :kind="kind"
              placeholder="编码或名称"
              include-disabled
              :value="draft.archiveId"
              @pick="draft.archiveId = $event?.id"
            />
          </div>
        </a-form-item>
        <a-form-item v-if="view('grade')" class="query-form-item" label="等级">
          <EnumSelect v-model:value="draft.grade" width="110px" :options="selectionGrades" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="view('state')" class="query-form-item" label="合作状态">
          <EnumSelect v-model:value="draft.state" width="126px" :options="selectionStates" placeholder="全部" />
        </a-form-item>
        <a-form-item
          v-if="tab === 'DISTRIBUTION' && view('importance') && user.canViewField('srmDirectory', 'importance')"
          class="query-form-item"
          label="重要性"
        >
          <EnumSelect v-model:value="draft.importance" width="92px" :options="importance" placeholder="全部" />
        </a-form-item>
        <a-form-item class="query-form-item"
          ><a-space><a-button type="primary" html-type="submit">查询</a-button><a-button @click="reset">重置</a-button></a-space></a-form-item
        >
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <p class="caption">{{ caption }}</p>
      <ReportTable :key="tab" :params="query">
        <template #related="{ record, params }">
          <ReportForm :record="record" :parent="params" />
        </template>
      </ReportTable>
    </a-card>
  </div>
  <a-empty v-else description="暂无获授权的选商报表" />
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import type { Dayjs } from 'dayjs';
  import { useUserStore } from '/@/store/modules/system/user';
  import { getSessionGeneration } from '/@/lib/session-response';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { canReadReport, selectionGrades, selectionStates, type SelectionQuery } from '/@/api/business/srm/selection/selection-model';
  import ReportTable from '/@/views/business/srm/selection/components/report-table.vue';
  import ReportForm from '/@/views/business/srm/selection/form.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ReferenceSelect from '/@/components/business/partner/reference-select.vue';
  import { canReference, canQueryDirectory } from '/@/views/business/srm/relation/change';
  import type { DirectoryVO } from '/@/api/business/srm/directory/directory-model';
  import type { Id } from '/@/types/id';
  import CategorySelect from '/@/views/business/srm/directory/components/category-select.vue';

  const tabs = [
    { key: 'MATERIAL', report: 'DETAIL', title: '新建物料未选优质供方', note: '按物料首次保存时的供方等级统计，包含 B 级及以下和未定级的供方。' },
    { key: 'PURCHASE', report: 'DETAIL', title: '采购未选优质供方', note: '按采购明细首次审批生效时的供方等级统计，包含 B 级及以下和未定级的供方。' },
    {
      key: 'RATIO',
      report: 'RATIO',
      title: '采购未选优质供方占比',
      note: '未选占比 = 未选 S、A 级供方的采购行数 ÷ 有效采购总行数。可改善指当时有 S、A 级供方可选却未选用。',
    },
    { key: 'DISTRIBUTION', report: 'DISTRIBUTION', title: '等级分布', note: '按当前二级分类和生效等级统计，跨类总计按供方去重。打开详情查看名单。' },
    { key: 'EXCEPTION', report: 'EXCEPTION', title: '选商异常', note: '未选供方、映射缺失及历史依据不足的记录单列，不计入比例。' },
  ] as const;
  const user = useUserStore();
  const view = (field: string) => user.canViewField('srmSelection', field);
  const props = defineProps<{ exceptionsOnly?: boolean }>();
  const available = computed(() => tabs.filter((item) =>
    (!props.exceptionsOnly || (item.key === 'EXCEPTION' && user.hasPermission('srm:incident:query'))) &&
    canReadReport(item.report, undefined, item.report === 'DETAIL' ? item.key : undefined)
  ));
  const tab = ref<(typeof tabs)[number]['key']>();
  const caption = computed(() => available.value.find((item) => item.key === tab.value)?.note);
  const draft = ref<Partial<SelectionQuery>>({});
  const query = ref<SelectionQuery>();
  const range = ref<[Dayjs, Dayjs] | null>();
  const scenes = computed(() =>
    (
      [
        { value: 'MATERIAL', label: '物料' },
        { value: 'PURCHASE', label: '采购' },
      ] as const
    ).filter((item) => canReadReport('EXCEPTION', undefined, item.value))
  );
  const groups = computed(() => [
    { value: 'TOTAL', label: '整体' },
    ...(canReadReport('RATIO', 'FIRST') ? [{ value: 'FIRST', label: '一级分类' }] : []),
    ...(canReadReport('RATIO', 'CATEGORY') ? [{ value: 'CATEGORY', label: '二级分类' }] : []),
  ]);
  const supplier = computed(() => canReference(user, 'SUPPLIER', true));
  const factory = computed(() => tab.value === 'DISTRIBUTION' && canReference(user, 'FACTORY', true));
  const mainNames = computed(() => [...(supplier.value ? ['面料', '辅料'] : []), ...(factory.value ? ['加工厂'] : [])].map((value) => ({ value, desc: value })));
  const categoryScope = computed(() => !factory.value ? '原料厂' : !supplier.value ? '加工厂' : undefined);
  const kind = computed(() => (draft.value.mainName === '加工厂' || categoryScope.value === '加工厂' ? 'factory' : 'supplier'));
  function mainChanged() {
    draft.value.categoryId = undefined;
    draft.value.archiveId = undefined;
  }
  function categoryChanged(value: Id | Id[] | undefined, rows: DirectoryVO[]) {
    draft.value.categoryId = single(value);
    if (!draft.value.categoryId || !view('mainName') || tab.value !== 'DISTRIBUTION' || draft.value.mainName) return;
    if (factory.value && rows[0]?.mainName === '加工厂' && kind.value !== 'factory') {
      draft.value.mainName = '加工厂';
      draft.value.archiveId = undefined;
    }
  }
  const importance = [1, 2, 3].map((value) => ({ value, desc: String(value) }));
  const single = (value: unknown) => (typeof value === 'string' ? value : undefined);
  function dates(_value: unknown, values?: string[]) {
    draft.value.startDate = values?.[0] || undefined;
    draft.value.endDate = values?.[1] || undefined;
  }
  function activate(key: unknown) {
    tab.value = available.value.find((item) => item.key === key)?.key ?? available.value[0]?.key;
    reset();
  }
  function reset() {
    range.value = undefined;
    draft.value =
      tab.value === 'RATIO'
        ? { groupBy: 'TOTAL' }
        : tab.value === 'DISTRIBUTION'
        ? {}
        : { scene: tab.value === 'EXCEPTION' ? scenes.value[0]?.value : tab.value === 'PURCHASE' ? 'PURCHASE' : 'MATERIAL' };
    search(true);
  }
  function search(resetHeaders = false) {
    const active = available.value.find((item) => item.key === tab.value);
    const changed = resetHeaders === true || draft.value.groupBy !== query.value?.groupBy || draft.value.scene !== query.value?.scene;
    query.value = active
      ? {
          ...draft.value,
          firstName: draft.value.firstName?.trim() || undefined,
          report: active.report,
          pageNum: 1,
          pageSize: PAGE_SIZE,
          ...(changed ? { headerFilters: [] } : {}),
        }
      : undefined;
  }
  watch([available, getSessionGeneration, () => user.fieldPermissions, () => user.permissionVersion], () => activate(tab.value), { immediate: true });
</script>
<style scoped>
  .selection-page {
    min-width: 0;
    container-type: inline-size;
  }
  .caption {
    color: var(--di-secondary);
    margin-bottom: 12px;
  }
  .selection-page :deep(.ant-tabs-nav) {
    margin-bottom: 12px;
  }
</style>
