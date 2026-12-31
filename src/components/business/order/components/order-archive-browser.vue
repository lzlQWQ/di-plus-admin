<template>
  <a-modal
    :open="!editing"
    centered
    :title="'浏览' + title"
    :width="itemMode ? 'min(1320px, calc(100vw - 24px))' : 'min(960px, calc(100vw - 16px))'"
    :mask-closable="false"
    :body-style="{ maxHeight: 'calc(100dvh - 164px)', overflow: 'auto' }"
    ok-text="带入"
    cancel-text="取消"
    :confirm-loading="confirming"
    :ok-button-props="{ disabled: !list.current || working || changed || disabled }"
    @ok="choose(list.current)"
    @cancel="cancel"
  >
    <div :class="{ 'with-tree': treeVisible && wide }">
      <CategoryTreeSelect v-if="treeVisible" ref="categoryTree" v-model:value="categoryId"
        :sidebar="wide ? '款号分类' : undefined" :disabled="working" placeholder="全部款号分类" @change="search()" />
      <div class="results">
        <div class="filters">
          <a-radio-group v-if="itemMode && stages.length" :value="stage" :disabled="working || stages.length === 1" @update:value="selectStage" @change="search()">
            <a-radio-button v-for="value in stages" :key="value" :value="value">{{ stageLabel(value) }}</a-radio-button>
          </a-radio-group>
          <a-select v-if="kind === 'customer' && canCode" v-model:value="customerField" aria-label="查找字段" :disabled="working" class="scope">
            <a-select-option value="name">客户名称</a-select-option>
            <a-select-option value="code">客户编码</a-select-option>
          </a-select>
          <a-input v-model:value="keyword" allow-clear class="keyword" :disabled="working" :maxlength="100" autofocus
            :placeholder="byCode ? '输入编码或名称' : request ? '输入关键词查找' + title : itemMode ? '输入款号或款名' : customerField === 'code' ? '输入客户编码' : '输入客户名称'"
            :aria-label="request ? '查找' + title : itemMode ? '查找款号或款名' : '查找客户'" @keydown.enter.stop="enter" />
          <a-select v-if="canFilterPermission" v-model:value="permission" class="scope" aria-label="下单许可" :disabled="working"
            :options="permissionOptions" @change="search()" />
          <a-checkbox v-if="canFilterCustomer" v-model:checked="restrictCustomer" :disabled="working" @change="search()">仅本单客户</a-checkbox>
          <a-button type="primary" :disabled="working" @click="search()">查询</a-button>
          <a-button :disabled="working" @click="reset">重置</a-button>
          <a-button v-if="rights?.update" :disabled="working || changed || !list.current?.editable" @click="openEditor(false)">修改款号</a-button>
          <a-button v-if="rights?.add" :disabled="working" @click="openEditor(true)">新增款号</a-button>
        </div>
        <a-alert v-if="error" show-icon type="warning" :message="error" />
        <div v-if="limited" class="scope-hint">每次最多返回 100 条候选，可输入更完整的关键词查找。</div>
        <RecordTable
          :table-id="archive?.tableId ?? (itemMode ? TABLE_ID_CONST.EMBEDDED.ORDER_STYLE_BROWSER : TABLE_ID_CONST.EMBEDDED.ORDER_CUSTOMER_BROWSER)"
          :data-source="rows"
          :columns="[...columns, ...references]"
          :loading="loading"
          :custom-row="list.customRow"
          :scroll="{ x: 'max-content', y: 'clamp(150px, calc(100dvh - 425px), 440px)' }"
          :pagination="false"
          row-key="id"
          size="small"
          bordered
          empty-hint="请调整查询条件或重置筛选"
        >
          <template #action>
            <span role="status">{{ hint }}</span>
          </template>
        </RecordTable>
        <div class="query-table-page">
          <a-pagination :current="page" :total="total" :page-size="size" :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal"
            show-size-changer show-less-items show-quick-jumper :disabled="working || changed" @change="switchPage" />
        </div>
      </div>
    </div>
  </a-modal>
  <component :is="editor" v-if="editor" ref="form" :initial-design-flag="initialDesignFlag" />
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { CUSTOMER_STATUS_ENUM } from '/@/constants/business/customer/customer-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useOrderColumns } from '/@/components/business/order/reference-columns';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { customerApi } from '/@/api/business/customer/customer-api';
  import type { CustomerArchiveVO } from '/@/api/business/customer/customer-model';
  import { canCreateItem, canEditItemStage, canReadItem, itemStageAccess, itemStageOptions, stageLabel, type Item, type ItemStage } from '/@/api/business/product/item/item-model';
  import { canReadPairs, productionItemQuery, productionStyle, type ProductionStyle } from '/@/components/business/order/components/production-item';
  import type { Id } from '/@/types/id';

  import { archiveColumns, archiveOptions, confirmArchive, describeArchive, type ArchiveOption, type ArchiveRequest } from '/@/components/business/archive-options';
  import { codeSearch } from '/@/components/business/cooperation/entry-options';
  import { useCooperationFields } from '/@/components/business/cooperation/references';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import { useCategorySidebar } from '/@/components/business/product/category-tree-select/sidebar';
  import { editableStyle, styleAccess, styleColumns, styleDetails, type CategoryLabels, type StyleCells } from './style-browser-details';

  type Candidate = Partial<ArchiveOption> & StyleCells & { id: Id; stage?: string; allowance?: string; extra?: string; editable?: boolean };
  const props = defineProps<{ kind: 'item' | 'customer' | 'archive'; disabled: boolean; customerId?: Id; request?: ArchiveRequest; label?: string }>();
  const emit = defineEmits<{ close: []; item: [style: ProductionStyle]; customer: [row: CustomerArchiveVO]; choose: [option: ArchiveOption] }>();
  const title = computed(() => props.label || (props.kind === 'item' ? '款号' : '客户'));
  const cooperation = props.request?.kind === 'cooperation' ? props.request : undefined;
  const byCode = computed(() => cooperation ? codeSearch(cooperation) :
    !!props.request && 'codeSearch' in props.request && props.request.codeSearch === true);
  const archive = computed(() => props.request && describeArchive(props.request));
  const candidates = shallowRef<ArchiveOption[]>();
  const limited = computed(() => candidates.value && candidates.value.length >= 100 &&
    !(props.request && 'unlimited' in props.request && props.request.unlimited === true) &&
    !(props.request?.kind === 'sample' && ['color', 'size'].includes(props.request.field)));
  const user = useUserStore();
  const itemMode = props.kind === 'item';
  const rights = computed(() => itemMode && canReadItem(user) ? styleAccess(user) : undefined);
  const treeVisible = computed(() => rights.value?.categoryCode || rights.value?.categoryName);
  const wide = itemMode && typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? useCategorySidebar() : ref(false);
  const categoryTree = ref<{ categoryLabels: CategoryLabels }>();
  const categoryId = ref<Id>();
  const view = (resource: string, key: string) => user.canViewField(resource, key);
  const stages = computed(() => itemStageOptions(user));
  const stage = ref<ItemStage | undefined>(stages.value[0]);
  function selectStage(value: ItemStage) {
    if (active() && !working.value && stages.value.includes(value)) stage.value = value;
  }
  const initialDesignFlag = computed(() => stages.value.length ? stage.value === 'design' : undefined);
  type ItemForm = typeof import('/@/views/business/product/item/form.vue').default;
  const editor = shallowRef<ItemForm>();
  const form = ref<InstanceType<ItemForm>>();
  const editing = computed(() => !!editor.value);
  const opening = ref(false);
  const canFilterPermission = computed(() => itemMode && view('productItem', 'orderAllowedFlag'));
  const canFilterCustomer = computed(() => itemMode && !!props.customerId && view('productItem', 'customers') &&
    view('productItemCustomer', 'customerId') && user.hasPermission('customer:archive:query') && view('customer', 'name'));
  const canCode = computed(() => itemMode ? view('productionOrderLine', 'itemCode') : view('customer', 'code'));
  const canName = computed(() => !itemMode || view('productionOrderLine', 'itemName'));
  const showExtra = computed(() => itemMode ? view('productItem', 'designNo') : view('customer', 'shortName'));
  const permissionOptions = [
    { label: '全部许可状态', value: 'any' },
    { label: '允许下单', value: 'yes' },
    { label: '未允许下单', value: 'no' },
  ];
  const permission = ref<'any' | 'yes' | 'no'>('any');
  const restrictCustomer = ref(false);
  const customerField = ref<'name' | 'code'>('name');
  const keyword = ref('');
  const page = ref(1), size = ref(PAGE_SIZE), total = ref(0);
  const loading = ref(false), confirming = ref(false), error = ref('');
  const working = computed(() => loading.value || confirming.value || editing.value || opening.value);
  const rows = shallowRef<Candidate[]>([]);
  const session = captureSession();
  let token = 0;
  const scope = computed(() => JSON.stringify([keyword.value.trim(), stage.value, permission.value, categoryId.value,
    restrictCustomer.value, props.customerId, customerField.value, props.request]));
  const applied = ref('');
  const changed = computed(() => scope.value !== applied.value);
  const list = useRecordList(() => rows.value, {
    disabled: () => working.value || changed.value || props.disabled,
    open: choose,
  });
  const hint = computed(() => changed.value ? '条件已变化，请查询后再带入' :
    list.current ? '已选 ' + (list.current.label || list.current.name || list.current.code) : '双击或按 Enter 带入，也可单击后确认');
  const columns = computed(() => props.request ? archiveColumns(props.request, title.value, view) : [
    ...(canCode.value ? [{ title: itemMode ? '款号' : '客户编码', dataIndex: 'code', width: 165 }] : []),
    ...(canName.value ? [{ title: itemMode ? '款名' : '客户名称', dataIndex: 'name', width: 250 }] : []),
    ...(rights.value ? styleColumns(rights.value) : []),
    ...(itemMode && stages.value.length ? [{ title: '款类', dataIndex: 'stage', width: 100 }] : []),
    ...(showExtra.value ? [{ title: itemMode ? '设计号' : '简称', dataIndex: 'extra', width: 150 }] : []),
    ...(canFilterPermission.value ? [{ title: '下单许可', dataIndex: 'allowance', width: 110 }] : []),
  ].map(column => ({ ...column, headerQuery: 'resize' as const })));
  const references = cooperation ? useCooperationFields<Candidate>({
    kind: cooperation.module, fields: [cooperation.field], option: true, view: 'list',
    rows: () => rows.value, subject: row => row.cooperation,
    visible: () => !props.disabled && !changed.value && !loading.value,
  }) : useOrderColumns<Candidate>({
    source: () => props.request ? archive.value?.source : itemMode ? 'productItem' : 'customer',
    label: title.value, slot: 'candidate',
    rows: () => rows.value, id: row => row.id, enabled: () => !props.disabled && !changed.value && !loading.value && !editing.value, view: 'list',
  });

  const itemReference = () => itemMode ||
    (props.request?.kind === 'sales' && props.request.field === 'skuId') ||
    (props.request?.kind === 'sample' && ['styleId', 'color', 'size'].includes(props.request.field));
  function authorized() {
    if (!user.permissionsReady || (itemReference() && !canReadItem(user))) return false;
    if (itemMode) return canReadItem(user) && canReadPairs(view) &&
      view('productItem', 'code') && view('productItem', 'name') &&
      (view('productionOrderLine', 'itemCode') || view('productionOrderLine', 'itemName'));
    if (props.kind === 'customer') return user.hasPermission('customer:archive:query') && view('customer', 'name') && view('customer', 'status');
    return !!props.request;
  }
  const access = () => JSON.stringify([user.loginStamp, user.permissionVersion, user.permissionsReady, authorized(),
    props.kind, props.request, props.customerId, itemReference() && itemStageAccess(user), itemMode && itemStageOptions(user), itemMode && styleAccess(user),
    itemMode && view('productItem', 'orderAllowedFlag'), canFilterCustomer.value, canCode.value, canName.value, showExtra.value]);
  const opened = access();
  let closed = false;
  const active = () => !closed && !props.disabled && isCurrentSession(session) && authorized() && access() === opened;
  const current = (request: number) => request === token && active();
  function clearRows() {
    list.clear();
    list.locate(undefined);
    candidates.value = undefined;
    rows.value = [];
    total.value = 0;
  }
  function reject(message: string) {
    clearRows();
    error.value = message;
  }
  function itemQuery(next: number, count: number) {
    const query = productionItemQuery(next, count, keyword.value, stage.value && stages.value.includes(stage.value) ? stage.value : undefined,
      canFilterPermission.value && permission.value !== 'any' ? permission.value === 'yes' : undefined,
      canFilterCustomer.value && restrictCustomer.value ? props.customerId : undefined);
    if (treeVisible.value && categoryId.value) query.categoryId = categoryId.value;
    return query;
  }
  function itemCandidate(row: Item, query: ReturnType<typeof itemQuery>): Candidate | undefined {
    if (!canReadItem(user, row) || typeof row.id !== 'string' || !row.id || !row.name || !row.code || row.ownerSetId ||
        (row.disabledFlag != null && row.disabledFlag !== false) || (query.categoryId && row.categoryId !== query.categoryId) ||
        (query.designFlag !== undefined && row.designFlag !== query.designFlag) ||
        (query.orderAllowedFlag !== undefined && row.orderAllowedFlag !== query.orderAllowedFlag)) return;
    return {
      id: row.id, version: row.version, name: canName.value ? row.name : undefined, code: canCode.value ? row.code : undefined,
      stage: stages.value.length && typeof row.designFlag === 'boolean' ? stageLabel(row.designFlag ? 'design' : 'formal') : undefined,
      allowance: canFilterPermission.value && typeof row.orderAllowedFlag === 'boolean' ? row.orderAllowedFlag ? '允许下单' : '未允许下单' : undefined,
      extra: showExtra.value ? row.designNo : undefined,
      editable: !!rights.value && canEditItemStage(user, row) && editableStyle(row, rights.value),
    };
  }
  async function enter(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229 || working.value) return;
    event.preventDefault();
    const term = keyword.value.trim();
    await search();
    // 仅限授权接口返回的唯一精确编码。姓名、条款及模糊匹配均交由用户确认。
    const only = rows.value[0];
    if (byCode.value && term && total.value === 1 && rows.value.length === 1 && !changed.value && !error.value &&
        (only.code ? only.code === term : only.label?.startsWith(term + ' · '))) await choose(only);
  }
  function reset() {
    keyword.value = '';
    categoryId.value = undefined;
    customerField.value = 'name';
    stage.value = stages.value[0];
    permission.value = 'any';
    restrictCustomer.value = false;
    void search();
  }
  function switchPage(next: number, count: number) {
    if (working.value || changed.value || !active()) return;
    if (!candidates.value) return search(next, count);
    list.locate(undefined);
    page.value = next;
    size.value = count;
    rows.value = candidates.value.slice((next - 1) * count, next * count);
  }
  async function search(next = 1, count = size.value) {
    if (working.value || !active()) return;
    clearRows();
    const request = ++token;
    const filter = scope.value;
    error.value = '';
    loading.value = true;
    try {
      if (props.kind === 'archive') {
        if (!props.request) return;
        const result = await archiveOptions(props.request, keyword.value, next, count, view);
        if (!current(request) || scope.value !== filter) return;
        candidates.value = result.local ? result.rows : undefined;
        rows.value = result.local ? result.rows.slice((next - 1) * count, next * count) : result.rows;
        total.value = result.total;
      } else if (itemMode) {
        const query = itemQuery(next, count);
        const { data } = await itemApi.page(query);
        if (!current(request) || scope.value !== filter) return;
        const matches = (data.list || []).flatMap(item => {
          const row = itemCandidate(item, query);
          return row ? [{ row, item }] : [];
        });
        const cells = await styleDetails(matches.map(pair => pair.item), rights.value!, session, () => categoryTree.value?.categoryLabels);
        if (!current(request) || scope.value !== filter) return;
        rows.value = matches.map(({ row }, index) => Object.assign(cells[index], row));
        total.value = Number(data.total);
      } else {
        const term = keyword.value.trim();
        const { data } = await customerApi.queryPage({
          pageNum: next, pageSize: count, status: CUSTOMER_STATUS_ENUM.ENABLED.value,
          ...(term ? { [canCode.value ? customerField.value : 'name']: term } : {}),
        });
        if (!current(request) || scope.value !== filter) return;
        rows.value = (data.list || []).filter(row => typeof row.id === 'string' && row.id && row.name && row.status === CUSTOMER_STATUS_ENUM.ENABLED.value)
          .map(row => ({ id: row.id, version: row.version, name: row.name!, code: canCode.value ? row.code ?? undefined : undefined,
            extra: showExtra.value ? row.shortName ?? undefined : undefined }));
        total.value = Number(data.total);
      }
      page.value = next;
      size.value = count;
      applied.value = filter;
    } catch {
      if (current(request)) error.value = '查询失败，请检查访问权限或重新查询';
    } finally {
      if (current(request)) loading.value = false;
    }
  }
  async function choose(row?: Candidate) {
    if (!row || !rows.value.includes(row) || changed.value || working.value || !active()) return;
    confirming.value = true;
    error.value = '';
    const request = ++token;
    try {
      if (props.kind === 'archive') {
        if (!props.request || !row.label) return;
        const fresh = await confirmArchive(props.request, { ...row, label: row.label }, keyword.value, page.value, size.value, view);
        if (!current(request) || changed.value) return;
        if (!fresh) return reject('候选资料已变化或不在当前可选范围，请重新查询');
        emit('choose', fresh);
      } else if (itemMode) {
        const { data } = await itemApi.detail(row.id);
        if (!current(request) || changed.value) return;
        const fresh = itemCandidate(data, itemQuery(page.value, size.value));
        if (!fresh || fresh.id !== row.id || fresh.version !== row.version || fresh.name !== row.name ||
            fresh.code !== row.code || fresh.stage !== row.stage || fresh.allowance !== row.allowance)
          return reject('款号资料有变动，请重新查询');
        emit('item', productionStyle(data, view));
      } else {
        const { data } = await customerApi.queryDetail(row.id);
        if (!current(request) || changed.value) return;
        if (data.id !== row.id || data.version !== row.version || !data.name || data.name !== row.name ||
            (canCode.value && (data.code ?? undefined) !== row.code) || data.status !== CUSTOMER_STATUS_ENUM.ENABLED.value)
          return reject('客户资料有变动，请重新查询');
        emit('customer', data);
      }
    } catch {
      if (current(request) && !changed.value) reject('无法带入，请重新核对档案与权限');
    } finally {
      if (current(request)) confirming.value = false;
    }
  }
  // 由原款号页面独立处理保存、未保存退出与授权，返回后重新查询，不自动带入。
  async function openEditor(create: boolean) {
    const row = list.current;
    const allowed = () => create
      ? rights.value?.add && canCreateItem(user, initialDesignFlag.value)
      : rights.value?.update && row?.editable && row === list.current && !changed.value;
    if (!active() || working.value || !allowed()) return;
    const request = ++token;
    opening.value = true;
    try {
      const module = await import('/@/views/business/product/item/form.vue');
      if (!current(request) || !allowed()) return;
      editor.value = module.default;
      await nextTick();
      if (!current(request) || !allowed()) return;
      await form.value?.showModal(create ? undefined : { id: row!.id });
    } catch {
      if (current(request)) error.value = '款号页面未能打开，请核对权限后重试';
    } finally {
      if (current(request)) {
        opening.value = false;
        if (!form.value?.open) editor.value = undefined;
      }
    }
  }
  watch(() => form.value?.open, (open, wasOpen) => {
    if (!wasOpen || open || !active()) return;
    editor.value = undefined;
    opening.value = false;
    void search(page.value);
  });
  function cancel() {
    if (closed) return;
    closed = true;
    token++;
    clearRows();
    emit('close');
  }
  onMounted(() => void search());
  onBeforeUnmount(() => { closed = true; token++; });
  watch([() => props.disabled, access], cancel, { flush: 'sync' });
</script>

<style scoped>
  .with-tree { display: grid; grid-template-columns: clamp(184px, 17vw, 246px) minmax(0, 1fr); align-items: stretch; gap: 14px; }
  .with-tree :deep(.archive-tree) { min-height: 220px; max-height: calc(100dvh - 180px); }
  .results { min-width: 0; }
  .ant-select + .results { margin-top: 10px; }
  .filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 12px; }
  .keyword { flex: 1 1 190px; min-width: 120px; }
  .scope { width: 140px; }
  .query-table-page { display: flex; justify-content: flex-end; flex-wrap: wrap; margin-top: 12px; }
  .scope-hint { margin-bottom: 8px; color: var(--ant-color-text-secondary, #626a76); }
  @media (max-width: 560px) {
    .filters { gap: 6px; }
    .keyword { flex-basis: 100%; }
    .query-table-page :deep(.ant-pagination) { display: flex; flex-wrap: wrap; row-gap: 4px; justify-content: end; }
  }
</style>
