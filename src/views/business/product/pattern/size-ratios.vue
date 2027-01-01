<template>
  <RecordPanel
    open
    title="版单尺码比"
    :dialog-width="1040"
    :busy="busy"
    :dirty="dirty"
    :tracking-ready="!!base && !reading"
    :draft="editor"
    :change-labels="labels"
    :save-changes="editable && ready ? save : undefined"
    @close="emit('close')"
  >
    <a-alert v-if="warning" type="warning" :message="warning" show-icon />
    <a-spin :spinning="reading">
      <section v-if="base && rights.read" class="ratio-editor" data-change-field="sizeRatios">
        <a-space wrap>
          <span>款号 {{ base.itemCode }}</span>
          <span>版号 {{ base.patternCode }}</span>
          <span>版次 {{ base.revision }}</span>
          <a-tag>{{ editable ? '草稿' : '只读' }}</a-tag>
        </a-space>
        <span>按本款尺码记录系数。零值有效，未填写的尺码不参与计算。保存不更改部位尺寸或用料。</span>
        <a-alert v-if="!ready" show-icon type="warning" message="请先读取最新动态列设置，核对后再保存。">
          <template #action><a-button :disabled="busy" @click="design.retryLayout">重新读取</a-button></template>
        </a-alert>
        <RecordTable
          ref="detailTable"
          row-key="itemSizeId"
          :table-id="TABLE_ID_CONST.EMBEDDED.PRODUCT_PATTERN_SIZE_RATIOS"
          :columns="columns"
          :data-source="draft"
          :pagination="false"
          :local-page="localPage"
          :scroll="{ x: 'max-content', y: 'clamp(200px, 42dvh, 480px)' }"
          size="small"
          bordered
          @query-change="queryChanged"
          @local-rows="syncRows"
        >
          <template #action>
            <a-button v-if="detailTable?.hasQuery" @click="detailTable.reset()">重置筛选与排序</a-button>
            <a-button v-if="canImport" :disabled="busy || dirty || !ready" @click="startImport">导入尺码比</a-button>
            <RowSettings group="sizeRatios" :disabled="busy || dirty || !ready" />
          </template>
          <template #bodyCell="{ record, column }">
            <span v-if="column.key === 'position'">{{ rowNumber(record) }}</span>
            <span v-else-if="column.key === 'status'">{{ status(record) }}</span>
            <template v-else-if="column.key === 'coefficient'">
              <DecimalNumber
                v-if="editable && !record.disabled && !record.remove"
                v-model:value="record.coefficient"
                :aria-label="record.sizeCode + ' 尺码系数'"
                :disabled="busy || !ready"
                style="width: 100%"
              />
              <span v-else>{{ displayDecimal(record.coefficient) }}</span>
            </template>
            <RowCell
              v-else-if="column.dynamic"
              :rows="[record]"
              :item="column.dynamic"
              group="sizeRatios"
              :editable="editable && ready && !busy && !record.disabled && !record.remove"
            />
            <template v-else-if="column.key === 'remove'">
              <a-button v-if="record.id" type="link" :danger="!record.remove" :disabled="busy || !ready" @click="toggle(record)">
                {{ record.remove ? '撤销清除' : '清除' }}
              </a-button>
            </template>
          </template>
        </RecordTable>
        <div class="query-table-page">
          <a-space wrap>
            <span>匹配 {{ matched.length }} 个尺码</span>
            <span v-if="rights.total">全部系数合计 {{ displayDecimal(plan?.total) }}</span>
          </a-space>
          <a-pagination
            v-if="hasPages"
            :current="page"
            :page-size="size"
            :page-size-options="PAGE_SIZE_OPTIONS"
            :total="matched.length"
            :disabled="busy"
            show-size-changer
            @change="switchPage"
          />
        </div>
        <a-alert v-if="plan?.removed" type="warning" show-icon :message="'保存将清除 ' + plan.removed + ' 行系数及其动态列。按撤销清除可保留。'" />
      </section>
    </a-spin>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="busy" @click="close">关闭</a-button>
        <a-button v-if="editable" data-design-button="保存" type="primary" :loading="saving" :disabled="busy || !ready || !dirty" @click="save">
          保存
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
  <ExcelImport
    v-if="canImport && ready && !dirty && base"
    ref="importer"
    title="导入版单尺码比"
    :guidance="'只更新本款 ' + base.itemCode + '、版号 ' + base.patternCode + '、版次 ' + base.revision + ' 的文件内尺码。可选合计仅核对本批。'"
    :columns="importColumns"
    :api="importApi"
    @success="afterImport"
  />
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { RecordTableHandle } from '/@/components/framework/record-list';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportApi, ExcelImportResultVO } from '/@/components/support/excel-import/types';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { patternRatios } from '/@/api/business/product/pattern/pattern-api';
  import type { PatternVO, RatioImport, SizeRatioDetail } from '/@/api/business/product/pattern/pattern-model';
  import { uncertain } from '/@/constants/business/product/pattern/pattern-const';
  import { importColumns, ratioAccess, ratioPlan, validateDetail, type RatioDraft } from './size-ratio-model';

  const props = defineProps<{ row: PatternVO }>();
  const emit = defineEmits<{ close: []; reload: [id: string] }>();
  const user = useUserStore();
  const rights = computed(() => ratioAccess(user));
  const design = provideDesign('productPattern', true);
  const rows = useRowColumns(design);
  const ready = computed(() => !!design.schema.value && !design.layoutStale.value && !design.publishing.value);
  const base = shallowRef<SizeRatioDetail>();
  const draft = ref<RatioDraft[]>([]);
  const labels = { sizeRatios: '尺码比', coefficient: '尺码系数', remove: '清除尺码比', rowExtensions: '尺码动态列' };
  const reading = ref(false);
  const saving = ref(false);
  const uploading = ref(false);
  const warning = ref('');
  const busy = computed(() => reading.value || saving.value || uploading.value);
  const editable = computed(() => !warning.value && rights.value.edit && base.value?.approved === false && base.value.ieApproved === false);
  const canImport = computed(() => editable.value && rights.value.upload);
  const plan = computed(() => base.value && ratioPlan(base.value, draft.value, rows.patch, rights.value.total));
  const dirty = computed(() => !!plan.value?.dirty);
  const editor = computed(() => ({ id: base.value?.id, version: base.value?.version, sizeRatios: draft.value }));
  // 行工作簿按原系数主键匹配，仅可回填有效、已保存的草稿行。
  const workbook = computed(() => ({ ...editor.value, sizeRatios: draft.value.filter((line) => line.id && !line.disabled) }));
  const original = () => ({ sizeRatios: base.value?.rows.filter((line) => line.id) ?? [] });
  const writable = (group: string) => group === 'sizeRatios' && editable.value && ready.value;
  provideRowSheet(() => workbook.value, writable, original);

  const { detailTable, rowNumber, localPage, queryChanged, syncRows, matched, hasPages, page, size, switchPage, reveal } = useDetailPage(draft);
  const status = (row: RatioDraft) => row.remove ? '待清除' : row.disabled ? '已停用' : row.id ? '已登记' : '未登记';
  const cell = (key: string) => () => ({ 'data-field': key, 'data-record-cell': key });
  const columns = computed(() => [
    { key: 'position', title: '行号', width: 70 },
    { key: 'sizeCode', dataIndex: 'sizeCode', title: '本款尺码编码', headerQuery: true, width: 164 },
    { key: 'sizeName', dataIndex: 'sizeName', title: '尺码名称', headerQuery: true, width: 160 },
    { key: 'status', dataIndex: 'status', title: '状态', headerQuery: true, width: 112, ...detailHeader(false, status) },
    { key: 'coefficient', dataIndex: 'coefficient', title: '尺码系数', width: 210, headerQuery: true, customCell: cell('coefficient'),
      ...detailHeader(true, (row: RatioDraft) => row.coefficient) },
    ...rows.columns('sizeRatios').map((field) => ({ ...field, customCell: cell(field.key) })),
    ...(editable.value ? [{ key: 'remove', title: '操作', width: 116, customCell: cell('remove') }] : []),
  ]);
  function toggle(line: RatioDraft) {
    if (line.id && editable.value && ready.value && !busy.value) line.remove = !line.remove;
  }

  const session = captureSession();
  let disposed = false;
  function current() {
    return !disposed && rights.value.read && isCurrentSession(session);
  }
  onBeforeUnmount(() => { disposed = true; });
  watch(design.accessGeneration, () => {
    disposed = true;
    base.value = undefined;
    draft.value = [];
    emit('close');
  });
  watch(() => design.schema.value?.revision, (next, previous) => {
    if (previous == null || next === previous || !current() || !base.value) return;
    if (dirty.value || busy.value) warning.value = '动态列设置已更新，请关闭后重新打开核对。';
    else void load(base.value, false);
  });

  async function load(source: PatternVO | SizeRatioDetail, saved: boolean) {
    if (!current() || reading.value) return false;
    reading.value = true;
    const restore = (detailTable.value as RecordTableHandle | undefined)?.captureScroll?.();
    try {
      const { data } = await patternRatios.detail(source.id);
      if (!current()) return false;
      if (!validateDetail(source, data, saved)) throw new Error('版单身份或版本已变化');
      // 原始值与草稿分离，筛选和动态列编辑只修改草稿。
      base.value = data;
      draft.value = JSON.parse(JSON.stringify(data.rows));
      warning.value = '';
      await restore?.();
      return true;
    } catch {
      if (current()) {
        base.value = undefined;
        draft.value = [];
        warning.value = saved ? '已保存，但未能回读当前尺码比。请关闭后刷新列表核对。' : '版单资料已变化或读取失败，请关闭并刷新列表核对。';
        errorReporter.captureError(new Error('版单尺码比回读失败'));
      }
      return false;
    } finally {
      reading.value = false;
    }
  }
  onMounted(() => load(props.row, false));

  function point(line: RatioDraft | undefined, key: string) {
    if (!line) return;
    reveal(draft.value.indexOf(line));
    void (detailTable.value as RecordTableHandle | undefined)?.focusRow(line.itemSizeId, key);
  }
  async function save() {
    const source = base.value;
    if (!current() || !editable.value || !ready.value || busy.value || !source) return false;
    saving.value = true;
    let sent = false;
    try {
      const next = plan.value;
      if (!next?.input) {
        if (next?.issue) {
          message.warning(next.issue);
          point(draft.value.find((line) => line.itemSizeId === next.itemSizeId), next.field ?? 'coefficient');
        }
        return false;
      }
      const retained = next.retained ?? [];
      const missing = rows.missing({ sizeRatios: retained }, original(), writable);
      if (missing) {
        const line = retained[missing.index];
        message.warning(line.sizeCode + ' ' + missing.reason);
        point(line, missing.code);
        return false;
      }
      sent = true;
      const result = await patternRatios.save(source.id, next.input);
      if (!current() || base.value !== source) return false;
      if (result.data !== source.id) throw new Error('版单返回主键不一致');
      emit('reload', source.id);
      if (!(await load(source, true))) return false;
      message.success('尺码比已保存');
      return true;
    } catch (error) {
      if (!current()) return false;
      if (sent && uncertain(error)) {
        warning.value = '本次结果或版本未确认，请关闭后刷新版单核对，避免重复提交。';
        emit('reload', source.id);
      }
      errorReporter.captureError(new Error('保存版单尺码比失败'));
      return false;
    } finally {
      saving.value = false;
    }
  }

  const importer = shallowRef<{ open(): void }>();
  const importing = shallowRef<SizeRatioDetail>();
  function startImport() {
    if (current() && canImport.value && ready.value && !busy.value && !dirty.value && base.value) {
      importing.value = base.value;
      importer.value?.open();
    }
  }
  // 两轮都使用打开导入窗口时的同一份快照，不把旧文件改投给新版本。
  function importTarget() {
    const target = importing.value;
    if (!target || target !== base.value || !current() || !canImport.value || !ready.value || busy.value || dirty.value) {
      throw new Error('导入目标已变化，请重新核对');
    }
    return target;
  }
  type Imported = ExcelImportResultVO<RatioImport>;
  async function submitImport(send: (target: SizeRatioDetail) => Promise<{ data: Imported }>) {
    const target = importTarget();
    uploading.value = true;
    try {
      const result = await send(target);
      if (!current() || target !== base.value || !canImport.value) throw new Error('导入权限或版本已变化');
      return result.data;
    } catch (error) {
      if (current() && uncertain(error)) {
        warning.value = '导入结果或版本未确认，请关闭后刷新版单核对，避免重复导入。';
        emit('reload', target.id);
      }
      throw error;
    } finally {
      uploading.value = false;
    }
  }
  const importApi: ExcelImportApi<RatioImport> = {
    downloadTemplate: () => {
      const target = importTarget();
      return patternRatios.template(target.id, target);
    },
    importExcel: (file) => submitImport((target) => patternRatios.upload(target.id, target, file)),
    importRows: (corrected) => submitImport((target) => patternRatios.correct(target.id, target, corrected)),
  };
  async function afterImport() {
    const source = importing.value;
    importing.value = undefined;
    if (!source || !current() || source !== base.value) return;
    emit('reload', source.id);
    await load(source, true);
  }
</script>

<style scoped>
  .ratio-editor {
    display: grid;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
</style>
