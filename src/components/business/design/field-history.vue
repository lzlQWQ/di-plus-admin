<template>
  <section v-if="allowed" class="field-history">
    <a-button :aria-expanded="open" @click="toggle">
      <template #icon><HistoryOutlined /></template>{{ open ? '收起变更记录' : '动态字段变更记录' }}
    </a-button>
    <template v-if="open">
      <p class="hint">按时间倒序展示有权查看的字段及变更前后值的数量。行标记仅用于区分本次变更中的明细。</p>
      <a-timeline v-if="events.length">
        <a-timeline-item v-for="event in events" :key="event.id">
          <strong>{{ event.operation }}</strong> · {{ event.operatorName || '未记录操作人' }}
          <div class="time">{{ event.occurTime }}</div>
          <div v-for="(change, index) in event.changes" :key="index" class="change">
            <span>{{ change.section }}{{ change.row }} · {{ change.title }}</span>
            <span class="count">{{ change.beforeCount }} 项 → {{ change.afterCount }} 项</span>
          </div>
        </a-timeline-item>
      </a-timeline>
      <a-alert v-if="failed" show-icon type="warning" message="变更记录加载失败，请重试。" />
      <a-empty v-else-if="!busy && !events.length && !before" description="暂无可见的动态字段变更" />
      <a-button v-if="busy || failed || before" :loading="busy" @click="load">{{ failed ? '重试' : '加载更早记录' }}</a-button>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { HistoryOutlined } from '@ant-design/icons-vue';
  import { dataChangeLogApi, type FieldHistoryEvent } from '/@/api/support/data-change-log-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { canReadFieldHistory, type Module } from './modules';
  import { published } from './published';

  const props = defineProps<{ resource: Module; recordId: Id; version?: number }>();
  const user = useUserStore();
  const allowed = computed(() => !!props.recordId && canReadFieldHistory(props.resource, user));
  const open = ref(false);
  const events = ref<ReturnType<typeof displayEvent>[]>([]);
  const before = ref<Id>();
  const busy = ref(false);
  const failed = ref(false);
  let generation = 0;

  // 只保留展示所需的计数和标题。不能以明细主键、字段编码或历史原值代替名称。
  function displayEvent(event: FieldHistoryEvent) {
    const markers = new Map<Id, number>();
    const changes = event.changes.map(({ section, title, rowId, beforeCount, afterCount }) => {
      if (rowId && !markers.has(rowId)) markers.set(rowId, markers.size + 1);
      return { section, title, row: rowId ? '（行 ' + markers.get(rowId) + '）' : '', beforeCount, afterCount };
    });
    return { id: event.id, operatorName: event.operatorName, operation: event.operation, occurTime: event.occurTime, changes };
  }
  function reset() {
    generation++;
    open.value = false;
    events.value = [];
    before.value = undefined;
    failed.value = false;
    busy.value = false;
  }
  watch(
    // 目录授权收窄时 Map 会原地更新。旧摘要的标题和计数须随授权或本来源发布一起失效。
    [allowed, () => props.resource, () => props.recordId, () => user.sessionGeneration, () => user.permissionVersion,
      () => user.fieldPermissionMap, () => user.fieldPermissions, () => published.value[props.resource]],
    reset
  );
  onBeforeUnmount(reset);
  watch(() => props.version, () => {
    if (!open.value || !allowed.value) return;
    // 同一记录保存后先保留已展开内容，等最新一页返回再替换，避免编辑区暂时跳到顶部。
    generation++;
    before.value = undefined;
    busy.value = false;
    void load();
  });

  function toggle() {
    if (open.value) return reset();
    if (!allowed.value) return;
    open.value = true;
    void load();
  }
  async function load() {
    if (!open.value || busy.value || !canReadFieldHistory(props.resource, user)) return;
    const { recordId, resource } = props;
    const session = captureSession();
    const token = ++generation;
    const valid = () =>
      token === generation &&
      isCurrentSession(session) &&
      recordId === props.recordId &&
      resource === props.resource &&
      canReadFieldHistory(resource, user);
    failed.value = false;
    busy.value = true;
    try {
      const { data } = await dataChangeLogApi.fieldHistory(resource, recordId, before.value);
      if (!valid()) return;
      if (before.value) events.value.push(...data.items.map(displayEvent));
      else events.value = data.items.map(displayEvent);
      before.value = data.next;
    } catch {
      if (!valid()) return;
      failed.value = true;
    } finally {
      if (token === generation) busy.value = false;
    }
  }
</script>

<style scoped>
  .field-history {
    margin-bottom: 16px;
    overflow-wrap: anywhere;
  }
  .time,
  .hint {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .hint {
    margin-block: 12px 20px;
  }
  .change {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin-top: 4px;
  }
  .count {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
