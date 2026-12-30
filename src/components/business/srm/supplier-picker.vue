<template>
  <RecordPanel v-if="options && allowed" open title="选择供方" :dialog-width="1080" :dirty="!!reason.trim()" @close="close">
    <div :hidden="!!pending" class="picker">
      <a-form class="query-form" @submit="search">
        <a-row class="query-form-row">
          <a-form-item class="query-form-item" label="供方"
            ><a-input v-model:value.trim="filters.keyword" allow-clear :maxlength="100" placeholder="编码或名称"
          /></a-form-item>
          <a-form-item class="query-form-item" label="等级"
            ><EnumSelect v-model:value="filters.grade" :options="selectionGrades" placeholder="全部" width="106px"
          /></a-form-item>
          <a-form-item class="query-form-item" label="合作状态"
            ><EnumSelect v-model:value="filters.state" :options="availableStates" placeholder="全部" width="122px"
          /></a-form-item>
          <a-form-item class="query-form-item"
            ><a-space
              ><a-button type="primary" html-type="submit" :loading="loading">查询</a-button><a-button @click="reset">重置</a-button></a-space
            ></a-form-item
          >
        </a-row>
      </a-form>
      <div class="table-btn-block">
        <div class="table-operate-block">点击行选定供方。{{ options.itemIds ? '按所有明细的最低等级排序。' : '' }}限制合作排在最后。</div>
        <div class="table-setting-block">
          <TableOperator
            v-model="columns"
            :table-id="TABLE_ID_CONST.SRM.SELECTION_PICKER"
            :refresh="load"
            :show-fullscreen="false"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="error" type="error" show-icon :message="error" />
      <a-alert v-else-if="conflicts.length" type="warning" show-icon message="请核对供货范围" :description="conflicts.join('；')" />
      <RecordTable
        v-if="!error && columns.length"
        :columns="personalListColumns"
        :data-source="rows"
        :query="header"
        :pagination="false"
        size="small"
        bordered
        :loading="loading"
        :custom-row="clickRow"
        row-key="archiveId"
        :scroll="{ x: 'max-content', y: 'max(180px, calc(100dvh - 390px))' }"
        @query-change="page = 1"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'name'">{{ record.name }} <a-tag v-if="record.limited" color="orange">限制合作</a-tag></template>
          <a-tag v-else-if="column.dataIndex === 'grade'" :color="record.warning ? 'orange' : undefined">{{ gradeLabel(record.grade) }}</a-tag>
          <template v-else-if="column.dataIndex === 'lines'">
            <div v-for="(line, i) in record.lines" :key="i" class="basis">
              {{ basis(line) }}
              <div v-if="lineText(line)" class="reference">{{ lineText(line) }}</div>
            </div>
          </template>
          <template v-else-if="column.dataIndex === 'website'">
            <a v-if="website(record)" :href="website(record)?.href" target="_blank" rel="noopener noreferrer" @click.stop>{{
              website(record)?.host
            }}</a>
            <span v-else>—</span>
          </template>
          <template v-else>{{ display(record, column.dataIndex) }}</template>
        </template>
        <template #emptyText>{{ loading ? '正在查询' : '没有符合条件的供方，请调整筛选条件或核对分类' }}</template>
      </RecordTable>
      <div v-if="!error && columns.length" class="query-table-page">
        <a-pagination
          v-model:current="page"
          v-model:page-size="size"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :total="filtered.length"
          :show-total="totalText"
          show-size-changer
          @show-size-change="page = 1"
        />
      </div>
    </div>
    <div v-if="pending" class="confirm">
      <strong>{{ pending.code }} · {{ pending.name }}</strong>
      <div v-if="partyColumns.length" class="reference">{{ referenceText(partyColumns, pending) }}</div>
      <a-alert v-if="pending.warning" show-icon type="warning" message="请注意，当前选择为低等级供应商" />
      <a-alert v-if="pending.limited" show-icon type="warning" message="所选供方存在限制合作分类" />
      <div v-for="(line, i) in pending.lines" :key="i">
        {{ basis(line) }}
        <div v-if="lineText(line)" class="reference">{{ lineText(line) }}</div>
      </div>
      <a-alert v-if="blocked" type="error" :message="blocked" />
      <a-textarea
        v-else-if="needReason"
        v-model:value="reason"
        aria-label="选用理由"
        placeholder="请填写选用限制合作供方的理由"
        :maxlength="500"
        show-count
        :rows="3"
      />
    </div>
    <template #footer="{ close: requestClose }">
      <a-space wrap>
        <a-button @click="requestClose">取消</a-button>
        <a-button
          v-if="pending"
          @click="
            pending = undefined;
            reason = '';
          "
          >重新选择</a-button
        >
        <a-button v-if="pending" type="primary" :disabled="!!blocked || (needReason && !reason.trim())" @click="finish">{{
          options.suggestOnly ? '确认建议' : '确认选用'
        }}</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { selectionApi } from '/@/api/business/srm/selection/selection-api';
  import {
    canSelect,
    gradeLabel,
    selectionGrades,
    selectionStates,
    stateLabel,
    supplierWebsite,
    type Candidate,
    type CandidateLine,
    type CandidateQuery,
    type PickerOptions,
    type SupplierChoice,
  } from '/@/api/business/srm/selection/selection-model';
  import { useRecordList } from '/@/components/framework/record-list';
  import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, getSessionGeneration, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import { archiveTypeOf, referenceText, usePartyReferences, useSelectionItems, useSrmReference } from './references';

  const emit = defineEmits<{ select: [choice: SupplierChoice] }>();
  const user = useUserStore();
  const options = ref<PickerOptions>();
  const allowed = computed(() => !!options.value && canSelect(options.value.scene));
  const availableStates = selectionStates.filter((s) => !['PAUSED', 'ELIMINATED'].includes(s.value));
  const filters = ref<Pick<CandidateQuery, 'keyword' | 'grade' | 'state'>>({});
  const header = ref<HeaderQuery>({});
  const page = ref(1);
  const size = ref(PAGE_SIZE);
  const totalText = (total: number) => '共 ' + total + ' 家';
  const loading = ref(false);
  const error = ref('');
  const strict = ref(true);
  const conflicts = ref<string[]>([]);
  const candidates = ref<Candidate[]>([]);
  const pending = ref<Candidate>();
  const reason = ref('');
  const needReason = computed(() => !!pending.value?.limited && !options.value?.suggestOnly);
  const blocked = computed(() => {
    if (needReason.value && options.value?.canReason === false) return '没有选用理由填写权限，请选择其他供方';
    if (strict.value && pending.value?.warning && !options.value?.suggestOnly && options.value?.canConfirm === false)
      return '没有低等级选用确认权限，请选择其他供方';
    return '';
  });
  const website = (row: Candidate) => (user.canViewField('srmProfile', 'website') ? supplierWebsite(row.website) : undefined);
  const makeColumns = () => [
    { title: '供方名称', dataIndex: 'name', width: 180 },
    { title: '供方编码', dataIndex: 'code', width: 168 },
    { title: '等级', dataIndex: 'grade', width: 92 },
    { title: '合作状态', dataIndex: 'state', width: 118 },
    { title: '逐行分类及等级依据', dataIndex: 'lines', width: 320 },
    ...(user.canViewField('srmProfile', 'website') ? [{ title: '联系网址', dataIndex: 'website', width: 148 }] : []),
  ];
  const columns = ref(makeColumns());
  function basis(line: CandidateLine) {
    const path = [line.mainName, line.firstName, line.categoryName].join(' / ');
    const explanation = user.canViewField('srmScore', 'gradeReason') ? line.explanation : undefined;
    const restricted = line.state === 'LIMITED';
    const since = restricted && line.stateTime && user.canViewField('srmRelation', 'stateTime') ? line.stateTime + ' 起限制' : '';
    const restriction =
      restricted && line.restrictionReason && user.hasPermission('srm:relation:query') && user.canViewField('srmRelationChange', 'reason')
        ? '限制原因 · ' + line.restrictionReason
        : '';
    return [
      options.value?.itemIds ? '第 ' + line.lineNo + ' 行' : '',
      path,
      gradeLabel(line.grade),
      stateLabel(line.state),
      explanation,
      since,
      restriction,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  function display(row: Candidate, key: string) {
    if (key === 'lines') return row.lines.map(basis).join(' ');
    if (key === 'state') return [...new Set(row.lines.map((line) => stateLabel(line.state)))].join('、');
    if (key === 'grade') return gradeLabel(row.grade);
    if (key === 'website') return website(row)?.host || '';
    return key === 'name' ? row.name : row.code;
  }
  // 全量候选分组查询，任何表头排序都不能把限制合作排到常规组之前。
  const filtered = computed(() => {
    const rank = (value: unknown) => selectionGrades.findIndex((g) => g.desc === value);
    const group = (limited: boolean) =>
      queryLocal(
        candidates.value.filter((row) => row.limited === limited),
        header.value,
        display,
        (field, a, b) => (field === 'grade' ? rank(a) - rank(b) : undefined)
      );
    return [...group(false), ...group(true)];
  });
  const rows = computed(() => filtered.value.slice((page.value - 1) * size.value, page.value * size.value));
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...columns.value, ...partyColumns.value],
  );
  const shown = (key: string) => !!pending.value || referenceVisible(key);
  const currentRows = () => (pending.value ? [pending.value] : rows.value);
  const selectedField = (key: string) => allowed.value && !error.value && user.canViewField('srmSelection', key);
  const partyColumns = usePartyReferences<Candidate>({
    rows: currentRows,
    enabled: () => shown('name') && selectedField('archiveId') && selectedField('archiveName'),
    id: (row) => row.archiveId,
    type: (row) => {
      if (options.value?.scene !== 'BID') return 1;
      if (!selectedField('mainName')) return;
      const type = archiveTypeOf(row.lines[0]?.mainName);
      return row.lines.every((line) => archiveTypeOf(line.mainName) === type) ? type : undefined;
    },
  });
  const basisRows = computed(() => currentRows().flatMap((row) => row.lines));
  const categoryColumns = useSrmReference<CandidateLine>({
    source: 'srmDirectory', slot: 'category', label: '供货分类', rows: () => basisRows.value, id: (line) => line.categoryId,
    enabled: () => shown('lines') && selectedField('categoryId') && selectedField('categoryName'),
  });
  const itemColumns = useSelectionItems(() => basisRows.value, () => shown('lines') && selectedField('itemId') && selectedField('mainName'));
  const lineText = (line: CandidateLine) => referenceText([...categoryColumns.value, ...itemColumns.value], line);
  const list = useRecordList(() => rows.value, { key: (r) => r.archiveId, disabled: () => loading.value, open: choose });
  function clickRow(row: Candidate, index: number) {
    const attrs = list.customRow(row, index);
    return {
      ...attrs,
      onClick(e: MouseEvent) {
        attrs.onClick(e);
        if (e.detail === 1 && list.current === row) choose(row);
      },
    };
  }
  let session: ReturnType<typeof captureSession>;
  let tick = 0;
  function close() {
    tick++;
    options.value = undefined;
    loading.value = false;
    candidates.value = [];
    pending.value = undefined;
    reason.value = '';
    conflicts.value = [];
    filters.value = {};
    header.value = {};
    list.locate(undefined);
  }
  watch(
    [getSessionGeneration, () => user.fieldPermissions, () => user.permissionVersion, allowed],
    ([generation, fields, version, permitted], previous) => {
      if (!permitted || generation !== previous[0] || fields !== previous[1] || version !== previous[2]) close();
    }
  );
  onBeforeUnmount(close);
  function showModal(input: PickerOptions) {
    close();
    if (!canSelect(input.scene)) {
      message.warning('请核对选商、档案及分类等级查看权限');
      return;
    }
    session = captureSession();
    columns.value = makeColumns();
    options.value = { ...input };
    reset();
  }
  function reset() {
    filters.value = {};
    header.value = {};
    search();
  }
  function search() {
    page.value = 1;
    void load();
  }
  async function load() {
    if (!allowed.value || !options.value || pending.value || !isCurrentSession(session)) return;
    const ticket = ++tick;
    loading.value = true;
    error.value = '';
    candidates.value = [];
    conflicts.value = [];
    list.locate(undefined);
    const { scene, categoryId, materialCategoryId, itemIds, archiveId } = options.value;
    try {
      const { data } = await selectionApi.candidates({ scene, categoryId, materialCategoryId, itemIds, archiveId, ...filters.value });
      if (ticket !== tick || !allowed.value || !isCurrentSession(session)) return;
      if (!data.enabled) {
        error.value = '当前入口未启用分类选商，请刷新后重试';
        return;
      }
      strict.value = data.strict;
      conflicts.value = data.conflicts;
      candidates.value = data.candidates;
      if (!rows.value.length) page.value = 1;
    } catch (e) {
      if (ticket !== tick || !isCurrentSession(session) || isStaleSessionError(e)) return;
      error.value = '候选供方加载失败，请刷新重试';
      errorReporter.captureError(e);
    } finally {
      if (ticket === tick) loading.value = false;
    }
  }
  function choose(row: Candidate) {
    if (!allowed.value || loading.value || pending.value || !rows.value.includes(row) || !isCurrentSession(session)) return;
    pending.value = row;
    if (!row.warning && !row.limited) finish();
  }
  function finish() {
    const row = pending.value;
    const context = options.value;
    if (
      !context ||
      !row ||
      !allowed.value ||
      !isCurrentSession(session) ||
      !rows.value.includes(row) ||
      blocked.value ||
      (needReason.value && !reason.value.trim())
    )
      return;
    const choice: SupplierChoice = {
      ...row,
      confirmed: row.warning && !context.suggestOnly && context.canConfirm !== false,
      reason: needReason.value ? reason.value.trim() : undefined,
    };
    close();
    emit('select', choice);
  }
  defineExpose({ showModal, close });
</script>
<style scoped>
  .picker,
  .confirm {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .reference,
  .picker .table-operate-block {
    color: var(--di-secondary);
  }
  .confirm {
    display: grid;
    gap: 12px;
  }
  .basis + .basis {
    border-top: 1px solid var(--di-line);
    margin-top: 4px;
    padding-top: 4px;
  }
</style>
