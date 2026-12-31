<template>
  <a-dropdown v-if="actions.length" :disabled="disabled || !targets.length || busy" :trigger="['click']">
    <a-button :disabled="disabled || !targets.length" :loading="busy">款号流转 <DownOutlined /></a-button>
    <template #overlay>
      <a-menu>
        <a-menu-item v-for="key in actions" :key="key" @click="begin(key)">{{ labels[key] }}</a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
  <RecordPanel ref="panel" :open="editing" :title="action ? labels[action] : ''" :dialog-width="620" :busy="busy"
    :dirty="!warning && (action === 'syncPeers' ? !!pendingFields.length : !!pendingColors.length)"
    :save-changes="warning ? undefined : submit" @close="cancel">
    <a-alert v-if="warning" type="warning" :message="warning" show-icon />
    <a-alert v-else-if="stageLocked" type="warning" message="目标款号不在可编辑范围内，请调整选择。" show-icon />
    <a-alert v-else-if="orderLocked" type="warning" message="目标款号已允许下单，请先取消下单或重新选择目标。" show-icon />
    <p>已选 {{ selected.length }} 款，任一款不符合条件时整批取消。</p>
    <template v-if="action === 'syncPeers'">
      <p>选择来源款和要同步的资料。仅覆盖本次勾选的同分类未审核款，空值不能覆盖。</p>
      <a-select v-model:value="sourceId" :options="sources" placeholder="请选择来源款" aria-label="来源款"
        show-search option-filter-prop="label" style="width:100%" :disabled="locked" @dropdown-visible-change="optionsOpen = $event">
        <template #option="{ value, label }">
          <span class="reference-option" :title="optionTitle(value, label)">
            <span class="option-label">{{ label }}</span>
            <span v-if="optionNotes.get(value)" class="option-fields">{{ optionNotes.get(value) }}</span>
          </span>
        </template>
      </a-select>
      <ReferenceValues v-if="source" source="productItem" label="来源款" :id="source.id" :enabled="canReadSource()" />
      <div v-if="source" class="peer-fields">
        <div v-for="field in available" :key="field" class="peer-field">
          <a-checkbox :checked="chosen.includes(field)" :disabled="locked || !source[field]?.trim()" @change="toggleField(field)">
            {{ fieldNames[field] }}
          </a-checkbox>
          <span>{{ source[field]?.trim() || '未填写' }}</span>
        </div>
      </div>
      <p v-if="source && chosen.length && !pendingFields.length" role="status">所选资料已一致。</p>
      <p v-else-if="source">将向另外 {{ selected.length - 1 }} 款同步 {{ pendingFields.length }} 项资料，原有价格、规格和审批状态不变。</p>
    </template>
    <template v-if="action === 'generateColors'">
      <p>为所选款号追加已审核的标准色，已有同来源款色不变。每批最多 500 个组合。</p>
      <CommonSelect v-model:value="colorIds" type="productColor" multiple width="100%" :disabled="locked" />
      <p role="status">本次待处理 {{ pendingColors.length }} 色，本窗口已处理 {{ completed.size }} 色。</p>
      <a-alert v-if="tooMany" type="warning" message="所选款号与颜色超过 500 个组合，请分批选择颜色。" show-icon />
    </template>
    <template #footer="{ close }">
      <a-space>
        <a-button :disabled="busy" @click="close()">关闭</a-button>
        <a-button type="primary" :disabled="!ready" :loading="busy" @click="submit">
          {{ action === 'syncPeers' ? '同步所选资料' : '生成所选款色' }}
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
  <a-modal :open="!!action && !editing" :title="action ? labels[action] : ''" :closable="!busy" :mask-closable="false" :keyboard="!busy" @cancel="cancel">
    <p>已选 {{ selected.length }} 款，任一款不符合条件时整批取消。</p>
    <template v-if="action === 'quote' || action === 'unquote'">
      <p v-if="action === 'quote'">请选择所有款号共同关联的客户。公司启用自动报价后，由申请生成的款号将按用料快照生成报价草稿，可在款号申请中查看报价单号。</p>
      <p v-else>请选择原送审客户。如已自动生成报价，请先在报价单中作废，再撤回送审。</p>
      <a-select v-model:value="customerId" :options="customers" placeholder="选择共同客户" aria-label="共同客户"
        show-search option-filter-prop="label" style="width:100%" :disabled="busy" @dropdown-visible-change="optionsOpen = $event">
        <template #option="{ value, label }">
          <span class="reference-option" :title="optionTitle(value, label)">
            <span class="option-label">{{ label }}</span>
            <span v-if="optionNotes.get(value)" class="option-fields">{{ optionNotes.get(value) }}</span>
          </span>
        </template>
      </a-select>
      <ReferenceValues v-if="currentCustomer?.value" source="customer" label="客户" :id="currentCustomer.value" :enabled="canReadCustomer()" />
    </template>
    <template #footer>
      <div style="text-align:left"><a-space>
        <a-button :disabled="busy" @click="cancel">取消</a-button>
        <a-button type="primary" :disabled="!ready" :loading="busy" @click="submit">确定</a-button>
      </a-space></div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { DownOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { canEditItemStage, canReadItem, flowInput, fieldNames, itemStageAccess, peerFields, type PeerField, type Item } from '/@/api/business/product/item/item-model';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { referenceText } from './variant-reference';

  const props = defineProps<{
    targets: Item[];
    disabled: boolean;
    refreshTargets: (batch: Item[], current: () => boolean) => Promise<Map<Id, Item> | undefined>;
  }>();
  const emit = defineEmits<{ changed: [] }>();
  const labels = {
    quote: '送审报价', unquote: '撤回送审报价', generateColors: '生成款色', syncPeers: '同步同类款'
  };
  type Action = keyof typeof labels;
  const action = ref<Action>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const selected = ref<Item[]>([]);
  const busy = ref(false);
  const warning = ref('');
  const locked = computed(() => busy.value || !!warning.value);
  const editing = computed(() => action.value === 'syncPeers' || action.value === 'generateColors');
  const sourceId = ref<Id>();
  const customerId = ref<Id>();
  const colorIds = ref<Id[]>([]);
  const completed = ref(new Set<Id>());
  const pendingColors = computed(() => (colorIds.value ?? []).filter((id) => !completed.value.has(id)));
  const tooMany = computed(() => pendingColors.value.length * selected.value.length > 500);
  const user = useUserStore();
  const view = (field: string) => user.canViewField('productItem', field);
  const available = computed(() => peerFields.filter(field => view(field) && user.canEditField('productItem', field)));
  const chosen = ref<PeerField[]>([]);
  const source = computed(() => selected.value.find(row => row.id === sourceId.value));
  const stageLocked = computed(() => (action.value === 'generateColors' || (action.value === 'syncPeers' && !!source.value)) &&
    selected.value.some(row => row.id !== sourceId.value && !canEditItemStage(user, row)));
  // 同步来源只读，仅检查本次实际修改的目标。
  const orderLocked = computed(() => view('orderAllowedFlag') &&
    (action.value === 'generateColors' || (action.value === 'syncPeers' && !!source.value)) &&
    selected.value.some((row) => row.id !== sourceId.value && row.orderAllowedFlag));
  const pendingFields = computed(() => chosen.value.filter((field) => selected.value.some((row) => row[field] !== source.value?.[field])));
  watch(sourceId, () => {
    const row = source.value;
    chosen.value = row?.designDescription?.trim() && available.value.includes('designDescription') ? ['designDescription'] : [];
  }, { flush: 'sync' });
  function toggleField(field: PeerField) {
    if (locked.value || !available.value.includes(field) || !source.value?.[field]?.trim()) return;
    chosen.value = chosen.value.includes(field) ? chosen.value.filter(key => key !== field) : [...chosen.value, field];
  }
  const actions = computed(() => (Object.keys(labels) as Action[]).filter(key => {
    if (!canReadItem(user) || !user.hasPermission('product:item:' + key) || !view('approvedFlag')) return false;
    if (key === 'quote' || key === 'unquote') return view('customers') && view('quoteSubmittedFlag')
      && user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name')
      && user.canViewField('productItemCustomer', 'customerId');
    if (key === 'syncPeers') return user.hasPermission('product:category:query') && user.canViewField('productCategory', 'name')
      && view('categoryId') && available.value.length > 0 && (view('code') || view('name')) && user.hasPermission('product:item:update');
    if (key === 'generateColors') return view('colors') && user.canEditField('productItem', 'colors')
      && user.hasPermission('product:item:update') && user.hasPermission('product:color:query')
      && user.canViewField('productColor', 'name') && user.canViewField('productColor', 'code');
    return true;
  }));
  const sources = computed(() => selected.value.map(row => ({
    value: row.id, label: [view('code') && row.code, view('name') && row.name].filter(Boolean).join(' · '),
  })));
  const customers = computed(() => (selected.value[0]?.customers ?? [])
    .filter(c => c.customerId && c.customerName && selected.value.every(row => row.customers?.some(next => next.customerId === c.customerId)))
    .map(c => ({ value: c.customerId, label: c.customerName })));
  const currentCustomer = computed(() => customers.value.find(row => row.value === customerId.value));
  // 候选沿用流转操作的权限交集。展示字段不拼入下拉标签，也不加入 flowInput。
  const optionsOpen = ref(false);
  const canReadSource = () => action.value === 'syncPeers' && actions.value.includes(action.value);
  const canReadCustomer = () => (action.value === 'quote' || action.value === 'unquote') && actions.value.includes(action.value);
  const sourceFields = useReferenceFields<{ value?: Id }>({
    source: 'productItem', slot: 'peer', label: '来源款', rows: () => sources.value, id: row => row.value,
    enabled: () => optionsOpen.value && canReadSource(),
  });
  const customerFields = useReferenceFields<{ value?: Id }>({
    source: 'customer', slot: 'customer', label: '客户', rows: () => customers.value, id: row => row.value,
    enabled: () => optionsOpen.value && canReadCustomer(),
  });
  const optionNotes = computed(() => {
    const notes = new Map<Id, string>();
    if (!optionsOpen.value || !(canReadSource() || canReadCustomer())) return notes;
    const fields = canReadSource() ? sourceFields : customerFields;
    if (fields.loading.value || fields.failed.value || !fields.columns.value.length) return notes;
    for (const row of canReadSource() ? sources.value : customers.value) {
      if (row.value) notes.set(row.value, referenceText(fields.columns.value, row));
    }
    return notes;
  });
  function optionTitle(value: Id, label: string) {
    const note = optionNotes.value.get(value);
    return note ? label + '\u3000' + note : label;
  }
  const ready = computed(() => {
    if (locked.value || orderLocked.value || stageLocked.value || !action.value || !actions.value.includes(action.value) || props.disabled ||
      selected.value.some(row => !canReadItem(user, row))) return false;
    if (action.value === 'syncPeers') return selected.value.length > 1 && !!source.value && pendingFields.value.length > 0
      && pendingFields.value.every(field => available.value.includes(field) && !!source.value?.[field]?.trim());
    if (action.value === 'generateColors') return !!pendingColors.value.length && !tooMany.value;
    if (action.value === 'quote' || action.value === 'unquote') return !!currentCustomer.value?.value;
    return true;
  });
  let session = captureSession();
  function begin(key: Action) {
    if (!actions.value.includes(key) || action.value || busy.value || props.disabled || !props.targets.length ||
        props.targets.some(row => !canReadItem(user, row))) return;
    if (key === 'syncPeers' && props.targets.length < 2) return message.warning('请至少选择两款');
    session = captureSession();
    selected.value = [...props.targets];
    action.value = key;
    sourceId.value = customerId.value = undefined;
    colorIds.value = [];
  }
  function cancel() {
    if (busy.value) return;
    action.value = undefined;
    optionsOpen.value = false;
    selected.value = [];
    chosen.value = [];
    sourceId.value = customerId.value = undefined;
    colorIds.value = [];
    completed.value.clear();
    warning.value = '';
  }
  function invalidate() {
    busy.value = false;
    cancel();
  }
  watch([() => user.permissionVersion, () => user.sessionGeneration, () => JSON.stringify(itemStageAccess(user)), () => !action.value || actions.value.includes(action.value)],
    invalidate, { flush: 'sync' });
  onBeforeUnmount(invalidate);
  async function submit() {
    const key = action.value;
    if (!key || !isCurrentSession(session) || !ready.value) return false;
    const snapshot = session;
    const current = () => action.value === key && session === snapshot && isCurrentSession(snapshot) && actions.value.includes(key);
    const retain = editing.value;
    const restore = retain ? panel.value?.captureScroll?.() : undefined;
    let saved = false;
    busy.value = true;
    try {
      const input = flowInput(selected.value,sourceId.value);
      if (key === 'syncPeers') input.peerFields = [...pendingFields.value];
      if (customerId.value) input.customerId = customerId.value;
      if (key === 'generateColors') input.colorIds = [...pendingColors.value];
      await itemApi[key](input);
      if (!current()) return false;
      saved = true;
      if (retain) {
        const latest = await props.refreshTargets(selected.value, current);
        if (!current()) return false;
        // 已存在同来源颜色或相同字段时，后端允许版本不变。实际版本与来源值均取当前可见记录。
        const sourceRow = source.value;
        const rows: Item[] = [];
        for (const previous of selected.value) {
          const row = latest?.get(previous.id);
          if (!row || !Number.isSafeInteger(row.version) || row.version < previous.version ||
              input.peerFields?.some((field) => row[field] !== sourceRow?.[field])) {
            warning.value = labels[key] + '已保存，未能核对全部款号。请关闭后重新查询，勿重复提交。';
            return false;
          }
          rows.push(row);
        }
        selected.value = rows;
        for (const id of input.colorIds ?? []) completed.value.add(id);
        await nextTick();
        if (!current()) return false;
        panel.value?.resetChanges();
        await restore?.();
        if (!current()) return false;
      }
      message.success(labels[key] + '成功');
      return true;
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (retain) {
        const { code } = readSaveFailure(error);
        if (saved) warning.value = labels[key] + '已保存，但回读异常。请关闭后重新查询，勿重复提交。';
        else if (code === 30005) {
          selected.value = [];
          sourceId.value = undefined;
          colorIds.value = [];
          warning.value = '操作权限已变化，请关闭后重新查询。';
        } else if (!code || code === 30004 || code === 30038) warning.value = '款号资料已变化或保存结果未知。请关闭后重新查询，勿重复提交。';
      }
      errorReporter.captureError(error);
      return false;
    } finally {
      if (session === snapshot && key === action.value) {
        busy.value = false;
        if (!retain || !current()) {
          cancel();
          if (isCurrentSession(snapshot)) emit('changed');
        }
      }
    }
  }
</script>
<style scoped>
  .reference-option { display: flex; align-items: baseline; gap: 12px; min-width: 0; }
  .option-label, .option-fields { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .option-label { flex: 0 1 auto; min-width: 34%; }
  .option-fields { flex: 1 1 52%; font-size: 0.93em; opacity: 0.82; }
  .peer-fields { margin: 16px 0; max-height: 42vh; overflow: auto; }
  .peer-field { display: grid; grid-template-columns: 128px minmax(0, 1fr); gap: 8px; padding: 6px 0; overflow-wrap: anywhere; }
  .peer-field + .peer-field { border-top: 1px solid var(--di-line); }
</style>
