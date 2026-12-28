<template>
  <RecordPanel
    ref="panel"
    class="finished-panel"
    :open="visible"
    :title="title"
    :navigation="original ? navigation : undefined"
    :busy="locked"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="titles"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <div class="sheet">
      <RecordSection class="sheet-card" title="检验信息">
        <template #meta>
          <a-tag v-if="original?.status && view('status')" :color="colors[original.status]">{{ states[original.status] }}</a-tag>
          <a-tag v-if="!dirty && original && view('passed') && original.passed != null" :color="original.passed ? 'success' : 'error'">{{
            original.passed ? '合格' : '不合格'
          }}</a-tag>
          <span v-if="!dirty && original && view('goodQty') && original.goodQty != null">合格 {{ displayDecimal(original.goodQty) }} 件</span>
          <span v-if="collapsed">{{ brief }}</span>
          <a-button type="link" :aria-expanded="!collapsed" @click="collapsed = !collapsed"
            >{{ collapsed ? '展开单头' : '收起单头' }}<DownOutlined v-if="collapsed" /><UpOutlined v-else
          /></a-button>
        </template>
        <div v-show="!collapsed">
          <a-descriptions v-if="summary.length" size="small" :column="{ xs: 1, sm: 2, lg: 3 }">
            <a-descriptions-item v-for="key in summary" :key="key" :label="titles[key]" :span="key === 'requirement' ? 3 : 1">
              <a
                v-if="key === 'mpsNo' && draft.mpsId && view('mpsId') && router && original && !dirty && !locked"
                title="查看生产制单"
                @click="openMps"
                >{{ draft.mpsNo }}</a
              >
              <span v-else class="readonly">{{ numeric.has(key) ? displayDecimal(draft[key]) : draft[key] }}</span>
            </a-descriptions-item>
          </a-descriptions>
          <a-form class="header-grid" :model="draft" layout="vertical" :disabled="locked">
            <a-form-item
              v-for="key in fields"
              :key="key"
              :label="titles[key]"
              :name="key"
              :required="write(key) && required(key)"
              :data-design-field="key"
              :class="{ wide: key === 'remark' }"
            >
              <template v-if="!write(key)">
                <span class="readonly">{{ numeric.has(key) ? displayDecimal(draft[key]) : draft[key] || '—' }}</span>
                <span v-if="editable && key !== 'date'" class="blocked">【无修改权限】</span>
              </template>
              <a-date-picker
                v-else-if="key === 'date'"
                :value="draft.date"
                :allow-clear="false"
                value-format="YYYY-MM-DD"
                aria-label="送检日期"
                @change="changeDate"
              />
              <DecimalNumber
                v-else-if="key === 'batchQty' || key === 'inspectionQty' || key === 'badQty'"
                v-model:value="draft[key]"
                :aria-label="titles[key]"
                :controls="false"
              />
              <a-textarea v-else v-model:value="draft.remark" :maxlength="1000" :auto-size="{ minRows: 1, maxRows: 4 }" aria-label="备注" />
            </a-form-item>
          </a-form>
          <a-space v-if="editable" class="hint" wrap>
            <strong v-if="availableQty != null">本次可送检 {{ displayDecimal(availableQty) }} 件</strong>
            <span v-if="parent">复检保留原检验记录，不占初检件数，也不增加入库额度。</span>
            <span v-else-if="!original">分批送检请按本批件数填写。抽检时实检件数填样本量。</span>
            <a-button
              v-if="write('inspectionQty') && shown('batchQty') && draft.batchQty"
              size="small"
              :disabled="locked"
              @click="draft.inspectionQty = draft.batchQty"
              >全检带入件数</a-button
            >
            <span v-if="!original">保存后锁定送检日期和方案。</span>
          </a-space>
          <InlineFields :disabled="!editable || locked" :unsaved="dirty || locked" />
        </div>
      </RecordSection>
      <section v-if="tabs.length" class="sheet-card">
        <a-tabs v-model:active-key="tab" size="small">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.label" :disabled="locked" />
          <template #rightExtra><RowSettings v-if="tab !== 'defect'" group="lines" :disabled="locked || dirty" /></template>
        </a-tabs>
        <a-form v-if="tab === 'defect'" :model="draft" layout="vertical">
          <a-form-item
            v-if="shown('defect')"
            name="defect"
            label="缺陷描述"
            data-design-field="defect"
            :required="write('defect') && (required('defect') || defective)"
          >
            <a-textarea
              v-if="write('defect')"
              v-model:value="draft.defect"
              :disabled="locked"
              :maxlength="1000"
              show-count
              :auto-size="{ minRows: 3, maxRows: 8 }"
              aria-label="缺陷描述"
              placeholder="有不良件或项目判定不合格时，请说明缺陷和位置"
            />
            <template v-else
              ><span class="readonly">{{ draft.defect || '—' }}</span
              ><span v-if="editable" class="blocked">【无修改权限】</span></template
            >
          </a-form-item>
          <a-form-item
            v-if="shown('defectImages')"
            name="defectImages"
            label="缺陷图片"
            data-design-field="defectImages"
            :required="write('defectImages') && required('defectImages')"
          >
            <FileUpload
              :default-file-list="files"
              multiple
              accept=".jpg,.jpeg,.png,.webp"
              :max-upload-size="9"
              button-text="添加图片"
              :disabled="busy || !write('defectImages') || !imagesComplete"
              @pending="uploading = $event"
              @change="changeFiles"
            />
            <span v-if="editable && !write('defectImages')" class="blocked">【无修改权限】</span>
            <span v-if="!imagesComplete" class="hint">部分原图不可访问，已保留原关联。</span>
          </a-form-item>
        </a-form>
        <template v-else>
          <RecordTable
            :key="tab"
            :row-key="lineKey"
            :columns="columns"
            ref="detailTable"
            :data-source="activeRows"
            :local-page="localPage"
            @local-rows="syncRows"
            @query-change="queryChanged"
            :pagination="false"
            size="small"
            bordered
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record, text, index }">
              <template v-if="column.dataIndex === 'idx'">{{ offset + index + 1 }}</template>
              <RowCell v-else-if="column.dynamic" group="lines" :item="column.dynamic" :rows="[record]" :editable="write('lines') && !locked" />
              <DecimalNumber
                v-else-if="column.dataIndex === 'actual' && write('actual')"
                v-model:value="record.actual"
                :disabled="locked"
                :controls="false"
                aria-label="实测值"
              />
              <a-radio-group
                v-else-if="column.dataIndex === 'qualified' && record.kind !== 'SIZE' && write('qualified')"
                v-model:value="record.qualified"
                :disabled="locked"
                aria-label="项目判定"
              >
                <a-radio :value="true">合格</a-radio><a-radio :value="false">不合格</a-radio>
              </a-radio-group>
              <a-input
                v-else-if="column.dataIndex === 'note' && write('note')"
                v-model:value="record.note"
                :maxlength="500"
                :disabled="locked"
                aria-label="项目说明"
              />
              <template v-else>
                <template v-if="column.dataIndex === 'qualified'">
                  <a-tag v-if="verdict(record) != null" :color="verdict(record) ? 'success' : 'error'">{{
                    verdict(record) ? '合格' : '不合格'
                  }}</a-tag>
                  <span v-else>{{ record.kind === 'SIZE' ? '按实测值判定' : '—' }}</span>
                </template>
                <template v-else>{{ numeric.has(column.dataIndex) ? displayDecimal(text) : text ?? '—' }}</template>
                <span v-if="editable && inputColumn(column.dataIndex)" class="blocked">【无修改权限】</span>
              </template>
            </template>
          </RecordTable>
          <div v-if="hasPages" class="query-table-page">
            <a-pagination
              :current="page"
              :page-size="size"
              :total="matched.length"
              show-less-items
              show-size-changer
              show-quick-jumper
              :page-size-options="PAGE_SIZE_OPTIONS"
              :show-total="showTableTotal"
              @change="switchPage"
            />
          </div>
        </template>
      </section>
      <a-space v-if="original" wrap class="hint"
        ><span v-for="key in auditKeys.filter(view)" :key="key">{{ titles[key] }} {{ auditTime(original[key]) }}</span></a-space
      >
    </div>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="locked" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editable"
          type="primary"
          data-design-button="保存"
          :loading="busy"
          :disabled="uploading || (!!original && !dirty)"
          @click="save"
          >保存草稿</a-button
        >
        <a-button
          v-if="original && recheck(original)"
          :disabled="locked || dirty"
          data-design-button="复检"
          data-design-key="复检"
          @click="startRecheck(original)"
          >复检</a-button
        >
        <a-button v-if="original && view('parentId') && original.parentId" :disabled="locked || dirty" @click="showModal(original.parentId)"
          >查看原单</a-button
        >
        <a-button
          v-for="op in available"
          :key="op"
          :data-design-button="actions[op]"
          :data-design-key="actions[op]"
          :danger="op === 'void'"
          :disabled="locked || dirty"
          @click="transition(op)"
          >{{ actions[op] }}</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, inject, onBeforeUnmount, ref, watch } from 'vue';
  import { routerKey } from 'vue-router';
  import dayjs from 'dayjs';
  import Decimal from 'decimal.js';
  import { Modal, message } from 'ant-design-vue';
  import { DownOutlined, UpOutlined } from '@ant-design/icons-vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { Id } from '/@/types/id';
  import { finishedApi as api } from '/@/api/business/quality/finished/finished-api';
  import {
    headerInputs,
    lineInputs,
    requiredFields,
    type Action,
    type Inspection,
    type InspectionLine,
    type Source,
    type Kind,
  } from '/@/api/business/quality/finished/finished-model';
  import {
    actions,
    operations,
    colors,
    states,
    numeric,
    titles,
    auditKeys,
    auditTime,
    useFinishedAccess,
    meta,
    changes,
    lineChanges,
    quantityIssue,
    summaryKeys,
    groups,
  } from './access';
  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const router = inject(routerKey, null);
  const { can, view, write: canWrite, missing, allowed, transfer, recheck } = useFinishedAccess();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields(meta.resource);
  const rows = useRowColumns(extra.design);
  const busy = ref(false),
    uploading = ref(false),
    visible = ref(false),
    collapsed = ref(false);
  const locked = computed(() => busy.value || uploading.value);
  const files = ref<UploadPreviewFile[]>([]);
  const draft = ref<Partial<Inspection>>({}),
    original = ref<Inspection>(),
    source = ref<Source>(),
    parent = ref<Inspection>();
  const initial = ref('');
  let epoch = 0,
    session = captureSession();
  let confirm: ReturnType<typeof Modal.confirm> | undefined;
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && (extra.dirty.value || initial.value !== draftValue(draft.value)));
  const mode = computed(() => (original.value ? 'update' : parent.value ? 'recheck' : 'add'));
  const title = computed(
    () =>
      meta.title +
      (original.value ? (view('number') && original.value.number ? ' · ' + original.value.number : '') : parent.value ? ' · 复检' : ' · 初检')
  );
  const available = computed(() => operations.filter((op) => allowed(original.value, op)));
  const editable = computed(() =>
    original.value
      ? can('update') && view('status') && view('lineQuantity') && original.value.status === 'DRAFT'
      : !!source.value && (parent.value ? recheck(parent.value) : transfer())
  );
  const complete = computed(
    () =>
      ['kind', 'label', 'standard', 'qualified'].every(view) &&
      (draft.value.lines ?? []).every((row) => !!row.sourceKey && (row.kind !== 'SIZE' || (view('actual') && view('tolerance'))))
  );
  const lineKey = (line: InspectionLine) => line.id ?? line.sourceKey;
  const write = (key: string) => editable.value && canWrite(key, mode.value) && (!['lines', ...lineInputs].includes(key) || complete.value);
  const required = (key: string) => requiredFields.some((f) => f === key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => view(key) && (required(key) || extra.design.shown(key));
  const fields = computed(() => headerInputs.filter((k) => k !== 'defect' && k !== 'defectImages' && shown(k)));
  const summary = computed(() => summaryKeys.filter((k) => shown(k) && draft.value[k] != null && draft.value[k] !== ''));
  const brief = computed(() =>
    summary.value
      .filter((k) => ['mpsNo', 'itemCode', 'color', 'sizeName'].includes(k))
      .map((k) => draft.value[k])
      .join(' · ')
  );
  const availableQty = computed(() => (shown('availableQty') ? draft.value.availableQty : undefined));
  const limit = computed(() => {
    if (availableQty.value != null) return availableQty.value;
    const row = parent.value;
    if (!row) return shown('lineQuantity') ? draft.value.lineQuantity : undefined;
    if (!view('badQty') || row.badQty == null) return;
    return displayDecimal(row.badQty) !== '0' ? row.badQty : view('inspectionQty') ? row.inspectionQty : undefined;
  });
  const imagesComplete = computed(() =>
    (draft.value.defectImages || '')
      .split(',')
      .filter(Boolean)
      .every((id) => files.value.some((file) => file.id === id))
  );
  function changeFiles(list: UploadPreviewFile[]) {
    if (!write('defectImages') || busy.value || !imagesComplete.value || !list.every((file) => file.id) || list.length > 9) return;
    files.value = [...list];
    draft.value.defectImages = list.map((file) => file.id).join(',');
  }

  type Tab = Kind | 'defect' | 'all';
  const tab = ref<Tab>('defect');
  const lines = computed(() => (view('lines') ? draft.value.lines ?? [] : []));
  const tabs = computed(() => {
    const result: { key: Tab; label: string }[] = [];
    if (view('kind')) {
      for (const key of Object.keys(groups) as Kind[]) {
        const count = lines.value.filter((line) => line.kind === key).length;
        if (count) result.push({ key, label: groups[key] + ' · ' + count });
      }
    } else if (lines.value.length) result.push({ key: 'all', label: '检验明细' });
    if (shown('defect') || shown('defectImages')) result.push({ key: 'defect', label: '缺陷与图片' });
    return result;
  });
  watch(tabs, (items) => {
    if (!items.some((item) => item.key === tab.value)) tab.value = items[0]?.key ?? 'defect';
  });
  const activeRows = computed(() => lines.value.filter((line) => tab.value === 'all' || line.kind === tab.value));
  const widths: Record<string, number> = { label: 180, standard: 246, tolerance: 106, qualified: 190, actual: 140, note: 234 };
  const inputColumn = (key: string) =>
    lineInputs.some((field) => field === key) && !(tab.value === 'SIZE' && key === 'qualified') && tab.value !== 'all';
  const columns = computed(() => {
    const keys =
      tab.value === 'SIZE' || tab.value === 'all'
        ? ['label', 'standard', 'tolerance', 'actual', 'qualified', 'note']
        : ['label', 'standard', 'qualified', 'note'];
    return [
      { dataIndex: 'idx', title: '行', width: 50, headerQuery: false },
      ...keys.filter(shown).map((key) => ({
        dataIndex: key,
        title: titles[key] + (inputColumn(key) && write(key) && key !== 'note' ? ' *' : ''),
        width: widths[key],
        ...detailHeader(numeric.has(key) || (key === 'standard' && tab.value === 'SIZE'), (row: InspectionLine) => {
          if (key !== 'qualified') return Reflect.get(row, key);
          const result = verdict(row);
          return result == null ? (row.kind === 'SIZE' ? '按实测值判定' : '') : result ? '合格' : '不合格';
        }),
      })),
      ...rows.columns('lines'),
    ];
  });
  provideRowSheet(
    () => draft.value,
    (key) => write(key) && !locked.value,
    () => original.value
  );
  const { detailTable, page, size, offset, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal: revealIndex } =
    useDetailPage(activeRows);
  watch(tab, () => (page.value = 1), { flush: 'sync' });
  function reveal(row?: InspectionLine) {
    if (!row) return;
    tab.value = (view('kind') && row.kind) || 'all';
    revealIndex(activeRows.value.indexOf(row));
  }
  function verdict(row: InspectionLine) {
    if (!view('qualified')) return;
    if (row.kind !== 'SIZE') return row.qualified;
    if (!view('actual') || !view('standard') || !view('tolerance')) return row.qualified;
    const actual = displayDecimal(row.actual),
      standard = displayDecimal(row.standard);
    if (!/^\d+(?:\.\d+)?$/.test(actual) || !/^\d+(?:\.\d+)?$/.test(standard)) return;
    return new Decimal(actual)
      .minus(standard)
      .abs()
      .lte(row.tolerance ?? '0');
  }
  const defective = computed(
    () =>
      (view('badQty') && draft.value.badQty != null && displayDecimal(draft.value.badQty) !== '0') ||
      lines.value.some((row) => verdict(row) === false)
  );
  function reset() {
    detailTable.value?.reset?.();
    epoch++;
    confirm?.destroy();
    confirm = undefined;
    visible.value = busy.value = uploading.value = collapsed.value = false;
    original.value = parent.value = source.value = undefined;
    files.value = [];
    draft.value = {};
    page.value = 1;
  }
  async function requestClose() {
    if (locked.value || confirm) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  const valid = (token: number) => token === epoch && isCurrentSession(session) && can('query');
  function openMps() {
    const id = original.value?.mpsId;
    if (id && shown('mpsNo') && view('mpsId') && !dirty.value && !locked.value && isCurrentSession(session))
      void router?.push({ path: '/business/mps/order/list', query: { usageId: id } });
  }
  async function startRecheck(row: Inspection) {
    if (!recheck(row) || dirty.value || locked.value) return;
    await showModal(undefined, { parentId: row.id, parentVersion: row.version }, row);
  }
  function previewIssue(record: Partial<Inspection>, op: 'add' | 'recheck') {
    if (!record.lines?.length) return;
    const keys = ['kind', 'label', 'standard', 'qualified'];
    if (record.lines.some((line) => line.kind === 'SIZE')) keys.push('tolerance');
    const denied = keys.filter((k) => !view(k));
    for (const k of ['actual', 'qualified']) {
      if (record.lines.some((r) => (k === 'actual' ? r.kind === 'SIZE' : r.kind !== 'SIZE')) && !canWrite(k, op)) denied.push(k);
    }
    if (denied.length) return '缺少检验项目查看或新增权限 · ' + denied.map((k) => titles[k]).join('、');
  }
  async function showModal(id?: Id, origin?: Source, ancestor?: Inspection) {
    if (locked.value || !can('query') || (visible.value && !(await requestClose()))) return;
    if (visible.value || locked.value || !can('query')) return;
    const op = ancestor ? 'recheck' : 'add';
    if (!id) {
      if (!origin || (ancestor ? !recheck(ancestor) : !transfer())) return;
      const denied = missing(op);
      if (denied.length) {
        message.warning('缺少新增或查看权限 · ' + denied.map((k) => titles[k]).join('、'));
        return;
      }
    }
    const token = ++epoch;
    session = captureSession();
    busy.value = true;
    try {
      const record = id ? (await api.detail(id)).data : undefined;
      if (!valid(token) || (id && (!record || record.id !== id || record.version == null))) return;
      const today = dayjs().format('YYYY-MM-DD');
      const date = view('date') && ancestor?.date && ancestor.date > today ? ancestor.date : today;
      const preview = origin ? (await api.preview(origin, date)).data : undefined;
      if (!valid(token)) return;
      if (preview) {
        const issue = previewIssue(preview, op);
        if (issue) {
          message.warning(issue);
          return;
        }
      }
      await extra.load(record?.id, record?.version);
      if (!valid(token)) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请稍后重新打开');
        return;
      }
      original.value = record;
      source.value = origin;
      parent.value = ancestor;
      draft.value = record ? JSON.parse(JSON.stringify(record)) : { ...preview, date, badQty: '0' };
      files.value = view('defectImages') ? record?.defectFiles ?? [] : [];
      tab.value = tabs.value[0]?.key ?? 'defect';
      initial.value = draftValue(draft.value);
      visible.value = true;
    } catch {
      if (valid(token)) reset();
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function changeDate(_: unknown, date: string) {
    if (!source.value || !date || !write('date') || locked.value || date === draft.value.date) return;
    const token = epoch;
    busy.value = true;
    try {
      const { data } = await api.preview(source.value, date);
      if (!valid(token) || !write('date')) return;
      const issue = previewIssue(data, parent.value ? 'recheck' : 'add');
      if (issue) {
        message.warning(issue);
        return;
      }
      const signature = (entries: InspectionLine[] = []) =>
        entries.map(({ sourceKey, kind, label, standard, tolerance }) => ({ sourceKey, kind, label, standard, tolerance }));
      if (draftValue(signature(data.lines)) !== draftValue(signature(lines.value))) {
        message.warning('制单检验项目已变化，请重新选择来源');
        return;
      }
      const current = draft.value;
      draft.value = {
        ...data,
        date,
        lines: current.lines,
        batchQty: current.batchQty,
        inspectionQty: current.inspectionQty,
        badQty: current.badQty,
        defect: current.defect,
        defectImages: current.defectImages,
        remark: current.remark,
      };
    } catch {
      if (valid(token)) message.warning('未能更新方案，已保留原送检日期');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function warn(text: string, field?: string) {
    if (field === 'defect' || field === 'defectImages') tab.value = 'defect';
    else collapsed.value = false;
    message.warning(text);
    return undefined;
  }
  function payload() {
    const old = original.value;
    for (const key of headerInputs.filter(write)) {
      const value = draft.value[key];
      if (required(key) && (value == null || (typeof value === 'string' && !value.trim()))) return warn('请填写' + titles[key], key);
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) return warn(titles[issue.key] + '，' + issue.message, issue.key);
    const quantities = quantityIssue(draft.value, limit.value);
    if (quantities) return warn(quantities);
    const patch = changes(draft.value, old, write);
    if (write('lines') && (!old || draftValue(lines.value) !== draftValue(old.lines))) {
      const originalRows = new Map(old?.lines?.map((row) => [row.id, row]));
      const submitted: Record<string, unknown>[] = [];
      for (const [i, row] of lines.value.entries()) {
        const previous = row.id ? originalRows.get(row.id) : undefined;
        const size = row.kind === 'SIZE';
        if (
          (size && write('actual') && !/^\d{1,16}(?:\.\d{1,8})?$/.test(displayDecimal(row.actual))) ||
          (!size && write('qualified') && row.qualified == null)
        ) {
          reveal(row);
          return warn('第 ' + (i + 1) + ' 个检验项目' + (size ? '请填写非负实测值，最多16位整数、8位小数' : '请选择合格或不合格'));
        }
        submitted.push(lineChanges(row, previous, write));
      }
      const invalid = rows.missing(draft.value, old, write);
      if (invalid) {
        reveal(lines.value[Number(/第 (\d+) 行/.exec(invalid.message)?.[1] ?? 1) - 1]);
        return warn(invalid.message);
      }
      rows.prepare('lines', draft.value, old, submitted);
      if (submitted.length && (!old || submitted.some((r) => Object.keys(r).some((k) => k !== 'sourceKey' && k !== 'id')))) patch.lines = submitted;
    }
    if (defective.value && view('defect') && !draft.value.defect?.trim())
      return warn(write('defect') ? '有不良件或项目不合格，请填写缺陷描述' : '不合格必须说明缺陷，请核对缺陷描述权限', 'defect');
    if (!old && source.value) {
      Object.assign(patch, source.value);
      // 预览时尚未匹配到方案也要校验，避免保存时无提示地改用新发布版本。
      if (draft.value.mpsVersion != null) {
        patch.mpsVersion = draft.value.mpsVersion;
        if (view('planId')) patch.expectedPlanId = draft.value.planId ?? '0';
      }
    }
    return patch;
  }
  function ask(title: string, action: () => void | Promise<void>, danger = false) {
    if (confirm || locked.value) return;
    const token = epoch;
    confirm = Modal.confirm({
      title,
      okText: '确认',
      cancelText: '取消',
      okType: danger ? 'danger' : 'primary',
      onOk: () => {
        if (token === epoch && isCurrentSession(session) && !locked.value) return action();
      },
      afterClose: () => {
        if (token === epoch) confirm = undefined;
      },
    });
  }
  function writeFailed(error: unknown) {
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    const code = e?.data?.code;
    if (code === 30004 || code === 30038 || (code == null && e?.response?.status !== 403)) {
      if (code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
      reset();
      emit('reloadList');
    }
  }
  async function save() {
    if (!editable.value || locked.value || !visible.value || !isCurrentSession(session) || (original.value && !dirty.value)) return;
    const token = epoch;
    busy.value = true;
    try {
      if (!extra.validate()) {
        collapsed.value = false;
        return;
      }
      const body = payload();
      if (!body || !editable.value || !isCurrentSession(session)) return;
      try {
        if (original.value && !Object.keys(body).length) {
          if (!extra.dirty.value) {
            message.info('没有需要保存的修改');
            return;
          }
          await extra.saveOnly();
        } else {
          if (original.value) Object.assign(body, { id: original.value.id, version: original.value.version });
          await api.save(extra.attach(body), extra.design.actionConfig());
        }
        if (token !== epoch || !isCurrentSession(session)) return;
        message.success('已保存草稿');
        reset();
        emit('reloadList');
      } catch (error) {
        if (token === epoch && isCurrentSession(session)) writeFailed(error);
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function transition(op: Action) {
    const row = original.value;
    if (!row || !allowed(row, op) || dirty.value || locked.value) return;
    const token = epoch;
    const hint = op === 'void' ? '作废后无法恢复。' : '';
    ask(
      '确认' + actions[op] + '「' + title.value + '」？' + hint,
      async () => {
        if (!allowed(row, op) || dirty.value) return;
        busy.value = true;
        try {
          await api.transition(op, row);
          if (token !== epoch || !isCurrentSession(session)) return;
          message.success('已' + actions[op]);
          reset();
          emit('reloadList');
        } catch (error) {
          if (token === epoch && isCurrentSession(session)) writeFailed(error);
        } finally {
          if (token === epoch) busy.value = false;
        }
      },
      op === 'void'
    );
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset);
  onBeforeUnmount(reset);
  defineExpose({ visible, busy: locked, showModal, startRecheck, requestClose });
</script>
<style scoped>
  :global(.record-panel.finished-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.finished-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
    align-content: start;
    color: var(--di-text);
    container-type: inline-size;
  }
  .sheet-card {
    min-width: 0;
    background: var(--di-surface);
    padding: 12px;
    border: 1px solid var(--di-line);
    border-radius: var(--ant-border-radius-lg, 8px);
  }
  .sheet-card :deep(.inline-fields) {
    margin-bottom: 0;
  }
  .header-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px 16px;
    align-items: start;
  }
  .wide {
    grid-column: 1 / -1;
  }
  .header-grid :deep(.ant-form-item) {
    min-width: 0;
    margin: 0;
  }
  .sheet-card :deep(.ant-input-number),
  .header-grid :deep(.ant-picker) {
    width: 100%;
  }
  .hint {
    color: var(--di-secondary);
    line-height: 1.65;
  }
  .blocked {
    color: var(--ant-color-error, #d4380d);
    font-size: 12px;
    margin-inline-start: 8px;
  }
  .readonly {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .header-grid {
    margin-block-end: 12px;
  }
  @container (max-width:980px) {
    .header-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @container (max-width:480px) {
    .header-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
