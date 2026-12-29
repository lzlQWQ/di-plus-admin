<template>
  <a-modal
    open
    title="选择样品订单及配码"
    :width="540"
    :ok-button-props="{ disabled: !line || !allowed() || loading }"
    ok-text="带入检验"
    @ok="confirm"
    @cancel="emit('cancel')"
  >
    <a-form layout="vertical">
      <a-form-item label="已审核样品订单" required>
        <a-input-search v-if="!props.sampleId" v-model:value="keyword" placeholder="输入样品单号" :maxlength="100" @search="search(1)" />
        <a-select
          :disabled="!!props.sampleId"
          v-model:value="document"
          placeholder="选择样品订单"
          :loading="loading"
          :options="orders"
          @change="detail"
        />
        <a-pagination
          size="small"
          v-if="total > PAGE_SIZE"
          :current="page"
          :total="total"
          :page-size="PAGE_SIZE"
          :show-size-changer="false"
          @change="search"
        />
      </a-form-item>
      <a-form-item label="款色、尺码及配码件数" required>
        <a-select v-model:value="line" placeholder="选择检验配码" :options="lines" :disabled="loading || !document" />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
  import { ref, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { sampleApi } from '/@/api/business/sample/sample-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useFinishedAccess } from './access';

  const props = defineProps<{ sampleId?: string }>();
  const emit = defineEmits<{ cancel: []; pick: [source: { sampleId: string; sampleLineId: string }] }>();
  const api = sampleApi('order');
  const { sampleTransfer: allowed } = useFinishedAccess();
  const PAGE_SIZE = 20;
  type Option = { value: string; label: string };
  const session = captureSession();
  const orders = ref<Option[]>([]),
    lines = ref<Option[]>([]);
  const loading = ref(false),
    keyword = ref(''),
    document = ref<string>(),
    line = ref<string>(),
    page = ref(1),
    total = ref(0);
  let generation = 0;
  const current = (token: number) => token === generation && allowed() && isCurrentSession(session);
  async function search(next: number) {
    const token = ++generation;
    if (!current(token)) return;
    document.value = line.value = undefined;
    orders.value = [];
    lines.value = [];
    loading.value = true;
    try {
      const { data } = await api.page({ pageNum: next, pageSize: PAGE_SIZE, status: 'APPROVED', keyword: keyword.value.trim() || undefined });
      if (!current(token)) return;
      page.value = next;
      total.value = data.total;
      orders.value = data.list.flatMap((row) =>
        row.id && row.number && row.status === 'APPROVED' ? [{ value: row.id, label: String(row.number) }] : []
      );
    } catch (error) {
      if (current(token)) errorReporter.captureError(error);
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  async function detail(id: string) {
    const token = ++generation;
    line.value = undefined;
    lines.value = [];
    if (!current(token) || (props.sampleId ? props.sampleId !== id : !orders.value.some((item) => item.value === id))) return;
    loading.value = true;
    try {
      const { data } = await api.detail(id);
      if (!current(token) || data.id !== id) return;
      if (data.status !== 'APPROVED') {
        message.warning('请选择已审核的样品订单');
        emit('cancel');
        return;
      }
      if (props.sampleId) {
        orders.value = [{ value: id, label: String(data.number) }];
        document.value = id;
      }
      lines.value = (data.lines ?? []).flatMap((row, index) =>
        row.id && row.quantity != null
          ? [
              {
                value: row.id,
                label: [`第${index + 1}行`, row.color, row.size, `${row.quantity} 件`].filter(Boolean).join(' · '),
              },
            ]
          : []
      );
      if (lines.value.length === 1) line.value = lines.value[0].value;
    } catch (error) {
      if (current(token)) errorReporter.captureError(error);
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function confirm() {
    if (document.value && line.value && !loading.value && current(generation) && lines.value.some((row) => row.value === line.value))
      emit('pick', { sampleId: document.value, sampleLineId: line.value });
  }
  onBeforeUnmount(() => {
    generation++;
  });
  if (props.sampleId) void detail(props.sampleId);
  else void search(1);
</script>
