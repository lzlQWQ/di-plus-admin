<template>
  <a-dropdown v-if="actions.length" :disabled="disabled || !targets.length || busy" :trigger="['click']">
    <a-button :disabled="disabled || !targets.length" :loading="busy">款号流转 <DownOutlined /></a-button>
    <template #overlay>
      <a-menu>
        <a-menu-item v-for="key in actions" :key="key" @click="begin(key)">{{ labels[key] }}</a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
  <a-modal :open="!!action" :title="action ? labels[action] : ''" :closable="!busy" :mask-closable="false" :keyboard="!busy" @cancel="cancel">
    <p>已选 {{ selected.length }} 款，任一款不符合条件时整批取消。</p>
    <template v-if="action === 'syncPeers'">
      <p>选择来源款和要同步的资料。仅覆盖本次勾选的同分类未审核款，空值不能覆盖。</p>
      <a-select v-model:value="sourceId" :options="sources" placeholder="请选择来源款" style="width:100%" :disabled="busy" />
      <div v-if="source" class="peer-fields">
        <div v-for="field in available" :key="field" class="peer-field">
          <a-checkbox :checked="chosen.includes(field)" :disabled="busy || !source[field]?.trim()" @change="toggleField(field)">
            {{ fieldNames[field] }}
          </a-checkbox>
          <span>{{ source[field]?.trim() || '未填写' }}</span>
        </div>
      </div>
      <p v-if="source">将向另外 {{ selected.length - 1 }} 款同步 {{ chosen.length }} 项资料，原有价格、规格和审批状态不变。</p>
    </template>
    <template v-if="action === 'generateColors'">
      <p>为所选款号追加已审核的标准色，已有同来源款色不变。每批最多 500 个组合。</p>
      <CommonSelect v-model:value="colorIds" type="productColor" multiple width="100%" :disabled="busy" />
    </template>
    <template v-if="action === 'quote' || action === 'unquote'">
      <p v-if="action === 'quote'">请选择所有款号共同关联的客户。公司启用自动报价后，由申请生成的款号将按用料快照生成报价草稿，可在款号申请中查看报价单号。</p>
      <p v-else>请选择原送审客户。如已自动生成报价，请先在报价单中作废，再撤回送审。</p>
      <a-select v-model:value="customerId" :options="customers" placeholder="选择共同客户" style="width:100%" :disabled="busy" />
    </template>
    <p v-if="action === 'batchApprove'">审核后普通编辑锁定，需先撤审或使用独立的强改权限。</p>
    <p v-if="action === 'design' || action === 'formalize'">保留原款号编码及关联资料。已有规格或下游引用的款号不能转回设计。</p>
    <template #footer>
      <div style="text-align:left"><a-space>
        <a-button :disabled="busy" @click="cancel">取消</a-button>
        <a-button type="primary" :disabled="!ready" :loading="busy" @click="submit">确定</a-button>
      </a-space></div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { DownOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { flowInput, fieldNames, peerFields, type PeerField, type Item } from '/@/api/business/product/item/item-model';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ targets: Item[]; disabled: boolean }>();
  const emit = defineEmits<{ changed: [] }>();
  const labels = {
    design: '转设计款', formalize: '设计转正', batchApprove: '审核款号', batchRevoke: '撤销审核',
    quote: '送审报价', unquote: '撤回送审报价', generateColors: '生成款色', syncPeers: '同步同类款'
  };
  type Action = keyof typeof labels;
  const action = ref<Action>();
  const selected = ref<Item[]>([]);
  const busy = ref(false);
  const sourceId = ref<Id>();
  const customerId = ref<Id>();
  const colorIds = ref<Id[]>([]);
  const user = useUserStore();
  const view = (field: string) => user.canViewField('productItem', field);
  const available = computed(() => peerFields.filter(field => view(field) && user.canEditField('productItem', field)));
  const chosen = ref<PeerField[]>([]);
  const source = computed(() => selected.value.find(row => row.id === sourceId.value));
  watch(source, (row) => {
    chosen.value = row?.designDescription?.trim() && available.value.includes('designDescription') ? ['designDescription'] : [];
  }, { flush: 'sync' });
  function toggleField(field: PeerField) {
    if (busy.value || !available.value.includes(field) || !source.value?.[field]?.trim()) return;
    chosen.value = chosen.value.includes(field) ? chosen.value.filter(key => key !== field) : [...chosen.value, field];
  }
  const actions = computed(() => (Object.keys(labels) as Action[]).filter(key => {
    if (!user.hasPermission('product:item:' + key) || !view('approvedFlag')) return false;
    if (key === 'formalize' || key === 'design') return view('designFlag');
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
  const sources = computed(() => selected.value.map(row => ({ value: row.id, label: [row.code,row.name].filter(Boolean).join(' · ') })));
  const customers = computed(() => (selected.value[0]?.customers ?? [])
    .filter(c => c.customerId && c.customerName && selected.value.every(row => row.customers?.some(next => next.customerId === c.customerId)))
    .map(c => ({ value: c.customerId, label: c.customerName })));
  const ready = computed(() => {
    if (!action.value || !actions.value.includes(action.value) || props.disabled) return false;
    if (action.value === 'syncPeers') return selected.value.length > 1 && !!source.value && chosen.value.length > 0
      && chosen.value.every(field => available.value.includes(field) && !!source.value?.[field]?.trim());
    if (action.value === 'generateColors') return !!colorIds.value?.length;
    if (action.value === 'quote' || action.value === 'unquote') return !!customerId.value;
    return true;
  });
  let session = captureSession();
  function begin(key: Action) {
    if (!actions.value.includes(key) || busy.value || props.disabled || !props.targets.length) return;
    if (key === 'syncPeers' && props.targets.length < 2) return message.warning('请至少选择两款');
    session = captureSession();
    selected.value = [...props.targets];
    action.value = key;
    sourceId.value = customerId.value = undefined;
    colorIds.value = [];
  }
  function cancel() {
    if (!busy.value) action.value = undefined;
  }
  async function submit() {
    const key = action.value;
    if (!key || !isCurrentSession(session) || !ready.value || busy.value) return;
    busy.value = true;
    try {
      const input = flowInput(selected.value,sourceId.value);
      if (key === 'syncPeers') input.peerFields = [...chosen.value];
      if (customerId.value) input.customerId = customerId.value;
      if (colorIds.value?.length) input.colorIds = colorIds.value;
      await itemApi[key](input);
      if (isCurrentSession(session)) message.success(labels[key] + '成功');
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      busy.value = false;
      action.value = undefined;
      selected.value = [];
      if (isCurrentSession(session)) emit('changed');
    }
  }
</script>
<style scoped>
  .peer-fields { margin: 16px 0; max-height: 42vh; overflow: auto; }
  .peer-field { display: grid; grid-template-columns: 128px minmax(0, 1fr); gap: 8px; padding: 6px 0; overflow-wrap: anywhere; }
  .peer-field + .peer-field { border-top: 1px solid var(--di-line); }
</style>
