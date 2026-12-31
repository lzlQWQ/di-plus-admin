<template>
  <a-modal :open="true" width="min(1080px, 96vw)" title="选择制单成品批次" :mask-closable="false"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }" :style="{ top: '4dvh' }" @cancel="emit('cancel')">
    <div class="lot-picker">
      <a-input-search v-model:value.trim="keyword" aria-label="搜索成品批次" placeholder="搜索制单、批次、款号、规格或色码"
        :maxlength="100" allow-clear :loading="busy" @search="search" />
      <span>只列出当前仓库中可用量至少一件、已关联生产制单和货品规格的成品批次。双击可带入。</span>
      <a-alert v-if="failure" type="warning" show-icon :message="failure" />
      <RecordTable v-else :table-id="TABLE_ID_CONST.BUSINESS.MPS_SAMPLE_LOT" row-key="value" :columns="displayColumns"
        @column-visibility="lotAnchors.changed" :data-source="rows"
        :custom-row="list.table.customRow" :record-view="list.table.recordView" :loading="busy" size="small" bordered
        :scroll="{ x: 'max-content', y: 'min(42dvh, 440px)' }" :pagination="false">
        <template #bodyCell="{ text }">{{ text || '—' }}</template>
        <template #emptyText>没有符合条件的批次，请检查仓库、可用数量或来源权限</template>
      </RecordTable>
      <span role="status">显示 {{ rows.length }} 条{{ rows.length >= 100 ? '，最多列出 100 条，请缩小搜索范围' : '' }}</span>
    </div>
    <template #footer>
      <a-space wrap class="actions">
        <a-button @click="emit('cancel')">取消</a-button>
        <a-button type="primary" :disabled="busy || !list.single || !allowed()" @click="apply(list.single)">带入所选</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { mpsSampleApi as api } from '/@/api/business/mps/sample/sample-api';
  import type { Lot } from '/@/api/business/mps/sample/sample-model';
  import type { Id } from '/@/types/id';
  import { labelKey, lotFields, titles } from '/@/constants/business/mps/sample/sample-const';
  import { lotIssue, useSampleAccess, validId } from '../access';
  import { useSampleColumns } from '../references';

  const props = defineProps<{ warehouseId: Id; creating: boolean }>();
  const emit = defineEmits<{ cancel: []; select: [lot: Lot] }>();
  const { view, write, canBrowse } = useSampleAccess();
  const allowed = () => canBrowse() && view('quantity') && write('lotId', props.creating) && validId(props.warehouseId);
  const rows = ref<Lot[]>([]);
  const keyword = ref('');
  const busy = ref(false);
  const failure = ref('');
  const columns = computed(() => [...lotFields.filter(view), ...(view('quantity') ? ['available'] : [])].map((field) => ({
    title: titles[field], dataIndex: labelKey(field), width: field.endsWith('Id') ? 182 : 112, ellipsis: true,
  })));
  const lotAnchors = useReferenceAnchors();
  const references = useSampleColumns('batch', () => rows.value, view, key =>
    !busy.value && !failure.value && allowed() && lotAnchors.visible(key));
  const displayColumns = computed(() => [...columns.value, ...references.value]);
  const list = useRecordList<Lot>(() => rows.value, { key: row => row.value, disabled: () => busy.value || !allowed(), open: apply });
  let generation = 0;
  async function search() {
    const session = captureSession();
    const token = ++generation;
    list.clear();
    list.locate(undefined);
    rows.value = [];
    failure.value = '';
    busy.value = false;
    if (!allowed()) return;
    busy.value = true;
    try {
      const { data } = await api.lots({ warehouseId: props.warehouseId, keyword: keyword.value || undefined });
      if (token !== generation || !isCurrentSession(session) || !allowed()) return;
      const available = data.filter(row => !lotIssue(row, view));
      if (new Set(available.map(row => row.value)).size !== available.length) throw new Error('成品批次重复');
      rows.value = available;
    } catch {
      if (token === generation && isCurrentSession(session)) failure.value = '批次查询失败，请重新搜索';
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  async function apply(row?: Lot) {
    if (!row || !allowed() || busy.value || !rows.value.includes(row) || lotIssue(row, view)) return;
    const session = captureSession();
    const token = ++generation;
    busy.value = true;
    try {
      const { data } = await api.lots({ warehouseId: props.warehouseId, selectedId: row.value });
      if (token !== generation || !isCurrentSession(session) || !allowed()) return;
      const matches = data.filter(item => item.value === row.value);
      const current = matches[0];
      if (matches.length !== 1 || lotIssue(current, view) || current.available !== row.available ||
        lotFields.some(key => Reflect.get(current, key) !== Reflect.get(row, key) ||
          Reflect.get(current, labelKey(key)) !== Reflect.get(row, labelKey(key)))) {
        message.warning('批次或可用量已变化，请重新核对');
        await search();
        return;
      }
      emit('select', current);
    } catch {
      if (token === generation && isCurrentSession(session)) message.warning('未能核对成品批次，请重新选择');
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  watch([() => props.warehouseId, allowed], search, { immediate: true });
  onBeforeUnmount(() => generation++);
</script>
<style scoped>
  .lot-picker { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .actions { display: flex; justify-content: flex-start; }
</style>
