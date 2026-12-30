<!--
  * 套装部位档案列表主页面（单表维护，无启停状态，支持查询、新建、详情、带版本删除与全量导出）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div v-if="canQuery" class="product-suit-part-page">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="handleSearch">
      <a-row class="query-form-row">
        <a-form-item v-if="canView('code')" label="编码" class="query-form-item">
          <a-input v-model:value.trim="query.code" allow-clear style="width: 160px" placeholder="套装部位编码" />
        </a-form-item>

        <a-form-item v-if="canView('name')" label="名称" class="query-form-item">
          <a-input v-model:value.trim="query.name" allow-clear style="width: 180px" placeholder="套装部位名称" />
        </a-form-item>

        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit">
              <template #icon><SearchOutlined /></template>
              查询
            </a-button>
            <a-button @click="handleReset">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </a-form-item>
      <a-form-item class="query-form-item"><QuickFilter module="productSuitPart" :value="extensionFilter" @apply="value => { extensionFilter = value; handleSearch(); }" /></a-form-item>
        </a-row>
    </a-form>

    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreate" type="primary" :disabled="locked" @click="handleCreate">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button :disabled="locked || !list.single" @click="handleOpenDetail">
            <template #icon><EyeOutlined /></template>
            详情
          </a-button>
          <a-button v-if="canDelete" danger :disabled="locked || !actionTargets.length" @click="handleDelete">
            <template #icon><DeleteOutlined /></template>
            删除
          </a-button>
          <a-button v-if="canExport" :loading="exporting" :disabled="locked" @click="handleExportExcel">
            <template #icon><ExportOutlined /></template>
            导出
          </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="productSuitPart" :columns="columns" :rows="rows" />
        </div>

        <div class="table-setting-block">
          <TableOperator
            v-if="userStore.permissionsReady"
            :key="columnSignature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="queryPage"
            @update:model-value="handleColumnsChange"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="套装部位档案列表加载失败，请刷新重试" style="margin-bottom: 12px" />
      <RecordTable
        v-else
        :columns="companyTools?.arranged ?? columns"
        :data-source="rows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        v-bind="list.table"
        :query="query"
        :scroll="{ x: 'max-content' }"
        @query-change="handleSearch"
      />

      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          show-size-changer
          show-quick-jumper
          show-less-items
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :total="total"
          @change="handlePageChange"
        />
      </div>
    </a-card>

    <ProductSuitPartForm ref="formRef" :navigation="list.navigation" @reload-list="reloadSaved" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>

<script setup lang="ts">
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  const dynamicParams = () => extensionFilter.value ? {extensionFilter:extensionFilter.value} : {};
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useRecordAction } from '/@/components/business/record-action';
  import { DeleteOutlined, ExportOutlined, EyeOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { productSuitPartApi } from '/@/api/business/product/suit-part/suit-part-api';
  import type {
    ProductSuitPartQueryDTO,
    ProductSuitPartVO,
  } from '/@/api/business/product/suit-part/suit-part-model';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import type { Id } from '/@/types/id';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import ProductSuitPartForm from './form.vue';

  defineOptions({ name: 'ProductSuitPartList' });

  interface SuitPartColumnDef {
    title: string;
    dataIndex: string;
    fieldCode: string;
    width?: number;
    ellipsis?: boolean;
  }

  const RESOURCE = 'productSuitPart';
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_SUIT_PART;
  const userStore = useUserStore();

  const ALL_COLUMNS: SuitPartColumnDef[] = [
    { title: '编码', dataIndex: 'code', fieldCode: 'code', width: 160 },
    { title: '名称', dataIndex: 'name', fieldCode: 'name', width: 160, ellipsis: true },
    { title: '英文名称', dataIndex: 'nameEn', fieldCode: 'nameEn', width: 150, ellipsis: true },
    { title: '繁体名称', dataIndex: 'nameTw', fieldCode: 'nameTw', width: 150, ellipsis: true },
    { title: '越南名称', dataIndex: 'nameVi', fieldCode: 'nameVi', width: 150, ellipsis: true },
    { title: '日本名称', dataIndex: 'nameJa', fieldCode: 'nameJa', width: 150, ellipsis: true },
    { title: '备注', dataIndex: 'remark', fieldCode: 'remark', width: 220, ellipsis: true },
    { title: '创建人', dataIndex: 'createByName', fieldCode: 'createBy', width: 110 },
    { title: '创建时间', dataIndex: 'createTime', fieldCode: 'createTime', width: 165 },
    { title: '更新人', dataIndex: 'updateByName', fieldCode: 'updateBy', width: 110 },
    { title: '更新时间', dataIndex: 'updateTime', fieldCode: 'updateTime', width: 165 },
  ];

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);

  const canQuery = computed(() => userStore.hasPermission('product:suitPart:query'));
  const canCreate = computed(() => userStore.hasPermission('product:suitPart:create'));
  const canDelete = computed(() => userStore.hasPermission('product:suitPart:delete'));
  const canExport = computed(() => userStore.hasPermission('product:suitPart:export'));

  const query = reactive<ProductSuitPartQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    code: undefined,
    name: undefined,
    headerFilters: undefined,
    headerSort: undefined,
  });

  const rows = shallowRef<ProductSuitPartVO[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const operating = ref(false);
  const exporting = ref(false);
  const formRef = ref<InstanceType<typeof ProductSuitPartForm>>();

  const busy = computed(() => loading.value || operating.value);
  const locked = computed(() => busy.value || exporting.value);

  const allowedColumns = computed<SuitPartColumnDef[]>(() => {
    if (!userStore.permissionsReady) return [];
    return ALL_COLUMNS.filter((col) => canView(col.fieldCode));
  });

  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));
  const columns = ref<SuitPartColumnDef[]>([]);

  const list = useRecordList<ProductSuitPartVO>(() => rows.value, {
    key: (row) => row.id,
    disabled: () => locked.value,
    isOpen: () => Boolean(formRef.value?.open),
    beforeLeave: async () => (formRef.value ? formRef.value.requestClose() : true),
    open: async (row) => {
      if (!canQuery.value) return;
      await formRef.value?.showDetail(row.id);
    },
  });

  watch(
    columnSignature,
    () => {
      columns.value = allowedColumns.value.map((col) => ({ ...col }));
      list.clear();
    },
    { immediate: true }
  );

  function handleColumnsChange(next: SuitPartColumnDef[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex), {
      fallback: () => allowedColumns.value.map((col) => ({ ...col })),
    });
  }

  const actionTargets = computed(() => list.targets);
  const actions = useRecordAction({
    targets: () => list.targets,
    blocked: () => locked.value || failed.value || !canQuery.value,
    leave: leaveEditor,
  });

  function buildQueryParams(): ProductSuitPartQueryDTO {
    return {
      ...dynamicParams(),
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      code: query.code?.trim() || undefined,
      name: query.name?.trim() || undefined,
      headerFilters: query.headerFilters,
      headerSort: query.headerSort,
    };
  }

  let mounted = true;
  let querySeq = 0;

  function reloadSaved(id?: Id) {
    return list.refreshAfterSave(() => queryPage(true), id);
  }

  async function queryPage(retain = false) {
    if (!canQuery.value) return;
    const seq = ++querySeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await productSuitPartApi.queryPage(buildQueryParams());
      if (!mounted || seq !== querySeq || !isCurrentSession(session)) return;
      rows.value = Array.isArray(res.data?.list) ? res.data.list : [];
      total.value = Number(res.data?.total ?? 0);
      if (!retain) list.clear();
    } catch (error) {
      if (!mounted || seq !== querySeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      list.clear();
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === querySeq) loading.value = false;
    }
  }

  async function leaveEditor(): Promise<boolean> {
    if (!formRef.value?.open) return true;
    return (await formRef.value.requestClose()) === true;
  }

  async function handleSearch() {
    if (!(await leaveEditor())) return;
    query.pageNum = 1;
    await queryPage();
  }

  async function handleReset() {
    extensionFilter.value = undefined;
    if (!(await leaveEditor())) return;
    const currentPageSize = query.pageSize;
    query.code = undefined;
    query.name = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.pageNum = 1;
    query.pageSize = currentPageSize;
    await queryPage();
  }

  async function handlePageChange(page: number, pageSize: number) {
    if (!(await leaveEditor())) return;
    query.pageNum = page;
    query.pageSize = pageSize;
    await queryPage();
  }

  async function handleCreate() {
    if (!canCreate.value || locked.value) return;
    if (!(await leaveEditor())) return;
    await formRef.value?.showCreate();
  }

  function handleOpenDetail() {
    const target = list.single;
    if (locked.value || !canQuery.value || !target) return;
    const open = () => list.open(target);
    return companyTools.value ? companyTools.value.detail(target.id, open) : open();
  }

  function handleDelete() {
    const signature = columnSignature.value;
    const action = actions.capture(() => canDelete.value && columnSignature.value === signature);
    if (!action) return;
    const { session, items: targets } = action;
    const labels = actionTargets.value
      .slice(0, 5)
      .map((row) => (canView('name') && row.name) || (canView('code') && row.code) || '所选记录')
      .join('、');
    action.confirm({
      title: `确认删除选中的 ${targets.length} 条套装部位档案？`,
      content: `${labels}${targets.length > 5 ? ' 等' : ''}，删除后将释放编码占用。`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        operating.value = true;
        try {
          await productSuitPartApi.remove({ items: targets });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已删除 ${targets.length} 条套装部位档案`);
          await queryPage();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) operating.value = false;
        }
      },
    });
  }

  async function handleExportExcel() {
    if (!canExport.value || exporting.value) return;
    const session = captureSession();
    exporting.value = true;
    try {
      await productSuitPartApi.exportExcel(buildQueryParams());
      if (!mounted || !isCurrentSession(session)) return;
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) exporting.value = false;
    }
  }

  onMounted(() => {
    if (canQuery.value) {
      void queryPage();
    }
  });

  onBeforeUnmount(() => {
    mounted = false;
    querySeq += 1;
  });

  defineExpose({
    queryPage,
    handleSearch,
    handleReset,
    handleDelete,
    handleExportExcel,
    query,
    columns,
    rows,
  });
</script>

<style scoped lang="less">
  .product-suit-part-page {
    min-width: 0;
  }
</style>
