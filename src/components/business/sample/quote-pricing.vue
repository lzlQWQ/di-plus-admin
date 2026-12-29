<template>
  <a-button v-if="canPrice" :disabled="!ready || saving" @click="start('price')">重算料价</a-button>
  <a-button v-if="canCopy" :disabled="!ready || saving" @click="start('copy')">复制工序</a-button>
  <a-button
    v-if="canLabor"
    :disabled="!ready || saving"
    :title="!ready ? '请先保存并关闭详情，再选中一张可查看款号的报价草稿' : undefined"
    @click="start('labor')"
  >
    按工序重算工费
  </a-button>
  <a-modal
    v-model:open="open"
    :title="action === 'copy' ? '从已审样品订单复制工序' : action === 'labor' ? '按工序重算工费' : '重算料价'"
    :closable="!saving"
    :keyboard="!saving"
    :mask-closable="false"
    :width="510"
  >
    <p>目标报价 {{ target?.number || '当前草稿' }}</p>
    <template v-if="action === 'copy'">
      <p>仅复制同款样单的可见工序信息。请先清空目标工序，复制后补齐用量和工价，再按需重算工费。</p>
      <a-input v-model:value="number" placeholder="输入完整样品订单编号" :maxlength="100" :disabled="saving" @press-enter="submit" />
    </template>
    <template v-else-if="action === 'labor'">
      <p v-if="!details">正在核对工序…</p>
      <p v-else-if="!crafts.length">请先在「报价工序」中添加工序并保存。</p>
      <p v-else-if="labor == null">请检查每道工序的单件用量和工价是否完整，工费合计最多支持 18 位整数。</p>
      <template v-else>
        <p>原工费 {{ displayDecimal(details.laborCost) }} 元，{{ crafts.length }} 道工序合计 <strong>{{ labor }} 元</strong>。</p>
        <p>确认后将用全部工序的合计覆盖单头工费，并重新计算报价、利润和币种方案。工时不参与计价。</p>
      </template>
    </template>
    <p v-else>将用当前面辅料的含税采购价覆盖全部用料单价，并重新计算利润和各币种金额。采购单位与工艺单位不同或缺少价格时，整单保持原值。</p>
    <template #footer>
      <a-space style="display: flex">
        <a-button :disabled="saving" @click="open = false">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="!ready || (action === 'copy' && !number.trim()) || (action === 'labor' && labor == null)" @click="submit">
          {{ action === 'copy' ? '复制到草稿' : action === 'labor' ? '确认覆盖工费' : '确认覆盖单价' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { sampleApi, type DocumentRow } from '/@/api/business/sample/sample-api';
  import { quoteBatchApi } from '/@/api/business/sample/quote-batch-api';
  import { sectionRows } from '/@/api/business/sample/sample-sections';
  import { displayDecimal } from '/@/lib/decimal';
  import { previewCraftCost } from './quote-actions';

  const props = defineProps<{ quote?: DocumentRow; disabled: boolean; view: (key: string) => boolean }>();
  const emit = defineEmits<{ saved: [] }>();
  const user = useUserStore();
  const canEdit = (key: string) => props.view(key) && user.canEditField('sampleQuote', key);
  const access = computed(() => user.permissionsReady && user.hasPermission('sample:quote:update') && ['status', 'styleId'].every(props.view));
  const ready = computed(
    () =>
      access.value && !props.disabled && !!props.quote?.id && props.quote.version != null && !!props.quote.styleId && props.quote.status === 'DRAFT'
  );
  const canPrice = computed(
    () =>
      access.value &&
      user.hasPermission('sample:quote:reprice') &&
      ['materialId', 'quantity', 'amount'].every(props.view) &&
      ['price', 'lines'].every(canEdit)
  );
  const canCopy = computed(
    () =>
      access.value &&
      user.hasPermission('sample:quote:copyCrafts') &&
      user.hasPermission('sample:order:query') &&
      ['styleId', 'number', 'status', 'crafts', 'operationName'].every((key) => user.canViewField('sampleOrder', key)) &&
      ['crafts', 'operationName'].every(canEdit)
  );
  const canLabor = computed(
    () =>
      access.value &&
      user.hasPermission('sample:quote:query') &&
      user.hasPermission('sample:quote:applyLabor') &&
      ['crafts', 'operationName', 'quantity', 'price', 'lineAmount', 'amount'].every(props.view) &&
      canEdit('laborCost')
  );
  const target = ref<DocumentRow>();
  const details = ref<DocumentRow>();
  const crafts = computed(() => sectionRows(details.value, 'crafts'));
  const labor = computed(() => (canLabor.value ? previewCraftCost(crafts.value) : undefined));
  const open = ref(false);
  const saving = ref(false);
  type Action = 'copy' | 'price' | 'labor';
  const action = ref<Action>('price');
  const allowed = (key: Action) => ({ copy: canCopy.value, price: canPrice.value, labor: canLabor.value })[key];
  const number = ref('');
  let session = captureSession();
  async function start(key: Action) {
    if (!ready.value || saving.value || !allowed(key)) return;
    target.value = { ...props.quote };
    details.value = undefined;
    session = captureSession();
    number.value = '';
    action.value = key;
    open.value = true;
    if (key !== 'labor') return;
    const selected = target.value;
    try {
      const { data } = await sampleApi('quote').detail(selected.id!);
      if (!current() || selected !== target.value) return;
      if (data.id !== selected.id || data.version !== selected.version || data.status !== 'DRAFT') {
        open.value = false;
        message.warning('报价已变化，请刷新后重新选择');
        return;
      }
      details.value = data;
    } catch (error) {
      if (selected === target.value) open.value = false;
      throw error;
    }
  }
  function current() {
    return (
      open.value &&
      isCurrentSession(session) &&
      ready.value &&
      target.value?.id === props.quote?.id &&
      target.value?.version === props.quote?.version &&
      allowed(action.value)
    );
  }
  watch(
    () => [props.quote?.id, props.quote?.version, ready.value, canCopy.value, canPrice.value, canLabor.value],
    () => {
      if (!current()) open.value = false;
    }
  );
  onBeforeUnmount(() => {
    open.value = false;
  });
  async function submit() {
    if (!current() || saving.value || !target.value) return;
    const row = target.value;
    saving.value = true;
    try {
      if (action.value === 'labor') {
        if (labor.value == null) return;
        await quoteBatchApi.applyLabor(row);
      } else if (action.value === 'copy') {
        const keyword = number.value.trim();
        if (!keyword) return;
        let source: DocumentRow | undefined;
        for (let pageNum = 1; !source; pageNum++) {
          const { data } = await sampleApi('order').page({ styleId: row.styleId, keyword, status: 'APPROVED', pageNum, pageSize: PAGE_SIZE });
          if (!current()) return;
          source = data.list.find((item) => item.id && item.version != null && item.number === keyword && item.styleId === row.styleId);
          if (!data.list.length || pageNum * PAGE_SIZE >= data.total) break;
        }
        if (!source) return message.warning('未找到可用的同款已审样品订单，请核对完整编号和查看权限');
        await quoteBatchApi.copyCrafts(row, source);
      } else {
        await quoteBatchApi.reprice(row);
      }
      if (!current()) return;
      open.value = false;
      message.success(action.value === 'copy' ? '工序已复制，请核对工费' : action.value === 'labor' ? '工费已重算' : '料价已重算');
      emit('saved');
    } finally {
      saving.value = false;
    }
  }
</script>
