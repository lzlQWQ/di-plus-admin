<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :dialog-width="showLines ? 1220 : 900"
    :title="heading"
    :draft="tracked"
    :dirty="dirty"
    :change-labels="{ ...title, extensions: '动态字段', lines: '开发明细' }"
    :tracking-ready="!loading"
    :navigation="original.id ? navigation : undefined"
    :busy="busy"
    :save-changes="editable && !busy ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <a-skeleton v-else-if="loading" active :paragraph="{ rows: 5 }" />
      <template v-else-if="isOpen">
        <a-space wrap class="summary">
          <strong v-if="view('number')">{{ draft.number || '保存后生成单号' }}</strong>
          <a-tag v-if="view('status') && draft.status">{{ states[draft.status] }}</a-tag>
          <a-button
            v-if="canAppend"
            :disabled="busy || !!draft.materialId || rows.length >= maxLines"
            :title="draft.materialId ? '请先解除正式面料关联' : undefined"
            @click="chooseTemporary"
            >选择待开发面料</a-button
          >
          <span v-if="canAppend && !rows.length" class="denied">可手工建单，也可勾选多项临时面料。</span>
          <span v-if="original.id && rows.length && view('name')">{{ draft.name }}</span>
        </a-space>
        <a-tabs v-if="showLines" v-model:active-key="tab" size="small">
          <a-tab-pane key="base" tab="开发要求" :disabled="busy" />
          <a-tab-pane key="lines" :tab="'开发明细（' + rows.length + '）'" :disabled="busy" />
        </a-tabs>
        <a-form v-if="tab === 'base'" layout="vertical" :model="draft" :disabled="busy">
          <a-row :gutter="16">
            <a-col v-for="key in shown" :key="key" :xs="24" :md="longKeys.has(key) ? 24 : 8">
              <a-form-item
                :name="key"
                :label="inputs[key]"
                :required="writable(key) && required(key)"
                :data-change-field="key"
                :data-design-field="key"
              >
                <span v-if="key === 'materialId' && rows.length" class="denied">按开发明细分别入档</span>
                <template v-else-if="!writable(key)">
                  <div class="readonly">{{ key === 'materialId' ? materialLabel(draft) || '—' : draft[key] || '—' }}</div>
                  <span v-if="editable" class="denied">【无{{ draft.id ? '修改' : '新增' }}权限】</span>
                </template>
                <a-date-picker v-else-if="key === 'fillDate'" v-model:value="draft.fillDate" value-format="YYYY-MM-DD" style="width: 100%" />
                <div v-else-if="key === 'materialId'" class="picker">
                  <a-button class="browse" :title="materialLabel(draft) || '选择关联面料'" :disabled="busy" @click="browsing = true"
                    ><span class="browse-label">{{ materialLabel(draft) || '选择关联面料' }}</span
                    ><SearchOutlined
                  /></a-button>
                  <a-button v-if="draft.materialId" type="text" aria-label="清空关联面料" @click="pick()"><CloseOutlined /></a-button>
                  <a-button v-if="draft.materialId && canPreview" :disabled="busy" @click="previewing = true">预览带入</a-button>
                </div>
                <a-textarea v-else-if="longKeys.has(key)" v-model:value="draft[key]" :maxlength="500" :auto-size="{ minRows: 2, maxRows: 5 }" />
                <a-input v-else v-model:value="draft[key]" allow-clear :maxlength="lengths[key]" />
              </a-form-item>
            </a-col>
          </a-row>
          <ReferenceValues
            v-if="!rows.length && shown.includes('materialId') && draft.materialId"
            source="materialItem"
            label="关联面料现值"
            :id="draft.materialId"
            :enabled="view('materialId')"
          />
          <InlineFields :disabled="busy || !editable" :unsaved="dirty" />
          <a-descriptions v-if="auditEntries.length" size="small" :column="2">
            <a-descriptions-item v-for="entry in auditEntries" :key="entry.key" :label="entry.label">{{ entry.value }}</a-descriptions-item>
          </a-descriptions>
        </a-form>
        <template v-if="tab === 'lines' && showLines">
          <a-form v-if="!original.id" :model="draft" class="query-form" :disabled="busy">
            <a-row class="query-form-row">
              <a-form-item v-if="writable('name')" name="name" class="query-form-item" label="开发面料" required data-change-field="name">
                <a-input v-model:value="draft.name" :maxlength="lengths.name" placeholder="输入本次开发名称" allow-clear />
              </a-form-item>
              <a-form-item v-if="writable('fillDate')" name="fillDate" class="query-form-item" label="开单日期" required data-change-field="fillDate">
                <a-date-picker v-model:value="draft.fillDate" value-format="YYYY-MM-DD" />
              </a-form-item>
            </a-row>
          </a-form>
          <a-alert
            v-if="can('revoke') && view('status') && original.status === 'APPROVED' && original.revokeAllowed === false"
            type="info"
            show-icon
            message="此开发单有已入档明细，审核后不能撤审。"
          />
          <p v-else-if="original.id" class="denied">{{ lineNotice }}</p>
          <p v-else class="denied">保存后锁定明细来源，办理评审和入档时再按需勾选。</p>
          <MaterialLines
            ref="lineTable"
            mode="draft"
            :rows="rows"
            :categories="categories"
            :editable="canEditLines"
            :changed-line-ids="changedLineIds"
            :disabled="busy"
            :saved="!!original.id"
            :selectable="!!(canAppend || allowedDecisions.length)"
            :checked="checked"
            @check="check"
            @material="showMaterial"
          >
            <template #tools>
              <a-button v-if="canAppend" :disabled="busy || !checked.length" @click="removeSelected">移除已选</a-button>
              <a-button
                v-for="op in allowedDecisions"
                :key="op"
                :disabled="busy || dirty || !chosen.length"
                :danger="op === 'lineReject'"
                @click="decide(op)"
                >{{ decisions[op] }}</a-button
              >
              <RowSettings group="lines" :disabled="busy || dirty" />
            </template>
          </MaterialLines>
        </template>
      </template>
    </a-spin>
    <template #footer="{ close: requestClose }">
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">{{ dirty ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editable"
          type="primary"
          data-design-button="保存"
          data-design-trigger="saved"
          :loading="saving"
          :disabled="busy || !dirty"
          @click="save()"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
  <FabricBrowser v-if="browsing && writable('materialId')" :value="draft.materialId" @pick="pick" @close="browsing = false" />
  <SourcePreview v-if="previewing" :draft="draft" :writable="writable" @loaded="sourceLoaded" @apply="applySource" @close="previewing = false" />
  <TemporaryBrowser v-if="choosing" :categories="categories" :existing="rows" :apply="append" @close="choosing = false" />
  <LineDecision
    v-if="decision"
    :action="decision"
    :rows="chosen"
    :head="draft"
    :categories="categories"
    :disabled="loading || saving || dirty"
    @close="decision = undefined"
    @saved="decided"
    @blocked="lock"
  />
  <MaterialReference v-if="source && view('materialId')" :key="source.key" :material-id="source.id" />
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef, onBeforeUnmount, defineAsyncComponent, nextTick, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { CloseOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import dayjs from 'dayjs';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import FabricBrowser from '/@/views/business/material/development/components/fabric-browser.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import SourcePreview from '/@/views/business/material/development/components/source-preview.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import MaterialLines from '/@/views/business/material/development/components/material-lines.vue';
  import TemporaryBrowser from '/@/views/business/material/development/components/temporary-browser.vue';
  import LineDecision from '/@/views/business/material/development/components/line-decision.vue';
  import { materialCategoryApi } from '/@/api/business/material/category/category-api';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { isRequired, missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, getSessionGeneration, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import {
    audit,
    developmentAccess,
    developmentPatch,
    inputs,
    inputKeys,
    materialLabel,
    resource,
    states,
    title,
    sourcePreview,
    sourceFields,
    sourceKeys,
    limits,
    decisions,
    dimensions,
    dimensionKeys,
    maxLines,
    temporaryKeys,
    colorPayload,
  } from '/@/constants/business/material/development/development-const';
  import { developmentApi as api } from '/@/api/business/material/development/development-api';
  import type {
    DevelopmentInput,
    DevelopmentVO,
    DevelopmentSource,
    SourceField,
    DevelopmentLine,
    DevelopmentLineInput,
    Decision,
  } from '/@/api/business/material/development/development-model';
  import type { Id } from '/@/types/id';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  type Key = keyof DevelopmentInput;
  const user = useUserStore();
  const { can, view, write, edit, categoryView, materialView, lineView, canLines, canChooseTemporary, canDecide, canReview } = developmentAccess(user);
  const extra = useInlineFields(resource);
  const rowColumns = useRowColumns(extra.design);
  const MaterialReference = defineAsyncComponent(() => import('/@/views/business/material/development/components/material-reference.vue'));
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const draft = ref<Partial<DevelopmentVO>>({});
  const original = shallowRef<Partial<DevelopmentVO>>({});
  const tab = ref<'base' | 'lines'>('base');
  const browsing = ref(false),
    previewing = ref(false),
    choosing = ref(false);
  const decision = ref<Decision>();
  const checked = ref<Id[]>([]);
  const lineTable = shallowRef<InstanceType<typeof MaterialLines>>();
  const categories = shallowRef(new Map<Id, string>());
  const source = shallowRef<{ id: Id; key: number }>();
  let sourceKey = 0;
  const version = ref<number>();
  let appliedSource = false;
  const isOpen = ref(false),
    loading = ref(false),
    saving = ref(false);
  const blocked = ref('');
  const busy = computed(() => loading.value || saving.value || browsing.value || previewing.value || choosing.value || !!decision.value);
  const editable = computed(() => isOpen.value && !loading.value && !blocked.value && can('query') && edit(original.value));
  const heading = computed(() => (blocked.value || loading.value ? '' : draft.value.id ? (editable.value ? '编辑' : '查看') : '新增') + '面料开发单');
  const shown = computed(() => inputKeys.filter((key) => view(key) && extra.design.shown(key)));
  const longKeys = new Set(['technique', 'demand', 'remark']);
  const lengths: Partial<Record<Key, number>> = limits;
  const rows = computed(() => (canLines() && extra.design.shown('lines') ? draft.value.lines ?? [] : []));
  const canEditLines = computed(() => editable.value && canLines() && extra.design.shown('lines') && write('lines', original.value));
  const canAppend = computed(() => canEditLines.value && !original.value.id && canChooseTemporary());
  const showLines = computed(() => canAppend.value || !!rows.value.length);
  const writable = (key: Key) =>
    editable.value && shown.value.includes(key) && write(key, original.value) && (key !== 'materialId' || !draft.value.lines?.length);
  const canPreview = computed(() => writable('materialId') && sourceKeys.some((key) => writable(key) && materialView(sourceFields[key])));
  const chosen = computed(() => {
    const ids = new Set(checked.value);
    return rows.value.filter((row) => ids.has(row.temporaryId));
  });
  const allowedDecisions = computed(() => (Object.keys(decisions) as Decision[]).filter((op) => canDecide(op, original.value)));
  provideRowSheet(
    () => draft.value,
    (group) => group === 'lines' && canEditLines.value,
    () => original.value
  );
  const required = (key: Key) => key === 'name' || key === 'fillDate' || isRequired(appearance.value, key);
  const patch = computed(() => developmentPatch(draft.value, original.value, writable));
  const linePatch = computed(() => {
    if (!canEditLines.value || !rows.value.length) return;
    const prior = new Map((original.value.lines ?? []).map((row) => [row.id, row]));
    const result: DevelopmentLineInput[] = [];
    let changed = false;
    for (const row of rows.value) {
      const entry =
        row.id && row.version != null
          ? { id: row.id, version: row.version }
          : { temporaryId: row.temporaryId, temporaryVersion: row.temporaryVersion };
      if (rowColumns.patch('lines', row, row.id ? prior.get(row.id) : undefined, entry)) changed = true;
      result.push(entry);
    }
    return !original.value.id || changed ? result : undefined;
  });
  // 保存按原开发明细主键提交授权差异，勾选只决定办理范围。手填、导入和还原共用同一标记。
  const changedLineIds = computed(() => {
    const changed = new Set<Id>();
    if (original.value.id && canEditLines.value) {
      for (const entry of linePatch.value ?? []) {
        if ('id' in entry && entry.id && Object.keys(entry.rowExtensions ?? {}).length) changed.add(entry.id);
      }
    }
    return changed;
  });
  const dirty = computed(() => editable.value && (!!Object.keys(patch.value).length || !!linePatch.value || extra.dirty.value));
  const lineNotice = computed(() => {
    const actions = allowedDecisions.value;
    if (changedLineIds.value.size) {
      const notice = `已修改 ${changedLineIds.value.size} 行动态字段，请核对标记行后保存。`;
      return actions.length ? notice + '勾选只用于办理，保存会提交全部修改。' : notice;
    }
    if (!actions.length) {
      return canEditLines.value && rowColumns.fields('lines').some((field) => field.edit)
        ? '可修改明细动态字段，修改后请保存。'
        : '当前明细仅供查看。';
    }
    if (dirty.value) return '请先保存修改，再办理明细。';
    const archive = actions.includes('archive');
    if (archive && rows.value.some((row) => row.archived)) return '已有明细入档。请先办完其他需入档的明细，审核开发单后不能撤审。';
    if (archive && actions.length === 1) return '勾选符合条件的明细，确认后正式入档。';
    const labels = dimensionKeys.filter(canReview).map((key) => dimensions[key].label).join('、');
    const action = actions.includes('lineApprove') ? '评审' : '驳回';
    return `勾选后可${action}${labels}。${archive ? '入档需另行确认。' : ''}`;
  });
  const tracked = computed(() => ({ ...draft.value, extensions: extra.patch.value }));
  const auditEntries = computed(() =>
    (Object.keys(audit) as (keyof typeof audit)[])
      .filter((key) => view(key) && draft.value[key])
      .map((key) => ({ key, label: audit[key], value: draft.value[key] }))
  );
  function pick(materialId?: Id, materialCode?: string, materialName?: string) {
    if (busy.value || !writable('materialId')) return;
    version.value = undefined;
    appliedSource = false;
    Object.assign(draft.value, { materialId, materialCode, materialName });
    previewing.value = !!materialId && canPreview.value;
  }
  function sourceLoaded(data: DevelopmentSource) {
    if (!previewing.value || !canPreview.value || draft.value.materialId !== data.materialId) return;
    if (appliedSource && version.value !== data.materialVersion) {
      previewing.value = false;
      message.warning('关联面料已变化，请核对已带入内容后重新选择面料。');
      return;
    }
    version.value = data.materialVersion;
    draft.value.materialCode = data.materialCode;
    draft.value.materialName = data.materialName;
  }
  function applySource(data: DevelopmentSource, keys: SourceField[], spec?: string) {
    if (!previewing.value || !canPreview.value || draft.value.materialId !== data.materialId || data.materialVersion !== version.value) return;
    const preview = sourcePreview(data, draft.value, writable, materialView, spec);
    for (const row of preview.rows) {
      if (!row.reason && row.proposed && keys.includes(row.key)) {
        appliedSource = true;
        draft.value[row.key] = row.proposed;
      }
    }
    previewing.value = false;
  }
  function showMaterial(id: Id) {
    if (!busy.value && view('materialId') && rows.value.some((row) => row.materialId === id)) source.value = { id, key: ++sourceKey };
  }
  function check(ids: Id[]) {
    if (busy.value) return;
    const existing = new Set(rows.value.map((row) => row.temporaryId));
    checked.value = [...new Set(ids)].filter((id) => existing.has(id));
  }
  function removeSelected() {
    if (!canAppend.value || busy.value || !chosen.value.length) return;
    const remove = new Set(checked.value);
    const session = captureSession(),
      seq = token;
    const apply = () => {
      if (
        seq !== token ||
        !isCurrentSession(session) ||
        !canAppend.value ||
        busy.value ||
        checked.value.length !== remove.size ||
        checked.value.some((id) => !remove.has(id))
      )
        return;
      draft.value.lines = rows.value.filter((row) => !remove.has(row.temporaryId));
      checked.value = [];
      lineTable.value?.reveal(0);
    };
    if (chosen.value.some((row) => Object.values(row.rowExtensions ?? {}).some((values) => values.some((value) => value.trim())))) {
      Modal.confirm({
        title: '移除已选的 ' + remove.size + ' 行？',
        content: '这些行已填写的动态列将一并移除，临时面料档案仍保留。',
        okText: '移除',
        cancelText: '取消',
        okType: 'danger',
        onOk: apply,
      });
    } else apply();
  }
  function chooseTemporary() {
    if (!canAppend.value || busy.value || draft.value.materialId || rows.value.length >= maxLines) return;
    choosing.value = true;
    void loadCategories();
  }
  function append(additions: DevelopmentLine[]) {
    if (!choosing.value || !canAppend.value || draft.value.materialId || !additions.length) return '当前开发单不可带入明细。';
    if (rows.value.length + additions.length > maxLines) return '每张开发单最多 ' + maxLines + ' 行。';
    const seen = new Set(rows.value.map((row) => row.temporaryId));
    const next = [...rows.value];
    for (const item of additions) {
      if (!item.temporaryId || item.temporaryVersion == null || seen.has(item.temporaryId)) return '临时面料缺少版本或已带入，请重新核对。';
      seen.add(item.temporaryId);
      const row: DevelopmentLine = { temporaryId: item.temporaryId, temporaryVersion: item.temporaryVersion, temporaryCode: item.temporaryCode };
      for (const key of temporaryKeys)
        if (lineView(key)) {
          if (key === 'colors') row.colors = colorPayload(item.colors);
          else row[key] = item[key];
        }
      next.push(row);
    }
    const index = rows.value.length;
    draft.value.lines = next;
    checked.value = [];
    tab.value = 'lines';
    void nextTick(() => lineTable.value?.reveal(index));
  }
  function decide(op: Decision) {
    if (busy.value || dirty.value || !chosen.value.length || !canDecide(op, original.value)) return;
    decision.value = op;
  }
  async function decided() {
    const id = original.value.id;
    if (!id || !decision.value) return;
    const seq = token,
      session = captureSession(),
      restore = panel.value?.captureScroll?.();
    decision.value = undefined;
    checked.value = [];
    saving.value = true;
    try {
      await refreshDetail(id, () => seq === token && isOpen.value && isCurrentSession(session), restore, '办理');
    } finally {
      if (seq === token || !isOpen.value) saving.value = false;
    }
  }
  let categoryRequest = 0;
  async function loadCategories() {
    if (!categoryView() || categories.value.size) return;
    const session = captureSession(),
      seq = token,
      request = ++categoryRequest;
    try {
      const { data } = await materialCategoryApi.queryList();
      if (!isCurrentSession(session) || seq !== token || request !== categoryRequest || !categoryView()) return;
      categories.value = new Map(
        data.map((row) => [
          row.id,
          [user.canViewField('materialCategory', 'code') && row.code, user.canViewField('materialCategory', 'name') && row.name]
            .filter(Boolean)
            .join(' · '),
        ])
      );
    } catch (error) {
      if (seq === token && request === categoryRequest && isCurrentSession(session)) errorReporter.captureError(error);
    }
  }
  let token = 0;
  function resetDetails() {
    tab.value = 'base';
    blocked.value = '';
    browsing.value = false;
    source.value = undefined;
    version.value = undefined;
    appliedSource = false;
    decision.value = undefined;
    previewing.value = false;
    choosing.value = false;
    checked.value = [];
    categories.value = new Map();
  }
  function close() {
    ++token;
    isOpen.value = false;
    extra.discardLoad();
    resetDetails();
    draft.value = {};
    original.value = {};
  }
  async function fill(row?: DevelopmentVO, saved = false) {
    original.value = row ?? { fillDate: dayjs().format('YYYY-MM-DD') };
    // 动态列必须与原始快照分离，保存后按临时主键保留仍可见的选中项。
    draft.value = {
      ...original.value,
      lines: row?.lines?.map((line) => ({
        ...line,
        colors: line.colors?.map((color) => ({ ...color })),
        rowExtensions: Object.fromEntries(Object.entries(line.rowExtensions ?? {}).map(([key, values]) => [key, [...values]])),
      })),
    };
    version.value = undefined;
    appliedSource = false;
    await extra.load(row?.id, row?.version, false, row, edit(original.value), saved);
  }
  function lock(reason: string) {
    extra.discardLoad();
    resetDetails();
    original.value = draft.value = {};
    blocked.value = reason;
  }
  async function refreshDetail(id: Id | undefined, current: () => boolean, restore: (() => Promise<void>) | undefined, action: '保存' | '办理') {
    if (!current()) return false;
    const min = original.value.version ?? 0;
    try {
      const detail = id && can('query') ? (await api.queryDetail(id)).data : undefined;
      if (!current()) return false;
      if (!detail || detail.id !== id || !Number.isSafeInteger(detail.version) || detail.version < min || !can('query'))
        throw new Error('开发单版本或权限已变化');
      await fill(detail, true);
      if (!current()) return false;
      if (extra.problem.value || !extra.ready.value || !can('query')) throw new Error('开发单扩展资料或权限已变化');
      if (!showLines.value) tab.value = 'base';
      if (rows.value.length) void loadCategories();
      const remaining = new Set(rows.value.map((row) => row.temporaryId));
      checked.value = allowedDecisions.value.length ? checked.value.filter((key) => remaining.has(key)) : [];
    } catch (error) {
      if (!current()) return false;
      lock('面料开发单已' + action + '，未能读取最新资料，请关闭后重新打开核对。');
      errorReporter.captureError(error);
    }
    if (!current()) return false;
    emit('reloadList', id);
    await nextTick();
    if (!current()) return false;
    const visibleRows = lineTable.value?.matchedIds();
    if (visibleRows) checked.value = checked.value.filter((key) => visibleRows.has(key));
    panel.value?.resetChanges?.();
    if (blocked.value) return false;
    if (action === '保存') message.success('面料开发单已保存');
    if (restore) await restore().catch((error) => errorReporter.captureError(error));
  }
  async function open(id?: Id, details = false) {
    if (busy.value || !can('query') || (!id && !can('add'))) return;
    if (!id) {
      const missing = (['name', 'fillDate'] as const).filter((k) => !write(k, {}));
      if (missing.length) return message.warning('缺少新增权限，请核对' + missing.map((k) => inputs[k]).join('、'));
    }
    const seq = ++token,
      session = captureSession();
    resetDetails();
    isOpen.value = loading.value = true;
    try {
      const row = id ? (await api.queryDetail(id)).data : undefined;
      if (seq !== token || !isCurrentSession(session)) return;
      if (id && (row?.id !== id || row.version == null)) throw new Error('开发单已变化，请重新打开');
      await fill(row);
      if (seq !== token || !isCurrentSession(session)) return;
      if (rows.value.length) {
        if (details) tab.value = 'lines';
        void loadCategories();
      }
    } catch (error) {
      if (seq === token && isCurrentSession(session)) {
        close();
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === token || !isOpen.value) loading.value = false;
    }
    if (seq === token && isCurrentSession(session) && details && !id) chooseTemporary();
  }
  async function save() {
    if (busy.value || !editable.value || !dirty.value) return false;
    saving.value = true;
    const session = captureSession(),
      seq = token;
    try {
      const old = original.value,
        row = draft.value;
      const allowed = (key: string) => inputKeys.includes(key as Key) && writable(key as Key);
      const issue = mainViolation(appearance.value, row, old.id ? old : undefined, allowed);
      const missing =
        shown.value.find((k) => writable(k) && required(k) && !row[k]?.trim() && (!old.id || !!old[k])) ||
        missingRequired(appearance.value, row, old.id ? old : undefined, allowed);
      if (issue || missing) {
        const key = issue?.key ?? missing;
        if (old.id || (key !== 'name' && key !== 'fillDate')) tab.value = 'base';
        message.warning(issue?.message || '请填写' + inputs[missing as Key]);
        return;
      }
      if (!extra.validate()) {
        tab.value = 'base';
        return;
      }
      if (!old.id && row.lines?.length && (!canAppend.value || rows.value.length !== row.lines.length)) {
        message.warning('明细权限或页面设置已变化，请重新核对。');
        return;
      }
      if (rows.value.length && canEditLines.value) {
        if (
          row.materialId ||
          (!old.id && !canAppend.value) ||
          rows.value.length > maxLines ||
          new Set(rows.value.map((line) => line.temporaryId)).size !== rows.value.length ||
          rows.value.some(
            (line) =>
              !line.temporaryId ||
              line.temporaryVersion == null ||
              (old.id
                ? !line.id ||
                  line.version == null ||
                  !old.lines?.some((originalLine) => originalLine.id === line.id && originalLine.version === line.version)
                : line.id != null)
          )
        ) {
          message.warning('明细来源已变化，请重新核对。');
          return;
        }
        const missingLine = rowColumns.missing(row, old.id ? old : undefined, (key) => key === 'lines' && canEditLines.value);
        if (missingLine) {
          tab.value = 'lines';
          message.warning(missingLine.message);
          await nextTick();
          lineTable.value?.reveal(missingLine.index);
          return;
        }
      }
      // 新建时保留默认开单日期，编辑只提交改动字段。
      const body = extra.attach(old.id ? { ...patch.value } : developmentPatch(row, {}, writable));
      if (linePatch.value) body.lines = linePatch.value;
      if (version.value != null && row.materialId && writable('materialId') && (appliedSource || row.materialId !== old.materialId)) {
        body.materialId = row.materialId;
        body.materialVersion = version.value;
      }
      let id = old.id;
      const restore = panel.value?.captureScroll?.();
      const config = extra.design.actionConfig();
      if (old.id && old.version != null) await api.update({ ...body, id: old.id, version: old.version }, config);
      else if (!old.id) id = (await api.create(body, config))?.data;
      else return false;
      if (typeof id !== 'string' || !id || id === '0' || id.trim() !== id) id = undefined;
      return await refreshDetail(id, () => seq === token && isOpen.value && isCurrentSession(session), restore, '保存');
    } catch (error) {
      if (seq !== token || !isCurrentSession(session)) return false;
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) lock('保存结果未知，请关闭后刷新列表核对。');
      else if ([30002, 30005, 30038].includes(code)) lock('数据或权限已变化，请重新查询。');
      errorReporter.captureError(error);
      return false;
    } finally {
      if (seq === token || !isOpen.value) saving.value = false;
    }
  }
  watch(() => [user.permissionVersion, user.fieldPermissionMap, can('query'), getSessionGeneration()], close);
  onBeforeUnmount(close);
  defineExpose({ open, isOpen, busy, dirty, requestClose: () => (busy.value ? false : panel.value?.requestClose() ?? true) });
</script>
<style scoped>
  .summary {
    margin-bottom: 16px;
  }
  .readonly {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .denied {
    color: var(--di-secondary);
  }
  .picker {
    display: flex;
    gap: 4px;
    min-width: 0;
  }
  .picker > :first-child {
    flex: 1;
    min-width: 0;
  }
  .browse {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .browse-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
