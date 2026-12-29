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
          <div style="width: min(190px, 100%)">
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
          <a-button
            v-if="view('parts') && view('price') && view('status')"
            :disabled="blocked || list.single?.price == null"
            @click="partRule = list.single"
            >报价分项</a-button
          >
          <a-button v-if="sources.length" :disabled="blocked" @click="beginImport">批量引价</a-button>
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
          <a-tag
            v-if="column.dataIndex === 'status' && text"
            :color="text === 'DRAFT' ? 'gold' : text === 'APPROVED' || text === 'FINANCED' ? 'green' : undefined"
            >{{ statusName(record) }}</a-tag
          >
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
    <a-modal
      v-model:open="importOpen"
      title="从已审原单引入采购价"
      ok-text="生成草稿"
      :confirm-loading="running"
      :mask-closable="false"
      :closable="!running"
      :cancel-button-props="{ disabled: running }"
      @ok="importPrices"
    >
      <a-form layout="vertical" :disabled="running">
        <a-form-item label="来源类型" required><a-select v-model:value="sourceKind" :options="sources" /></a-form-item>
        <a-form-item label="原单号" required>
          <a-textarea v-model:value="orderNumbers" :rows="4" :maxlength="1300" placeholder="每行一张，最多 20 张单、100 行明细" />
        </a-form-item>
        <a-form-item label="报价供应商" required>
          <PartnerSelect kind="supplier" :value="supplierId" :disabled="running" placeholder="与原单供应商一致" @pick="chooseSupplier" />
        </a-form-item>
        <a-form-item label="生效日" required>
          <a-date-picker v-model:value="validFrom" value-format="YYYY-MM-DD" style="width: 100%" />
        </a-form-item>
        <a-alert type="info" show-icon message="按原单的币种、单位和价格建立零起点草稿。同档同价合并，缺价或价格冲突时整批取消。" />
      </a-form>
    </a-modal>
    <PricingParts
      v-if="partRule"
      :rule="partRule"
      @close="partRule = undefined"
      @saved="
        partRule = undefined;
        reload();
      "
    />
    <PricingForm ref="form" :key="epoch" :navigation="list.navigation" @saved="saved" />
    <PricingPreview ref="preview" :key="'trial' + epoch" />
  </section>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef, reactive, watch, nextTick, onBeforeUnmount } from 'vue';
  import dayjs from 'dayjs';
  import { Modal, message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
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
  import type { MaterialPricingVO, PricingQuery, PricingSource } from '/@/api/business/material/pricing/pricing-model';
  import { pricingSources, pricingActions, pricingColumns, pricingStates, decimalKeys } from '/@/constants/business/material/pricing/pricing-const';
  import PricingForm from './form.vue';
  import PricingParts from './parts.vue';

  defineOptions({ name: 'MaterialPricingList' });
  const user = useUserStore();
  const { can, view, material, match, history, canReview, canImport } = pricingAccess(user);
  const states = Object.entries(pricingStates).map(([value, desc]) => ({ value, desc }));
  const statusName = (r: MaterialPricingVO) => r.status && (r.purchaseDraft ? '采购引价 · ' : '') + pricingStates[r.status];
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
  const partRule = shallowRef<MaterialPricingVO>();
  const importOpen = ref(false);
  const blocked = computed(() => busy.value || !!form.value?.isOpen || importOpen.value || !!partRule.value);
  const sources = computed(() =>
    (Object.keys(pricingSources) as PricingSource[]).filter(canImport).map((value) => ({
      value,
      label: pricingSources[value].label,
    }))
  );
  const sourceKind = ref<PricingSource>();
  const orderNumbers = ref('');
  const supplierId = ref<Id>();
  const validFrom = ref('');
  function chooseSupplier(row?: { id: Id }) {
    supplierId.value = row?.id;
  }
  function beginImport() {
    if (blocked.value || !sources.value.length) return;
    sourceKind.value = sources.value[0].value;
    supplierId.value = undefined;
    orderNumbers.value = '';
    validFrom.value = dayjs().format('YYYY-MM-DD');
    importOpen.value = true;
  }
  async function importPrices() {
    const kind = sourceKind.value;
    if (!importOpen.value || busy.value || !kind || !canImport(kind)) return;
    const orderNos = orderNumbers.value
      .split(/[\n,，]+/)
      .map((no) => no.trim())
      .filter(Boolean);
    if (!supplierId.value || !validFrom.value || !orderNos.length || orderNos.length > 20 || new Set(orderNos).size !== orderNos.length) {
      message.warning('请选择供应商和生效日，填写 1 至 20 个不重复的单号');
      return;
    }
    const session = captureSession();
    running.value = true;
    try {
      const result = await api.importPrices({ kind, orderNos, supplierId: supplierId.value, validFrom: validFrom.value });
      if (!isCurrentSession(session)) return;
      importOpen.value = false;
      message.success(result.data ? `已新增 ${result.data} 条报价草稿` : '同档报价已存在，本次没有重复创建');
      clear();
      await reload();
    } catch (error) {
      if (isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      running.value = false;
    }
  }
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
  const actions = computed(() =>
    view('status')
      ? (Object.keys(pricingActions) as Action[]).filter(
          (op) => can(op) && (op === 'disable' || op === 'approve' || list.targets.some((row) => canReview(row, op)))
        )
      : []
  );
  const eligible = (row: MaterialPricingVO, op: Action) => canReview(row, op);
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
    if (op !== 'disable') {
      const targets = list.targets.map(({ id, version }) => ({ id, version }));
      if (targets.length > 100) return message.warning('每批最多办理 100 条规则');
      const session = captureSession();
      Modal.confirm({
        title: `确认对选中的 ${targets.length} 条规则执行“${pricingActions[op]}”？`,
        content: '全部通过后统一保存。已保存的单据保留原价。',
        async onOk() {
          if (!isCurrentSession(session) || revision !== epoch.value || !allowed(op)) return;
          running.value = true;
          try {
            if (op === 'refreshColor') await api.refreshColor(targets);
            else await api.review(op, targets);
            if (isCurrentSession(session)) {
              message.success(`${pricingActions[op]}成功`);
              await reload();
            }
          } catch (error) {
            if (isCurrentSession(session)) errorReporter.captureError(error);
          } finally {
            running.value = false;
          }
        },
      });
      return;
    }
    await runRecordBatch({
      action: pricingActions[op],
      rows: list.targets,
      busy: running,
      label,
      refresh: reload,
      execute: async (row) => {
        if (revision !== epoch.value || !eligible(row, op)) throw new Error('权限或规则状态已变化');
        await api.disable({ id: row.id, version: row.version });
      },
    });
  }
  const canTrial = computed(() => [false, true].some((flag) => match(false, flag) || match(true, flag) || history(flag)));
  function trialAllowed(row?: MaterialPricingVO) {
    if (!row?.materialId || row.accessoryFlag == null || !row.unitName) return false;
    if (row.supplierId) return match(true, row.accessoryFlag) || history(row.accessoryFlag);
    return (row.lossRate != null || row.fixedLoss != null) && match(false, row.accessoryFlag);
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
      importOpen.value = false;
      partRule.value = undefined;
      clear();
      list.clear();
      columns.value = Object.entries(pricingColumns)
        .filter(([key]) => view(key))
        .map(([dataIndex, title]) => ({
          dataIndex,
          title,
          width: ['materialName', 'supplierName', 'status', 'remark', 'createTime', 'updateTime'].includes(dataIndex) ? 210 : 135,
          ellipsis: true,
          headerQuery: [
            'accessoryFlag',
            'status',
            'materialName',
            'materialCode',
            'supplierName',
            'categoryName',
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
    width: min(210px, 100%);
  }
  .material-choice > :first-child {
    flex: 1;
    min-width: 0;
  }
</style>
