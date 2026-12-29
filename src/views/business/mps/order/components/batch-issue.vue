<template>
  <a-button :disabled="disabled || open" :title="disabled ? '请选择 1 至 100 张已审且无待审调整的生产订单' : undefined" @click="show">
    {{ colorIssue() ? '批量 / 按色下达' : '批量下达' }}
  </a-button>
  <a-modal
    v-if="open"
    :open="true"
    title="批量下达生产制单"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    @cancel="close"
  >
    <a-space direction="vertical" size="middle" style="width: 100%">
      <strong>已选 {{ sources.length }} 张生产订单</strong>
      <div class="scope">{{ sources.map((row) => row.orderNo).join('、') }}</div>
      <a-checkbox v-if="colorIssue()" v-model:checked="byColor" :disabled="saving">每款按颜色分单</a-checkbox>
      <div v-if="byColor && single">
        <a-spin v-if="loading" tip="核对生产订单配码" />
        <a-alert v-else-if="failed" type="error" show-icon message="配码读取失败或订单已变化，请关闭后刷新核对。" />
        <a-checkbox-group v-else-if="choices.length" v-model:value="selected" :disabled="saving" class="scope" aria-label="本次下达款色">
          <a-checkbox v-for="choice in choices" :key="choice.key" :value="choice.key" :disabled="choice.occupied || saving">
            {{ choice.label }}（{{ choice.ids.length }} 行{{ choice.occupied ? '，已有占用' : '' }}）
          </a-checkbox>
        </a-checkbox-group>
        <a-empty v-else description="无可选颜色" />
      </div>
      <span>
        {{ byColor ? '按订单、款号和颜色分别生成，色号不同也会拆开。' : '每张订单每个款号生成一张制单。' }}
        下达所选范围全部配码。已有占用时整批取消，请用「下达制单」办理余量。套装按整套计算，拆子款请用「按子款下达」。
      </span>
      <a-checkbox v-if="authorized('approve')" v-model:checked="approve" :disabled="saving">生成后立即审核</a-checkbox>
    </a-space>
    <template #footer>
      <a-space>
        <a-button :disabled="saving" @click="close">取消</a-button>
        <a-button type="primary" :disabled="!ready" :loading="saving" @click="submit">{{ approve ? '生成并审核' : '生成草稿' }}</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { mpsApi } from '/@/api/business/mps/order/order-api';
  import type { Order } from '/@/api/business/order/order-api';
  import { colorChoices, useMpsAccess } from '../access';

  const props = defineProps<{ sources: readonly Order[]; blocked: boolean }>();
  const emit = defineEmits<{ reload: [] }>();
  const { batchIssue, colorIssue, authorized } = useMpsAccess();
  const open = ref(false);
  const byColor = ref(false);
  const approve = ref(false);
  const loading = ref(false);
  const failed = ref(false);
  const saving = ref(false);
  const choices = ref<ReturnType<typeof colorChoices>>([]);
  const selected = ref<string[]>([]);
  const single = computed(() => (props.sources.length === 1 ? props.sources[0] : undefined));
  const disabled = computed(
    () =>
      !batchIssue() || props.blocked || !props.sources.length || props.sources.length > 100 ||
      props.sources.some((row) => !row.id || row.version == null || !row.orderNo || !['APPROVED', 'FINANCED'].includes(row.status || '') || row.adjustmentStatus === 'PENDING')
  );
  const lineIds = computed(() =>
    single.value && byColor.value ? choices.value.filter((group) => !group.occupied && selected.value.includes(group.key)).flatMap((group) => group.ids) : undefined
  );
  const ready = computed(
    () => open.value && !disabled.value && !saving.value && (!approve.value || authorized('approve')) &&
      (!byColor.value || (colorIssue() && (!single.value || (!failed.value && !loading.value && !!lineIds.value?.length))))
  );
  let generation = 0;
  let session = captureSession();
  const valid = (seq: number) => open.value && generation === seq && isCurrentSession(session) && batchIssue();
  function reset() {
    generation++;
    open.value = saving.value = failed.value = loading.value = false;
    byColor.value = approve.value = false;
    choices.value = [];
    selected.value = [];
  }
  function close() {
    if (!saving.value) reset();
  }
  watch([() => JSON.stringify(props.sources.map(({ id, version }) => [id, version])), batchIssue, colorIssue], reset);
  watch(() => authorized('approve'), () => (approve.value = false));
  onBeforeUnmount(reset);
  function show() {
    if (disabled.value || open.value) return;
    session = captureSession();
    open.value = true;
  }
  watch(byColor, async (enabled) => {
    const source = single.value;
    if (!enabled || !open.value || !source?.id || !colorIssue() || choices.value.length || loading.value) return;
    const seq = generation;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await mpsApi.source(source.id);
      if (!valid(seq) || !colorIssue()) return;
      if (data.version !== source.version || data.id !== source.id) {
        failed.value = true;
        return;
      }
      choices.value = colorChoices(data.lines ?? []);
      selected.value = choices.value.filter((group) => !group.occupied).map((group) => group.key);
    } catch {
      if (valid(seq)) failed.value = true;
    } finally {
      if (seq === generation) loading.value = false;
    }
  });
  async function submit() {
    const seq = generation;
    if (!valid(seq) || !ready.value) return;
    saving.value = true;
    try {
      const { data } = await mpsApi.createBatch({
        orders: props.sources.map((row) => ({ id: row.id!, version: row.version! })),
        byColor: byColor.value,
        autoApprove: approve.value,
        lineIds: lineIds.value,
      });
      if (!valid(seq)) return;
      message.success('已生成 ' + data.length + ' 张' + (approve.value ? '已审核制单' : '制单草稿'));
      reset();
      emit('reload');
    } catch (error) {
      if (!valid(seq)) return;
      const code = (error as { data?: { code?: number } })?.data?.code;
      if (code == null || code === 30004 || code === 30038) {
        message.warning('请先到生产制单核对下达结果，再刷新生产订单操作');
        reset();
        emit('reload');
      }
    } finally {
      if (seq === generation) saving.value = false;
    }
  }
</script>
<style scoped>
  .scope {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    max-height: 22dvh;
    overflow: auto;
    overflow-wrap: anywhere;
  }
</style>
