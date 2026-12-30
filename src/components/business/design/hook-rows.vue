<template>
  <a-button
    v-for="button in available"
    :key="button"
    :data-design-button="caption(button)"
    :data-design-key="button"
    :disabled="!designing && (disabled || busy)"
    @click="show(button)"
  >{{ caption(button) }}</a-button>
  <a-modal
    :open="!!active" :title="caption(active)" :width="640" :mask-closable="false" :closable="!busy"
    @cancel="close"
  >
    <p class="tip">仅选择此记录已保存的明细。任何一项不可访问时整批拒发。</p>
    <a-input v-model:value="keyword" allow-clear placeholder="查找明细" />
    <RecordTable
      class="hook-choices" :loading="loading" row-key="id" size="small" bordered
      :data-source="visible" :columns="columns" :scroll="{ y: 340 }" :pagination="false"
      :row-selection="{ selectedRowKeys: keys, preserveSelectedRowKeys: true, onChange: select }"
    />
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="close">取消</a-button>
        <a-button type="primary" :disabled="loading || disabled || !keys.length || keys.length > 200" :loading="busy" @click="send">发送所选明细</a-button>
        <span>已选 {{ keys.length }} 条 · 最多 200 条</span>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { hooksApi, type HookRow } from '/@/views/system/webhook/hooks';
  import { rowLabel, useDesign } from './page-design';
  const props = defineProps<{ id: string; disabled: boolean }>();
  const { resource, schema, busy, callable, designing, layoutStale, runHook } = useDesign();
  const available = computed(() => Object.keys(schema.value?.appearance.flows ?? {}).filter((key) =>
    key.startsWith('明细·') && (designing.value || callable(key, 'manual')) &&
      !(resource === 'productItem' && ['明细·sizes', '明细·colors', '明细·techConsumption',
        '明细·techStandard', '明细·techCustoms', '明细·techPaper', '明细·techPattern', '明细·techCustomer',
        '明细·techPack', '明细·techWash', '明细·techFee', '明细·techGrade', '明细·techFitting', '明细·techFill', '明细·techBox'].includes(key))));
  const active = ref('');
  const loading = ref(false);
  const keyword = ref('');
  const keys = ref<string[]>([]);
  const rows = ref<HookRow[]>([]);
  const visible = computed(() => rows.value.filter((row) => row.label.toLowerCase().includes(keyword.value.trim().toLowerCase())));
  const columns = [{ title: '已保存明细', dataIndex: 'label', headerQuery: false }];
  const caption = (key: string) => schema.value?.appearance.aliases?.[key] || ('发送' + rowLabel(resource, key.slice(3)));
  let sequence = 0;
  function close() {
    ++sequence;
    active.value = '';
    keyword.value = '';
    keys.value = [];
    rows.value = [];
    loading.value = false;
  }
  function select(values: (string | number)[]) {
    const selected = new Set(values);
    keys.value = rows.value.filter((row) => selected.has(row.id)).map((row) => row.id);
  }
  async function show(button: string) {
    if (!props.id || props.disabled || busy.value || designing.value || !callable(button, 'manual')) return;
    close();
    const token = ++sequence;
    const session = captureSession();
    active.value = button;
    loading.value = true;
    try {
      const choices = await hooksApi.rows(resource, props.id, button.slice(3));
      if (token !== sequence || !isCurrentSession(session)) return;
      rows.value = choices;
    } catch {
      if (token === sequence) {
        close();
        message.warning('无法读取已保存明细，请刷新并检查权限');
      }
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function send() {
    if (loading.value || busy.value || props.disabled || !active.value || !available.value.includes(active.value)) return;
    if (await runHook(active.value, [props.id], { section: active.value.slice(3), ids: [...keys.value] })) close();
  }
  // 公司设置已过期时不能保留原明细，重读失败也必须清空选行和待处理的选项请求。
  watch([() => props.id, () => props.disabled, schema, designing, layoutStale], close, { flush: 'sync' });
  onBeforeUnmount(close);
</script>
<style scoped>
  .hook-choices { margin-top: 12px; }
  .tip { color: var(--di-text-secondary); }
</style>
