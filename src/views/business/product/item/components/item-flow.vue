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
      <p>从所选款中指定一款，将它的款式说明覆盖到同一分类下其余未审核款号。</p>
      <a-select v-model:value="sourceId" :options="sources" placeholder="请选择来源款" style="width:100%" :disabled="busy" />
    </template>
    <template v-if="action === 'generateColors'">
      <p>为所选款号追加已审核的标准色，已有同来源款色不变。每批最多 500 个组合。</p>
      <CommonSelect v-model:value="colorIds" type="productColor" multiple width="100%" :disabled="busy" />
    </template>
    <template v-if="action === 'quote' || action === 'unquote'">
      <p>请选择所有目标都关联的客户。此操作只变更送审标记，不生成报价单或发送外部消息。</p>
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
  import { computed, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { DownOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { flowInput, type Item } from '/@/api/business/product/item/item-model';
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
  const actions = computed(() => (Object.keys(labels) as Action[]).filter(key => {
    if (!user.hasPermission('product:item:' + key) || !view('approvedFlag')) return false;
    if (key === 'formalize' || key === 'design') return view('designFlag');
    if (key === 'quote' || key === 'unquote') return view('customers') && view('quoteSubmittedFlag')
      && user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name')
      && user.canViewField('productItemCustomer', 'customerId');
    if (key === 'syncPeers') return user.hasPermission('product:category:query') && user.canViewField('productCategory', 'name')
      && view('categoryId') && view('designDescription') && (view('code') || view('name'))
      && user.canEditField('productItem', 'designDescription') && user.hasPermission('product:item:update');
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
    if (action.value === 'syncPeers') return selected.value.length > 1 && !!sourceId.value;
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
