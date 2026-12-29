<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :dialog-width="1020"
    :busy="busy"
    :navigation="original ? navigation : undefined"
    :title="title"
    :draft="draft"
    :change-labels="labels"
    :dirty="dirty"
    :tracking-ready="!loading"
    :save-changes="editableDraft ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="failed" message="加载失败，请关闭后重新打开核对" type="error" show-icon />
      <template v-else-if="isOpen && !loading">
        <a-space v-if="original" wrap class="summary">
          <a-tag v-if="view('status') && original.status">{{ states[original.status] }}</a-tag>
          <span v-for="key in sourceLabels" :key="key">{{ labels[key] }} {{ original[key] || '—' }}</span>
          <span v-if="view('excessQty') && original.excessQty != null">超裁 {{ original.excessQty }} 件</span>
        </a-space>
        <a-tabs v-model:active-key="tab">
          <a-tab-pane key="plan" tab="裁剪与拉布">
            <section v-if="!original" class="source">
              <a-space wrap>
                <a-input-search
                  v-model:value="keyword"
                  placeholder="制单号"
                  :maxlength="100"
                  :loading="searching"
                  :disabled="busy"
                  @search="loadSources"
                />
                <span>选择配码行或排产，自动带入日期与可裁件数</span>
              </a-space>
              <RecordTable
                :columns="sourceColumns"
                :table-id="TABLE_ID_CONST.BUSINESS.CUTTING_SOURCE"
                :row-key="sourceKey"
                :data-source="sources"
                :loading="searching"
                :pagination="false"
                :scroll="{ x: 'max-content', y: 182 }"
                size="small"
                bordered
              >
                <template #bodyCell="{ record, column }">
                  <a-button v-if="column.key === 'pick'" type="link" :disabled="busy" @click="pick(record)">{{
                    selected && sourceKey(selected) === sourceKey(record) ? '已选' : '选择'
                  }}</a-button>
                  <template v-else-if="column.dataIndex === 'scheduleNumber'">{{ record.scheduleNumber || '直接转入' }}</template>
                </template>
              </RecordTable>
            </section>
            <a-form layout="vertical" :model="draft" :disabled="busy" @finish="save">
              <div class="grid">
                <a-form-item v-for="key in editable.filter(view)" :key="key" :label="labels[key]" :required="['quantity', 'cutDate'].includes(key)">
                  <a-date-picker
                    v-if="key === 'cutDate'"
                    v-model:value="draft.cutDate"
                    value-format="YYYY-MM-DD"
                    :allow-clear="false"
                    :disabled="!writable(key)"
                  />
                  <a-input v-else-if="key === 'marker'" v-model:value.trim="draft.marker" :maxlength="64" :disabled="!writable(key)" />
                  <a-textarea v-else-if="key === 'remark'" v-model:value="draft.remark" :maxlength="500" :rows="2" :disabled="!writable(key)" />
                  <a-input-number
                    v-else-if="key === 'markerLength'"
                    v-model:value="draft.markerLength"
                    :string-mode="true"
                    :precision="3"
                    :min="'0.001'"
                    :max="'999999999.999'"
                    :disabled="!writable(key)"
                  />
                  <a-input-number v-else v-model:value="draft[key]" :precision="0" :min="1" :max="100000000" :disabled="!writable(key)" />
                </a-form-item>
              </div>
              <a-alert v-if="summary" :message="summary" type="info" show-icon />
              <InlineFields :unsaved="dirty" :disabled="!editableDraft || busy" />
            </a-form>
          </a-tab-pane>
          <a-tab-pane v-if="original && view('tickets')" key="cards" tab="扎包与扫码">
            <section v-if="original.status === 'APPROVED' && cardAccess.every(view)" class="scanner">
              <a-space wrap>
                <a-input
                  v-model:value.trim="ticketNo"
                  :disabled="busy"
                  :maxlength="18"
                  placeholder="扫码或选择工票"
                  @press-enter.prevent="run('scan')"
                />
                <a-button v-if="act('scan')" type="primary" :disabled="busy || !ticketNo" @click="run('scan')">扫码确认</a-button>
                <a-popconfirm v-if="act('unscan')" title="确认撤销这张工票的扫码记录？" @confirm="run('unscan')">
                  <a-button :disabled="busy || !ticketNo">撤销扫码</a-button>
                </a-popconfirm>
              </a-space>
              <a-space wrap>
                <template v-if="act('split')">
                  <a-input-number v-model:value="splitQty" :min="1" :precision="0" :disabled="busy" placeholder="拆出件数" />
                  <a-button :disabled="busy || !ticketNo || !splitQty" @click="run('split')">拆扎</a-button>
                </template>
                <template v-if="act('exception')">
                  <a-input v-model:value.trim="reason" :maxlength="300" :disabled="busy" placeholder="异常原因" />
                  <a-button :disabled="busy || !ticketNo || !reason" @click="run('exception')">登记异常卡</a-button>
                </template>
                <a-button v-if="act('restore')" :disabled="busy || !ticketNo" @click="run('restore')">恢复异常卡</a-button>
              </a-space>
            </section>
            <RecordTable
              row-key="id"
              :table-id="TABLE_ID_CONST.BUSINESS.CUTTING_LINES"
              :columns="cardColumns"
              :data-source="original.tickets || []"
              :pagination="false"
              :scroll="{ x: 'max-content', y: 360 }"
              size="small"
              bordered
            >
              <template #bodyCell="{ record, column }">
                <a v-if="column.dataIndex === 'ticketNo' && record.ticketStatus !== 'VOID'" @click="ticketNo = record.ticketNo">{{
                  record.ticketNo
                }}</a>
                <a-tag
                  v-else-if="column.dataIndex === 'ticketStatus'"
                  :color="record.ticketStatus === 'EXCEPTION' ? 'red' : record.ticketStatus === 'SCANNED' ? 'green' : undefined"
                  >{{ states[record.ticketStatus] }}</a-tag
                >
              </template>
            </RecordTable>
          </a-tab-pane>
        </a-tabs>
      </template>
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">{{ editableDraft ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editableDraft" type="primary" :loading="saving" :disabled="busy || !dirty || !extra.ready.value" @click="save">保存</a-button>
        <a-popconfirm
          v-for="action in mainActions"
          :key="action"
          :title="'确认' + actions[action] + '？'"
          :disabled="busy || dirty"
          @confirm="run(action)"
        >
          <a-button :danger="action === 'void'" :disabled="busy || dirty">{{ actions[action] }}</a-button>
        </a-popconfirm>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, nextTick, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { cuttingApi as api } from '/@/api/business/cutting/plan/plan-api';
  import type {
    CuttingPlan,
    CuttingAction,
    CuttingSource,
    CuttingFields,
    CuttingPayload,
    TicketAction,
  } from '/@/api/business/cutting/plan/plan-model';
  import {
    resource,
    access,
    editable,
    labels,
    states,
    actions,
    cardFields,
    cardAccess,
    bundleSummary,
    changes,
  } from '/@/constants/business/cutting/plan/plan-const';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const { can, view, write, act } = access(useUserStore());
  const extra = useInlineFields(resource);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const original = ref<CuttingPlan>(),
    draft = ref<CuttingFields>({}),
    selected = ref<CuttingSource>();
  const keyword = ref(''),
    sources = ref<CuttingSource[]>([]),
    tab = ref('plan');
  const ticketNo = ref(''),
    reason = ref(''),
    splitQty = ref<number>();
  const loading = ref(false),
    saving = ref(false),
    searching = ref(false),
    failed = ref(false),
    isOpen = ref(false);
  const busy = computed(() => loading.value || saving.value || searching.value);
  const title = computed(() => (original.value ? '裁剪计划 ' + (view('number') ? original.value.number || '' : '') : '新建裁剪计划'));
  const editableDraft = computed(
    () => !failed.value && !loading.value && (original.value ? can('update') && view('status') && original.value.status === 'DRAFT' : can('add'))
  );
  const writable = (key: string) => editableDraft.value && write(key, !original.value);
  const patch = computed(() => changes(draft.value, original.value, writable));
  const dirty = computed(() => editableDraft.value && (!!Object.keys(patch.value).length || extra.dirty.value));
  const summary = computed(() => (['actualQty', 'layers', 'ratio', 'bundleSize'].every(view) ? bundleSummary(draft.value) : ''));
  const sourceLabels = computed(() => (['mpsNumber', 'scheduleNumber', 'itemCode', 'color', 'sizeName'] as const).filter(view));
  const sourceColumns = computed(() => [
    ...[...sourceLabels.value, 'quantity', 'cutDate'].map((dataIndex) => ({
      dataIndex,
      key: dataIndex,
      title: dataIndex === 'quantity' ? '可裁件数' : labels[dataIndex],
      width: dataIndex.endsWith('Number') ? 200 : 125,
    })),
    { key: 'pick', title: '操作', width: 76 },
  ]);
  const cardColumns = computed(() =>
    cardFields
      .filter(view)
      .map((dataIndex) => ({
        dataIndex,
        key: dataIndex,
        title: labels[dataIndex],
        width: ['ticketNo', 'parentNo', 'scanTime'].includes(dataIndex) ? 200 : 120,
      }))
  );
  const mainActions = computed(() => {
    if (!original.value || failed.value || !view('status')) return [];
    const list: CuttingAction[] = original.value.status === 'DRAFT' ? ['approve', 'void'] : original.value.status === 'APPROVED' ? ['unapprove'] : [];
    return list.filter(act);
  });
  const sourceKey = (row: CuttingSource) => row.mpsLineId + '-' + (row.scheduleId ?? '');
  let sequence = 0;
  function close() {
    ++sequence;
    isOpen.value = false;
    original.value = undefined;
    draft.value = {};
    sources.value = [];
    selected.value = undefined;
    keyword.value = '';
    ticketNo.value = '';
    splitQty.value = undefined;
    reason.value = '';
    tab.value = 'plan';
  }
  async function requestClose() {
    if (!isOpen.value) return true;
    if (busy.value) return false;
    return panel.value?.requestClose() ?? false;
  }
  async function loadSources() {
    if (searching.value || !can('add')) return;
    searching.value = true;
    const token = sequence,
      session = captureSession();
    try {
      sources.value = [];
      selected.value = undefined;
      const { data } = await api.sources(keyword.value || undefined);
      if (token === sequence && isCurrentSession(session)) sources.value = data.filter((s) => !s.scheduleId || write('scheduleId', true));
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      searching.value = false;
    }
  }
  function pick(row: CuttingSource) {
    if (!can('add') || busy.value || !write('mpsLineId', true) || (row.scheduleId && !write('scheduleId', true))) return;
    selected.value = row;
    draft.value = { ...draft.value, cutDate: row.cutDate, quantity: row.quantity };
  }
  async function load(id?: Id) {
    loading.value = true;
    failed.value = false;
    const token = ++sequence,
      session = captureSession();
    try {
      const row = id ? (await api.detail(id)).data : undefined;
      if (token !== sequence || !isCurrentSession(session)) return;
      original.value = row;
      draft.value = row ? Object.fromEntries(editable.filter(view).map((k) => [k, row[k]])) : {};
      await extra.load(row?.id, row?.version, false, row, row ? can('update') && row.status === 'DRAFT' : can('add'));
      if (!id) await loadSources();
      if (token !== sequence || !isCurrentSession(session)) return;
      loading.value = false;
      await nextTick();
      panel.value?.resetChanges();
    } catch (e) {
      failed.value = true;
      errorReporter.captureError(e);
    } finally {
      loading.value = false;
    }
  }
  async function showModal(id?: Id) {
    if (busy.value || isOpen.value || !can('query')) return;
    if (!id) {
      const denied = ['mpsLineId', 'cutDate', 'quantity'].filter((k) => !write(k, true));
      if (denied.length) {
        message.warning('缺少新增权限 ' + denied.map((k) => labels[k]).join('、'));
        return;
      }
    }
    isOpen.value = true;
    await load(id);
  }
  function failure(error: unknown) {
    errorReporter.captureError(error);
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    if (e?.data?.code === 30004 || e?.data?.code === 30038 || (e?.data?.code == null && e?.response?.status !== 403)) {
      message.warning('结果未明或版本变化，请刷新核对后再操作');
      close();
      emit('reloadList');
    }
  }
  async function save() {
    if (busy.value || !isOpen.value || !editableDraft.value || !dirty.value) return false;
    saving.value = true;
    const token = sequence,
      session = captureSession();
    try {
      const row = original.value;
      if (!row && !selected.value) {
        message.warning('请选择一条制单配码或排产');
        return false;
      }
      if (!extra.validate()) return false;
      const payload: CuttingPayload = { ...patch.value };
      for (const key of editable) {
        if (key in payload && payload[key] == null) {
          message.warning('请填写' + labels[key]);
          return false;
        }
      }
      const config = extra.design.actionConfig();
      if (row) {
        await api.update(extra.attach({ ...payload, id: row.id, version: row.version }), config);
      } else {
        const source = selected.value!;
        if (!write('mpsLineId', true) || (source.scheduleId && !write('scheduleId', true))) return false;
        if (!payload.quantity || payload.quantity > source.quantity) {
          message.warning('计划件数超过可裁余量');
          return false;
        }
        await api.create(
          extra.attach({
            ...payload,
            mpsLineId: source.mpsLineId,
            scheduleId: source.scheduleId,
            sourceVersion: source.sourceVersion,
            remaining: source.quantity,
          }),
          config
        );
      }
      if (token !== sequence || !isCurrentSession(session)) return false;
      message.success('已保存裁剪计划');
      close();
      emit('reloadList');
      return true;
    } catch (e) {
      if (token === sequence && isCurrentSession(session)) failure(e);
      return false;
    } finally {
      saving.value = false;
    }
  }
  async function run(action: CuttingAction) {
    const row = original.value;
    if (!row || busy.value || dirty.value || failed.value || !act(action)) return;
    saving.value = true;
    const token = sequence,
      session = captureSession();
    try {
      const input: TicketAction = { id: row.id, version: row.version };
      if (!['approve', 'unapprove', 'void'].includes(action)) {
        if (!ticketNo.value) {
          message.warning('请扫描或选择工票');
          return;
        }
        input.ticketNo = ticketNo.value;
        if (action === 'split') input.splitQty = splitQty.value;
        if (action === 'exception') input.reason = reason.value;
      }
      await api.act(action, input);
      if (token !== sequence || !isCurrentSession(session)) return;
      message.success(actions[action] + '成功');
      ticketNo.value = '';
      reason.value = '';
      splitQty.value = undefined;
      emit('reloadList');
      if (action === 'approve') tab.value = 'cards';
      if (action === 'unapprove') tab.value = 'plan';
      await load(row.id);
    } catch (e) {
      if (token === sequence && isCurrentSession(session)) failure(e);
    } finally {
      saving.value = false;
    }
  }
  onBeforeUnmount(() => {
    ++sequence;
  });
  defineExpose({ showModal, requestClose, isOpen, busy, dirty });
</script>
<style scoped>
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(195px, 100%), 1fr));
    gap: 0 16px;
  }
  .grid :deep(.ant-input-number),
  .grid :deep(.ant-picker) {
    width: 100%;
  }
  .source,
  .scanner {
    display: grid;
    gap: 10px;
    margin-bottom: 14px;
    min-width: 0;
  }
  .summary {
    margin: 6px 0 10px;
    overflow-wrap: anywhere;
  }
</style>
