<template>
  <section v-if="available.length" class="item-measure">
    <a-tabs :active-key="group" size="small" @change="switchGroup">
      <a-tab-pane v-for="key in available" :key="key" :tab="labels[key]" />
    </a-tabs>
    <div class="tech-bar">
      <a-space wrap>
        <a-tag v-if="reviewable && rights.statusVisible && original?.approvedFlag != null" :color="approved ? 'success' : 'default'">{{
          approved ? '已审核' : '未审核'
        }}</a-tag>
        <template v-if="rights.save && !item.disabledFlag && unlocked">
          <a-button
            type="primary"
            :data-design-button="label + '·保存'"
            :loading="posting && !reviewing"
            :disabled="!editable || !dirty"
            @click="save"
          >
            保存{{ label }}
          </a-button>
          <a-button v-if="canAdd" :data-design-button="label + '·添加'" :disabled="!editable || full || noSource" @click="add()">添加</a-button>
          <a-button
            v-if="canAdd"
            :data-design-button="label + '·复制'"
            :disabled="!editable || !list.single || full || noSource"
            @click="add(list.single)"
            >复制所选</a-button
          >

          <a-button
            v-if="canBring"
            data-design-button="尺寸推码·带入尺寸表"
            data-design-trigger="saved"
            :disabled="!editable || full || noSource"
            @click="openBrowser('source')"
            >带入尺寸表</a-button
          >
          <a-button
            v-if="canGrade"
            data-design-trigger="saved"
            data-design-button="尺寸推码·按基码推算"
            :disabled="!editable || !list.targets.length || !!table?.hasQuery || sizes.length < 2"
            @click="grade"
            >按基码推算</a-button
          >
          <a-button
            v-if="group !== 'fill' && (rights.write('measureUnit', true) || rights.write('measureUnit', false))"
            data-design-trigger="saved"
            :data-design-button="label + '·换算单位'"
            :disabled="!editable || !list.targets.length"
            @click="convertSelected"
            >换算单位</a-button
          >
          <a-button v-if="mayImport" :data-design-button="label + '·导入'" :disabled="!editable || dirty" @click="importer?.open()">导入</a-button>
          <a-button v-if="rights.remove" :data-design-button="label + '·上移'" :disabled="!mayMove(-1)" @click="move(-1)">上移</a-button>
          <a-button v-if="rights.remove" :data-design-button="label + '·下移'" :disabled="!mayMove(1)" @click="move(1)">下移</a-button>
          <a-button danger :data-design-button="label + '·移除'" :disabled="!editable || !removable" @click="remove">移除所选</a-button>
        </template>

        <a-button
          v-if="mayExport"
          :data-design-button="label + '·导出'"
          :disabled="busy || dirty || stale || !original || !!table?.hasQuery"
          :loading="exporting"
          @click="exportGroup"
          >导出本组</a-button
        >
        <a-button
          v-if="mayReview"
          :data-design-button="label + '·' + reviewText"
          :loading="reviewing"
          :disabled="busy || !!blocked || dirty || stale || !rows.length || item.disabledFlag"
          @click="review"
          >{{ reviewText }}</a-button
        >
        <a-button
          v-if="design.callable(hook) || (design.designing.value && design.schema.value?.appearance.flows?.[hook])"
          :data-design-button="'发送所选' + label"
          :data-design-key="hook"
          :disabled="!list.targets.length || busy || design.designing.value"
          :loading="design.busy.value"
          @click="send"
          >发送所选</a-button
        >
        <a-button v-if="table?.hasQuery" @click="table.reset()">重置筛选</a-button>
      </a-space>
      <a-space wrap>
        <span v-if="dirty" class="pending">本页未保存</span>
        <RowSettings :key="section" :group="section" :disabled="busy || !original || stale || blocked" />
        <a-button :loading="loading" :disabled="saving" @click="reload">刷新</a-button>
      </a-space>
    </div>

    <TechSourceBrowser
      v-if="choosing === 'source'"
      title="带入本款已保存的尺寸表"
      action="带入所选"
      :table-id="TABLE_ID_CONST.ITEM_MEASURE.gradeSource"
      :rows="sourceChoices"
      :fields="measureFields"
      :remaining="200 - rows.length"
      :require="sourceUnit ? '' : '请指定来源尺寸单位'"
      hint="原表未记录单位。请按实际单位勾选尺寸，数值不换算，公差不带入。"
      empty="当前款号没有已保存的尺寸明细"
      @cancel="closeBrowser"
      @apply="bring"
    >
      <span>来源尺寸单位</span>
      <a-radio-group v-model:value="sourceUnit" :options="units" aria-label="来源尺寸单位" />
    </TechSourceBrowser>
    <TechSourceBrowser
      v-if="choosing === 'plan'"
      title="按基码推算"
      action="应用所选"
      :table-id="TABLE_ID_CONST.ITEM_MEASURE.gradePlan"
      :rows="planChoices"
      :fields="planFields"
      :remaining="200 - rows.length"
      hint="只更新勾选的部位和款码，原行的档差、公差和备注保持不变。"
      empty="没有需要调整的尺寸"
      @cancel="closeBrowser"
      @apply="applyPlan"
    />
    <ExcelImport
      v-if="mayImport && original"
      :key="sheetKey"
      ref="importer"
      :title="label + '导入'"
      :api="excel"
      :columns="importColumns"
      @success="load(true)"
      :guidance="
        '按当前款号及分组版本校验。保留导出行的主键，新增行留空。空白不改，#清空# 清除可选值，未列行不删除。图片和动态列单独维护。' +
        (group === 'customer'
          ? '按内部裁剪号与部位逐行填写，尺寸原文按文本保留。'
          : group === 'fill' ? '' : '已有行不能通过 Excel 更换单位，请在页面「换算单位」后保存并重新导出。')
      "
    />
    <a-alert v-if="readbackWarning" type="warning" show-icon :message="readbackWarning" />
    <a-alert v-else-if="stale" type="warning" show-icon message="保存结果待核对，请刷新本页，确认最新资料后再操作。" />
    <a-alert v-else-if="!original && !loading" type="warning" show-icon message="读取失败，请刷新本页重试。" />
    <a-alert v-else-if="blocked" type="info" show-icon message="请先保存款号资料或放弃主表修改，再维护本页。" />
    <a-alert v-else-if="item.disabledFlag" type="info" show-icon message="已停用款号仅可查看。" />
    <a-alert
      v-else-if="reviewable && original && (!rights.statusVisible || original.approvedFlag == null)"
      type="info"
      show-icon
      message="审核状态不可见，本页仅可查看。"
    />

    <a-alert v-else-if="noSource && group === 'customer'" type="info" show-icon message="请先在本款「尺寸表」中添加并保存部位。" />
    <a-alert v-else-if="noSource" type="info" show-icon message="请先在「款色与款码」中添加并保存启用款码。" />
    <div v-else class="tech-caption">
      <span>{{ approved ? '撤审后才能修改' : label + '单独保存' }}</span>
      <span v-if="!rights.save" class="denied">无修改权限</span>
      <span v-else-if="group === 'grade' && canGrade && !approved">每个部位选一行基码。向前减、向后加，目标码档差优先。平码填 0。</span>
      <span v-else-if="group === 'fitting'">同一人多个部位可复制所选行后修改部位。</span>
      <span v-else-if="group === 'customer'">同一人共用内部裁剪号。每个部位填一行，可复制人员信息，尺寸按客户原文填写。</span>
      <span v-else-if="group === 'fill' && rights.view('fillWeight')">充绒量（克） = 版面积 × 充绒系数</span>
      <span v-if="group !== 'fill' && rights.view('measureUnit')">切换单位自动换算，保留至多 4 位小数。</span>
    </div>
    <div ref="host" class="tech-grid">
      <RecordTable
        :table-id="TABLE_ID_CONST.ITEM_MEASURE[group]"
        v-if="original"
        ref="table"
        :key="section"
        size="small"
        bordered
        :pagination="false"
        v-bind="list.table"
        :columns="columns"
        :row-key="rowKey"
        :data-source="rows"
        :scroll="{ y: 'clamp(228px, 47vh, 760px)' }"
        :local-value="localValue"
        @rows-change="visible = $event"
      >
        <template #bodyCell="{ record: row, column }">
          <RowCell v-if="column.dynamic" :rows="[row]" :item="column.dynamic" :group="section" :editable="editable" />
          <template v-else>
            <ProductPhoto
              v-if="column.key === 'picture'"
              :file="row.pictureFile"
              :editable="!loading && !posting && !reviewing && !stale && !blocked && !item.disabledFlag && canWrite(row, column.key)"
              @pending="pending"
              @change="setPicture(row, $event)"
            />
            <span v-else-if="!canWrite(row, column.key) || !rights.save || item.disabledFlag" class="tech-text">{{
              localValue(row, column.key) || '—'
            }}</span>

            <a-select
              v-else-if="column.key === 'styleSize'"
              :aria-label="column.title"
              show-search
              option-filter-prop="label"
              :options="sizeSource.options.value"
              :dropdown-style="sizeSource.columns.value.length ? optionWidth : undefined"
              :value="row.styleSize || undefined"
              placeholder="选择款码"
              :disabled="!editable || !sizes.length"
              @dropdown-visible-change="sizeMenu = $event"
              @update:value="row.styleSize = $event"
            >
              <template #option="entry"><SheetOption :entry="entry" /></template>
            </a-select>
            <a-select
              v-else-if="column.key === 'measureUnit'"
              :aria-label="column.title"
              :options="units"
              :value="row.measureUnit || undefined"
              placeholder="选择单位"
              :disabled="!editable"
              @update:value="changeUnit([row], $event)"
            />
            <a-select
              v-else-if="group === 'customer' && column.key === 'name'"
              :aria-label="column.title"
              show-search
              option-filter-prop="label"
              :options="positions"
              :value="row.name || undefined"
              placeholder="选择本款部位"
              :disabled="!editable || !positions.length"
              @update:value="row.name = $event"
            />
            <ArchiveText
              v-else-if="column.key === 'name'"
              kind="part"
              :context="row"
              v-model:value="row.name"
              :maxlength="120"
              placeholder="部位"
              :disabled="!editable"
            />
            <a-input
              v-else
              v-model:value="row[column.key]"
              :aria-label="column.title"
              :maxlength="column.max || 16"
              :inputmode="column.numeric ? 'decimal' : 'text'"
              :disabled="!editable"
            />
            <div v-if="column.key !== 'fillWeight' && rights.save && !item.disabledFlag && unlocked && !canWrite(row, column.key)" class="denied">
              {{ row.id ? '无修改权限' : '无新增填写权限' }}
            </div>
          </template>
        </template>
      </RecordTable>
      <a-spin v-else-if="loading" />
    </div>
    <div v-if="original" class="tech-count">共 {{ rows.length }} 条，已选 {{ list.selected.length }} 条</div>
  </section>
</template>

<script lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import { groups, measureAccess, labels } from '/@/api/business/product/item/item-measure-model';
  export function measureVisible() {
    const user = useUserStore();
    return groups.some((key) => measureAccess(user, key).visible);
  }
</script>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { measureApi, measureExcel } from '/@/api/business/product/item/item-measure-api';

  import {
    fields,
    customerPositions,
    duplicateCustomer,
    importFields,
    lineIssue,
    linePatch,
    sectionKey,
    sizesOf,
    units,
    weight,
    gradePlan,
    convertLine,
    compactLine,
    duplicateSize,
    measurementSources,
    selectedMeasurements,
    type Group,
    type Field,
    type Line,
    type Sheet,
  } from '/@/api/business/product/item/item-measure-model';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import ArchiveText from '/@/components/business/archive-text.vue';
  import type { Item } from '/@/api/business/product/item/item-model';
  import { optionWidth, SheetOption, useSheetVariants, useSheetView, watchSheetSource } from '/@/views/business/product/item/components/tech-sheet-view';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TechSourceBrowser, { type SourceChoice, type SourceColumn } from '/@/views/business/product/item/components/tech-source-browser.vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import { useDesign } from '/@/components/business/design/page-design';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  const props = withDefaults(defineProps<{ item: Item; blocked: boolean; active?: boolean; captureScroll?: () => (() => Promise<void>) | undefined }>(), {
    active: true,
  });
  const user = useUserStore();
  const design = useDesign();
  const dynamic = useRowColumns();
  const available = computed(() => groups.filter((key) => measureAccess(user, key, props.item).visible));
  const group = ref<Group>(available.value[0] || 'grade');
  const label = computed(() => labels[group.value]);
  const section = computed(() => sectionKey(group.value));
  const hook = computed(() => '明细·' + section.value);
  const rights = computed(() => measureAccess(user, group.value, props.item));
  const baseColumns = computed(() => fields(group.value).filter((c) => rights.value.view(c.key)));
  const columns = computed(() => [...baseColumns.value, ...dynamic.columns(section.value)]);
  const original = shallowRef<Sheet>();
  const rows = ref<Line[]>([]);
  const visible = shallowRef<Line[]>([]);
  const table = ref<{ hasQuery: boolean; reset: () => void }>();
  const host = ref<HTMLElement>();
  const posting = ref(false),
    loading = ref(false),
    stale = ref(false),
    uploads = ref(0),
    prompting = ref(false);
  const reviewing = ref(false),
    exporting = ref(false);
  const reviewable = computed(() => group.value !== 'fitting');
  const approved = computed(() => reviewable.value && rights.value.statusVisible && original.value?.approvedFlag === true);
  const unlocked = computed(() => !reviewable.value || (rights.value.statusVisible && original.value?.approvedFlag === false));
  const mayReview = computed(() => !!original.value && (approved.value ? rights.value.revoke : unlocked.value && rights.value.approve));
  const reviewText = computed(() => (approved.value ? '撤审' : '审核'));
  const sourceUnit = ref<string>();
  const choosing = ref<'source' | 'plan'>();
  let browserSession: ReturnType<typeof captureSession> | undefined;
  const planBases = shallowRef<Line[]>([]);
  function openBrowser(mode: 'source' | 'plan') {
    if (!editable.value || (mode === 'source' ? !canBring.value || noSource.value || full.value : !canGrade.value)) return;
    browserSession = captureSession();
    sourceUnit.value = undefined;
    choosing.value = mode;
  }
  function closeBrowser() {
    choosing.value = undefined;
    browserSession = undefined;
    planBases.value = [];
    planChoices.value = [];
  }
  function currentBrowser(mode: 'source' | 'plan') {
    return choosing.value === mode && !!browserSession && isCurrentSession(browserSession) && rights.value.save &&
      !props.blocked && !props.item.disabledFlag && !stale.value && unlocked.value && !design.busy.value;
  }
  const saving = computed(() => posting.value || exporting.value || reviewing.value || uploads.value > 0 || prompting.value || !!choosing.value);
  const busy = computed(() => saving.value || loading.value || design.busy.value);
  const editable = computed(
    () => !!original.value && unlocked.value && !busy.value && rights.value.save && !props.item.disabledFlag && !props.blocked && !stale.value
  );

  const canAdd = computed(() => rights.value.add);
  const sizes = computed(() => (rights.value.view('styleSize') ? sizesOf(props.item) : []));
  const sizeMenu = ref(false);
  const sizeSource = useSheetVariants(
    () => props.item, 'styleSize', () => props.active && sizeMenu.value && editable.value && rights.value.view('styleSize'), { compact: true }
  );
  watch([group, () => props.active, () => user.permissionVersion], () => { sizeMenu.value = false; });
  const positions = computed(() => group.value === 'customer' && rights.value.view('name') ? customerPositions(props.item.measurements) : []);
  const noSource = computed(() => canAdd.value && (group.value === 'customer' ? !positions.value.length : group.value !== 'fitting' && !sizes.value.length));
  const canBring = computed(() => group.value === 'grade' && canAdd.value && user.canViewField('productItem', 'measurements'));
  const measureFields: SourceColumn[] = [
    { key: 'name', title: '部位', width: 200 },
    { key: 'styleSize', title: '款码', width: 180 },
    { key: 'measureValue', title: '尺寸', numeric: true },
  ];
  const sizeLabels = computed(() => new Map(sizes.value.map((s) => [s.value, s.label])));
  const sourceChoices = computed(() => {
    if (choosing.value !== 'source' || !canBring.value) return [];
    const source = measurementSources(props.item.measurements, rows.value, [...sizeLabels.value.keys()]);
    return source.map(({ key, line, blocked }) => ({
      key, line, blocked,
      values: { ...line, styleSize: sizeLabels.value.get(line.styleSize || '') || line.styleSize },
    }));
  });
  async function bring(keys: string[]) {
    if (!currentBrowser('source') || !canBring.value) return;
    const lines = selectedMeasurements(sourceChoices.value, sourceUnit.value, keys);
    if (!lines.length || rows.value.length + lines.length > 200) return;
    closeBrowser();
    if (!editable.value) return;
    await append(lines);
    message.success('已补入 ' + lines.length + ' 行尺寸。原表公差未拆分，请分别填写正负公差。');
  }
  const canGrade = computed(
    () =>
      group.value === 'grade' &&
      (['name', 'styleSize', 'measureUnit', 'measureValue', 'stepBefore', 'stepAfter', 'stepOverride'] as const).every(rights.value.view) &&
      (canAdd.value || rights.value.write('measureValue', false))
  );
  function canWrite(row: Line, key: Field) {
    return unlocked.value && rights.value.write(key, !row.id);
  }
  const importer = ref<{ open: () => void }>();
  const sheetKey = computed(() => [props.item.id, group.value, original.value?.version, user.sessionGeneration].join('/'));
  const mayImport = computed(() => rights.value.save && unlocked.value && !props.item.disabledFlag && user.hasPermission('product:item:import'));
  const mayExport = computed(() => rights.value.visible && user.hasPermission('product:item:export'));
  const excel = computed(() => measureExcel(props.item.id, group.value, original.value?.version ?? 0, captureSession()));
  const importColumns = computed(() => importFields(group.value, rights.value.view));
  async function exportGroup() {
    if (!mayExport.value || busy.value || dirty.value || stale.value || table.value?.hasQuery || !original.value) return;
    exporting.value = true;
    try {
      await excel.value.exportGroup();
    } catch (error) {
      if (!isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  const full = computed(() => rows.value.length >= 200);
  let request = 0;
  const { list, rowKey, capture, readbackWarning } = useSheetView<Line>(props, {
    rows, visible, busy, stale, apply,
    version: () => original.value?.version,
    fields: (row) => linePatch(group.value, row, undefined, () => true),
  });

  const removable = computed(
    () =>
      list.targets.length &&
      list.targets.every((row) => !row.id || (rights.value.remove && dynamic.fields(section.value).every((field) => field.edit)))
  );
  // 独立的明细工作表，避免导入目标落到款号主表草稿；上下文在切换记录或重载时失效。
  const draft = computed(() => ({ id: props.item.id, [section.value]: rows.value }));
  const initial = computed(() => ({ id: props.item.id, [section.value]: original.value?.rows || [] }));
  const writable = (key: string) => section.value === key && editable.value;
  provideRowSheet(
    () => draft.value,
    writable,
    () => initial.value
  );
  const patches = computed(() => {
    const prior = new Map(original.value?.rows.map((r) => [r.id, r]));
    return rows.value.map((row) => {
      const previous = row.id ? prior.get(row.id) : undefined;
      const patch = linePatch(group.value, row, previous, (key) => canWrite(row, key));
      dynamic.patch(section.value, row, previous, patch);
      return patch;
    });
  });
  const dirty = computed(
    () =>
      !!original.value && !readbackWarning.value &&
      (rows.value.length !== original.value.rows.length ||
        patches.value.some((row, index) => !row.id || row.id !== original.value?.rows[index]?.id || Object.keys(row).length > 1))
  );
  const hasUnsavedChanges = () => dirty.value;

  function localValue(row: Line, field: string) {
    const key = baseColumns.value.find((c) => c.key === field)?.key;
    if (!key) return '';
    if (key === 'picture') return row.pictureFile?.fileName || (row.picture ? '图片' : '');
    if (key === 'fillWeight') return weight(row);
    if (key === 'measureUnit') return units.find((o) => o.value === row.measureUnit)?.label || row.measureUnit || '';
    if (key === 'styleSize') return sizes.value.find((o) => o.value === row.styleSize)?.label || row.styleSize || '';
    return row[key] || '';
  }
  function changeUnit(targets: Line[], unit: string) {
    if (!editable.value || group.value === 'fill' || group.value === 'customer') return;
    const current = group.value;
    try {
      const plans = targets.map((row) => convertLine(current, row, unit, (key) => canWrite(row, key)));
      targets.forEach((row, i) => Object.assign(row, plans[i]));
    } catch (e) {
      message.warning((e as Error).message);
    }
  }
  function convertSelected() {
    if (!editable.value || !list.targets.length) return;
    const targets = [...list.targets],
      seq = request;
    const unit = targets.every((r) => r.measureUnit === 'cm') ? 'in' : 'cm';
    prompting.value = true;
    Modal.confirm({
      title: '统一所选 ' + targets.length + ' 行的单位',
      content: '同步换算尺寸、公差和档差，按 1 英寸 = 2.54 厘米计算。',
      okText: unit === 'cm' ? '换算为厘米' : '换算为英寸',
      cancelText: '取消',
      onOk: () => {
        prompting.value = false;
        if (seq === request) changeUnit(targets, unit);
      },
      afterClose: () => {
        prompting.value = false;
      },
    });
  }
  const planFields: SourceColumn[] = [
    ...measureFields.slice(0, 2),
    { key: 'measureUnit', title: '单位', width: 106 },
    { key: 'before', title: '原尺寸', numeric: true, width: 126 },
    { key: 'measureValue', title: '推算尺寸', numeric: true, width: 126 },
  ];
  type PlanChoice = SourceChoice & { line: Line; value: string };
  function planFor(bases: Line[]): PlanChoice[] {
    // 先按整组基码、档差连续推算。挑选结果只决定落在哪些格，不改变其他码的计算依据。
    const plan = gradePlan(rows.value, bases, [...sizeLabels.value.keys()], 'preview');
    const option = (line: Line, value: string, update: boolean): PlanChoice => ({
      key: JSON.stringify([line.name?.trim(), line.styleSize]),
      line, value, update,
      blocked: (update ? !canWrite(line, 'measureValue') : !canAdd.value) ? (update ? '无修改权限' : '无新增权限') : undefined,
      values: {
        name: line.name || '',
        styleSize: sizeLabels.value.get(line.styleSize || ''),
        measureUnit: localValue(line, 'measureUnit'),
        before: update ? line.measureValue || undefined : undefined,
        measureValue: value,
      },
    });
    return [
      ...plan.insert.map((line) => option(line, line.measureValue!, false)),
      ...plan.replace.map(({ row, value }) => option(row, value, true)),
    ];
  }
  const planChoices = shallowRef<PlanChoice[]>([]);
  function grade() {
    if (!editable.value || !canGrade.value || table.value?.hasQuery) return;
    try {
      const bases = [...list.targets];
      const choices = planFor(bases);
      if (!choices.length) return message.info('各部位尺寸已与推算一致');
      planBases.value = bases;
      planChoices.value = choices;
      openBrowser('plan');
    } catch (e) {
      message.warning((e as Error).message);
    }
  }
  async function applyPlan(keys: string[]) {
    if (!currentBrowser('plan') || !canGrade.value || table.value?.hasQuery || !keys.length) return;
    const wanted = new Set(keys);
    const reviewed = new Map(planChoices.value.map((row) => [row.key, row]));
    try {
      const next = planFor(planBases.value).filter(({ key }) => wanted.has(key));
      if (next.length !== keys.length || next.some((row) => {
        const before = reviewed.get(row.key);
        return row.blocked || !before || before.update !== row.update || before.value !== row.value ||
          before.values.before !== row.values.before || before.values.measureUnit !== row.values.measureUnit;
      })) {
        closeBrowser();
        return message.warning('推算依据或权限已变化，请重新推算');
      }
      const insert = next.filter((row) => !row.update).map((row) => row.line);
      if (insert.length + rows.value.length > 200) return message.warning('推码后超过 200 行上限');
      closeBrowser();
      if (!editable.value) return;
      for (const row of next) if (row.update) row.line.measureValue = row.value;
      if (insert.length) await append(insert);
      message.success('已应用 ' + keys.length + ' 项尺寸，请核对后保存');
    } catch (error) {
      closeBrowser();
      message.warning((error as Error).message);
    }
  }
  function pending(start: boolean) {
    uploads.value = Math.max(0, uploads.value + (start ? 1 : -1));
  }
  function setPicture(row: Line, file?: UploadPreviewFile) {
    if (!canWrite(row, 'picture') || !rows.value.includes(row) || stale.value || props.blocked || posting.value || loading.value || reviewing.value) return;
    row.picture = file?.id ?? null;
    row.pictureFile = file;
  }
  function copyRow(source: Line): Line {
    const copy = linePatch(group.value, source, undefined, (key) => canWrite({ ...source, id: undefined }, key));

    if (copy.styleSize && !sizes.value.some((s) => s.value === copy.styleSize)) delete copy.styleSize;
    if (group.value === 'customer') {
      delete copy.name;
      delete copy.sizeText;
      delete copy.remark;
    }
    if (copy.picture && user.hasPermission('support:file:upload')) copy.pictureFile = source.pictureFile;
    else delete copy.picture;
    dynamic.copy(section.value, source, copy);
    return copy;
  }
  async function append(newRows: Line[]) {
    if (rows.value.length + newRows.length > 200) return message.warning('每组最多 200 条，请减少行数后再试');
    table.value?.reset();
    rows.value.push(...newRows);
    await nextTick();
    list.locate(rowKey(rows.value[rows.value.length - newRows.length]));
    await nextTick();
    host.value?.querySelector?.<HTMLElement>('tr[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }
  function add(source?: Line) {
    if (!editable.value || !canAdd.value || noSource.value) return;
    return append([source ? copyRow(source) : group.value === 'fill' || group.value === 'customer' ? {} : { measureUnit: 'cm' }]);
  }
  function remove() {
    if (!editable.value || !removable.value) return;
    const seq = request,
      session = captureSession();
    const targets = new Set(list.targets);
    const drop = () => {
      if (
        seq !== request ||
        !isCurrentSession(session) ||
        !removable.value ||
        stale.value ||
        props.blocked ||
        !unlocked.value ||
        list.targets.length !== targets.size ||
        list.targets.some((row) => !targets.has(row))
      )
        return;
      rows.value = rows.value.filter((row) => !targets.has(row));
      list.clear();
      list.locate(undefined);
    };
    if (targets.size === 1 && !list.single?.id) return drop();
    prompting.value = true;
    Modal.confirm({
      title: '移除所选 ' + targets.size + ' 条' + label.value + '？',
      content: '保存本页后生效，放弃修改可恢复已保存的明细。',
      okText: '移除',
      okType: 'danger',
      cancelText: '取消',
      onOk: drop,
      afterClose: () => {
        prompting.value = false;
      },
    });
  }
  function mayMove(offset: number) {
    if (!editable.value || table.value?.hasQuery || !list.single || !rights.value.remove || !removable.value) return false;
    const target = rows.value[rows.value.indexOf(list.single) + offset];

    return !!target;
  }
  function move(offset: number) {
    const current = list.single;
    if (!current || !mayMove(offset)) return;
    const position = rows.value.indexOf(current);
    rows.value.splice(position, 1);
    rows.value.splice(position + offset, 0, current);
    list.locate(rowKey(current));
  }
  function send() {
    if (busy.value || !list.targets.length) return;
    if (props.blocked || dirty.value || stale.value || list.targets.some((row) => !row.id)) return message.info('请先保存款号和当前明细');
    void design.runHook(hook.value, [props.item.id], { section: section.value, ids: list.targets.map((row) => row.id!) });
  }

  function apply(sheet: Sheet, retain = false) {
    original.value = sheet;
    rows.value = sheet.rows.map((row) => compactLine(group.value, JSON.parse(JSON.stringify(row))));
    if (!retain) {
      list.clear();
      list.locate(undefined);
      table.value?.reset();
    }
    stale.value = false;
  }
  async function load(retain = false) {
    closeBrowser();
    const seq = ++request,
      session = captureSession();
    const keep = retain && !!original.value && rights.value.visible;
    if (!keep) {
      readbackWarning.value = '';
      original.value = undefined;
      rows.value = [];
      visible.value = [];
      stale.value = false;
    }
    if (!rights.value.visible) {
      loading.value = false;
      return;
    }
    const finish = capture(() => seq === request && isCurrentSession(session) && rights.value.visible, keep ? 'refresh' : 'load');
    loading.value = true;
    try {
      const { data } = await measureApi.read(props.item.id, group.value, session);
      await finish(data);
    } catch (error) {
      if (seq === request && isCurrentSession(session) && !isStaleSessionError(error)) {
        if (keep) {
          stale.value = true;
          readbackWarning.value = '当前分组刷新失败，请重新刷新核对后再操作。';
        }
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === request) loading.value = false;
    }
  }
  function review() {
    const current = group.value,
      before = original.value;
    if (
      !before ||
      current === 'fitting' ||
      !mayReview.value ||
      busy.value ||
      dirty.value ||
      stale.value ||
      props.blocked ||
      props.item.disabledFlag ||
      !rows.value.length
    )
      return;
    const seq = request,
      session = captureSession(),
      action = reviewText.value;
    const submit = approved.value ? measureApi.revoke : measureApi.approve;
    reviewing.value = true;
    Modal.confirm({
      title: action + label.value + '？',
      content: '本款共 ' + rows.value.length + ' 条' + label.value + '。' + (approved.value ? '撤审后可继续维护。' : '审核后将锁定本页内容。'),
      okText: action,
      cancelText: '取消',
      onOk: async () => {
        if (seq !== request || !isCurrentSession(session) || !mayReview.value || dirty.value || props.blocked || props.item.disabledFlag) return;
        try {
          const finish = capture(() => seq === request && isCurrentSession(session) && rights.value.visible);
          const { data } = await submit(props.item.id, current, before.version, session);
          await finish(data, label.value + action + '成功');
        } catch (error) {
          if (seq === request && isCurrentSession(session)) saveError(error);
        }
      },
      afterClose: () => {
        reviewing.value = false;
      },
    });
  }
  function saveError(error: unknown) {
    if (isStaleSessionError(error)) return;
    const { code, msg } = readSaveFailure(error);
    if (!code || code === 30004 || code === 30038 || msg?.includes('技术资料已变化')) stale.value = true;
    errorReporter.captureError(error);
  }
  async function save() {
    if (!editable.value || !dirty.value || !original.value) return false;
    posting.value = true;
    const seq = ++request,
      session = captureSession();
    try {
      const repeated = group.value === 'customer' && rights.value.view('name') && rights.value.view('internalCutNo')
        ? duplicateCustomer(rows.value)
        : rights.value.view('name') && rights.value.view('styleSize') ? duplicateSize(rows.value) : -1;
      if (repeated >= 0) {
        table.value?.reset();
        list.locate(rowKey(rows.value[repeated]));
        message.warning('第 ' + (repeated + 1) + ' 行的部位和' + (group.value === 'customer' ? '内部裁剪号' : '款码') + '重复');
        return false;
      }
      for (const [index, row] of rows.value.entries()) {
        const issue = lineIssue(group.value, row, (key) => canWrite(row, key));
        if (issue) {
          table.value?.reset();
          list.locate(rowKey(row));
          message.warning('第 ' + (index + 1) + ' 行，' + issue);
          return false;
        }
      }
      const issue = dynamic.missing(draft.value, initial.value, (key) => key === section.value);
      if (issue) {
        message.warning(issue.message);
        return false;
      }
      const finish = capture(() => seq === request && isCurrentSession(session) && rights.value.visible);
      const { data } = await measureApi.save(props.item.id, group.value, { version: original.value.version, rows: patches.value }, session);
      return await finish(data, label.value + '已保存');
    } catch (error) {
      if (seq === request && isCurrentSession(session)) saveError(error);
      return false;
    } finally {
      posting.value = false;
    }
  }
  async function requestClose(destination = '切换') {
    if (saving.value) return false;
    if (!dirty.value) return true;
    const seq = request,
      session = captureSession(),
      canSave = editable.value;
    prompting.value = true;
    try {
      const choice = await confirmChanges([labels[group.value]], canSave, '保存', destination);
      if (seq !== request || !isCurrentSession(session) || choice === 'stay') return false;
      if (choice === 'discard' && original.value) {
        apply(original.value);
        return true;
      }
    } finally {
      prompting.value = false;
    }
    return save();
  }
  async function switchGroup(next: string | number) {
    const target = next as Group;
    if (target !== group.value && available.value.includes(target) && (await requestClose())) group.value = target;
  }
  async function reload() {
    if (!busy.value && (await requestClose('刷新'))) await load(true);
  }
  watch([() => props.blocked, () => props.item.disabledFlag, () => user.permissionVersion, canBring, canGrade], () => {
    if (choosing.value) closeBrowser();
  });
  watch(available, (keys) => {
    if (keys.length && !keys.includes(group.value)) group.value = keys[0];
  });
  watchSheetSource(props, user, () => group.value, () => rights.value.visible, () => dirty.value || saving.value, load);
  onBeforeUnmount(() => {
    request++;
  });
  defineExpose({ hasUnsavedChanges, requestClose, saving });
</script>

<style scoped lang="less">
  .item-measure {
    display: grid;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .item-measure :deep(.ant-tabs-nav) {
    margin: 0;
  }
  .tech-bar,
  .tech-caption {
    display: flex;
    align-items: center;
    gap: 8px 16px;
    flex-wrap: wrap;
  }
  .tech-bar {
    justify-content: space-between;
  }
  .tech-caption,
  .tech-count {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .tech-count {
    text-align: right;
  }
  .tech-grid {
    min-width: 0;
  }
  .tech-grid :deep(.ant-select) {
    width: 100%;
  }
  .tech-text {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .denied {
    color: var(--ant-color-error, #d4380d);
    font-size: 12px;
  }
  .pending {
    color: var(--di-link);
  }
</style>
