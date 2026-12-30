<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :navigation="savedIssue ? undefined : original && (navigation?.recordKey == null || navigation.recordKey === original.id) ? navigation : undefined"
    :title="savedIssue ? '保存结果' : title"
    :dialog-width="1140"
    :busy="locked"
    :dirty="!savedIssue && dirty"
    :draft="tracked"
    :tracking-ready="!savedIssue && extra.ready.value"
    :save-changes="savedIssue ? undefined : editable ? save : undefined"
    @close="reset"
  >
    <a-alert v-if="savedIssue" type="warning" show-icon :message="savedIssue" />
    <div v-else class="sheet">
      <RecordSection title="送检信息">
        <template #meta>
          <a-tag v-if="original?.status">{{ states[original.status] }}</a-tag>
          <a-tag v-if="!dirty && original?.passed != null" :color="original.passed ? 'green' : 'red'">{{
            original.passed ? '合格' : '不合格'
          }}</a-tag>
          <a-button v-if="original" type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开单头' : '收起单头' }}</a-button>
        </template>
        <div v-show="!collapsed">
          <a-descriptions v-if="original" size="small" :column="{ xs: 1, sm: 2, lg: 3 }">
            <a-descriptions-item v-if="original.number" label="理化单号">{{ original.number }}</a-descriptions-item>
            <a-descriptions-item label="来源类型">{{ sources[original.sourceType] }}</a-descriptions-item>
            <a-descriptions-item label="来源单号">{{ original.sourceNumber }}</a-descriptions-item>
            <a-descriptions-item v-if="original.countNumber" label="预缩盘点">{{ original.countNumber }}</a-descriptions-item>
          </a-descriptions>
          <ReferenceValues v-if="original" :source="physicalDocument(original.sourceType)" label="来源单" :id="physicalDocumentId(original.sourceType, original)" :enabled="view('sourceType') && view('sourceId')" />
          <ReferenceValues v-if="original?.countNumber" source="stockCount" label="预缩盘点" :id="original.countId" :enabled="view('countId')" />
          <a-form layout="vertical" :disabled="locked">
            <template v-if="!original">
              <a-row :gutter="16">
                <a-col :xs="24" :sm="8"
                  ><a-form-item label="来源类型" required
                    ><EnumSelect
                      v-model:value="selectedType"
                      :options="sourceOptions"
                      placeholder="选择来源类型"
                      width="100%"
                      @change="changeType" /></a-form-item
                ></a-col>
                <a-col :xs="24" :sm="16"
                  ><a-form-item label="来源单号"
                    ><a-input-search
                      v-model:value.trim="keyword"
                      :maxlength="80"
                      allow-clear
                      placeholder="输入来源单号检索"
                      enter-button="查询"
                      :loading="finding"
                      @search="find" /></a-form-item
                ></a-col>
              </a-row>
              <RecordTable
                @column-visibility="rowAnchors.changed"
                ref="sourcesTable"
                :table-id="TABLE_ID_CONST.BUSINESS.QUALITY_PHYSICAL_SOURCE"
                row-key="sourceId"
                :columns="candidateDisplayColumns"
                :data-source="candidates"
                :loading="finding"
                :pagination="false"
                :scroll="{ y: 230, x: 'max-content' }"
                size="small"
                bordered
              >
                <template #bodyCell="{ record, column }"
                  ><a-button v-if="column.dataIndex === 'choose'" type="link" :disabled="locked" @click="choose(record)">{{
                    draft.sourceId === record.sourceId ? '已选' : '选择'
                  }}</a-button></template
                >
              </RecordTable>
              <p class="tip">仅显示最近 100 条可送检来源。已选 {{ draft.sourceNumber || '—' }}</p>
              <ReferenceValues v-if="draft.sourceId && draft.sourceType === selectedType" :source="physicalDocument(draft.sourceType)" label="已选来源单" :id="physicalDocumentId(draft.sourceType, draft)" :enabled="isOpen && view('sourceId') && view('sourceType')" />
            </template>
            <a-form-item v-if="view('remark') && extra.design.shown('remark')" label="送检说明" data-design-field="remark">
              <a-textarea
                v-if="writable('remark', !original)"
                v-model:value="draft.remark"
                :maxlength="500"
                :auto-size="{ minRows: 2, maxRows: 4 }"
              />
              <span v-else>{{ draft.remark || '—' }}</span>
            </a-form-item>
            <InlineFields :disabled="!editable || locked" :unsaved="dirty || locked" />
          </a-form>
        </div>
      </RecordSection>
      <RecordSection v-if="original && view('tests')" title="检测结果">
        <a-alert v-if="original.status === 'WAIT'" type="info" show-icon message="待转记录尚未生成报告，请返回列表执行转物测。" />
        <template v-else>
          <p v-if="canAppend" class="tip">至少填写一个界限。实测等于界限时合格，保存后显示判定。可按项目上传报告图片。</p>
          <RecordTable
            ref="testsTable"
            :table-id="TABLE_ID_CONST.BUSINESS.QUALITY_PHYSICAL_LINES"
            :row-key="rowId"
            :columns="columns"
            :data-source="draft.tests ?? []"
            :pagination="false"
            :scroll="{ x: 'max-content', y: 'clamp(210px, 40dvh, 420px)' }"
            size="small"
            bordered
          >
            <template #action>
              <a-button v-if="canAppend" :disabled="locked || (draft.tests?.length ?? 0) >= 100" @click="append">新增项目</a-button>
              <a-button v-if="testsTable?.hasQuery" @click="testsTable.reset()">重置筛选与排序</a-button>
              <RowSettings group="tests" :disabled="locked || dirty" />
            </template>
            <template #bodyCell="{ record, column }">
              <span v-if="column.dataIndex === 'position'">{{ rowNumber(record) }}</span>
              <RowCell v-else-if="column.dynamic" group="tests" :item="column.dynamic" :rows="[record]" :editable="canWriteRows && !locked" />
              <a-input
                v-else-if="column.dataIndex === 'testName' && cell(record, 'testName')"
                v-model:value="record.testName"
                :maxlength="100"
                :disabled="locked"
                placeholder="检测项目"
              />
              <DecimalNumber
                v-else-if="numeric.includes(column.dataIndex) && cell(record, column.dataIndex)"
                v-model:value="record[column.dataIndex]"
                :precision="6"
                :disabled="locked"
                style="width: 100%"
              />
              <FileUpload
                v-else-if="column.dataIndex === 'reportImages'"
                :default-file-list="record.reportImages ?? []"
                multiple
                accept=".jpg,.jpeg,.png,.webp"
                :max-upload-size="9"
                button-text="添加图片"
                :disabled="busy || !cell(record, 'reportImages') || !user.hasPermission('support:file:upload')"
                @pending="pending(record, $event)"
                @change="pictures(record, $event)"
              />
              <a-button
                v-else-if="column.dataIndex === 'remove' && (!record.rowKey || canRemove)"
                size="small"
                type="link"
                danger
                :disabled="locked"
                @click="remove(record)"
                >删除</a-button
              >
              <template v-else>{{ display(record, column.dataIndex) }}</template>
            </template>
          </RecordTable>
        </template>
      </RecordSection>
      <RecordSection v-if="original" title="单据记录">
        <a-descriptions size="small" :column="{ xs: 1, sm: 2 }">
          <a-descriptions-item v-if="view('createBy')" label="创建人">{{ original.createByName || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="view('createTime')" label="创建时间">{{ original.createTime }}</a-descriptions-item>
          <a-descriptions-item v-if="view('updateBy')" label="更新人">{{ original.updateByName || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="view('updateTime')" label="更新时间">{{ original.updateTime }}</a-descriptions-item>
        </a-descriptions>
        <a-button v-if="can('history') && view('status')" type="link" :disabled="locked" @click="history">查看变更记录</a-button>
        <a-list v-if="logs" :data-source="logs" size="small"
          ><template #renderItem="{ item }"
            ><a-list-item
              ><a-space>{{ item.time }} {{ item.action }}</a-space></a-list-item
            ></template
          ></a-list
        >
      </RecordSection>
    </div>
    <template #footer>
      <a-button v-if="savedIssue" @click="requestClose">关闭</a-button>
      <a-space v-else wrap>
        <a-button :disabled="locked" @click="requestClose">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :disabled="locked || !extra.ready.value || (!!original && !dirty)" :loading="busy" @click="save">{{
          original ? '保存草稿' : '确认送检'
        }}</a-button>
        <a-button v-if="printing && can('print')" type="primary" :disabled="locked" @click="printReport">打印报告</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useProductionReferences, physicalDocument, physicalDocumentId } from '/@/components/business/mps/reference-columns';
  import { nextTick, computed, ref, shallowRef, onBeforeUnmount, toRaw } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import type { RecordNavigation, RecordTableHandle } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { useSourceRowNumber } from '/@/components/business/design/detail-page';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { physicalApi as api } from '/@/api/business/quality/physical/physical-api';
  import {
    canCreatePhysical,
    resource,
    sources,
    states,
    values,
    patchLine,
    type Candidate,
    type Source,
    type Physical,
    type TestLine,
  } from '/@/api/business/quality/physical/physical-model';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore(),
    panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const savedIssue = ref('');
  const can = (op: string) => user.permissionsReady && user.hasPermission('quality:physical:query') && user.hasPermission('quality:physical:' + op);
  const view = (key: string) => can('query') && user.canViewField(resource, key);
  const original = shallowRef<Physical>(),
    draft = ref<Partial<Physical> & { sourceVersion?: number }>({});
  const sourcesTable = ref<{ reset(): void }>();
  const testsTable = ref<RecordTableHandle>();
  const rowNumber = useSourceRowNumber(computed(() => draft.value.tests ?? []));
  const isOpen = ref(false),
    busy = ref(false),
    finding = ref(false),
    printing = ref(false),
    collapsed = ref(false);
  const initial = ref(''),
    pendingFiles = ref(new Set<string>()),
    keyword = ref(''),
    selectedType = ref<Source>(),
    candidates = ref<Candidate[]>([]);
  const logs = ref<{ time: string; action: string }[]>();
  const extra = useInlineFields(resource),
    dynamic = useRowColumns(extra.design);
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => isOpen.value && (initial.value !== draftValue(draft.value) || extra.dirty.value));
  const locked = computed(() => busy.value || finding.value || pendingFiles.value.size > 0);
  const editable = computed(() => !printing.value && (original.value ? can('update') && original.value.status === 'DRAFT' : canCreatePhysical(user)));
  const writable = (key: string, add = false) => editable.value && view(key) && user.canEditField(add ? resource + 'Create' : resource, key);
  const canWriteRows = computed(() => !!original.value && writable('tests'));
  const cell = (row: TestLine, key: string) => canWriteRows.value && writable(key, !row.rowKey);
  const canAppend = computed(
    () =>
      canWriteRows.value && writable('tests', true) && writable('testName', true) && (writable('lowerLimit', true) || writable('upperLimit', true))
  );
  const canRemove = computed(() => canWriteRows.value && [...values, 'reportImages'].every((key) => writable(key)));
  const title = computed(() => (original.value ? '理化报告 · ' + (original.value.number ?? '详情') : '新增理化送检'));
  const sourceOptions = computed(() =>
    Object.entries(sources)
      .filter(([type]) => {
        if (type === 'MpsLine') return user.hasPermission('mps:order:query');
        if (type === 'OrderColor') {
          return (
            user.hasPermission('order:productionorder:query') &&
            user.hasPermission('product:item:query') &&
            ['orderNo', 'status', 'adjustmentStatus', 'lines'].every((key) => user.canViewField('productionOrder', key)) &&
            ['itemId', 'itemCode', 'po', 'colorCode', 'color'].every((key) => user.canViewField('productionOrderLine', key)) &&
            ['code', 'colors'].every((key) => user.canViewField('productItem', key))
          );
        }
        if (type === 'FabricPurchase' || type === 'AccessoryPurchase') {
          const order = type === 'FabricPurchase' ? 'fabricPurchase' : 'accessoryPurchase';
          const material = type === 'FabricPurchase' ? 'materialItem' : 'materialAccessory';
          return (
            user.hasPermission('order:' + type.toLowerCase() + ':query') &&
            user.hasPermission(type === 'FabricPurchase' ? 'material:item:query' : 'material:accessory:query') &&
            ['orderNo', 'status', 'lines'].every((key) => user.canViewField(order, key)) &&
            ['itemId', 'itemName', 'quantity'].every((key) => user.canViewField(order + 'Line', key)) &&
            ['code', 'name'].every((key) => user.canViewField(material, key))
          );
        }
        return user.hasPermission('supply:' + type.toLowerCase() + ':query');
      })
      .map(([value, desc]) => ({ value, desc }))
  );
  const sourceColumns = [
    { title: '来源单号 / PO / 款色码', dataIndex: 'sourceNumber', width: 420, configurable: false },
    { title: '操作', dataIndex: 'choose', width: 90, headerQuery: false },
  ];
  const labels: Record<string, string> = {
    testName: '检测项目',
    lowerLimit: '下限',
    upperLimit: '上限',
    measured: '实测',
    passed: '判定',
    reportImages: '报告图片',
  };
  const numeric = ['lowerLimit', 'upperLimit', 'measured'];
  function display(row: TestLine, key: string) {
    if (key === 'passed') return dirty.value || row.passed == null ? '—' : row.passed ? '合格' : '不合格';
    if (key === 'reportImages') return row.reportImages?.map((file) => file.fileName || file.name || '图片').join('、') || '—';
    const value = row[key as keyof TestLine];
    return numeric.includes(key) ? displayDecimal(value) : String(value ?? '—');
  }
  const columns = computed(() => [
    { title: '行号', dataIndex: 'position', width: 66, fixed: 'left', headerQuery: false },
    ...Object.keys(labels)
      .filter(view)
      .map((dataIndex) => ({
        title: labels[dataIndex],
        dataIndex,
        key: dataIndex,
        configurable: !canWriteRows.value || !['testName', 'lowerLimit', 'upperLimit'].includes(dataIndex),
        customCell: () => ({ 'data-field': dataIndex }),
        headerValue: (row: TestLine) => display(row, dataIndex),
        headerCompare: numeric.includes(dataIndex) ? compareNumber : undefined,
        width: dataIndex === 'reportImages' ? 220 : dataIndex === 'testName' ? 175 : 130,
      })),
    ...dynamic.columns('tests').map((column) => ({ ...column, customCell: () => ({ 'data-field': column.dataIndex }) })),
    ...(canAppend.value || canRemove.value ? [{ title: '操作', dataIndex: 'remove', width: 75, fixed: 'right', headerQuery: false }] : []),
  ]);
  provideRowSheet(
    () => draft.value,
    (key) => key === 'tests' && canWriteRows.value && !locked.value,
    () => original.value
  );
  let seq = 0,
    localKey = 0;
  const rowId = (row: TestLine) => row.rowKey || row.localKey!;
  function pending(row: TestLine, active: boolean) {
    if (active) pendingFiles.value.add(rowId(row));
    else pendingFiles.value.delete(rowId(row));
  }
  function pictures(row: TestLine, files: UploadPreviewFile[]) {
    if (cell(row, 'reportImages') && files.every((f) => f.id) && files.length <= 9) row.reportImages = files;
  }
  function reveal(at: number, field: string) {
    const row = draft.value.tests?.[at];
    if (!row) return;
    testsTable.value?.reset();
    void testsTable.value?.focusRow(rowId(row), field);
  }
  function append() {
    if (!isOpen.value || !canAppend.value || locked.value || (draft.value.tests?.length ?? 0) >= 100) return;
    draft.value.tests = [...(draft.value.tests ?? []), { localKey: 'draft-' + ++localKey }];
    reveal(draft.value.tests.length - 1, 'testName');
  }
  function remove(row: TestLine) {
    if (isOpen.value && !locked.value && canWriteRows.value && (!row.rowKey || canRemove.value)) {
      draft.value.tests = draft.value.tests?.filter((item) => rowId(item) !== rowId(row));
    }
  }
  function reset() {
    savedIssue.value = '';
    ++seq;
    isOpen.value = busy.value = finding.value = collapsed.value = false;
    original.value = undefined;
    draft.value = {};
    pendingFiles.value.clear();
    logs.value = undefined;
    candidates.value = [];
    keyword.value = '';
    selectedType.value = undefined;
  }
  async function requestClose() {
    return !isOpen.value || !!(await panel.value?.requestClose());
  }
  function choose(row: Candidate) {
    if (
      isOpen.value &&
      !original.value &&
      !locked.value &&
      selectedType.value &&
      candidates.value.includes(row) &&
      canCreatePhysical(user) &&
      !printing.value
    )
      Object.assign(draft.value, { ...row, sourceType: selectedType.value });
  }
  let searchSeq = 0;
  function changeType() {
    if (!isOpen.value || original.value || busy.value) return;
    ++searchSeq;
    finding.value = false;
    sourcesTable.value?.reset();
    draft.value = { remark: draft.value.remark };
    candidates.value = [];
    void find();
  }
  async function find() {
    const type = selectedType.value;
    const permitted = () => isOpen.value && !original.value && canCreatePhysical(user) && sourceOptions.value.some((option) => option.value === type);
    if (!type || locked.value || !permitted()) return;
    const token = seq,
      request = ++searchSeq,
      session = captureSession();
    const active = () => token === seq && request === searchSeq && isCurrentSession(session) && type === selectedType.value && permitted();
    finding.value = true;
    candidates.value = [];
    try {
      const { data } = await api.sources(type, keyword.value);
      if (active()) candidates.value = data;
    } catch (error) {
      if (active()) errorReporter.captureError(error);
    } finally {
      if (token === seq && request === searchSeq) finding.value = false;
    }
  }
  async function showModal(id?: Id, print = false) {
    if (locked.value || !can('query') || (isOpen.value && !(await requestClose()))) return;
    if (locked.value || isOpen.value || !can('query')) return;
    reset();
    printing.value = print;
    if (!id && (print || !canCreatePhysical(user))) {
      message.warning('请核对送检来源、来源类型的新增权和状态查看权');
      return;
    }
    const token = ++seq,
      session = captureSession();
    busy.value = true;
    try {
      const row = id ? (await (print ? api.print(id) : api.detail(id))).data : undefined;
      if (token !== seq || !isCurrentSession(session)) return;
      row?.tests?.forEach((line) => {
        line.id = line.rowKey;
      });
      original.value = row;
      draft.value = row ? JSON.parse(JSON.stringify(row)) : {};
      await extra.load(row?.id, row?.version, false, row, editable.value);
      if (token !== seq || !isCurrentSession(session) || (!id && !canCreatePhysical(user))) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请重新打开');
        return;
      }
      initial.value = draftValue(toRaw(draft.value));
      isOpen.value = true;
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      if (token === seq) busy.value = false;
    }
  }
  async function history() {
    if (!original.value || !can('history') || locked.value) return;
    const token = seq;
    busy.value = true;
    try {
      const { data } = await api.history(original.value.id);
      if (token === seq) logs.value = data;
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      if (token === seq) busy.value = false;
    }
  }
  async function save() {
    if (savedIssue.value || !isOpen.value || (original.value && !dirty.value) || locked.value || !editable.value || !extra.ready.value) return false;
    const token = seq,
      session = captureSession();
    const restore = panel.value?.captureScroll?.();
    busy.value = true;
    try {
      const row = original.value,
        d = draft.value;
      if (!row && !canCreatePhysical(user)) return false;
      if (!row && (!d.sourceId || !d.sourceType || d.sourceVersion == null)) {
        message.warning('请先选择送检来源');
        return false;
      }
      if (!extra.validate()) return false;
      const issue = mainViolation(extra.design.schema.value?.appearance, d, row, (key) => writable(key, !row));
      if (issue) {
        message.warning(issue.message);
        return false;
      }
      const body: Record<string, unknown> = row
        ? { id: row.id, version: row.version }
        : { sourceId: d.sourceId, sourceVersion: d.sourceVersion, sourceType: d.sourceType };
      if (writable('remark', !row) && d.remark !== row?.remark) body.remark = d.remark ?? '';
      if (row && canWriteRows.value) {
        for (const [at, line] of (d.tests ?? []).entries()) {
          const missingName = cell(line, 'testName') && !line.testName?.trim();
          const missingLimit =
            (!line.rowKey || (cell(line, 'lowerLimit') && cell(line, 'upperLimit'))) && !line.lowerLimit?.trim() && !line.upperLimit?.trim();
          if (missingName || missingLimit) {
            reveal(at, missingName ? 'testName' : cell(line, 'lowerLimit') ? 'lowerLimit' : 'upperLimit');
            message.warning('检测结果第 ' + (at + 1) + ' 行' + (missingName ? '请填写检测项目' : '请至少填写一个检测界限'));
            return false;
          }
        }
        const invalid = dynamic.missing(d, row, (key) => writable(key));
        if (invalid) {
          if (invalid.group === 'tests') reveal(invalid.index, invalid.code);
          message.warning(invalid.message);
          return false;
        }
        const prior = new Map((row.tests ?? []).map((item) => [item.rowKey, item]));
        const submitted = (d.tests ?? []).map((line) => {
          const old = prior.get(line.rowKey),
            patch = patchLine(line, old, writable);
          dynamic.patch('tests', line, old, patch);
          return patch;
        });
        if (submitted.length !== prior.size || submitted.some((item) => Object.keys(item).some((k) => k !== 'rowKey'))) body.tests = submitted;
      }
      let id = row?.id;
      if (row) await api.update(extra.attach(body), extra.design.actionConfig());
      else id = (await api.create(extra.attach(body), extra.design.actionConfig())).data;
      if (token !== seq || !isCurrentSession(session)) return false;
      message.success(row ? '理化报告已保存' : '已加入理化待转');
      const current = () => token === seq && isCurrentSession(session) && isOpen.value && can('query');
      try {
        if (!id || !current()) throw new Error('无法回读已保存记录');
        const record = (await api.detail(id)).data;
        if (!current()) return false;
        if (!record || record.id !== id || record.version == null) throw new Error('最新记录版本不可用');
        record.tests?.forEach((line) => { line.id = line.rowKey; });
        await extra.load(record.id, record.version, false, record, record.status === 'DRAFT' && can('update'), true);
        if (!current()) return false;
        if (!extra.ready.value || extra.problem.value) throw new Error('扩展资料不可用');
        original.value = record;
        draft.value = JSON.parse(JSON.stringify(record));
        candidates.value = [];
        logs.value = undefined;
        initial.value = draftValue(toRaw(draft.value));
        await nextTick();
        if (!current()) return false;
        panel.value?.resetChanges?.();
        await restore?.();
        return current();
      } catch {
        if (token === seq && isCurrentSession(session)) savedIssue.value = '已保存，暂时无法读取最新记录。请关闭后从列表重新打开。';
        return false;
      } finally {
        if (token === seq && isCurrentSession(session)) emit('reloadList', id);
      }
    } catch (error) {
      errorReporter.captureError(error);
      const e = error as { data?: { code?: number }; response?: { status?: number } };
      if (
        token === seq &&
        isCurrentSession(session) &&
        (e.data?.code === 30004 || e.data?.code === 30038 || (!e.data?.code && e.response?.status !== 403))
      ) {
        savedIssue.value = '保存结果或版本待核对。请关闭后从列表重新打开，确认后再操作。';
        emit('reloadList');
      }
      return false;
    } finally {
      if (token === seq) busy.value = false;
    }
  }
  function printReport() {
    const row = original.value;
    if (!row || !printing.value || !can('print')) return;
    const target = window.open('', '_blank');
    if (!target) {
      message.warning('请允许弹出打印窗口');
      return;
    }
    const page = target.document;
    page.title = '理化报告';
    const heading = page.createElement('h2');
    heading.textContent = '理化报告 ' + (row.number ?? '');
    page.body.append(heading);
    const text = page.createElement('p');
    text.textContent = [row.sourceNumber, row.status && states[row.status], row.remark].filter(Boolean).join('　');
    page.body.append(text);
    const table = page.createElement('table');
    table.style.cssText = 'width:100%;border-collapse:collapse;text-align:left';
    const keys = Object.keys(labels).filter((k) => view(k) && k !== 'reportImages');
    const header = table.insertRow();
    for (const key of keys) header.insertCell().textContent = labels[key];
    for (const line of row.tests ?? []) {
      const tr = table.insertRow();
      for (const key of keys) {
        const cell = tr.insertCell();
        cell.style.border = '1px solid #999';
        cell.style.padding = '8px';
        const value = line[key as keyof TestLine];
        cell.textContent = value == null ? '—' : typeof value === 'boolean' ? (value ? '合格' : '不合格') : String(value);
      }
    }
    page.body.append(table);
    target.focus();
    target.print();
  }
  onBeforeUnmount(() => {
    ++seq;
  });
  defineExpose({ showModal, requestClose, isOpen, busy: locked, dirty });

  const rowAnchors = useReferenceAnchors();
  const candidateReferences = useProductionReferences(() => candidates.value, [
    {
      source: () => physicalDocument(selectedType.value), label: '来源单', slot: 'sourceId',
      enabled: () => isOpen.value && !original.value && view('sourceId') && view('sourceType') && rowAnchors.visible('sourceNumber'),
      id: row => physicalDocumentId(selectedType.value, row),
    },
  ]);
  const candidateDisplayColumns = computed(() => [...(sourceColumns), ...candidateReferences.value]);
</script>
<style scoped>
  .sheet {
    display: grid;
    gap: var(--record-section-gap, 16px);
    min-width: 0;
  }
  .sheet > * {
    min-width: 0;
  }
  .tip {
    color: var(--ant-color-text-secondary, #687587);
    margin: 8px 0;
  }
</style>
