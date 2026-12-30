<template>
  <section v-if="can('query')" class="packaging">
    <a-form :model="query" class="query-form" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('name') && view('customerId')" label="方案树" class="query-form-item">
          <a-tree-select
            v-model:value="treeValue"
            :tree-data="tree"
            v-bind="treeScrollProps(tree, 'collapsed')"
            allow-clear
            show-search
            tree-node-filter-prop="title"
            placeholder="通用 / 客户 / 方案"
            style="width: 240px"
            @dropdown-visible-change="treeOpen = $event"
            @change="selectTree"
          >
            <template #title="{ value, title }">
              {{ title }}
              <ReferenceValues v-if="treeOpen" v-bind="treeReference(value)" view="list" inline />
            </template>
          </a-tree-select>
          <ReferenceValues v-if="treeValue" v-bind="treeReference(treeValue)" inline />
        </a-form-item>
        <a-form-item v-if="view('name')" label="方案" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" placeholder="搜索方案名称" allow-clear :maxlength="100" />
        </a-form-item>
        <a-form-item v-if="view('customerId')" label="客户" class="query-form-item">
          <CommonSelect
            v-model:value="query.customerId"
            type="customer"
            :params="{ includeDisabled: true }"
            placeholder="全部客户"
            style="width: 200px"
            @change="customerChanged"
          />
        </a-form-item>
        <a-form-item v-if="view('disabledFlag')" label="状态" class="query-form-item">
          <BooleanSelect v-model:value="query.disabledFlag" true-label="停用" false-label="启用" placeholder="全部" @change="search" />
        </a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="searchable.length" type="link" @click="expanded = !expanded">动态筛选 {{ activeCount || '' }}</a-button>
            <FilterSettings :base="query.keyword ? { keyword: query.keyword } : {}" @apply="applyDefaults" />
          </a-space>
        </a-form-item>
      </a-row>
      <FieldFilters v-show="expanded" inline-pins @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreate" type="primary" :disabled="blocked" @click="editor?.showModal()"><PlusOutlined />新建</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-if="can('history')" :disabled="blocked || !list.single" @click="history">启用历史</a-button>
          <a-button v-if="canCopy" :disabled="blocked || !list.single" @click="copy">复制方案</a-button>
          <template v-if="can('disabled') && edit('disabledFlag')">
            <a-button :disabled="blocked || list.single?.disabledFlag !== true" @click="change('enable')">启用</a-button>
            <a-button :disabled="blocked || list.single?.disabledFlag !== false" @click="change('disable')">停用</a-button>
          </template>
          <a-button
            v-if="can('delete') && view('disabledFlag')"
            danger
            :disabled="blocked || list.single?.disabledFlag !== true"
            @click="change('delete')"
            >删除</a-button
          >
          <CompanyTools
            ref="company"
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="!!editor?.visible || busy || copyOpen"
            inline-values
            @changed="refreshSaved()"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnKey"
            :table-id="TABLE_ID_CONST.BUSINESS.SALES_PACKAGING"
            :model-value="columns"
            :refresh="refresh"
            @columns-state="referenceSettingsChanged"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <a-button v-if="customers.failed.value || suppliers.failed.value" type="link" @click="retryReferences">关联档案字段加载失败，重试</a-button>
      <a-alert v-if="failed" message="加载失败，请刷新重试" type="error" show-icon />
      <RecordTable
        v-else
        ref="table"
        v-bind="list.table"
        row-key="id"
        :query="query"
        :columns="personalListColumns"
        :data-source="rows"
        :loading="loading"
        :pagination="false"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, text }">
          <a-tag v-if="column.dataIndex === 'disabledFlag'" :color="text ? 'default' : 'success'">{{ display('disabledFlag', text) }}</a-tag>
          <template v-else-if="column.dataIndex === 'customerName'">{{ text || '通用' }}</template>
          <template v-else-if="!column.dataIndex.startsWith('ext_')">{{ display(column.dataIndex, text) }}</template>
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="loading || busy"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <PackagingForm ref="editor" :navigation="list.navigation" @reload-list="reloadScheme" />
    <a-modal v-if="historyOpen" open title="方案启用历史" :footer="null" width="min(890px,95vw)" @cancel="historyOpen = false">
      <a-empty v-if="!versions.length" description="此方案尚未启用" />
      <a-collapse v-else>
        <a-collapse-panel
          v-for="row in versions"
          :key="row.version"
          :header="['版本 ' + row.version, row.name, row.updateTime].filter(Boolean).join(' · ')"
        >
          <a-descriptions size="small" :column="{ xs: 1, sm: 2 }">
            <a-descriptions-item v-for="key in historicalFields(row)" :key="key" :label="titles[key]">{{
              display(key, row[key])
            }}</a-descriptions-item>
            <a-descriptions-item v-for="entry in historyFields(row, fields)" :key="entry.field.code" :label="entry.field.name">
              {{ extensionLabel(entry, row.extensions) }}
            </a-descriptions-item>
          </a-descriptions>
          <a-list v-if="row.lines?.length" :data-source="row.lines" size="small">
            <template #renderItem="{ item }">
              <a-list-item
                ><a-space wrap>
                  <strong>{{ item.materialCode }} {{ item.materialName }}</strong>
                  <span v-if="item.usageQty != null">用量 {{ display('usageQty', item.usageQty) }}</span>
                  <span v-if="item.unitPrice != null">单价 {{ display('unitPrice', item.unitPrice) }}</span>
                  <span v-if="item.lineAmount != null">金额 {{ display('lineAmount', item.lineAmount) }}</span>
                  <span>{{ item.lineRemark }}</span>
                  <template v-for="field in historyColumns" :key="field.field.code">
                    <span v-if="item.rowExtensions?.[field.field.code]?.length">
                      {{ field.field.name }} {{ extensionLabel(field, item.rowExtensions) }}
                    </span>
                  </template>
                </a-space></a-list-item
              >
            </template>
          </a-list>
        </a-collapse-panel>
      </a-collapse>
    </a-modal>
    <a-modal v-if="copyOpen" open title="复制包装方案" :closable="!copyBusy" :keyboard="!copyBusy" :mask-closable="false" @cancel="closeCopy">
      <template v-if="copyReceipt">
        <a-alert :type="copyReceipt.warning ? 'warning' : 'success'" show-icon :message="copyReceipt.text" />
        <ReferenceValues v-if="copyReceipt.id" :source="resource" label="已保存方案" :id="copyReceipt.id" :enabled="view('name')" />
      </template>
      <a-form v-else layout="vertical">
        <ReferenceValues v-if="source" :source="resource" label="来源方案" :id="source.id" :enabled="canCopy && view('name')" />
        <a-form-item v-if="canReplace" label="替换已有方案的包装物">
          <a-tree-select
            v-model:value="targetKey"
            :tree-data="targetTree"
            v-bind="treeScrollProps(targetTree, 'collapsed')"
            tree-node-filter-prop="title"
            show-search
            allow-clear
            :disabled="copyBusy"
            placeholder="留空则新建方案，仅可选择已停用的目标"
            @dropdown-visible-change="targetOpen = $event"
          >
            <template #title="{ value, title }">
              {{ title }}
              <ReferenceValues v-if="targetOpen" v-bind="treeReference(value, true)" view="list" inline />
            </template>
          </a-tree-select>
          <ReferenceValues v-if="target" :source="resource" label="目标方案" :id="target.id" :enabled="canReplace && view('name')" />
        </a-form-item>
        <a-alert v-if="target" type="warning" show-icon message="将替换目标全部包装物，保留原方案名称、客户和箱规。" />
        <a-form-item v-if="!target" label="新方案名称" required><a-input v-model:value.trim="name" :maxlength="100" :disabled="copyBusy" /></a-form-item>
        <a-form-item v-if="!target" label="目标客户"
          ><CommonSelect type="customer" v-model:value="customerId" placeholder="留空为通用方案" :disabled="copyBusy"
        /></a-form-item>
      </a-form>
      <template #footer>
        <a-space wrap>
          <a-button :disabled="copyBusy" @click="closeCopy">{{ copyReceipt ? '关闭' : '取消' }}</a-button>
          <template v-if="copyReceipt">
            <a-button v-if="copyReceipt.id && can('query')" type="primary" :loading="copyBusy" @click="openSavedCopy">打开已保存方案</a-button>
          </template>
          <a-popconfirm v-else-if="target" title="确认替换目标方案的全部包装物？" @confirm="saveCopy(true)">
            <a-button danger :disabled="!canReplace" :loading="copyBusy">替换包装物</a-button>
          </a-popconfirm>
          <a-button v-else type="primary" :disabled="!canCopy || !name || !!targetKey" :loading="copyBusy" @click="saveCopy(false)">复制为停用方案</a-button>
        </a-space>
      </template>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { computed, ref, reactive, watch, onBeforeUnmount } from 'vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useRecordList, runRecordBatch, type RecordTableHandle } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { extensionLabel, provideDesign } from '/@/components/business/design/page-design';
  import { groupFields } from '/@/components/business/design/row-columns';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import {
    resource,
    historyFields,
    schemeTree,
    titles,
    display,
    labelKey,
    decimals,
    required,
    writable,
    usePackagingAccess,
  } from '/@/constants/business/sales/packaging/packaging-const';
  import type { Id } from '/@/types/id';
  import type { Packaging, PackagingQuery } from '/@/api/business/sales/packaging/packaging-model';
  import { packagingApi as api } from '/@/api/business/sales/packaging/packaging-api';
  import PackagingForm from '/@/views/business/sales/packaging/form.vue';

  const user = useUserStore();
  const { can, view, edit } = usePackagingAccess();
  const { searchable, activeCount, filters, fields, rowFields } = provideDesign(resource, true);
  const historyColumns = computed(() => groupFields(rowFields.value, 'lines'));
  const expanded = ref(false),
    loading = ref(false),
    busy = ref(false),
    failed = ref(false);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const table = ref<RecordTableHandle>();
  let savedRefresh: Promise<void> | undefined;
  const editor = ref<InstanceType<typeof PackagingForm>>();
  const rows = ref<Packaging[]>([]),
    total = ref(0);
  const query = reactive<PackagingQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const source = ref<Packaging>(),
    customerId = ref<Id>(),
    name = ref('');
  const copyReceipt = ref<{ text: string; warning?: boolean; id?: Id; replacedVersion?: number }>();
  const copyOpen = computed(() => !!source.value || !!copyReceipt.value);
  const copyBusy = ref(false);
  let copySequence = 0;
  const canCreate = computed(() => can('add') && writable.filter(required).every((key) => edit(key, true)));
  const canCopy = computed(() => canCreate.value && can('copy') && edit('customerId', true));
  const canReplace = computed(() => canCopy.value && can('update') && edit('lines') && view('disabledFlag'));
  const blocked = computed(() => copyOpen.value || loading.value || busy.value || !!editor.value?.visible || !!editor.value?.busy);
  const list = useRecordList<Packaging>(() => rows.value, {
    disabled: () => copyOpen.value || loading.value || busy.value || !!editor.value?.busy,
    open: (row) => editor.value?.showModal(row.id),
    isOpen: () => !!editor.value?.visible,
    beforeLeave: async () => {
      if (editor.value?.visible && !(await editor.value.requestClose())) return false;
      await savedRefresh;
      return true;
    },
  });
  const treeRows = ref<Packaging[]>([]);
  const treeOpen = ref(false),
    targetOpen = ref(false);
  const treeValue = ref<string>(),
    targetKey = ref<string>();
  const tree = computed(() => schemeTree(treeRows.value));
  const targets = computed(() => treeRows.value.filter((row) => row.disabledFlag === true && row.id !== source.value?.id));
  const targetTree = computed(() =>
    schemeTree(targets.value).map((group) => ({
      ...group,
      selectable: false,
    }))
  );
  const target = computed(() => targets.value.find((row) => 'scheme:' + row.id === targetKey.value));
  // 节点编码只定位当前树上的真实记录，通用分组、旧值和越权目标没有可读取的档案。
  function indexTree(records: Packaging[]) {
    const entries = new Map<string, { source: string; label: string; id: Id }>();
    for (const row of records) {
      entries.set('scheme:' + row.id, { source: resource, label: '包装方案', id: row.id });
      if (row.customerId) entries.set('customer:' + row.customerId, { source: 'customer', label: '客户', id: row.customerId });
    }
    return entries;
  }
  const treeIndex = computed(() => indexTree(treeRows.value));
  const targetIndex = computed(() => indexTree(targets.value));
  function treeReference(key: string, replace = false) {
    const entry = (replace ? targetIndex : treeIndex).value.get(key);
    return {
      source: entry?.source,
      id: entry?.id,
      label: entry?.label ?? '',
      enabled: !!entry && !loading.value && !failed.value && view('name') && view('customerId') && (!replace || canReplace.value),
    };
  }
  const historyOpen = ref(false),
    versions = ref<Packaging[]>([]);
  const versionKeys = [
    'code',
    'packMethod',
    'capacity',
    'qtyStart',
    'qtyEnd',
    'lowLimit',
    'upLimit',
    'boxType',
    'unit',
    'length',
    'width',
    'height',
    'basePrice',
    'formula',
    'materialTotal',
    'boxPrice',
    'remark',
  ] as const;
  const historicalFields = (row: Packaging) => versionKeys.filter((key) => view(key) && row[key] != null);
  async function history() {
    if (blocked.value || !can('history') || !list.single) return;
    const session = captureSession(),
      id = list.single.id;
    busy.value = true;
    try {
      const result = await api.snapshots(id);
      if (!isCurrentSession(session) || list.single?.id !== id || !can('history')) return;
      versions.value = result.data;
      historyOpen.value = true;
    } finally {
      busy.value = false;
    }
  }
  function selectTree(key?: string) {
    query.customerId = key?.startsWith('customer:') ? key.slice(9) : undefined;
    query.general = key === 'general' || undefined;
    query.schemeId = key?.startsWith('scheme:') ? key.slice(7) : undefined;
    search();
  }
  function customerChanged() {
    treeValue.value = undefined;
    query.general = undefined;
    query.schemeId = undefined;
    search();
  }
  const order = [
    'code',
    'materialTotal',
    'name',
    'customerId',
    'disabledFlag',
    'packMethod',
    'qtyStart',
    'qtyEnd',
    'lowLimit',
    'upLimit',
    'capacity',
    'boxPrice',
    'supplierId',
    'boxType',
    'unit',
    'length',
    'width',
    'height',
    'basePrice',
    'formula',
    'remark',
    'createBy',
    'createTime',
    'updateBy',
    'updateTime',
  ];
  const headers = new Set([
    'code',
    'name',
    'qtyStart',
    'qtyEnd',
    'lowLimit',
    'upLimit',
    'capacity',
    'unit',
    'length',
    'width',
    'height',
    'basePrice',
    'remark',
    'createTime',
    'updateTime',
  ]);
  const baseColumns = computed(() =>
    order.filter(view).map((key) => ({
      title: titles[key],
      dataIndex: labelKey(key),
      width: key.endsWith('Time') ? 180 : ['name', 'customerId', 'supplierId', 'formula', 'remark'].includes(key) ? 192 : 122,
      align: decimals.has(key) ? 'right' : 'left',
      ellipsis: true,
      headerQuery: headers.has(key),
    }))
  );
  const columnKey = computed(() => baseColumns.value.map((col) => col.dataIndex).join(','));
  const columns = ref([...baseColumns.value]);
  const arranged = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => visibleColumns.value,
  );
  function referenceFields(key: 'customerId' | 'supplierId') {
    return useReferenceFields<Packaging>({
      source: key === 'customerId' ? 'customer' : 'partnerSupplier',
      label: titles[key],
      slot: key,
      view: 'list',
      enabled: () => !failed.value && rows.value.length > 0 && view(key) && referenceVisible(labelKey(key)),
      rows: () => rows.value,
      id: (row) => row[key],
    });
  }
  const customers = referenceFields('customerId');
  const suppliers = referenceFields('supplierId');
  const visibleColumns = computed(() => [
    ...arranged.value,
    ...[customers, suppliers].flatMap((fields) => fields.loading.value || fields.failed.value ? [] : fields.columns.value),
  ]);
  function retryReferences() {
    for (const fields of [customers, suppliers]) if (fields.failed.value) void fields.reload();
  }
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (c) => baseColumns.value.some((col) => col.dataIndex === c.dataIndex));
  }
  function copy() {
    if (blocked.value || !canCopy.value || !list.single) return;
    copySequence++;
    source.value = list.single;
    customerId.value = source.value.customerId;
    name.value = '';
    targetKey.value = undefined;
  }
  function clearCopyDraft() {
    targetOpen.value = false;
    source.value = undefined;
    customerId.value = undefined;
    name.value = '';
    targetKey.value = undefined;
  }
  function resetCopy() {
    copySequence++;
    copyBusy.value = false;
    copyReceipt.value = undefined;
    clearCopyDraft();
  }
  function closeCopy() {
    if (!copyBusy.value) resetCopy();
  }
  function reloadScheme(id?: Id) {
    savedRefresh = refreshSaved(id);
    return savedRefresh;
  }
  async function refreshSaved(id?: Id) {
    const restore = table.value?.captureScroll?.();
    const session = captureSession();
    const refreshed = await list.refreshAfterSave(() => refresh(), id);
    if (refreshed && isCurrentSession(session)) await restore?.();
  }
  async function saveCopy(replace: boolean) {
    const from = source.value;
    const to = target.value;
    if (!from || copyBusy.value || copyReceipt.value || !canCopy.value) return;
    if (replace ? !to || !canReplace.value : !!targetKey.value || !!to || !name.value) return;
    const session = captureSession();
    const token = copySequence;
    const current = () => token === copySequence && isCurrentSession(session) && can('query');
    copyBusy.value = true;
    try {
      let id: Id;
      try {
        id = (await api.copy(from, to?.name || name.value, customerId.value, to)).data;
      } catch (error) {
        if (!current()) return;
        const { code } = readSaveFailure(error);
        if (code == null || code === 30004) copyReceipt.value = { text: '请求结果未知，请刷新列表核对后再操作。', warning: true };
        else if (code === 30038 || code === 30005 || code === 403) copyReceipt.value = { text: '权限或方案已变化，请重新打开核对。', warning: true };
        if (copyReceipt.value) clearCopyDraft();
        return;
      }
      if (!current() || source.value !== from) return;
      const valid = typeof id === 'string' && /^[1-9]\d*$/.test(id) && id !== from.id && (!to || to.id === id);
      copyReceipt.value = valid
        ? { text: to ? '目标方案的包装物已替换，请核对后启用。' : '已复制为停用方案，请核对后启用。', id, replacedVersion: to?.version }
        : { text: '方案已保存，未取得正确的方案标识，请在列表中核对。', warning: true };
      clearCopyDraft();
      await refreshSaved(copyReceipt.value.id);
    } finally {
      if (token === copySequence) copyBusy.value = false;
    }
  }
  async function openSavedCopy() {
    const saved = copyReceipt.value;
    if (!saved?.id || copyBusy.value || !can('query') || !editor.value) return;
    const token = copySequence;
    const session = captureSession();
    copyBusy.value = true;
    try {
      const opened = await editor.value.showModal(saved.id, saved.replacedVersion);
      if (token !== copySequence || !isCurrentSession(session) || copyReceipt.value !== saved) return;
      if (opened) resetCopy();
      else copyReceipt.value = { ...saved, text: '方案已保存，未能读取最新详情。请核对权限后重试。', warning: true };
    } finally {
      if (token === copySequence) copyBusy.value = false;
    }
  }
  async function change(action: 'enable' | 'disable' | 'delete') {
    const row = list.single;
    if (blocked.value || !row) return;
    await runRecordBatch({
      action: { enable: '启用', disable: '停用', delete: '删除' }[action],
      rows: [row],
      busy,
      label: (r) => r.name || '所选方案',
      execute: (r) => (action === 'delete' ? api.remove(r) : api.status(r, action === 'disable')),
      refresh,
    });
  }
  function applyDefaults(base: Record<string, string>) {
    treeValue.value = undefined;
    query.schemeId = undefined;
    query.general = undefined;
    Object.assign(query, {
      keyword: view('name') ? base.keyword : undefined,
      customerId: undefined,
      disabledFlag: undefined,
      headerSort: undefined,
      headerFilters: undefined,
    });
    search();
  }
  function reset() {
    filters.value = {};
    query.extensionFilter = undefined;
    expanded.value = false;
    applyDefaults({});
  }
  function page(num: number, size: number) {
    query.pageNum = query.pageSize === size ? num : 1;
    query.pageSize = size;
    list.clear();
    list.locate(undefined);
    void refresh();
  }
  let generation = 0;
  let applied: PackagingQuery;
  function search() {
    query.pageNum = 1;
    list.clear();
    list.locate(undefined);
    applied = { ...query, headerFilters: query.headerFilters?.map((item) => ({ ...item })), headerSort: query.headerSort && { ...query.headerSort } };
    void refresh();
  }
  async function refresh(): Promise<boolean> {
    const token = ++generation,
      session = captureSession();
    if (!can('query')) {
      loading.value = false;
      return false;
    }
    loading.value = true;
    failed.value = false;
    try {
      const [{ data }, nodes] = await Promise.all([
        api.page({ ...applied, pageNum: query.pageNum, pageSize: query.pageSize }),
        view('customerId') && view('name') ? api.tree() : Promise.resolve({ data: [] }),
      ]);
      if (token !== generation || !isCurrentSession(session)) return false;
      treeRows.value = nodes.data;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / query.pageSize));
      if (query.pageNum > last) {
        query.pageNum = last;
        return await refresh();
      }
      rows.value = data.list;
      return true;
    } catch {
      if (token === generation) {
        rows.value = [];
        total.value = 0;
        failed.value = true;
      }
      return false;
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => user.permissionsReady, columnKey],
    () => {
      treeRows.value = [];
      treeOpen.value = false;
      versions.value = [];
      historyOpen.value = false;
      columns.value = [...baseColumns.value];
      rows.value = [];
      resetCopy();
      total.value = 0;
      reset();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    generation++;
    copySequence++;
  });
</script>
<style scoped>
  .packaging {
    min-width: 0;
  }
</style>
