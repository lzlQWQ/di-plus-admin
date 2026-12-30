<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :navigation="navigation"
    :title="(readError ? '已保存' : original ? '查看 / 编辑' : '新建') + (pattern ? '版单与版型' : '工艺库')"
    :busy="busy"
    :dirty="dirty"
    :draft="draft"
    :save-changes="editable && !uncertainSave ? save : undefined"
    :change-labels="labels"
    :dialog-width="1160"
    @close="close"
  >
    <a-alert v-if="readError" type="warning" :message="readError" show-icon />
    <a-spin v-else :spinning="loading">
      <a-form v-if="isOpen && !loading" layout="vertical" :model="draft" class="pattern-form" :disabled="busy" :inert="saving || undefined" @finish="save">
        <a-alert v-if="uncertainSave" type="warning" message="保存结果未明，请关闭后刷新列表核对再操作。" show-icon />
        <a-alert v-if="original && !editable" type="info" message="当前资料只读。已审版单须先撤审，工时已审时还须撤审工时。" />
        <a-collapse v-model:active-key="opened">
          <a-collapse-panel key="main" header="基本资料">
            <a-row :gutter="16">
              <a-col v-for="key in main.filter(view)" :key="key" :xs="24" :sm="12" :md="8">
                <a-form-item :label="labels[key]" :required="required.includes(key)" :data-change-field="key">
                  <ItemPicker
                    v-if="key === 'itemId' && writable(key)"
                    :value="draft.itemId"
                    :label="draft.itemCode"
                    kind="productionOrder"
                    show-code
                    :show-name="false"
                    :disabled="busy"
                    @pick="pick"
                  />
                  <a-input v-else-if="key === 'itemId'" :value="draft.itemCode" disabled />
                  <FileUpload
                    v-else-if="key === 'paperId'"
                    :default-file-list="draft.paper ? [draft.paper] : []"
                    :show-upload-btn="writable(key) && user.hasPermission('support:file:upload') && !draft.paper"
                    :disabled="!writable(key)"
                    :max-upload-size="1"
                    :max-size="20"
                    list-type="text"
                    button-text="上传样板"
                    @pending="uploading = $event"
                    @change="paper"
                  />
                  <a-textarea v-else-if="key === 'remark'" v-model:value="draft.remark" :maxlength="500" :disabled="!writable(key)" />
                  <a-input
                    v-else
                    v-model:value.trim="draft[key]"
                    :placeholder="key === 'patternCode' ? '公司启用自动版号时可留空' : ''"
                    :maxlength="key === 'patternCode' || key === 'revision' ? 48 : 80"
                    :disabled="!writable(key)"
                  />
                </a-form-item>
              </a-col>
            </a-row>
            <ReferenceValues v-if="pattern && draft.itemId && view('itemId')" source="productItem" label="款号"
              :id="draft.itemId" :enabled="isOpen && can('query') && !loading" />
            <ReferenceValues v-if="pattern && draft.bankId && view('bankId')" source="productCraftBank" label="工艺库"
              :id="draft.bankId" :enabled="isOpen && can('query') && !loading" />
            <InlineFields :unsaved="dirty" :disabled="!editable || busy" />
          </a-collapse-panel>
        </a-collapse>
        <a-tabs v-if="visibleGroups.length || historyAllowed" v-model:active-key="tab">
          <a-tab-pane v-for="group in visibleGroups" :key="group" :tab="labels[group]">
            <div v-if="group === 'actions'" class="toolbar">
              标准秒数按单次秒数 × 频次计算，工价按所选单位换算。保存后自动更新计算结果。
              <span v-if="hasReviewedNode">已审节点组锁定，所有组审完或全部撤审后才可继续按公司规则审核。</span>
            </div>
            <RecordTable
              :ref="(value) => setTable(group, value)"
              :row-key="rowKey"
              :table-id="tableId(group)"
              :columns="lineColumns(group)"
              :data-source="draft[group] ?? []"
              :pagination="false"
              :scroll="{ x: 'max-content', y: 'clamp(210px, 40dvh, 420px)' }"
              size="small"
              bordered
              @local-rows="(lines: Line[]) => syncVisible(group, lines)"
            >
              <template #action>
                <a-button v-if="canAppend(group)" :disabled="busy || (draft[group]?.length ?? 0) >= 200" @click="add(group)">新增行</a-button>
                <a-button v-if="tables[group]?.hasQuery" @click="tables[group]?.reset()">重置筛选与排序</a-button>
                <RowSettings :group="group" :disabled="busy || dirty" />
                <template v-if="group === 'actions' && nodeActionAllowed">
                  <a-select
                    v-model:value="chosenNode"
                    :options="nodes"
                    :disabled="busy || dirty"
                    style="width: 220px; max-width: 100%"
                    placeholder="选择已保存的工艺节点"
                  />
                  <a-popconfirm
                    :title="(selectedNode?.approved ? '撤审' : '审核') + '「' + selectedNode?.node + '」全部 ' + selectedNode?.count + ' 行动作？'"
                    :disabled="!canSubmitNode"
                    @confirm="reviewNode"
                  >
                    <a-button :disabled="!canSubmitNode">{{ selectedNode?.approved ? '撤审节点组' : '审核节点组' }}</a-button>
                  </a-popconfirm>
                  <span v-if="dirty">请先保存修改，再审核节点组。</span>
                  <span v-else-if="selectedNode && !nodeVisible">筛选隐藏了该节点的动作，重置筛选后可审核整组。</span>
                </template>
              </template>
              <template #bodyCell="{ record, column }">
                <span v-if="column.key === 'position'">{{ rowNumbers[group](record) }}</span>
                <RowCell
                  v-else-if="column.dynamic"
                  :rows="[record]"
                  :item="column.dynamic"
                  :group="group"
                  :editable="writable(group) && !record.nodeApproved && !busy"
                />
                <a-button
                  v-else-if="column.key === 'remove'"
                  type="link"
                  danger
                  :disabled="busy || record.nodeApproved"
                  @click="remove(group, record)"
                  >删除</a-button
                >
                <span
                  v-else-if="
                    column.key === 'nodeApproved' ||
                    record.nodeApproved ||
                    !writable(group) ||
                    !writable(column.key) ||
                    computedKeys.includes(column.key)
                  "
                  >{{ cellText(record, column.key) }}</span
                >
                <DecimalNumber
                  v-else-if="decimals.includes(column.key)"
                  v-model:value="record[column.key]"
                  :min="0"
                  :precision="5"
                  style="width: 100%"
                />
                <EnumSelect v-else-if="column.key === 'rateUnit'" v-model:value="record.rateUnit" :options="units" :disabled="busy" />
                <a-input v-else v-model:value="record[column.key]" :maxlength="80" />
              </template>
            </RecordTable>
          </a-tab-pane>
          <a-tab-pane v-if="historyAllowed" key="history" tab="变更记录">
            <a-button v-if="historyFailed" @click="loadHistory">重新加载变更记录</a-button>
            <a-list v-else :data-source="logs" :loading="historyLoading"
              ><template #renderItem="{ item }"
                ><a-list-item>{{ item.time?.replace('T', ' ') }} {{ item.action }}</a-list-item></template
              ></a-list
            >
          </a-tab-pane>
        </a-tabs>
        <ArchiveSummary v-if="summary.length" :fields="summary" />
      </a-form>
    </a-spin>
    <template #footer
      ><a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" data-design-button="保存" type="primary" :loading="saving" :disabled="busy || uncertainSave || !extra.ready.value" @click="save"
          >保存</a-button
        >
      </a-space></template
    >
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, ref, shallowReactive, shallowRef, nextTick, onBeforeUnmount, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';
  import { refreshSaved } from '../refresh-saved';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { RecordNavigation, RecordTableHandle } from '/@/components/framework/record-list';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { useSourceRowNumber } from '/@/components/business/design/detail-page';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import { patternApi } from '/@/api/business/product/pattern/pattern-api';
  import type { PatternResource, PatternVO, PatternData, Group, Line } from '/@/api/business/product/pattern/pattern-model';
  import {
    access,
    labels,
    columns,
    groups,
    nodeGroups,
    main,
    audit,
    display,
    computedKeys,
    decimals,
    units,
    changes,
    uncertain,
  } from '/@/constants/business/product/pattern/pattern-const';
  const props = defineProps<{ resource: PatternResource; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore(),
    api = patternApi(props.resource),
    pattern = props.resource === 'productPattern';
  const { can, view, write } = access(props.resource, user);
  const extra = useInlineFields(props.resource),
    rows = useRowColumns(extra.design);
  const panel = ref<InstanceType<typeof RecordPanel>>(),
    isOpen = ref(false),
    saving = ref(false),
    loading = ref(false),
    uploading = ref(false);
  const opened = ref(['main']),
    original = ref<PatternVO>(),
    draft = ref<PatternData>({}),
    tab = ref<string>();
  const readError = ref('');
  const uncertainSave = ref(false);
  let historySeq = 0;
  const logs = ref<{ time: string; action: string }[]>();
  const historyLoading = ref(false);
  const historyFailed = ref(false);
  const busy = computed(() => saving.value || loading.value || uploading.value);
  const editable = computed(
    () =>
      isOpen.value &&
      !readError.value &&
      !loading.value &&
      (original.value ? can('update') && original.value.approved === false && (!pattern || original.value.ieApproved === false) : can('add'))
  );
  const chosenNode = ref<Id>();
  const tables = shallowReactive<Partial<Record<Group, RecordTableHandle>>>({});
  function setTable(group: Group, table: unknown) {
    if (table) tables[group] = table as RecordTableHandle;
    else delete tables[group];
  }
  const rowNumbers = {
    actions: useSourceRowNumber(computed(() => draft.value.actions ?? [])),
    sizes: useSourceRowNumber(computed(() => draft.value.sizes ?? [])),
  };
  const visibleActions = shallowRef<Line[]>([]);
  function syncVisible(group: Group, lines: Line[]) {
    if (group === 'actions') visibleActions.value = lines;
  }
  const nodes = computed(() => nodeGroups(original.value?.actions ?? []));
  const hasReviewedNode = computed(() => nodes.value.some((node) => node.approved));
  const selectedNode = computed(() => nodes.value.find((group) => group.value === chosenNode.value));
  const nodeVisible = computed(() => {
    const selected = selectedNode.value;
    return !!selected && visibleActions.value.filter((row) => row.id && row.node === selected.node).length === selected.count;
  });
  const writable = (key: string) =>
    editable.value && !(hasReviewedNode.value && ['itemId', 'patternCode', 'revision'].includes(key)) && write(key, !original.value);
  const required = pattern ? ['name', 'itemId', 'revision'] : ['name'];
  const visibleGroups = computed(() => groups.filter(view));
  const historyAllowed = computed(() => !!original.value && can('history'));
  const summary = computed(() =>
    original.value ? audit.filter(view).map((key) => ({ key, title: labels[key], text: display(original.value!, key) ?? '—' })) : []
  );
  const patch = computed(() => changes(draft.value, original.value, writable, rows.patch));
  const dirty = computed(() => editable.value && (!!Object.keys(patch.value).length || extra.dirty.value));
  const nodeActionAllowed = computed(
    () =>
      original.value?.approved === false &&
      (!pattern || original.value.ieApproved === false) &&
      (can('approveNode') || can('unapproveNode')) &&
      view('nodeApproved') &&
      columns.actions.every(view) &&
      nodes.value.length > 0
  );
  const canSubmitNode = computed(
    () =>
      nodeActionAllowed.value &&
      !uncertainSave.value &&
      !!selectedNode.value &&
      nodeVisible.value &&
      !busy.value &&
      !dirty.value &&
      can(selectedNode.value.approved ? 'unapproveNode' : 'approveNode')
  );
  async function reviewNode() {
    const row = original.value,
      group = selectedNode.value;
    if (!row || !group || !canSubmitNode.value) return;
    const session = captureSession(),
      token = seq;
    saving.value = true;
    try {
      const update = group.approved ? api.unapproveNode : api.approveNode;
      await update({ id: row.id, version: row.version, lineId: group.value });
      if (token !== seq || !isCurrentSession(session)) return;
      message.success(group.approved ? '节点组已撤审' : '节点组已审核');
      close();
      emit('reloadList');
    } catch (error) {
      if (token !== seq || !isCurrentSession(session)) return;
      errorReporter.captureError(error);
      if (uncertain(error)) {
        message.warning('结果未明，请重新打开核对节点组状态');
        close();
        emit('reloadList');
      }
    } finally {
      saving.value = false;
    }
  }
  provideRowSheet(
    () => draft.value,
    writable,
    () => original.value
  );
  function cellText(row: Line, key: keyof Line) {
    if (key === 'nodeApproved') return row.nodeApproved ? '已审' : row.id ? '待审' : '未保存';
    if (key === 'rateUnit') return units.find((x) => x.value === row.rateUnit)?.desc ?? '—';
    if (decimals.includes(key) || computedKeys.includes(key)) return displayDecimal(row[key]);
    return String(row[key] ?? '—');
  }
  const tableId = (group: Group) =>
    !pattern
      ? TABLE_ID_CONST.BUSINESS.PRODUCT_CRAFT_BANK_ACTIONS
      : group === 'actions'
      ? TABLE_ID_CONST.BUSINESS.PRODUCT_PATTERN_ACTIONS
      : TABLE_ID_CONST.BUSINESS.PRODUCT_PATTERN_SIZES;
  const rowKey = (row: Line) => row.id ?? row.localKey!;
  const canAppend = (group: Group) => writable(group) && columns[group].every((key) => computedKeys.includes(key) || writable(key));
  function lineVisible(key: string) {
    if (!view(key)) return false;
    if (!computedKeys.includes(key)) return true;
    return ['actions', 'frequency', 'seconds'].every(view) && (key !== 'price' || ['rate', 'rateUnit'].every(view));
  }
  function lineColumns(group: Group) {
    return [
      { key: 'position', dataIndex: 'position', title: '行号', width: 66, fixed: 'left', headerQuery: false },
      ...(group === 'actions' && view('nodeApproved')
        ? [
            {
              key: 'nodeApproved',
              dataIndex: 'nodeApproved',
              title: labels.nodeApproved,
              width: 115,
              headerValue: (row: Line) => cellText(row, 'nodeApproved'),
            },
          ]
        : []),
      ...columns[group].filter(lineVisible).map((key) => ({
        key,
        dataIndex: key,
        title: labels[key],
        width: 145,
        configurable: computedKeys.includes(key) || !writable(group) || !writable(key),
        customCell: () => ({ 'data-field': key }),
        headerValue: (row: Line) => cellText(row, key),
        headerCompare: decimals.includes(key) || computedKeys.includes(key) ? compareNumber : undefined,
      })),
      ...rows.columns(group).map((column) => ({ ...column, customCell: () => ({ 'data-field': column.dataIndex }) })),
      ...(canAppend(group) ? [{ key: 'remove', dataIndex: 'remove', title: '操作', width: 88, fixed: 'right', headerQuery: false }] : []),
    ];
  }
  let seq = 0,
    local = 0;
  async function reveal(group: Group, at: number, field: string) {
    const row = draft.value[group]?.[at];
    if (!row) return;
    tab.value = group;
    await nextTick();
    if (!isOpen.value || tab.value !== group || row !== draft.value[group]?.[at] || !writable(group)) return;
    tables[group]?.reset();
    await tables[group]?.focusRow(rowKey(row), field);
  }
  function add(group: Group) {
    if (!canAppend(group) || busy.value) return;
    const lines = draft.value[group] ?? [];
    if (lines.length >= 200) {
      message.warning('每组最多 200 行');
      return;
    }
    draft.value[group] = [...lines, { localKey: 'draft-' + ++local }];
    void reveal(group, lines.length, columns[group][0]);
  }
  function remove(group: Group, row: Line) {
    if (!busy.value && canAppend(group) && !row.nodeApproved) draft.value[group] = draft.value[group]?.filter((r) => rowKey(r) !== rowKey(row));
  }
  function pick(id: Id, code: string) {
    draft.value.itemId = id;
    draft.value.itemCode = code;
  }
  function paper(files: UploadPreviewFile[]) {
    if (!writable('paperId')) return;
    draft.value.paper = files[0];
    draft.value.paperId = files[0]?.id;
  }
  async function loadHistory() {
    const id = original.value?.id;
    if (!id || !isOpen.value || loading.value || tab.value !== 'history' || !historyAllowed.value || historyLoading.value || logs.value) return;
    const token = seq;
    const session = captureSession();
    const request = ++historySeq;
    const current = () => request === historySeq && token === seq && original.value?.id === id && isCurrentSession(session) && historyAllowed.value;
    historyLoading.value = true;
    historyFailed.value = false;
    try {
      const { data } = await api.history(id);
      if (current()) logs.value = data;
    } catch (error) {
      if (!current()) return;
      historyFailed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (request === historySeq && token === seq) historyLoading.value = false;
    }
  }
  watch([tab, loading, historyAllowed], () => {
    if (!historyAllowed.value) logs.value = undefined;
    else void loadHistory();
  });
  function close() {
    ++seq;
    extra.discardLoad();
    chosenNode.value = undefined;
    visibleActions.value = [];
    isOpen.value = false;
    draft.value = {};
    original.value = undefined;
    logs.value = undefined;
    historyLoading.value = historyFailed.value = false;
  }
  async function requestClose() {
    if (!isOpen.value) return true;
    if (busy.value) return false;
    return panel.value?.requestClose() ?? false;
  }
  function unavailable(reason: string) {
    readError.value = reason;
    chosenNode.value = undefined;
    visibleActions.value = [];
    original.value = undefined;
    draft.value = {};
    logs.value = undefined;
    historySeq++;
    historyLoading.value = historyFailed.value = false;
  }

  async function fill(row?: PatternVO, retain = false) {
    const chosen = retain ? chosenNode.value : undefined;
    original.value = row;
    chosenNode.value = nodes.value.some((group) => group.value === chosen)
      ? chosen
      : nodes.value.find((group) => can(group.approved ? 'unapproveNode' : 'approveNode'))?.value;
    draft.value = row ? JSON.parse(JSON.stringify(row)) : { actions: [], sizes: [] };
    if (!retain || !(visibleGroups.value.some((g) => g === tab.value) || (tab.value === 'history' && historyAllowed.value))) {
      tab.value = visibleGroups.value[0] ?? 'history';
    }
    historySeq++;
    logs.value = undefined;
    historyLoading.value = historyFailed.value = false;
    if (retain) void loadHistory();
    const edit = row ? can('update') && row.approved === false && (!pattern || row.ieApproved === false) : can('add');
    await extra.load(row?.id, row?.version, false, row, edit, retain);
  }

  async function showModal(id?: Id, copied = false) {
    if (busy.value || isOpen.value || !can('query')) return;
    if (!id && !copied) {
      const missing = required.filter((key) => !write(key, true));
      if (missing.length) {
        message.warning('缺少新增填写权：' + missing.map((k) => labels[k]).join('、'));
        return;
      }
    }
    const token = ++seq,
      session = captureSession(),
      active = () => token === seq && isCurrentSession(session);
    loading.value = true;
    isOpen.value = true;
    readError.value = '';
    uncertainSave.value = false;
    opened.value = ['main'];
    try {
      if (copied) {
        await refreshSaved<PatternVO>({
          id, current: active, canQuery: () => can('query'), extra, unavailable,
          read: async (key) => (await api.detail(key)).data,
          apply: (detail) => fill(detail),
        });
      } else {
        const row = id ? (await api.detail(id)).data : undefined;
        if (!active()) return;
        if (id && row?.id !== id) throw new Error('未取得当前记录，请刷新列表核对');
        await fill(row);
      }
      if (!active()) return;
      loading.value = false;
      await nextTick();
      if (active()) panel.value?.resetChanges();
    } catch (error) {
      if (active()) {
        errorReporter.captureError(error);
        close();
      }
    } finally {
      loading.value = false;
    }
  }
  async function save() {
    if (!editable.value || busy.value || uncertainSave.value || !can('query')) return false;
    saving.value = true;
    const session = captureSession(),
      token = seq;
    try {
      const missing = required.find((k) => !Reflect.get(draft.value, k) && writable(k));
      if (missing) {
        opened.value = ['main'];
        message.warning('请填写' + labels[missing]);
        return false;
      }
      for (const g of visibleGroups.value) {
        if (!writable(g)) continue;
        for (const [at, row] of (draft.value[g] ?? []).entries()) {
          if (row.nodeApproved) continue;
          const field = columns[g].find((key) => !computedKeys.includes(key) && writable(key) && !row[key]?.trim());
          if (field) {
            void reveal(g, at, field);
            message.warning(labels[g] + '第 ' + (at + 1) + ' 行请填写' + labels[field]);
            return false;
          }
        }
      }
      const problem = rows.missing(draft.value, original.value, writable);
      if (problem) {
        const group = visibleGroups.value.find((g) => g === problem.group);
        if (group) void reveal(group, problem.index, problem.code);
        message.warning(problem.message);
        return false;
      }
      if (!extra.validate()) return false;
      const before = original.value;
      if (!dirty.value && before) {
        message.info('没有需要保存的修改');
        return true;
      }
      const config = extra.design.actionConfig();
      const restore = panel.value?.captureScroll?.();
      let id = before?.id;
      if (before) await api.update(extra.attach({ ...patch.value, id: before.id, version: before.version }), config);
      else id = (await api.create(extra.attach(patch.value), config))?.data;
      const current = () => token === seq && isOpen.value && isCurrentSession(session);
      if (!current()) return false;
      message.success('已保存');
      emit('reloadList', id);
      return await refreshSaved<PatternVO>({
        id, previousVersion: before?.version, current, canQuery: () => can('query'), extra, unavailable,
        panel: panel.value, restore,
        read: async (key) => (await api.detail(key)).data,
        apply: (row) => fill(row, true),
      });
    } catch (error) {
      if (token === seq && isCurrentSession(session)) {
        errorReporter.captureError(error);
        if (uncertain(error)) {
          message.warning('保存结果未明，请刷新核对后再操作');
          uncertainSave.value = true;
          emit('reloadList');
        }
      }
      return false;
    } finally {
      saving.value = false;
    }
  }
  onBeforeUnmount(() => {
    ++seq;
  });
  defineExpose({ showModal, requestClose, isOpen, busy, dirty });
</script>
<style scoped>
  .pattern-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap, 16px);
    min-width: 0;
  }
  .toolbar {
    margin-bottom: 12px;
  }
</style>
