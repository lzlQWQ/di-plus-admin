<template>
  <section v-if="can('query')" class="pricing-list">
    <a-form class="query-form" :model="query" :disabled="blocked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('materialId')" class="query-form-item" label="物料类别">
          <BooleanSelect :value="query.accessoryFlag" true-label="辅料" false-label="面料" placeholder="全部" @change="category" />
        </a-form-item>
        <a-form-item v-if="view('materialId') && query.accessoryFlag != null && material(query.accessoryFlag)" class="query-form-item" label="物料">
          <div class="material-choice">
            <ItemPicker
              :key="String(query.accessoryFlag)"
              :kind="query.accessoryFlag ? 'accessoryPurchase' : 'fabricPurchase'"
              :value="query.materialId"
              :label="materialLabel"
              :disabled="blocked"
              show-code
              show-name
              @pick="pick"
            />
            <a-button v-if="query.materialId" type="text" aria-label="清空物料" @click="pick()"><CloseOutlined /></a-button>
          </div>
        </a-form-item>
        <a-form-item v-if="view('supplierId')" class="query-form-item" label="供应商">
          <div style="width: 190px">
            <PartnerSelect kind="supplier" :value="query.supplierId" placeholder="全部供应商" :disabled="blocked" @pick="pickSupplier" />
          </div>
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.status" :options="states" width="128px" placeholder="全部状态" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item"
          ><a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset()"><ReloadOutlined />重置</a-button>
            <QuickFilter
              :key="epoch"
              :module="resource"
              :base="base"
              :value="query.extensionFilter"
              @apply="filter"
              @apply-defaults="reset"
            /> </a-space
        ></a-form-item>
      </a-row>
    </a-form>
    <a-card :bordered="false" size="small">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked" @click="!blocked && can('add') && form?.open()"
            ><PlusOutlined />新建</a-button
          >
          <a-button :disabled="busy || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-for="op in actions" :key="op" :danger="op === 'disable'" :disabled="!allowed(op)" @click="transition(op)">{{
            pricingActions[op]
          }}</a-button>
          <a-button v-if="canTrial" :disabled="blocked || !trialAllowed(list.single)" @click="trial">匹配试算</a-button>
          <a-button
            v-if="can('export')"
            v-privilege="'material:pricing:export'"
            :loading="exporting"
            :disabled="blocked || !applied"
            @click="download"
            >导出</a-button
          >
          <CompanyTools
            ref="company"
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="form?.dirty"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_PRICING"
            :refresh="refresh"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="规则加载失败，请刷新重试" />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        size="small"
        bordered
        :columns="company?.arranged ?? columns"
        :data-source="rows"
        :pagination="false"
        :query="query"
        :loading="loading"
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a-tag v-if="column.dataIndex === 'status' && text" :color="text === 'DRAFT' ? 'gold' : text === 'APPROVED' ? 'green' : undefined">{{
            statusName(record)
          }}</a-tag>
          <a v-else-if="column.dataIndex === 'materialCode' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <span v-else-if="column.dataIndex === 'accessoryFlag'">{{ text == null ? '—' : text ? '辅料' : '面料' }}</span>
          <span v-else-if="decimalKeys.includes(column.dataIndex)">{{ displayDecimal(text) }}</span>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :disabled="busy"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="page"
        />
      </div>
    </a-card>
    <PricingForm ref="form" :key="epoch" :navigation="list.navigation" @saved="saved" />
    <PricingPreview ref="preview" :key="'trial' + epoch" />
  </section>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef, reactive, watch, nextTick, onBeforeUnmount } from 'vue';
  import dayjs from 'dayjs';
  import { SearchOutlined, ReloadOutlined, PlusOutlined, CloseOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import PricingPreview from '/@/components/business/material/pricing/preview.vue';
  import { pricingAccess, resource, ruleMatch } from '/@/components/business/material/pricing/rules';
  import { materialPricingApi as api } from '/@/api/business/material/pricing/pricing-api';
  import type { MaterialPricingVO, PricingQuery } from '/@/api/business/material/pricing/pricing-model';
  import { pricingActions, pricingColumns, pricingStates, decimalKeys } from '/@/constants/business/material/pricing/pricing-const';
  import PricingForm from './form.vue';

  defineOptions({ name: 'MaterialPricingList' });
  const user = useUserStore();
  const { can, view, material, match, history } = pricingAccess(user);
  const states = Object.entries(pricingStates).map(([value, desc]) => ({ value, desc }));
  const statusName = (r: MaterialPricingVO) => r.status && pricingStates[r.status];
  const rows = ref<MaterialPricingVO[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0);
  const company = shallowRef<InstanceType<typeof CompanyTools>>(),
    form = shallowRef<InstanceType<typeof PricingForm>>(),
    preview = shallowRef<InstanceType<typeof PricingPreview>>();
  const query = reactive<PricingQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const materialLabel = ref('');
  const base = computed<Record<string, string>>(() => (view('status') && query.status ? { status: query.status } : ({} as Record<string, string>)));
  const applied = shallowRef<PricingQuery>();
  const loading = ref(false),
    failed = ref(false),
    exporting = ref(false),
    running = ref(false),
    epoch = ref(0);
  const busy = computed(() => loading.value || running.value || exporting.value || !!form.value?.busy);
  const blocked = computed(() => busy.value || !!form.value?.isOpen);
  const list = useRecordList<MaterialPricingVO>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.open(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  type Action = keyof typeof pricingActions;
  const actions = computed(() => (view('status') ? (['approve', 'disable'] as Action[]).filter(can) : []));
  const eligible = (row: MaterialPricingVO, op: Action) => actions.value.includes(op) && row.status === (op === 'approve' ? 'DRAFT' : 'APPROVED');
  const allowed = (op: Action) => !blocked.value && !!list.targets.length && list.targets.every((r) => eligible(r, op));
  const label = (row: MaterialPricingVO) =>
    [
      view('materialId') && row.materialCode,
      view('materialId') && row.materialName,
      view('supplierId') && row.supplierName,
      view('currencyId') && row.currencyName,
    ]
      .filter(Boolean)
      .join(' · ') || '物料规则';
  async function transition(op: Action) {
    if (!allowed(op)) return;
    const revision = epoch.value;
    await runRecordBatch({
      action: pricingActions[op],
      rows: list.targets,
      busy: running,
      label,
      refresh: reload,
      execute: async (row) => {
        if (revision !== epoch.value || !eligible(row, op)) throw new Error('权限或规则状态已变化');
        await api[op]({ id: row.id, version: row.version });
      },
    });
  }
  const canTrial = computed(() => [false, true].some((flag) => match(false, flag) || match(true, flag) || history(flag)));
  function trialAllowed(row?: MaterialPricingVO) {
    if (!row?.materialId || row.accessoryFlag == null || !row.unitName) return false;
    if (row.supplierId) return match(true, row.accessoryFlag) || history(row.accessoryFlag);
    return row.lossRate != null && match(false, row.accessoryFlag);
  }
  function trial() {
    const row = list.single;
    if (blocked.value || !row || !trialAllowed(row)) return;
    preview.value?.open({
      title: label(row),
      price: !!row.supplierId,
      accessory: !!row.accessoryFlag,
      trial: true,
      query: ruleMatch(row, dayjs().format('YYYY-MM-DD')),
      allowed: () => !blocked.value && trialAllowed(row) && rows.value.includes(row),
    });
  }
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => view(c.dataIndex));
  }
  let request = 0;
  async function reload() {
    if (!can('query')) return;
    const token = ++request,
      session = captureSession();
    const params: PricingQuery = {
      ...query,
      materialId: view('materialId') ? query.materialId : undefined,
      accessoryFlag: view('materialId') ? query.accessoryFlag : undefined,
      supplierId: view('supplierId') ? query.supplierId : undefined,
      status: view('status') ? query.status : undefined,
    };
    loading.value = true;
    failed.value = false;
    applied.value = undefined;
    list.clear();
    list.locate(undefined);
    try {
      const { data } = await api.queryPage(params);
      if (token !== request || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
      applied.value = params;
    } catch (error) {
      if (token !== request || !isCurrentSession(session)) return;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (token === request) loading.value = false;
    }
  }
  const saved = () => nextTick(reload);
  async function page(pageNum: number, pageSize: number) {
    if (exporting.value || running.value || !((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const refresh = () => page(query.pageNum, query.pageSize);
  function search() {
    void page(1, query.pageSize);
  }
  function pick(id?: string, code?: string, name?: string) {
    query.materialId = id;
    materialLabel.value = [code, name].filter(Boolean).join(' · ');
    search();
  }
  function pickSupplier(row?: { id: string }) {
    query.supplierId = row?.id;
    search();
  }
  function category(value?: boolean) {
    query.accessoryFlag = value;
    pick();
  }
  function filter(value?: string) {
    query.extensionFilter = value;
    search();
  }
  function clear() {
    materialLabel.value = '';
    Object.assign(query, {
      pageNum: 1,
      accessoryFlag: undefined,
      materialId: undefined,
      supplierId: undefined,
      status: undefined,
      extensionFilter: undefined,
      headerFilters: undefined,
      headerSort: undefined,
    });
  }
  function reset(values: Record<string, string> = {}, extensionFilter?: string) {
    clear();
    query.status = view('status') && states.some((s) => s.value === values.status) ? (values.status as PricingQuery['status']) : undefined;
    filter(extensionFilter);
  }
  async function download() {
    if (blocked.value || !can('export') || !applied.value) return;
    exporting.value = true;
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1, pageSize: PAGE_SIZE });
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap, can('query')],
    () => {
      ++epoch.value;
      ++request;
      loading.value = false;
      rows.value = [];
      total.value = 0;
      applied.value = undefined;
      clear();
      list.clear();
      columns.value = Object.entries(pricingColumns)
        .filter(([key]) => view(key))
        .map(([dataIndex, title]) => ({
          dataIndex,
          title,
          width: ['materialName', 'supplierName', 'remark', 'createTime', 'updateTime'].includes(dataIndex) ? 210 : 135,
          ellipsis: true,
          headerQuery: [
            'accessoryFlag',
            'status',
            'materialName',
            'materialCode',
            'supplierName',
            'currencyName',
            'createByName',
            'updateByName',
          ].includes(dataIndex)
            ? 'resize'
            : true,
        }));
      void reload();
    },
    { immediate: true }
  );
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) void page(1, PAGE_SIZE);
    }
  );
  onBeforeUnmount(() => {
    ++request;
    ++epoch.value;
  });
</script>
<style scoped>
  .pricing-list {
    min-width: 0;
    container-type: inline-size;
  }
  .material-choice {
    display: flex;
    width: 210px;
  }
</style>
