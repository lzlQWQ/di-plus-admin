<template>
  <RecordPanel
    ref="panel"
    :open="open"
    title="外部已办记录"
    :navigation="navigation"
    :busy="busy"
    :draft="draft"
    :change-labels="labels"
    :dirty="!!changes && (!review || !!review.differences.length)"
    :tracking-ready="!!record && !loading"
    :save-changes="editable && !recovery ? save : undefined"
    @close="close(refreshOnClose)"
  >
    <div v-if="loading" class="loading" role="status"><a-spin /> 正在加载外部记录…</div>
    <div v-else-if="recovery" class="review">
      <div v-if="reading" class="loading" role="status"><a-spin /> 正在核对访问权限和最新记录…</div>
      <template v-else-if="review && latest">
        <h3>核对本次修改 · 最新本地版本 {{ latest.version }}</h3>
        <p v-if="latest.withdrawn" role="alert">来源已撤回，当前仅可核对。请由来源系统恢复后重新读取。</p>
        <p v-else-if="review.unmatched" role="alert">
          无法确认原明细与最新记录的对应关系。本次输入仅供核对，请记下修改后关闭窗口，重新打开最新记录。
        </p>
        <p v-else-if="!review.differences.length" role="status">最新记录已包含本次修改，无需再次提交。</p>
        <p v-else role="status">
          {{ recovery === 'conflict' ? '记录已变化。' : '已重新读取记录。' }}只列出与最新值不同的修改，其他内容沿用最新值。继续编辑不会自动保存。
          <strong v-if="review.pending">还有 {{ review.pending }} 处同时被修改，请逐项选择。</strong>
        </p>
        <section v-for="entry in review.differences" :key="entry.key" class="difference">
          <strong>{{ entry.label }}</strong>
          <dl class="facts">
            <div>
              <dt>最新值</dt>
              <dd>{{ entry.latest }}</dd>
            </div>
            <div>
              <dt>本次输入</dt>
              <dd>{{ entry.mine }}</dd>
            </div>
          </dl>
          <a-radio-group v-if="entry.conflict && !latest.withdrawn && !review.unmatched" v-model:value="choices[entry.key]" :aria-label="entry.label">
            <a-radio value="latest">用最新值</a-radio>
            <a-radio value="mine">保留本次输入</a-radio>
          </a-radio-group>
        </section>
      </template>
      <p v-else role="alert">
        {{ recovery === 'saved' ? '更正已保存。' : recovery === 'conflict' ? '记录或权限已变化。' : '请求结果未知。' }}{{ readFailed ? '未能读取最新记录。' : '' }}
        输入仅保留在本窗口，请重新读取后核对，系统不会自动重发。
      </p>
    </div>
    <a-empty v-else-if="!record" description="无法加载记录，请重试或确认权限">
      <a-button @click="load">重试</a-button>
    </a-empty>
    <div v-else ref="body">
      <RecordSection :title="module.title">
        <template #meta>
          <a-tag :color="record.withdrawn ? 'default' : 'success'">{{ record.withdrawn ? '来源已撤回' : '来源有效' }}</a-tag>
          <a-tag v-if="record.localEdited" color="processing">本地已更正</a-tag>
          <strong v-if="view('docNo')" class="value">{{ record.docNo }}</strong>
          <span v-if="view('sourceVersion')" class="value">来源版本 {{ record.sourceVersion ?? '—' }}</span>
        </template>
        <p class="notice">{{ notice }}</p>
      </RecordSection>
      <a-tabs v-model:active-key="tab" :class="{ 'facts-only': !lineColumns.length }">
        <a-tab-pane key="main" tab="来源信息">
          <a-form v-if="mayEdit && mainFields.length" :model="draft" layout="vertical" class="main-fields" @submit.prevent>
            <a-form-item
              v-for="field in mainFields"
              :key="field"
              :label="labels[field]"
              :name="field"
              :data-change-field="field"
              :class="{ wide: field === 'title' && !mainFields.includes('referenceNo') }"
              :required="field !== 'referenceNo' && writable(field)"
              :help="help(field)"
              :validate-status="help(field) ? 'error' : undefined"
            >
              <a-date-picker
                v-if="field === 'completedAt'"
                v-model:value="draft.completedAt"
                show-time
                popup-class-name="external-record-time"
                value-format="YYYY-MM-DD HH:mm:ss"
                style="width: 100%"
                :disabled="saving || !writable(field)"
                :aria-label="labels[field]"
              />
              <a-input
                v-else
                v-model:value="draft[field]"
                :disabled="saving || !writable(field)"
                :aria-label="labels[field]"
                :maxlength="field === 'title' ? 120 : 100"
                :placeholder="receipt && field === 'docNo' ? '填写回执编号' : undefined"
                :allow-clear="field === 'referenceNo'"
              />
            </a-form-item>
          </a-form>
          <dl class="facts">
            <template v-if="!mayEdit">
              <div v-for="field in mainFields" :key="field" :class="{ wide: field === 'title' }">
                <dt>{{ labels[field] }}</dt>
                <dd>{{ record[field] || '—' }}</dd>
              </div>
            </template>
            <div v-if="view('appId')">
              <dt>来源应用 ID</dt>
              <dd>{{ record.appId || '—' }}</dd>
            </div>
            <div v-if="view('externalId')">
              <dt>外部记录键</dt>
              <dd>{{ record.externalId || '—' }}</dd>
            </div>
            <div>
              <dt>首次同步时间</dt>
              <dd>{{ record.createTime }}</dd>
            </div>
            <div>
              <dt>最近更新时间</dt>
              <dd>{{ record.updateTime }}</dd>
            </div>
            <div v-if="view('reason') && record.reason" class="wide">
              <dt>撤回或恢复原因</dt>
              <dd>{{ record.reason }}</dd>
            </div>
          </dl>
        </a-tab-pane>
        <a-tab-pane v-if="lineColumns.length" key="lines" :tab="'外部明细（' + lines.length + '）'">
          <a-empty v-if="receipt" description="收款账户只登记办结回执，不保存账户资料或外部明细。" />
          <div v-else data-change-field="lines">
            <p v-if="mayEdit && !lineFields.length" class="readonly">【无修改权限】更正明细需要明细及对应列的修改权。</p>
            <p v-else-if="lineFields.length && !editLines" class="notice">可修改已授权的列。添加或移除明细需要全部列的修改权。</p>
            <p v-if="invalidLine" role="alert" class="readonly">{{ invalidLine.text }}</p>
            <RecordTable
              ref="table"
              v-bind="editLines ? selection.table : {}"
              size="small"
              bordered
              row-key="key"
              :columns="lineColumns"
              :table-id="TABLE_ID_CONST.SYSTEM.EXTERNAL_RECORD_LINES"
              :data-source="lines"
              :pagination="false"
              :local-page="page"
              empty-hint="该记录未提供明细"
              @query-change="changeLinePage(1)"
              @local-total="total = $event"
            >
              <template v-if="editLines" #action>
                <a-button :disabled="saving || lines.length >= 100" @click="addLine">添加明细</a-button>
                <a-button :disabled="saving || !selection.targets.length" @click="removeLines">移除明细</a-button>
                <span class="notice">最多 100 行</span>
              </template>
              <template #bodyCell="{ column, record: line }">
                <div v-if="lineFields.length" :data-line="line.key + '-' + column.dataIndex">
                  <DecimalNumber
                    v-if="column.dataIndex === 'quantity'"
                    v-model:value="line.quantity"
                    :disabled="saving || !writableColumn(column.dataIndex)"
                    :aria-label="column.title"
                    :controls="false"
                    style="width: 100%"
                  />
                  <a-input
                    v-else
                    v-model:value="line[column.dataIndex]"
                    :disabled="saving || !writableColumn(column.dataIndex)"
                    :aria-label="column.title"
                    :maxlength="column.limit"
                  />
                </div>
                <template v-else>{{ column.dataIndex === 'quantity' ? displayDecimal(line.quantity) : line[column.dataIndex] || '—' }}</template>
              </template>
            </RecordTable>
            <div class="query-table-page">
              <span v-if="editLines" class="record-count">已选 {{ selection.selected.length }} 条</span>
              <a-pagination
                :current="page.current"
                :page-size="page.pageSize"
                :page-size-options="PAGE_SIZE_OPTIONS"
                :total="total"
                :show-total="showTableTotal"
                show-size-changer
                show-quick-jumper
                show-less-items
                @change="changeLinePage"
              />
            </div>
          </div>
        </a-tab-pane>
      </a-tabs>
    </div>
    <template #footer>
      <a-space v-if="recovery" wrap>
        <a-button :disabled="busy" @click="requestClose">关闭</a-button>
        <a-button :disabled="busy" :loading="reading" @click="readLatest">重新读取</a-button>
        <a-button v-if="review && !latest?.withdrawn && !review.unmatched" type="primary" :disabled="busy || !!review.pending" @click="applyReview">
          {{ review.differences.length ? '核对后继续编辑' : '查看最新记录' }}
        </a-button>
      </a-space>
      <a-space v-else wrap>
        <a-button :disabled="saving" @click="requestClose">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :disabled="!changes || saving" :loading="saving" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { loginApi } from '/@/api/system/login-api';
  import { externalRecordApi } from '/@/api/system/external-record-api';
  import type { ExternalModule, ExternalRecord, ExternalRecordLine, ExternalRecordUpdate } from '/@/api/system/external-record-model';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { useRecordList, type RecordNavigation } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { labels, main, reviewRecord, type Choices } from './review';

  const props = defineProps<{ id: Id; module: ExternalModule; navigation: RecordNavigation }>();
  const emit = defineEmits<{ close: []; reloadList: []; inaccessible: [] }>();
  const user = useUserStore();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const body = ref<HTMLElement>();
  const table = ref<{ reset: () => void }>();
  const open = ref(true);
  const record = shallowRef<ExternalRecord>();
  const loading = ref(false);
  const saving = ref(false);
  const reading = ref(false);
  const confirming = ref(false);
  const busy = computed(() => saving.value || reading.value || confirming.value);
  const recovery = ref<'conflict' | 'unknown' | 'saved'>();
  const readFailed = ref(false);
  const refreshOnClose = ref(false);
  const latest = shallowRef<ExternalRecord>();
  const choices = ref<Choices>({});
  const tab = ref('main');
  const page = reactive({ current: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const session = captureSession();
  const queryAllowed = () => user.permissionsReady && user.hasPermission('system:externalRecord:query');
  const view = (field: keyof ExternalRecord | keyof ExternalRecordLine) => user.canViewField('externalRecord', field);
  const edit = (field: keyof ExternalRecord | keyof ExternalRecordLine) => view(field) && user.canEditField('externalRecord', field);
  const receipt = computed(() => ['partnerSupplierAccount', 'partnerFactoryAccount'].includes(props.module.kind));
  const mayEdit = computed(
    () => queryAllowed() && user.hasPermission('system:externalRecord:edit') && record.value?.withdrawn === false && record.value.version != null
  );
  type Field = (typeof main)[number];
  type Column = keyof ExternalRecordLine;
  type Line = ExternalRecordLine & { key: number };
  type Draft = Pick<ExternalRecord, 'docNo' | 'title' | 'referenceNo'> & { completedAt?: string | null; lines: Line[] };
  const draft = ref<Draft>({ lines: [] });
  const mainFields = computed(() => main.filter((field) => view(field) && !(receipt.value && field === 'referenceNo')));
  const fixed = (field: Field) => receipt.value && (field === 'referenceNo' || field === 'title');
  const writable = (field: Field) => mayEdit.value && !fixed(field) && edit(field);
  const fields: [Column, string, number, number][] = [
    ['lineNo', '外部行号', 122, 60],
    ['itemCode', '项目编号 / 款号', 190, 100],
    ['quantity', '数量', 156, 19],
    ['unit', '单位', 98, 20],
    ['referenceLineNo', '关联行号', 128, 60],
  ];
  const writableColumn = (field: Column) => mayEdit.value && !receipt.value && edit('lines') && edit(field);
  const lineFields = computed(() => fields.map(([field]) => field).filter(writableColumn));
  const editLines = computed(() => lineFields.value.length === fields.length);
  const editable = computed(() => !!lineFields.value.length || mainFields.value.some(writable));
  const notice = computed(() => {
    if (record.value?.withdrawn) return '已撤回的记录仅供查看。请先由来源系统恢复。';
    if (!editable.value) return '当前记录仅供查看。来源状态由外部系统维护。';
    return '仅更正本地已办记录，不改变业务单据、库存或账务。来源系统再次更正前需回读最新版本。';
  });
  const lineColumns = computed(() =>
    view('lines')
      ? fields
          .filter(([field]) => view(field))
          .map(([dataIndex, title, width, limit]) => ({
            dataIndex,
            title,
            width,
            limit,
            configurable: !writableColumn(dataIndex) || dataIndex === 'referenceLineNo',
            headerCompare: dataIndex === 'quantity' ? compareNumber : undefined,
          }))
      : []
  );
  // 只把可见列放进草稿。部分列授权时保留初始序号，不允许增删或整组覆盖。
  const lines = computed(() => {
    if (receipt.value || !lineColumns.value.length) return [];
    if (lineFields.value.length) return draft.value.lines;
    return draft.value.lines.map((line) => ({ key: line.key, ...projectLine(line) }));
  });
  const selection = useRecordList(() => lines.value, { key: (row) => row.key, disabled: () => !editLines.value || saving.value });
  function changeLinePage(current: number, pageSize = page.pageSize) {
    selection.clear();
    selection.locate(undefined);
    Object.assign(page, { current, pageSize });
  }
  function revealLine(index: number, field: Column) {
    tab.value = 'lines';
    table.value?.reset?.();
    changeLinePage(Math.floor(index / page.pageSize) + 1);
    const key = draft.value.lines[index].key;
    nextTick(() => body.value?.querySelector?.<HTMLInputElement>(`[data-line="${key}-${field}"] input`)?.focus());
  }
  let nextKey = 0;
  function addLine() {
    if (!editLines.value || saving.value || draft.value.lines.length >= 100) return;
    draft.value.lines.push({ key: nextKey++ });
    revealLine(draft.value.lines.length - 1, 'lineNo');
  }
  function removeLines() {
    if (!editLines.value || saving.value) return;
    const keys = new Set(selection.targets.map((line) => line.key));
    if (!keys.size) return;
    draft.value.lines = draft.value.lines.filter((line) => !keys.has(line.key));
    table.value?.reset?.();
    changeLinePage(Math.max(1, Math.min(page.current, Math.ceil(draft.value.lines.length / page.pageSize))));
  }
  watch(lineColumns, (columns) => {
    if (!columns.length) tab.value = 'main';
  });
  function projectLine(line: ExternalRecordLine) {
    const result: ExternalRecordLine = {};
    for (const { dataIndex } of lineColumns.value) result[dataIndex] = line[dataIndex];
    return result;
  }
  const originalLines = computed(() => draftValue(record.value?.lines?.map(projectLine) ?? []));
  const changes = computed(() => {
    const original = record.value;
    if (!original || original.version == null || !editable.value) return undefined;
    const delta: Partial<ExternalRecordUpdate> = {};
    for (const field of mainFields.value) {
      const value = draft.value[field] ?? '';
      if (writable(field) && value !== (original[field] ?? '')) delta[field] = value;
    }
    if (editLines.value) {
      const items = draft.value.lines.map(projectLine);
      if (draftValue(items) !== originalLines.value) delta.lines = items;
    } else if (lineFields.value.length) {
      const patches = draft.value.lines.flatMap((line) => {
        const index = line.key;
        const before = original.lines?.[index];
        if (!before) return [];
        const patch: ExternalRecordLine = {};
        for (const field of lineFields.value) {
          const value = line[field] ?? '';
          if (value !== (before[field] ?? '')) patch[field] = value;
        }
        return Object.keys(patch).length ? [{ index, ...patch }] : [];
      });
      if (patches.length) delta.linePatches = patches;
    }
    return Object.keys(delta).length ? { id: original.id, version: original.version, ...delta } : undefined;
  });
  const checked = ref(false);
  const review = computed(() => {
    if (!latest.value || !record.value || !changes.value) return;
    const visible = (row: ExternalRecord) => ({ ...row, lines: row.lines?.map(projectLine) });
    return reviewRecord(visible(record.value), changes.value, visible(latest.value), choices.value, recovery.value === 'unknown');
  });
  const mainError = computed(() => {
    const patch = changes.value;
    if (!patch || !checked.value) return undefined;
    if (patch.docNo !== undefined) {
      if (!patch.docNo.trim()) return { field: 'docNo', text: '请填写外部单号' };
      if (receipt.value && (!/^[A-Za-z][A-Za-z0-9-]*$/.test(patch.docNo) || patch.docNo.replace(/\D/g, '').length > 8))
        return { field: 'docNo', text: '回执编号需以字母开头，仅含字母、数字和短横线，数字不超过 8 个' };
    }
    if (patch.title !== undefined && !patch.title.trim()) return { field: 'title', text: '请填写标题' };
    if (patch.completedAt === '') return { field: 'completedAt', text: '请选择外部办结时间' };
    return undefined;
  });
  function help(field: Field) {
    if (!fixed(field) && !edit(field)) return '【无修改权限】';
    return mainError.value?.field === field ? mainError.value.text : undefined;
  }
  const invalidLine = computed(() => {
    const patch = changes.value;
    if ((!patch?.lines && !patch?.linePatches) || !checked.value) return undefined;
    const items = draft.value.lines;
    if (items.length > 100) return { index: 100, field: 'lineNo' as const, text: '合并后的明细超过 100 行，请移除多余的行后再保存' };
    const numbers = new Set<string>();
    const patches = new Map(patch.linePatches?.map((item) => [item.index, item]));
    for (const [index, item] of items.entries()) {
      const issue = (field: Column, text: string) => ({ index, field, text: `第 ${index + 1} 行${text}` });
      const changed = (field: Column) => !!patch.lines || patches.get(item.key)?.[field] !== undefined;
      if (writableColumn('lineNo')) {
        if (!item.lineNo || /[\p{Z}\p{C}]/u.test(item.lineNo)) return issue('lineNo', '请填写不含空格的外部行号');
        if (numbers.has(item.lineNo)) return issue('lineNo', '外部行号重复');
        numbers.add(item.lineNo);
      }
      if (changed('itemCode') && !item.itemCode?.trim()) return issue('itemCode', '请填写项目编号或款号');
      if (changed('quantity') && !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(item.quantity ?? ''))
        return issue('quantity', '数量需为非负数，整数最多 12 位，小数最多 6 位');
      if (changed('unit') && !item.unit?.trim()) return issue('unit', '请填写单位');
    }
    return undefined;
  });
  let epoch = 0;
  const current = (request: number) => request === epoch && open.value && isCurrentSession(session) && queryAllowed();
  function toDraft(data: ExternalRecord) {
    nextKey = 0;
    const value: Draft = {
      lines: !receipt.value && lineColumns.value.length ? (data.lines ?? []).map((line) => ({ key: nextKey++, ...projectLine(line) })) : [],
    };
    for (const field of mainFields.value) value[field] = data[field];
    return value;
  }
  async function load() {
    const request = ++epoch;
    recovery.value = undefined;
    latest.value = undefined;
    refreshOnClose.value = false;
    draft.value = { lines: [] };
    record.value = undefined;
    checked.value = false;
    tab.value = 'main';
    changeLinePage(1);
    if (!current(request)) return;
    loading.value = true;
    try {
      const { data } = await externalRecordApi.detail(props.module.kind, props.id);
      if (!current(request) || data.id !== props.id || (data.kind && data.kind !== props.module.kind)) return;
      record.value = data;
      draft.value = toDraft(data);
    } catch (error) {
      if (current(request)) errorReporter.captureError(error);
    } finally {
      if (request === epoch) loading.value = false;
    }
  }
  async function close(refresh: boolean) {
    open.value = false;
    await nextTick();
    emit('close');
    if (refresh && isCurrentSession(session)) emit('reloadList');
  }
  // 冲突也可能是权限已过期。核验通过前不渲染旧值，换号、撤权或记录移出范围时连同列表一起清空。
  const rights = computed(() =>
    JSON.stringify([
      user.id,
      user.permissionVersion,
      queryAllowed(),
      mainFields.value,
      mainFields.value.filter(writable),
      lineFields.value,
      lineColumns.value.map((column) => column.dataIndex),
    ])
  );
  let savedRights = '';
  function inaccessible() {
    ++epoch;
    open.value = false;
    latest.value = undefined;
    record.value = undefined;
    draft.value = { lines: [] };
    emit('inaccessible');
  }
  function authorized(request: number) {
    if (request !== epoch || !open.value) return false;
    if (current(request) && savedRights === rights.value) return true;
    inaccessible();
    return false;
  }
  watch([rights, () => isCurrentSession(session)], () => {
    if (saving.value || recovery.value) authorized(epoch);
  });
  function accessLost(error: unknown, code?: number) {
    const failure = error as { response?: { status?: number }; status?: number } | undefined;
    return (
      [30002, 30005, 30007, 30008, 30012, 401, 403, 404].includes(code ?? 0) ||
      [401, 403, 404].includes(failure?.response?.status ?? failure?.status ?? 0)
    );
  }
  async function readLatest() {
    const request = epoch;
    if (!recovery.value || reading.value || confirming.value || !authorized(request)) return;
    reading.value = true;
    latest.value = undefined;
    choices.value = {};
    readFailed.value = false;
    try {
      const { data: version } = await loginApi.queryPermissionVersion({ sessionSnapshot: session, timeout: 5000 });
      if (!authorized(request)) return;
      if (!version || version !== user.permissionVersion) return inaccessible();
      const { data } = await externalRecordApi.reread(props.module.kind, props.id, session);
      if (!authorized(request)) return;
      if (!data || data.id !== props.id || (data.kind && data.kind !== props.module.kind) || data.version == null || data.withdrawn == null)
        return inaccessible();
      if (recovery.value === 'saved' && record.value?.version != null && data.version <= record.value.version) {
        readFailed.value = true;
        return;
      }
      if (changes.value?.lines && (!data.lines || data.lines.some((line) => !line.lineNo || !line.itemCode || !line.unit || line.quantity == null)))
        return inaccessible();
      latest.value = data;
    } catch (error) {
      if (!authorized(request)) return;
      errorReporter.captureError(error);
      if (accessLost(error, readSaveFailure(error).code)) return inaccessible();
      readFailed.value = true;
    } finally {
      reading.value = false;
    }
  }
  async function applyReview() {
    const request = epoch;
    const result = review.value;
    const data = latest.value;
    if (!result || !data || result.pending || result.unmatched || data.withdrawn || busy.value || !authorized(request)) return;
    confirming.value = true;
    try {
      if (result.discarded.length && (await confirmChanges(result.discarded, false, '保存', '继续', '以下修改将被最新记录替换，其他输入会保留。')) !== 'discard') return;
      if (!authorized(request)) return;
      // 用最新资料重建变更基准，再放回选择保留的输入。保存始终由用户单独触发。
      record.value = data;
      draft.value = toDraft(data);
      await nextTick();
      if (!authorized(request)) return;
      panel.value?.resetChanges?.();
      draft.value = toDraft(result.merged);
      latest.value = undefined;
      recovery.value = undefined;
      checked.value = draft.value.lines.length > 100;
      changeLinePage(1);
      if (checked.value) tab.value = 'lines';
    } finally {
      confirming.value = false;
    }
  }
  async function save() {
    const request = epoch;
    if (!current(request) || busy.value || recovery.value || !changes.value) return;
    savedRights = rights.value;
    saving.value = true;
    try {
      checked.value = true;
      if (mainError.value) {
        tab.value = 'main';
        const field = mainError.value.field;
        nextTick(() => body.value?.querySelector?.<HTMLInputElement>(`[data-change-field="${field}"] input`)?.focus());
        return;
      }
      const issue = invalidLine.value;
      if (issue) {
        revealLine(issue.index, issue.field);
        return;
      }
      const restore = panel.value?.captureScroll?.();
      const submitted = changes.value;
      await externalRecordApi.update(props.module.kind, submitted);
      if (!authorized(request)) return;
      message.success('已更正本地记录');
      refreshOnClose.value = false;
      emit('reloadList');
      try {
        const { data } = await externalRecordApi.reread(props.module.kind, props.id, session);
        if (!authorized(request)) return false;
        if (!data || data.id !== props.id || (data.kind && data.kind !== props.module.kind) || data.version == null || data.withdrawn == null)
          return inaccessible();
        if (data.version <= submitted.version) throw new Error('最新版本尚不可用');
        record.value = data;
        draft.value = toDraft(data);
        checked.value = false;
        await nextTick();
        if (!authorized(request)) return false;
        panel.value?.resetChanges?.();
        await restore?.();
      } catch (error) {
        if (!authorized(request)) return false;
        if (accessLost(error, readSaveFailure(error).code)) return inaccessible();
        recovery.value = 'saved';
        readFailed.value = true;
        message.warning('更正已保存，未能读取最新记录，请重新读取后再修改');
        return false;
      }
    } catch (error) {
      if (!authorized(request)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (accessLost(error, code)) return inaccessible();
      if (code === 30038 || code === 30004 || code === 30009 || code == null) {
        refreshOnClose.value = true;
        recovery.value = code === 30038 ? 'conflict' : 'unknown';
        readFailed.value = false;
        if (code === 30038) await readLatest();
      }
    } finally {
      saving.value = false;
    }
  }
  const requestClose = () => panel.value?.requestClose() ?? false;
  defineExpose({ requestClose });
  watch([() => props.module.kind, () => props.id], load, { immediate: true });
  onBeforeUnmount(() => ++epoch);
</script>
<style scoped lang="less">
  .facts-only {
    margin-block-start: var(--record-section-gap);
  }
  .facts-only :deep(.ant-tabs-nav) {
    display: none;
  }
  .loading {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: center;
    padding: 40px 0;
  }
  .value,
  dd {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .notice,
  dt {
    color: var(--di-secondary);
  }
  .notice {
    font-size: 13px;
    margin-bottom: 0;
  }
  .readonly {
    color: var(--record-danger);
  }
  .review {
    overflow-wrap: anywhere;
    h3 {
      font-size: 16px;
    }
    .difference {
      padding: 12px 0;
      border-top: 1px solid var(--record-border);
    }
    .facts {
      margin: 8px 0;
    }
  }
  .facts,
  .main-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(252px, 100%), 1fr));
    gap: var(--record-section-gap) 24px;
    > div {
      min-width: 0;
    }
    .wide {
      grid-column: 1 / -1;
    }
    dd {
      margin: 4px 0 0;
      color: var(--di-text);
    }
  }
  .main-fields {
    padding-bottom: var(--record-section-gap);
    margin-bottom: var(--record-section-gap);
    border-bottom: 1px solid var(--di-line);
    :deep(.ant-form-item) {
      margin-bottom: 0;
    }
  }
  @media (max-width: 540px) {
    :global(.external-record-time .ant-picker-datetime-panel) {
      flex-direction: column;
    }
    :global(.external-record-time .ant-picker-panel-container) {
      max-height: calc(100dvh - 24px);
      overflow-y: auto;
    }
    :global(.external-record-time .ant-picker-time-panel .ant-picker-content) {
      height: 126px;
    }
    :global(.external-record-time .ant-picker-time-panel-column) {
      overflow-y: auto;
    }
  }
</style>
