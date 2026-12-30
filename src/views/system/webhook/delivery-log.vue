<template>
  <div class="filters">
    <a-input-search v-model:value="query" placeholder="按请求 ID、配置、按钮或动作查找" allow-clear />
    <a-select v-model:value="status" :options="states" />
    <a-button :loading="busy" @click="refresh">刷新</a-button>
  </div>
  <p>最近 200 次投递，仅显示摘要。超时请按请求 ID 核对接收方，避免重复操作。</p>
  <a-list :loading="busy" :data-source="filtered" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }">
    <template #renderItem="{ item }">
      <a-list-item>
        <div class="summary">
          <div>
            <a-tag :color="color(item.result)">{{ describe(item.result) }}</a-tag
            ><strong>{{ item.category }} / {{ item.name }}</strong> · {{ item.count }} 条
          </div>
          <div>{{ action(item) }}</div>
          <small class="delivery-meta">
            <time>{{ item.time }}</time>
            <a-typography-text copyable>{{ item.requestId }}</a-typography-text>
          </small>
        </div>
      </a-list-item>
    </template>
  </a-list>
</template>
<script setup lang="ts">
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  const user = useUserStore();
  import { computed, ref, watch } from 'vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { hooksApi, operationLabel, type HookOperation, type Delivery } from './hooks';
  const props = defineProps<{ resource?: string; id?: string; operations?: ReadonlyMap<string, HookOperation> }>();
  function action(item: Delivery) {
    const op = props.operations?.get(item.resource);
    return op ? operationLabel(op) : item.button;
  }
  const busy = ref(false),
    rows = ref<Delivery[]>([]),
    query = ref(''),
    status = ref('');
  const states = [
    { value: '', label: '全部状态' },
    { value: 'green', label: '成功' },
    { value: 'red', label: '未成功' },
    { value: 'blue', label: '进行中' },
  ];
  const titles: Record<string, string> = {
    REJECTED: '拒发 · 检查权限和来源',
    PENDING: '待投递',
    SENDING: '发送中',
    CANCELLED: '已取消 · 请核对授权、配置和记录状态',
    TIMEOUT: '超时',
    FAILED: '连接或投递失败',
    EXPIRED: '已过期',
    UNKNOWN: '结果未知，请核对接收方',
  };
  const describe = (s: string) => titles[s] ?? s.replace('HTTP_', 'HTTP ');
  const color = (s: string) => (s.startsWith('HTTP_2') ? 'green' : ['PENDING', 'SENDING'].includes(s) ? 'blue' : 'red');
  const filtered = computed(() =>
    rows.value.filter(
      (i) =>
        (!status.value || color(i.result) === status.value) &&
        [i.name, i.requestId, i.category, i.button, action(i)].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())
    )
  );
  let seq = 0;
  async function refresh() {
    const turn = ++seq,
      session = captureSession();
    busy.value = true;
    rows.value = [];
    if (!user.hasPermission('system:webhook:logs')) {
      busy.value = false;
      return;
    }
    try {
      const result = await hooksApi.logs(props.resource, props.id);
      if (turn === seq && isCurrentSession(session)) rows.value = result;
    } finally {
      if (turn === seq) busy.value = false;
    }
  }
  watch(() => [props.resource, props.id, user.permissionVersion, user.fieldPermissionMap], refresh, { immediate: true });
</script>
<style scoped>
  .filters {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .filters .ant-input-search {
    flex: 1 1 200px;
    max-width: 400px;
  }
  .filters .ant-select {
    width: 120px;
  }
  p,
  small {
    color: var(--di-text-secondary);
  }
  p {
    margin: 12px 0;
  }
  .summary {
    min-width: 0;
    overflow-wrap: anywhere;
    line-height: 1.9;
  }
  .delivery-meta {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    column-gap: 12px;
  }
</style>
