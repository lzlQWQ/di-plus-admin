<template>
  <section v-if="can('query')" class="physical-list">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('number')" label="关键字" class="query-form-item"
          ><a-input v-model:value.trim="query.keyword" allow-clear placeholder="理化单号 / 来源单号" :maxlength="80"
        /></a-form-item>
        <a-form-item v-if="view('sourceType')" label="来源" class="query-form-item"
          ><EnumSelect v-model:value="query.sourceType" :options="options(sources)" placeholder="全部来源" width="165px" @change="search"
        /></a-form-item>
        <a-form-item v-if="view('status')" label="状态" class="query-form-item"
          ><EnumSelect v-model:value="query.status" :options="options(states)" placeholder="全部状态" width="140px" @change="search"
        /></a-form-item>
        <a-form-item class="query-form-item"
          ><a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <QuickFilter :key="epoch" :module="resource" :value="query.extensionFilter" @apply="filter" /> </a-space
        ></a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreatePhysical(user)" type="primary" :disabled="busy || !!form?.isOpen" @click="startCreate"><PlusOutlined />新增送检</a-button>
          <a-button :disabled="busy || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button
            v-for="op in available"
            :key="op"
            :danger="['void', 'reject', 'unapprove', 'cancelCount'].includes(op)"
            :disabled="busy || !!form?.isOpen || !allowedMoves(list.single).includes(op)"
            @click="run(op)"
            >{{ actions[op] }}</a-button
          >
          <a-button
            v-if="can('print')"
            :loading="printing"
            :disabled="busy || !list.targets.length || !!form?.isOpen || !!printIssue"
            title="选择一份可预览，勾选同一生产订单的多份色行报告可合并打印"
            @click="printSelected"
            >{{ list.selected.length > 1 ? `合并打印（${list.selected.length}）` : '打印' }}</a-button
          >
          <a-button v-if="can('export')" v-privilege="'quality:physical:export'" :disabled="busy || !applied" :loading="exporting" @click="download"
            >导出</a-button
          >
          <CompanyTools
            ref="company"
            :key="epoch"
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="!!form?.dirty"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch"
            :table-id="TABLE_ID_CONST.BUSINESS.QUALITY_PHYSICAL"
            :model-value="columns"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="printIssue" :message="printIssue" type="info" show-icon />
      <a-alert v-if="failed" message="理化单加载失败，请重新查询" type="error" show-icon />
      <RecordTable
        v-else
        empty-hint="理化送检可来自采购、送货、入库、检验或生产单据。"
        v-bind="list.table"
        row-key="id"
        :columns="personalListColumns"
        :data-source="rows"
        :query="query"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        size="small"
        bordered
        @query-change="search"
      >
        <template #bodyCell="{ record, column }">
          <a v-if="column.dataIndex === 'number'" class="physical-reference" @click.stop="list.open(record)" @dblclick.stop>{{ record.number }}</a>
          <a-tag
            v-else-if="column.dataIndex === 'status' && record.status"
            :color="record.status === 'APPROVED' ? 'green' : record.status === 'WAIT' ? 'gold' : 'blue'"
            >{{ states[record.status as State] }}</a-tag
          >
          <template v-else-if="column.dataIndex === 'sourceType'">{{ sources[record.sourceType as Source] }}</template>
          <span v-else-if="column.dataIndex === 'sourceId'" class="physical-reference">{{ record.sourceNumber }}</span>
          <template v-else-if="column.dataIndex === 'passed'">{{ record.passed == null ? '—' : record.passed ? '合格' : '不合格' }}</template>
          <template v-else-if="column.dataIndex === 'createBy'">{{ record.createByName ?? '—' }}</template>
          <template v-else-if="column.dataIndex === 'updateBy'">{{ record.updateByName ?? '—' }}</template>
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
    <PhysicalForm ref="form" :key="'form' + epoch" :navigation="list.navigation" @reload-list="list.refreshAfterSave(() => fetchRows(true), $event)" />
    <a-modal :open="!!pending" :title="pending ? actions[pending.op] : ''" :closable="!saving" :mask-closable="false" @cancel="cancel">
      <p>确认对 {{ pending?.row.number ?? '所选理化单' }} 执行“{{ pending ? actions[pending.op] : '' }}”？</p>
      <p v-if="pending?.op === 'generate'">若公司已开启默认项目，系统会按来源带入项目名称和物测界限。实测值需在待检测报告中填写。</p>
      <a-form v-if="pending?.op === 'count'" layout="vertical" :disabled="saving">
        <a-form-item label="入库卷码" required
          ><a-input v-model:value.trim="barcode" placeholder="扫描收货继承的原卷码" :maxlength="200"
        /></a-form-item>
        <a-form-item label="预缩后实盘数量" required><DecimalNumber v-model:value="actual" :precision="4" :min="0" /></a-form-item>
        <a-alert show-icon type="info" message="只生成盘点草稿。在库存盘点中审核和过账后才会改变库存。" />
      </a-form>
      <template #footer
        ><a-space class="left"
          ><a-button :disabled="saving" @click="cancel">取消</a-button
          ><a-button type="primary" :loading="saving" @click="confirm">确定</a-button></a-space
        ></template
      >
    </a-modal>
  </section>
  <a-result v-else status="403" title="请核对理化单查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, onBeforeUnmount, onDeactivated, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { PlusOutlined, SearchOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { printPaper } from '/@/components/business/supply/inspection/print-inspection';
  import { physicalApi as api } from '/@/api/business/quality/physical/physical-api';
  import {
    actions,
    allowedMoves,
    canCreatePhysical,
    orderColorPaper,
    orderColorPrintIssue,
    resource,
    sameColorReports,
    sources,
    states,
    type Physical,
    type Operation,
    type Query,
    type Source,
    type State,
  } from '/@/api/business/quality/physical/physical-model';
  import PhysicalForm from './form.vue';
  defineOptions({ name: 'QualityPhysicalList' });
  const user = useUserStore();
  const can = (op: string) => user.permissionsReady && user.hasPermission('quality:physical:query') && user.hasPermission('quality:physical:' + op);
  const view = (key: string) => can('query') && user.canViewField(resource, key);
  const options = (data: Record<string, string>) => Object.entries(data).map(([value, desc]) => ({ value, desc }));
  const labels: Record<string, string> = {
    number: '理化单号',
    sourceType: '来源类型',
    sourceId: '来源单号 / 款色码',
    status: '状态',
    passed: '判定',
    remark: '送检说明',
    createBy: '创建人',
    createTime: '创建时间',
    updateBy: '更新人',
    updateTime: '更新时间',
  };
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = ref<Physical[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0),
    epoch = ref(0);
  const form = shallowRef<InstanceType<typeof PhysicalForm>>(),
    company = shallowRef<InstanceType<typeof CompanyTools>>();
  const loading = ref(false),
    failed = ref(false),
    exporting = ref(false),
    printing = ref(false),
    saving = ref(false),
    applied = shallowRef<Query>();
  const pending = shallowRef<{ op: Operation; row: Physical }>(),
    barcode = ref(''),
    actual = ref<string | null>();
  const busy = computed(() => loading.value || exporting.value || printing.value || saving.value || !!pending.value || !!form.value?.busy);
  function startCreate() {
    if (busy.value || form.value?.isOpen || !canCreatePhysical(user)) return;
    void form.value?.showModal();
  }
  const list = useRecordList<Physical>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const open = () => form.value?.showModal(row.id);
      return company.value ? company.value.detail(row.id, open) : open();
    },
  });
  const printIssue = computed(() => (can('print') ? orderColorPrintIssue(list.selected, view) : ''));
  let printSequence = 0;
  function cancelPrint() {
    ++printSequence;
    printing.value = false;
  }
  async function printSelected() {
    if (busy.value || form.value?.isOpen || !can('print') || printIssue.value) return;
    if (list.single) return form.value?.showModal(list.single.id, true);
    if (list.selected.length < 2) return;
    const session = captureSession(),
      token = ++printSequence,
      selected = list.selected.map(({ id, version, sourceType, sourceId, sourceNumber, status }) => ({ id, version, sourceType, sourceId, sourceNumber, status }));
    const active = () => token === printSequence && isCurrentSession(session) && can('print') && !form.value?.isOpen;
    printing.value = true;
    try {
      const { data } = await api.orderColorPrints(selected);
      if (!active()) return;
      if (!sameColorReports(selected, list.selected) || !Array.isArray(data) || !sameColorReports(selected, data)) {
        return message.warning('勾选或报告版本已变化，请刷新列表后重新选择。');
      }
      const paper = orderColorPaper(data, view);
      if (!paper) return message.warning('报告内容不全，请核对检测明细和字段权限。');
      printPaper(paper);
    } catch (error) {
      if (active()) errorReporter.captureError(error);
    } finally {
      if (token === printSequence) printing.value = false;
    }
  }
  const available = computed(() =>
    (Object.keys(actions) as Operation[]).filter(
      (op) =>
        can(op) &&
        view('status') &&
        (!['count', 'cancelCount'].includes(op) ||
          (view('countId') &&
            user.hasPermission('stock:count:query') &&
            user.hasPermission('stock:count:' + (op === 'count' ? 'add' : 'void')) &&
            (op !== 'count' || user.hasPermission('stock:count:scan'))))
    )
  );
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => view(String(c.dataIndex)));
  }
  let serial = 0;
  function reload() {
    return fetchRows(false);
  }
  async function fetchRows(afterSave: boolean) {
    if (!can('query')) return;
    const token = ++serial,
      session = captureSession(),
      params = { ...query };
    applied.value = undefined;
    if (!afterSave) {
      list.clear();
      list.locate(undefined);
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page(params);
      if (token !== serial || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
      applied.value = params;
    } catch (error) {
      if (token !== serial || !isCurrentSession(session)) return;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (token === serial) loading.value = false;
    }
  }
  async function page(pageNum: number, pageSize: number) {
    if (busy.value || !((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const refresh = () => page(query.pageNum, query.pageSize);
  const search = () => page(1, query.pageSize);
  function filter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function clear() {
    Object.assign(query, {
      pageNum: 1,
      status: undefined,
      keyword: undefined,
      sourceType: undefined,
      extensionFilter: undefined,
      headerFilters: undefined,
      headerSort: undefined,
    });
  }
  function reset() {
    clear();
    void search();
  }
  function run(op: Operation) {
    const row = list.single;
    if (!row || busy.value || !available.value.includes(op) || !allowedMoves(row).includes(op)) return;
    barcode.value = '';
    actual.value = null;
    pending.value = { op, row };
  }
  function cancel() {
    if (!saving.value) pending.value = undefined;
  }
  async function confirm() {
    if (!pending.value || saving.value) return;
    const { op, row } = pending.value,
      session = captureSession();
    if (!available.value.includes(op) || !allowedMoves(row).includes(op)) return;
    if (op === 'count' && (!barcode.value || !actual.value)) return message.warning('请扫描条码并填写实盘数量');
    saving.value = true;
    try {
      await api.transition(op, { id: row.id, version: row.version, ...(op === 'count' ? { barcode: barcode.value, actualQty: actual.value! } : {}) });
      if (isCurrentSession(session)) message.success(actions[op] + '成功');
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      saving.value = false;
      pending.value = undefined;
      if (isCurrentSession(session)) await reload();
    }
  }
  async function download() {
    if (!can('export') || !applied.value || busy.value) return;
    exporting.value = true;
    try {
      await api.exportExcel(applied.value);
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap, can('query')],
    () => {
      cancelPrint();
      ++epoch.value;
      ++serial;
      clear();
      rows.value = [];
      total.value = 0;
      loading.value = false;
      pending.value = undefined;
      applied.value = undefined;
      list.clear();
      columns.value = Object.keys(labels)
        .filter(view)
        .map((dataIndex) => ({
          dataIndex,
          key: dataIndex,
          title: labels[dataIndex],
          ellipsis: dataIndex !== 'number' && dataIndex !== 'sourceId',
          width: dataIndex === 'sourceId' ? 280 : dataIndex === 'number' ? 185 : dataIndex.endsWith('Time') ? 180 : 150,
          headerQuery: ['number', 'sourceType', 'status', 'remark', 'createTime'].includes(dataIndex) ? true : 'resize',
        }));
      void reload();
    },
    { immediate: true }
  );
  onDeactivated(cancelPrint);
  onBeforeUnmount(() => {
    cancelPrint();
    ++serial;
  });

  const displayedColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: includesColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => recordColumns.value
  );
  const referenceColumns = useProductionReferences(() => rows.value, [
    {
      source: 'fabricPurchase', label: '面料采购', slot: 'FabricPurchaseSource',
      enabled: () => view('sourceType') && view('sourceId') && includesColumn('sourceId') && rows.value.some(row => row.sourceType === 'FabricPurchase'),
      id: row => row.sourceType === 'FabricPurchase' ? row.sourceDocumentId : undefined,
    },
    {
      source: 'accessoryPurchase', label: '辅料采购', slot: 'AccessoryPurchaseSource',
      enabled: () => view('sourceType') && view('sourceId') && includesColumn('sourceId') && rows.value.some(row => row.sourceType === 'AccessoryPurchase'),
      id: row => row.sourceType === 'AccessoryPurchase' ? row.sourceDocumentId : undefined,
    },
    {
      source: 'productionOrder', label: '生产订单', slot: 'OrderColorSource',
      enabled: () => view('sourceType') && view('sourceId') && includesColumn('sourceId') && rows.value.some(row => row.sourceType === 'OrderColor'),
      id: row => row.sourceType === 'OrderColor' ? row.sourceDocumentId : undefined,
    },
    {
      source: 'mpsOrder', label: '制单', slot: 'MpsLineSource',
      enabled: () => view('sourceType') && view('sourceId') && includesColumn('sourceId') && rows.value.some(row => row.sourceType === 'MpsLine'),
      id: row => row.sourceType === 'MpsLine' ? row.sourceDocumentId : undefined,
    },
    {
      source: 'supplyFabricDelivery', label: '面料送货', slot: 'FabricDeliverySource',
      enabled: () => view('sourceType') && view('sourceId') && rows.value.some(row => row.sourceType === 'FabricDelivery') && includesColumn('sourceId'), id: row => row.sourceType === 'FabricDelivery' ? row.sourceId : undefined,
    },
    {
      source: 'supplyAccessoryDelivery', label: '辅料送货', slot: 'AccessoryDeliverySource',
      enabled: () => view('sourceType') && view('sourceId') && rows.value.some(row => row.sourceType === 'AccessoryDelivery') && includesColumn('sourceId'), id: row => row.sourceType === 'AccessoryDelivery' ? row.sourceId : undefined,
    },
    {
      source: 'supplyFabricQuality', label: '面料检验', slot: 'FabricQualitySource',
      enabled: () => view('sourceType') && view('sourceId') && rows.value.some(row => row.sourceType === 'FabricQuality') && includesColumn('sourceId'), id: row => row.sourceType === 'FabricQuality' ? row.sourceId : undefined,
    },
    {
      source: 'supplyAccessoryQuality', label: '辅料检验', slot: 'AccessoryQualitySource',
      enabled: () => view('sourceType') && view('sourceId') && rows.value.some(row => row.sourceType === 'AccessoryQuality') && includesColumn('sourceId'), id: row => row.sourceType === 'AccessoryQuality' ? row.sourceId : undefined,
    },
    {
      source: 'supplyInbound', label: '采购入库', slot: 'InboundSource',
      enabled: () => view('sourceType') && view('sourceId') && rows.value.some(row => row.sourceType === 'Inbound') && includesColumn('sourceId'), id: row => row.sourceType === 'Inbound' ? row.sourceId : undefined,
    },
  ]);
  const recordColumns = computed(() => [...displayedColumns.value, ...referenceColumns.value]);
</script>
<style scoped>
  .physical-list {
    min-width: 0;
    container-type: inline-size;
  }
  /* 同一订单的不同色行只在来源末尾有区别，保留用户列宽也要能看全。 */
  .physical-reference {
    white-space: normal;
    overflow-wrap: anywhere;
    word-break: normal;
  }
  .left {
    display: flex;
    justify-content: flex-start;
  }
</style>
