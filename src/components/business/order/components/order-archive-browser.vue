<template>
  <a-modal
    open
    centered
    :title="itemMode ? '浏览款号' : '浏览客户'"
    :width="960"
    :mask-closable="false"
    :body-style="{ maxHeight: 'calc(100dvh - 164px)', overflow: 'auto' }"
    ok-text="带入"
    cancel-text="取消"
    :confirm-loading="confirming"
    :ok-button-props="{ disabled: !list.current || loading || changed || disabled }"
    @ok="choose(list.current)"
    @cancel="cancel"
  >
    <div class="filters">
      <a-radio-group v-if="itemMode && stages.length" v-model:value="stage" :disabled="working" @change="search()">
        <a-radio-button v-for="value in stages" :key="value" :value="value">{{ stageLabel(value) }}</a-radio-button>
      </a-radio-group>
      <a-select v-if="!itemMode && canCode" v-model:value="customerField" aria-label="查找字段" :disabled="working" class="scope">
        <a-select-option value="name">客户名称</a-select-option>
        <a-select-option value="code">客户编码</a-select-option>
      </a-select>
      <a-input v-model:value="keyword" allow-clear class="keyword" :disabled="working" :maxlength="100" autofocus
        :placeholder="itemMode ? '输入款号或款名' : customerField === 'code' ? '输入客户编码' : '输入客户名称'"
        :aria-label="itemMode ? '查找款号或款名' : '查找客户'" @keydown.enter.stop.prevent="enter" />
      <a-select v-if="canFilterPermission" v-model:value="permission" class="scope" aria-label="下单许可" :disabled="working"
        :options="permissionOptions" @change="search()" />
      <a-checkbox v-if="canFilterCustomer" v-model:checked="restrictCustomer" :disabled="working" @change="search()">仅本单客户</a-checkbox>
      <a-button type="primary" :disabled="working" @click="search()">查询</a-button>
      <a-button :disabled="working" @click="reset">重置</a-button>
    </div>
    <a-alert v-if="error" show-icon type="warning" :message="error" />
    <RecordTable
      :table-id="itemMode ? TABLE_ID_CONST.EMBEDDED.ORDER_STYLE_BROWSER : TABLE_ID_CONST.EMBEDDED.ORDER_CUSTOMER_BROWSER"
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
        show-size-changer show-less-items show-quick-jumper :disabled="working || changed" @change="search" />
    </div>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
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
  import { itemStageOptions, stageLabel, type ItemStage } from '/@/api/business/product/item/item-model';
  import { productionItemQuery, productionStyle, type ProductionStyle } from '/@/components/business/order/components/production-item';
  import type { Id } from '/@/types/id';

  type Candidate = { id: Id; version: number; code?: string; name?: string; stage?: string; allowance?: string; extra?: string };
  const props = defineProps<{ kind: 'item' | 'customer'; disabled: boolean; customerId?: Id }>();
  const emit = defineEmits<{ close: []; item: [style: ProductionStyle]; customer: [row: CustomerArchiveVO] }>();
  const user = useUserStore();
  const itemMode = props.kind === 'item';
  const view = (resource: string, key: string) => user.canViewField(resource, key);
  const stages = computed(() => itemStageOptions(user));
  const stage = ref<ItemStage | undefined>(stages.value[0]);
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
  const working = computed(() => loading.value || confirming.value);
  const rows = shallowRef<Candidate[]>([]);
  const session = captureSession();
  let token = 0;
  const scope = computed(() => JSON.stringify([keyword.value.trim(), stage.value, permission.value,
    restrictCustomer.value, props.customerId, customerField.value]));
  const applied = ref('');
  const changed = computed(() => scope.value !== applied.value);
  const list = useRecordList(() => rows.value, {
    disabled: () => working.value || changed.value || props.disabled,
    open: choose,
  });
  const hint = computed(() => changed.value ? '条件已变化，请查询后再带入' :
    list.current ? '已选 ' + (list.current.name || list.current.code) : '双击或按 Enter 带入，也可单击后确认');
  const columns = computed(() => [
    ...(canCode.value ? [{ title: itemMode ? '款号' : '客户编码', dataIndex: 'code', width: 165 }] : []),
    ...(canName.value ? [{ title: itemMode ? '款名' : '客户名称', dataIndex: 'name', width: 250 }] : []),
    ...(itemMode && stages.value.length ? [{ title: '款类', dataIndex: 'stage', width: 100 }] : []),
    ...(showExtra.value ? [{ title: itemMode ? '设计号' : '简称', dataIndex: 'extra', width: 150 }] : []),
    ...(canFilterPermission.value ? [{ title: '下单许可', dataIndex: 'allowance', width: 110 }] : []),
  ].map(column => ({ ...column, headerQuery: 'resize' as const })));
  const references = useOrderColumns<Candidate>({
    source: itemMode ? 'productItem' : 'customer', label: itemMode ? '款号' : '客户', slot: 'candidate',
    rows: () => rows.value, id: row => row.id, enabled: () => !props.disabled && !changed.value && !loading.value, view: 'list',
  });

  const current = (request: number) => token === request && !props.disabled && isCurrentSession(session);
  function enter(event: KeyboardEvent) {
    if (!event.isComposing && event.keyCode !== 229) void search();
  }
  function reset() {
    keyword.value = '';
    customerField.value = 'name';
    stage.value = stages.value[0];
    permission.value = 'any';
    restrictCustomer.value = false;
    void search();
  }
  async function search(next = 1, count = size.value) {
    if (props.disabled || working.value || !isCurrentSession(session)) return;
    list.clear();
    const request = ++token;
    const filter = scope.value;
    error.value = '';
    rows.value = [];
    total.value = 0;
    loading.value = true;
    try {
      if (itemMode) {
        const query = productionItemQuery(next, count, keyword.value, stage.value && stages.value.includes(stage.value) ? stage.value : undefined,
          canFilterPermission.value && permission.value !== 'any' ? permission.value === 'yes' : undefined,
          canFilterCustomer.value && restrictCustomer.value ? props.customerId : undefined);
        const { data } = await itemApi.page(query);
        if (!current(request) || scope.value !== filter) return;
        rows.value = (data.list || []).filter(row => row.id && row.name && row.code && !row.ownerSetId && row.disabledFlag !== true)
          .map(row => ({
            id: row.id, version: row.version, name: canName.value ? row.name : undefined, code: canCode.value ? row.code : undefined,
            stage: stages.value.length && row.designFlag != null ? stageLabel(row.designFlag ? 'design' : 'formal') : undefined,
            allowance: canFilterPermission.value && row.orderAllowedFlag != null ? row.orderAllowedFlag ? '允许下单' : '未允许下单' : undefined,
            extra: showExtra.value ? row.designNo : undefined,
          }));
        total.value = Number(data.total);
      } else {
        const term = keyword.value.trim();
        const { data } = await customerApi.queryPage({
          pageNum: next, pageSize: count, status: CUSTOMER_STATUS_ENUM.ENABLED.value,
          ...(term ? { [canCode.value ? customerField.value : 'name']: term } : {}),
        });
        if (!current(request) || scope.value !== filter) return;
        rows.value = (data.list || []).filter(row => row.id && row.name && row.status === CUSTOMER_STATUS_ENUM.ENABLED.value)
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
    if (!row || !rows.value.includes(row) || props.disabled || changed.value || working.value || !isCurrentSession(session)) return;
    confirming.value = true;
    error.value = '';
    const request = ++token;
    try {
      if (itemMode) {
        const { data } = await itemApi.detail(row.id);
        if (!current(request) || changed.value) return;
        if (data.id !== row.id || data.version !== row.version) return void (error.value = '款号资料有变动，请重新查询');
        emit('item', productionStyle(data, view));
      } else {
        const { data } = await customerApi.queryDetail(row.id);
        if (!current(request) || changed.value) return;
        if (data.id !== row.id || data.version !== row.version || !data.name || data.status !== CUSTOMER_STATUS_ENUM.ENABLED.value)
          return void (error.value = '客户资料有变动，请重新查询');
        emit('customer', data);
      }
    } catch (cause) {
      if (current(request)) error.value = cause instanceof Error ? cause.message : '无法带入，请重新核对档案与权限';
    } finally {
      if (current(request)) confirming.value = false;
    }
  }
  function cancel() {
    token++;
    emit('close');
  }
  onMounted(() => void search());
  onBeforeUnmount(() => { token++; });
  watch([() => props.disabled, () => props.customerId, () => user.loginStamp, () => user.permissionVersion], cancel, { flush: 'sync' });
</script>

<style scoped>
  .filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 12px; }
  .keyword { flex: 1 1 190px; min-width: 120px; }
  .scope { width: 140px; }
  .query-table-page { display: flex; justify-content: flex-end; flex-wrap: wrap; margin-top: 12px; }
</style>
