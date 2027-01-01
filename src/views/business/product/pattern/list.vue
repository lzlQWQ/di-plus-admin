<template>
  <section v-if="can('query')" class="pattern-list">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('name')" class="query-form-item" label="名称"
          ><a-input v-model:value.trim="query.keyword" :maxlength="80" allow-clear
        /></a-form-item>
        <a-form-item v-if="!bank && view('patternCode')" class="query-form-item" label="版号"
          ><a-input v-model:value.trim="query.patternCode" :maxlength="48" allow-clear
        /></a-form-item>
        <a-form-item v-if="!bank && view('itemId')" class="query-form-item" label="款号">
          <ItemPicker
            kind="productionOrder"
            show-code
            :show-name="false"
            :disabled="busy"
            :label="itemCode"
            :value="query.itemId"
            style="width: 190px"
            @pick="pick"
          />
        </a-form-item>
        <a-form-item v-if="view('approved')" class="query-form-item" label="状态"
          ><BooleanSelect v-model:value="query.approved" true-label="已审核" false-label="草稿" placeholder="全部状态" @change="search"
        /></a-form-item>
        <a-form-item class="query-form-item"
          ><a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="defaults({})"><ReloadOutlined />重置</a-button>
            <QuickFilter
              :key="epoch"
              :module="resource"
              :base="base"
              :value="query.extensionFilter"
              @apply="filter"
              @apply-defaults="defaults"
            /> </a-space
        ></a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked" @click="form?.showModal()"><PlusOutlined />新增</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-for="key in available" :key="key" :disabled="blocked || !enabled(key)" @click="start(key)">{{ commands[key] }}</a-button>
          <a-button v-if="!bank && ratioRights.read" data-design-button="尺码比" :disabled="blocked || !list.single" @click="openRatios">
            尺码比
          </a-button>
          <CopyIe v-if="!bank" :key="'copy-ie-' + epoch" :row="list.single" :disabled="blocked" @active="copyingIe = $event" @reload="reloadSaved" />
          <a-button v-if="bank && reverseAllowed" :disabled="blocked || !list.single" @click="reverse">引用版单</a-button>
          <a-button v-if="can('export')" v-privilege="prefix + 'export'" :disabled="blocked || !applied" :loading="exporting" @click="download"
            >导出</a-button
          >
          <CompanyTools
            :key="epoch"
            ref="company"
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="!!form?.dirty"
            @changed="reload()"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch"
            :model-value="columns"
            :table-id="bank ? tables.PRODUCT_CRAFT_BANK : tables.PRODUCT_PATTERN"
            :refresh="reload"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <RecordTable
        v-bind="list.table"
        row-key="id"
        :columns="personalListColumns"
        :data-source="rows"
        :query="query"
        @query-change="search"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        size="small"
        bordered
      >
        <template #bodyCell="{ record, column }">
          <a v-if="column.dataIndex === 'name'" @click.stop="list.open(record)" @dblclick.stop>{{ record.name }}</a>
          <template v-else-if="keys.includes(column.dataIndex)">{{ display(record, column.dataIndex) }}</template>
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
    <SizeRatios
      v-if="!bank && ratioRights.read && ratioTarget"
      :key="'ratios-' + epoch"
      :row="ratioTarget"
      @close="ratioTarget = undefined"
      @reload="reloadSaved"
    />
    <PatternForm ref="form" :key="epoch" :resource="resource" :navigation="list.navigation" @reload-list="reloadSaved" />
    <RecordPanel
      :open="!!command"
      :title="command ? commands[command] : ''"
      :dialog-width="520"
      :busy="running"
      :dirty="false"
      @close="command = undefined"
    >
      <p>当前记录 {{ selected?.name || selected?.number || '已选择' }}</p>
      <a-form v-if="command === 'copy'" layout="vertical">
        <a-form-item label="新名称" required><a-input v-model:value.trim="newName" :maxlength="80" /></a-form-item>
        <a-form-item v-if="!bank" label="新版次" required><a-input v-model:value.trim="revision" :maxlength="48" /></a-form-item>
      </a-form>
      <template v-else-if="command === 'applyBank'">
        <a-alert message="仅可向空白工时引用一次已审工艺库。引用后原工艺不能撤审。" show-icon />
        <a-input-search v-model:value.trim="term" placeholder="按工艺名称搜索" @search="findBanks" />
        <a-radio-group v-model:value="bankId"
          ><a-space direction="vertical"
            ><a-radio v-for="entry in matches" :key="entry.id" :value="entry.id">{{ entry.name }} {{ entry.number }}<ReferenceLabel :detail="bankDetails(entry.id)" /></a-radio></a-space
          ></a-radio-group
        >
        <ReferenceValues v-if="bankId" source="productCraftBank" label="工艺库" :id="bankId" :enabled="readingBank" />
        <div class="query-table-page">
          <a-pagination simple :current="pickPage" :total="pickTotal" :page-size="PAGE_SIZE" @change="findPage" />
        </div>
      </template>
      <p v-else>确认{{ command ? commands[command] : '' }}当前记录？审核后资料将锁定。</p>
      <template #footer
        ><a-space
          ><a-button :disabled="running" @click="command = undefined">取消</a-button
          ><a-button type="primary" :loading="running" @click="execute">确定</a-button></a-space
        ></template
      >
    </RecordPanel>
    <RecordPanel :open="linkedOpen" title="引用版单" :dirty="false" @close="linkedOpen = false">
      <a-list :data-source="matches"
        ><template #renderItem="{ item }"
          ><a-list-item>{{ item.number }} {{ item.name }} {{ item.patternCode }} {{ item.revision }}
            <ReferenceLabel :detail="linkedDetails(item.id)" /></a-list-item></template
        ></a-list
      >
      <div class="query-table-page">
        <a-pagination simple :current="pickPage" :total="pickTotal" :page-size="PAGE_SIZE" @change="findPage" />
      </div>
    </RecordPanel>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, ref, reactive, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import { patternApi } from '/@/api/business/product/pattern/pattern-api';
  import type { PatternVO, PatternQuery, Command, CommandInput } from '/@/api/business/product/pattern/pattern-model';
  import { access, display, labels, audit, commands, uncertain } from '/@/constants/business/product/pattern/pattern-const';
  import SizeRatios from './size-ratios.vue';
  import { ratioAccess } from './size-ratio-model';
  import CopyIe from './copy-ie.vue';
  import PatternForm from '/@/views/business/product/pattern/form.vue';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'ProductPatternList' });
  const props = defineProps<{ bank?: boolean }>();
  const resource = props.bank ? 'productCraftBank' : 'productPattern';
  const user = useUserStore(),
    api = patternApi(resource),
    tables = TABLE_ID_CONST.BUSINESS;
  const { can, view, prefix } = access(resource, user);
  const query = reactive<PatternQuery>({ pageNum: 1, pageSize: PAGE_SIZE }),
    applied = ref<PatternQuery>(),
    itemCode = ref('');
  const columns = ref<TableColumn[]>([]),
    rows = ref<PatternVO[]>([]),
    total = ref(0),
    epoch = ref(0);
  const loading = ref(false),
    exporting = ref(false),
    running = ref(false);
  const form = shallowRef<InstanceType<typeof PatternForm>>(),
    company = shallowRef<InstanceType<typeof CompanyTools>>();
  const command = ref<Command>(),
    selected = ref<PatternVO>(),
    revision = ref(''),
    newName = ref(''),
    term = ref(''),
    bankId = ref<Id>();
  const matches = ref<PatternVO[]>([]),
    pickPage = ref(1),
    pickTotal = ref(0),
    linkedOpen = ref(false);
  const ratioRights = computed(() => ratioAccess(user));
  const ratioTarget = shallowRef<PatternVO>();
  function openRatios() {
    if (!props.bank && ratioRights.value.read && !blocked.value && list.single) ratioTarget.value = { ...list.single };
  }
  const copyingIe = ref(false);
  const busy = computed(() => loading.value || exporting.value || running.value || !!form.value?.busy
    || !!command.value || linkedOpen.value || copyingIe.value || !!ratioTarget.value);
  const blocked = computed(() => busy.value || !!form.value?.isOpen);
  const keys = computed(() => ['name', 'category', 'itemId', 'patternCode', 'revision', 'shape', ...audit, 'remark'].filter(view));
  const reverseAllowed = computed(() => user.hasPermission('product:pattern:query') && user.canViewField('productPattern', 'bankId') && view('name'));
  const available = computed(() =>
    (Object.keys(commands) as Command[]).filter(
      (k) =>
        can(k) &&
        (!props.bank || ['approve', 'unapprove', 'copy'].includes(k)) &&
        (k !== 'copy' || can('add')) &&
        (k !== 'applyBank' || (can('update') && view('bankId')))
    )
  );
  const list = useRecordList<PatternVO>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.showModal(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  const base = computed(() => {
    const values: Record<string, string> = {};
    if (query.keyword) values.keyword = query.keyword;
    if (query.patternCode) values.patternCode = query.patternCode;
    if (query.approved != null) values.approved = String(query.approved);
    return values;
  });
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => keys.value.some((key) => key === c.dataIndex));
  }
  let seq = 0,
    lookup = 0;
  function reloadSaved(id?: Id) {
    return list.refreshAfterSave(() => reload(true), id);
  }

  async function reload(retain = false) {
    if (!can('query')) return;
    const key = ++seq,
      session = captureSession(),
      params = { ...query };
    loading.value = true;
    if (!retain) {
      list.clear();
      list.locate(undefined);
    }
    applied.value = undefined;
    try {
      const { data } = await api.page(params);
      if (key !== seq || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
      applied.value = params;
    } catch (error) {
      if (key === seq) {
        rows.value = [];
        total.value = 0;
        errorReporter.captureError(error);
      }
    } finally {
      if (key === seq) loading.value = false;
    }
  }
  async function page(pageNum: number, pageSize: number) {
    if (!((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const search = () => page(1, query.pageSize);
  function filter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function defaults(value: Record<string, string>, extra?: string) {
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.keyword = view('name') ? value.keyword : undefined;
    query.patternCode = view('patternCode') ? value.patternCode : undefined;
    query.approved = view('approved') && ['true', 'false'].includes(value.approved) ? value.approved === 'true' : undefined;
    query.itemId = undefined;
    itemCode.value = '';
    filter(extra);
  }
  function pick(id: Id, code: string) {
    itemCode.value = code;
    query.itemId = id;
    void search();
  }
  function enabled(key: Command) {
    const row = list.single;
    if (!row) return false;
    if (key === 'copy') return true;
    if (key === 'unapprove') return row.approved === true;
    if (row.approved !== false) return false;
    if (key === 'approve') return true;
    return key === 'unapproveIe' ? row.ieApproved === true : row.ieApproved === false;
  }
  function start(key: Command) {
    if (blocked.value || !enabled(key)) return;
    selected.value = list.single;
    command.value = key;
    revision.value = '';
    newName.value = selected.value?.name ?? '';
    term.value = '';
    if (key === 'applyBank') void findBanks();
  }
  function reverse() {
    if (!list.single || !reverseAllowed.value) return;
    selected.value = list.single;
    linkedOpen.value = true;
    void findPage(1);
  }
  const findBanks = () => findPage(1);
  async function findPage(index: number) {
    const token = ++lookup,
      session = captureSession();
    bankId.value = undefined;
    matches.value = [];
    pickPage.value = index;
    pickTotal.value = 0;
    const params = linkedOpen.value ? { bankId: selected.value?.id } : { approved: true, keyword: term.value };
    try {
      const { data } = await patternApi(linkedOpen.value ? 'productPattern' : 'productCraftBank').page({
        pageNum: index,
        pageSize: PAGE_SIZE,
        ...params,
      });
      if (token === lookup && isCurrentSession(session)) {
        matches.value = data.list;
        pickTotal.value = Number(data.total);
      }
    } catch (error) {
      errorReporter.captureError(error);
    }
  }
  async function execute() {
    const action = command.value,
      row = selected.value;
    if (!row || !action || running.value || !can(action) || (action === 'copy' && !can('add'))) return;
    const input: CommandInput = { id: row.id, version: row.version };
    if (action === 'copy') {
      if (!newName.value || (!props.bank && !revision.value)) {
        message.warning('请填写新名称与版次');
        return;
      }
      input.name = newName.value;
      if (!props.bank) input.revision = revision.value;
    }
    if (action === 'applyBank') {
      const source = matches.value.find((i) => i.id === bankId.value);
      if (!source) {
        message.warning('请选择工艺库');
        return;
      }
      input.bankId = source.id;
      input.bankVersion = source.version;
    }
    running.value = true;
    const session = captureSession();
    try {
      const result = await api.command(action, input);
      if (!isCurrentSession(session) || command.value !== action || selected.value?.id !== row.id) return;
      message.success('操作成功');
      command.value = undefined;
      if (action === 'copy') {
        const id = result?.data !== row.id ? result?.data : undefined;
        await Promise.all([reloadSaved(id), form.value?.showModal(id, true)]);
      } else await reload();
    } catch (error) {
      errorReporter.captureError(error);
      if (uncertain(error)) {
        command.value = undefined;
        message.warning('结果未明，请核对原单后再操作');
        await reload();
      }
    } finally {
      running.value = false;
    }
  }
  async function download() {
    if (!applied.value || blocked.value) return;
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
    () => [user.permissionVersion, user.fieldPermissionMap, keys.value.join(',')],
    () => {
      ratioTarget.value = undefined;
      ++epoch.value;
      ++seq;
      ++lookup;
      command.value = undefined;
      linkedOpen.value = false;
      rows.value = [];
      matches.value = [];
      selected.value = undefined;
      columns.value = keys.value.map((dataIndex) => ({
        title: labels[dataIndex],
        key: dataIndex,
        dataIndex,
        width: 165,
        ellipsis: true,
        headerQuery: true,
      }));
      defaults({});
    },
    { immediate: true }
  );
  watch(() => ratioRights.value.read, (allowed) => {
    if (!allowed) ratioTarget.value = undefined;
  });
  onBeforeUnmount(() => {
    ++seq;
    ++lookup;
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...styleFields.value, ...bankFields.value],
  );
  const { columns: styleFields } = useReferenceFields<PatternVO>({
    source: 'productItem', label: '款号', slot: 'item', rows: () => rows.value, id: (row) => row.itemId,
    enabled: () => !props.bank && can('query') && view('itemId') && referenceVisible('itemId') && !loading.value,
  });
  const { columns: bankFields } = useReferenceFields<PatternVO>({
    source: 'productCraftBank', label: '工艺库', slot: 'bank', rows: () => rows.value, id: (row) => row.bankId,
    enabled: () => !props.bank && can('query') && view('bankId') && referenceVisible('bankId') && !loading.value,
  });
  const matchOptions = () => matches.value.map(({ id }) => ({ value: id }));
  const readingBank = computed(() => !props.bank && can('query') && view('bankId') && command.value === 'applyBank');
  const bankDetails = useReferenceOptions({
    source: 'productCraftBank', label: '工艺库', rows: matchOptions, enabled: () => readingBank.value,
  });
  const linkedDetails = useReferenceOptions({
    source: 'productPattern', label: '版单', rows: matchOptions, enabled: () => linkedOpen.value && reverseAllowed.value && can('query'),
  });
</script>
<style scoped>
  .pattern-list {
    min-width: 0;
    container-type: inline-size;
  }
</style>
