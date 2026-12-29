<template>
  <a-button v-if="canPrice" :disabled="!ready || saving" @click="start(false)">重算料价</a-button>
  <a-button v-if="canCopy" :disabled="!ready || saving" @click="start(true)">复制工序</a-button>
  <a-modal
    v-model:open="open"
    :title="copy ? '从已审样品订单复制工序' : '重算料价'"
    :closable="!saving"
    :keyboard="!saving"
    :mask-closable="false"
    :width="510"
  >
    <p>目标报价 {{ target?.number || '当前草稿' }}</p>
    <template v-if="copy">
      <p>仅复制同款样单的可见工序信息。请先清空目标工序，核价后另行填写单头工费。</p>
      <a-input v-model:value="number" placeholder="输入完整样品订单编号" :maxlength="100" :disabled="saving" @press-enter="submit" />
    </template>
    <p v-else>将用当前面辅料的含税采购价覆盖全部用料单价，并重新计算利润和各币种金额。采购单位与工艺单位不同或缺少价格时，整单保持原值。</p>
    <template #footer>
      <a-space style="display: flex">
        <a-button :disabled="saving" @click="open = false">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="!ready || (copy && !number.trim())" @click="submit">
          {{ copy ? '复制到草稿' : '确认覆盖单价' }}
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
  const target = ref<DocumentRow>();
  const open = ref(false);
  const saving = ref(false);
  const copy = ref(false);
  const number = ref('');
  let session = captureSession();
  function start(crafts: boolean) {
    if (!ready.value || saving.value || !(crafts ? canCopy.value : canPrice.value)) return;
    target.value = { ...props.quote };
    session = captureSession();
    number.value = '';
    copy.value = crafts;
    open.value = true;
  }
  function current() {
    return (
      open.value &&
      isCurrentSession(session) &&
      ready.value &&
      target.value?.id === props.quote?.id &&
      target.value?.version === props.quote?.version &&
      (copy.value ? canCopy.value : canPrice.value)
    );
  }
  watch(
    () => [props.quote?.id, props.quote?.version, ready.value, canCopy.value, canPrice.value],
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
      if (copy.value) {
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
      message.success(copy.value ? '工序已复制，请核对工费' : '料价已重算');
      emit('saved');
    } finally {
      saving.value = false;
    }
  }
</script>
