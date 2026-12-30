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
    :width="action === 'copy' ? 1240 : 510"
  >
    <p>目标报价 {{ target?.number || '当前草稿' }}</p>
    <ReferenceValues source="sampleQuote" label="目标报价" :id="target?.id" :enabled="open && ready && view('number')" />
    <template v-if="action === 'copy' && open && target">
      <p v-if="!details"><a-spin size="small" /> 正在核对报价工序…</p>
      <p v-else-if="!Array.isArray(details.crafts)">报价工序不可见，请核对权限。</p>
      <p v-else-if="crafts.length">草稿已有 {{ crafts.length }} 道工序。请先核对并清空原工序、保存后再复制。</p>
      <p v-else>请选择同款已审样品订单。确认后按原顺序整组写入报价草稿，再到报价工序补齐单件用量和工价。</p>
      <SampleSourceBrowser v-if="!details || targetEmpty" kind="order" :draft="target" :disabled="saving" @pick="pickOrder">
        <template v-if="source">
          <p>
            来源样单 <strong>{{ source.number }}</strong> · 只复制下表中的授权字段，不带入样单件数与员工。
          </p>
          <a-empty v-if="sourceIssue" :description="sourceIssue" />
          <SampleImportLines
            v-else
            :key="source.id"
            title="待复制工序"
            preview
            :table-id="TABLE_ID_CONST.BUSINESS.SAMPLE_CRAFT_PREVIEW"
            :columns="copyColumns"
            :rows="preview"
            :disabled="saving"
            @complete="allVisible = $event"
          />
        </template>
      </SampleSourceBrowser>
    </template>
    <template v-else-if="action === 'labor'">
      <p v-if="!details">正在核对工序…</p>
      <p v-else-if="!crafts.length">请先在「报价工序」中添加工序并保存。</p>
      <p v-else-if="labor == null">请检查每道工序的单件用量和工价是否完整，工费合计最多支持 18 位整数。</p>
      <template v-else>
        <p>
          原工费 {{ displayDecimal(details.laborCost) }} 元，{{ crafts.length }} 道工序合计 <strong>{{ labor }} 元</strong>。
        </p>
        <p>确认后将用全部工序的合计覆盖单头工费，并重新计算报价、利润和币种方案。工时不参与计价。</p>
      </template>
    </template>
    <p v-else>将用当前面辅料的含税采购价覆盖全部用料单价，并重新计算利润和各币种金额。采购单位与工艺单位不同或缺少价格时，整单保持原值。</p>
    <template #footer>
      <a-space style="display: flex">
        <a-button :disabled="saving" @click="open = false">取消</a-button>
        <a-button
          type="primary"
          :loading="saving"
          :disabled="!ready || (action === 'copy' && !copyReady) || (action === 'labor' && labor == null)"
          @click="submit"
        >
          {{ action === 'copy' ? '确认复制全部工序（' + preview.length + '）' : action === 'labor' ? '确认覆盖工费' : '确认覆盖单价' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { sampleApi, type DocumentRow } from '/@/api/business/sample/sample-api';
  import { quoteBatchApi } from '/@/api/business/sample/quote-batch-api';
  import { sectionLabels, sectionRows, sections } from '/@/api/business/sample/sample-sections';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { previewCraftCost } from './quote-actions';
  import SampleSourceBrowser from './sample-source-browser.vue';
  import SampleImportLines from './sample-import-lines.vue';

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
      user.hasPermission('sample:quote:query') &&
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
  const source = ref<DocumentRow>();
  const allVisible = ref(false);
  const targetEmpty = computed(() => Array.isArray(details.value?.crafts) && !crafts.value.length);
  // 与整组复制接口一致，只预览样单和报价工序共有、且获准写入的字段。
  const craftKeys = (kind: 'order' | 'quote') => sections(kind).find((group) => group.key === 'crafts')!.keys;
  const copyFields = computed(() =>
    craftKeys('quote').filter((key) => craftKeys('order').includes(key) && user.canViewField('sampleOrder', key) && canEdit(key))
  );
  const copyColumns = computed(() => [
    { title: '顺序', dataIndex: 'seq', width: 64, headerQuery: false },
    ...copyFields.value.map((key) => ({
      title: sectionLabels[key],
      dataIndex: key,
      configurable: false,
      width: key === 'lineRemark' ? 200 : key === 'operationName' ? 170 : 128,
      ...(['price', 'hours'].includes(key) ? { headerCompare: compareNumber, align: 'right' } : {}),
    })),
  ]);
  const preview = computed(() =>
    sectionRows(source.value, 'crafts').map((row, index) => ({
      seq: index + 1,
      id: row.id,
      ...Object.fromEntries(copyFields.value.map((key) => [key, row[key]])),
    }))
  );
  const sourceIssue = computed(() => {
    if (!preview.value.length) return '该样单没有可复制的工序，请选择其他样单';
    if (preview.value.length > 500) return '工序超过 500 道，无法整组复制';
    if (sectionRows(source.value, 'crafts').some((row) => !row.operationName)) return '工序名称不完整，请核对样单';
    return '';
  });
  const copyReady = computed(() => canCopy.value && targetEmpty.value && !!source.value?.id && allVisible.value && !sourceIssue.value);
  function pickOrder(row?: DocumentRow) {
    allVisible.value = false;
    source.value = row;
  }
  let session = captureSession();
  async function start(key: Action) {
    if (open.value || !ready.value || saving.value || !allowed(key)) return;
    target.value = { ...props.quote };
    details.value = undefined;
    session = captureSession();
    pickOrder();
    action.value = key;
    open.value = true;
    if (key === 'price') return;
    const selected = target.value;
    try {
      const { data } = await sampleApi('quote').detail(selected.id!);
      if (!current() || selected !== target.value) return;
      if (data.id !== selected.id || data.version !== selected.version || data.status !== 'DRAFT' || data.styleId !== selected.styleId) {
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
      target.value?.styleId === props.quote?.styleId &&
      allowed(action.value)
    );
  }
  watch(
    () => [props.quote?.id, props.quote?.version, props.quote?.styleId, ready.value, canCopy.value, canPrice.value, canLabor.value],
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
        if (!copyReady.value || !source.value) return;
        await quoteBatchApi.copyCrafts(row, source.value);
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
