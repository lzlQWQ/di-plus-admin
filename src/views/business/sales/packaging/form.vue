<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :navigation="original ? props.navigation : undefined"
    :title="original || notice ? '包装方案详情' : '新建包装方案'"
    :dirty="dirty"
    :busy="busy"
    :draft="tracked"
    :change-labels="titles"
    :tracking-ready="!notice && extra.ready.value"
    :save-changes="editable ? save : undefined"
    @close="reset"
  >
    <a-alert v-if="notice" type="warning" show-icon :message="notice" />
    <div v-else class="sheet">
      <a-radio-group v-if="hasLines" v-model:value="tab" button-style="solid">
        <a-radio-button value="main">方案与箱规</a-radio-button>
        <a-radio-button value="lines">包装物</a-radio-button>
      </a-radio-group>
      <RecordSection v-for="section in groups" v-show="tab === 'main'" :key="section.title" :title="section.title" :hint="section.hint">
        <a-form :model="draft" layout="vertical" class="fields">
          <a-form-item
            v-for="key in section.keys"
            :key="key"
            :label="titles[key]"
            :required="write(key) && mandatory(key)"
            :data-design-field="key"
            :class="{ wide: key === 'formula' || key === 'remark' }"
          >
            <template v-if="!write(key)">
              <span>{{ showValue(key) }}</span>
              <ReferenceValues
                v-if="key === 'customerId' || key === 'supplierId'"
                :source="key === 'customerId' ? 'customer' : 'partnerSupplier'"
                :label="titles[key]"
                :id="draft[key]"
                :enabled="visible && tab === 'main' && shown(key)"
              />
            </template>
            <CommonSelect
              v-else-if="key === 'customerId'"
              type="customer"
              v-model:value="draft.customerId"
              :disabled="busy"
              placeholder="通用方案，留空适用所有客户"
            />
            <ReferenceSelect
              v-else-if="key === 'supplierId'"
              kind="supplier"
              :value="draft.supplierId"
              :label="draft.supplierName"
              :disabled="busy"
              placeholder="选择箱材供应商"
              @pick="pick"
            />
            <a-select v-else-if="key === 'packMethod'" v-model:value="draft.packMethod" :options="methods" :disabled="busy" />
            <a-select v-else-if="key === 'boxType'" v-model:value="draft.boxType" :options="types" :disabled="busy" />
            <a-select v-else-if="key === 'unit'" v-model:value="draft.unit" :options="units" :disabled="busy" />
            <a-input-number
              v-else-if="key === 'capacity'"
              v-model:value="draft.capacity"
              :min="1"
              :max="2147483647"
              :precision="0"
              :disabled="busy"
            />
            <a-input v-else-if="key === 'name'" v-model:value.trim="draft.name" :maxlength="100" :disabled="busy" />
            <a-textarea v-else-if="key === 'remark'" v-model:value="draft.remark" :maxlength="500" :rows="2" :disabled="busy" />
            <template v-else-if="key === 'formula'">
              <a-input
                v-model:value="draft.formula"
                :maxlength="255"
                :disabled="busy"
                placeholder="例如 (Length+Wide)*2*(Wide+High)/10000*BasePrice"
              />
              <span class="hint">Length 为长，Wide 为宽，High 为高，BasePrice 为基准单价。按所选箱规单位输入，换算系数写入公式。</span>
            </template>
            <DecimalNumber
              v-else
              :value="draft[key]"
              :min="0"
              :precision="key === 'basePrice' ? 6 : 4"
              :disabled="busy"
              @update:value="setDecimal(key, $event)"
            />
          </a-form-item>
        </a-form>
      </RecordSection>
      <RecordSection v-if="hasLines" v-show="tab === 'lines'" title="每箱包装物" hint="按每箱用量和引用时的成本价计价，保存后核对合计。">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button v-if="addLine" :disabled="busy" @click="picker?.openModal()">选择物料</a-button>
            <a-input v-model:value.trim="partFilter" allow-clear placeholder="按物料编码或名称筛选" style="width: 200px" />
            <RowSettings group="lines" :disabled="busy || dirty" />
            <a-button v-if="fabric.failed.value || accessory.failed.value" type="link" @click="retryMaterials">物料字段加载失败，重试</a-button>
          </div>
          <div class="table-setting-block">
            <TableOperator
              :key="lineSignature"
              :table-id="TABLE_ID_CONST.BUSINESS.SALES_PACKAGING_LINES"
              :model-value="lineColumns"
              :show-fullscreen="false"
              :refresh="clearFilter"
              @update:model-value="setLineColumns"
              @columns-state="referenceSettingsChanged"
            />
          </div>
        </div>
        <RecordTable
          :data-source="filtered"
          :columns="personalListColumns"
          :row-key="(row: PackagingLine) => row.materialId"
          :pagination="false"
          bordered
          size="small"
          :scroll="{ x: 'max-content', y: 320 }"
        >
          <template #bodyCell="{ column, record, text }">
            <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
            <template v-else-if="column.dataIndex === 'materialId'">{{ record.materialCode }} {{ record.materialName }}</template>
            <DictLabel v-else-if="column.dataIndex === 'unitId' && record.unitId" use-id :dict-code="MATERIAL_UNIT" :data-value="record.unitId" />
            <DecimalNumber
              v-else-if="column.dataIndex === 'usageQty' && writePart('usageQty')"
              v-model:value="record.usageQty"
              :min="0"
              :precision="6"
              :controls="false"
              :disabled="busy"
            />
            <a-input
              v-else-if="column.dataIndex === 'lineRemark' && writePart('lineRemark')"
              v-model:value="record.lineRemark"
              :maxlength="500"
              :disabled="busy"
            />
            <a-popconfirm v-else-if="column.dataIndex === 'remove'" title="从本方案移除此包装物？" @confirm="removeLine(record)">
              <a-button type="link" danger :disabled="busy">移除</a-button>
            </a-popconfirm>
            <template v-else-if="column.dataIndex === 'lineAmount'">{{ lineCost(record) }}</template>
            <template v-else>{{ display(column.dataIndex, text) }}</template>
          </template>
        </RecordTable>
        <MaterialPicker ref="picker" reference-context="salesPackaging" @confirm="picked" />
      </RecordSection>
      <div v-show="tab === 'main'" class="main-fields">
        <InlineFields :disabled="!editable || busy" :unsaved="dirty || busy" />
      </div>
      <ArchiveSummary :fields="summary" />
    </div>
    <template #footer="{ close }">
      <a-space>
        <a-button :disabled="busy" @click="close">{{ editable && (!original || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button v-if="retryId && can('query')" :loading="busy" @click="retryDetail">重新读取方案</a-button>
        <a-button v-if="editable" type="primary" :loading="busy" :disabled="!!original && !dirty" data-design-button="保存" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import ReferenceSelect from '/@/components/business/partner/reference-select.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import MaterialPicker, { type PickedMaterialItem } from '/@/views/business/material/overage-control/components/material-picker-modal.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import Decimal from 'decimal.js';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import type { Id } from '/@/types/id';
  import type { Packaging, PackagingLine } from '/@/api/business/sales/packaging/packaging-model';
  import { packagingApi } from '/@/api/business/sales/packaging/packaging-api';
  import {
    resource,
    titles,
    display,
    labelKey,
    methods,
    types,
    units,
    writable,
    main,
    pricing,
    required,
    changes,
    lineChanges,
    usePackagingAccess,
  } from '/@/constants/business/sales/packaging/packaging-const';

  const props = defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const { can, view, edit } = usePackagingAccess();
  const user = useUserStore();
  const extra = useInlineFields(resource);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const visible = ref(false),
    busy = ref(false),
    original = ref<Packaging>();
  const draft = ref<Partial<Packaging>>({}),
    initial = ref('');
  const notice = ref(''),
    retryId = ref<Id>();
  let revision = 0;
  let retryVersion = 0;
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && !notice.value && (extra.dirty.value || draftValue(draft.value) !== initial.value));
  const mayWrite = (row?: Packaging) =>
    row ? can('update') && view('disabledFlag') && row.disabledFlag === true : can('add') && writable.filter(required).every((key) => edit(key, true));
  const editable = computed(() => !notice.value && mayWrite(original.value));
  const write = (key: string) => editable.value && edit(key, !original.value);
  const tab = ref('main'),
    partFilter = ref('');
  const hasLines = computed(() => view('lines') && view('materialId') && (!original.value || !!original.value.lines));
  const writePart = (key: string) => write('lines') && write(key);
  const addLine = computed(() => writePart('materialId') && writePart('usageQty') && view('unitPrice'));
  const removeAllowed = computed(() => ['materialId', 'usageQty', 'lineRemark'].every(writePart));
  const picker = ref<InstanceType<typeof MaterialPicker>>();
  const rowFields = useRowColumns(extra.design);
  provideRowSheet(
    () => draft.value,
    (key) => write(key),
    () => original.value
  );
  const baseLines = computed(() => [
    ...['materialId', 'unitId', 'usageQty', 'unitPrice', 'lineAmount', 'lineRemark', 'remove']
      .filter((key) => (key === 'remove' ? removeAllowed.value : key === 'unitId' ? view('materialId') : view(key)))
      .map((key) => ({
        title: key === 'remove' ? '操作' : key === 'unitId' ? '采购单位' : titles[key],
        dataIndex: key,
        width: key === 'materialId' ? 240 : key === 'remove' ? 80 : 150,
        headerQuery: 'resize' as const,
      })),
    ...rowFields.columns('lines'),
  ]);
  const lineColumns = ref([...baseLines.value]);
  const lineSignature = computed(() => baseLines.value.map((c) => c.dataIndex).join(','));
  watch(lineSignature, () => {
    lineColumns.value = [...baseLines.value];
  });
  function setLineColumns(next: typeof lineColumns.value) {
    lineColumns.value = permittedColumns(next, (c) => baseLines.value.some((col) => col.dataIndex === c.dataIndex));
  }
  const filtered = computed(() =>
    (draft.value.lines ?? []).filter((row) => !partFilter.value || [row.materialName, row.materialCode].some((v) => v?.includes(partFilter.value)))
  );
  // 选料窗口给出的类别仅辅助分批，不写入方案。已存包装物只有物料主键，由两个原档入口分别核验真实类别和范围。
  const pickedKinds = new Map<Id, number>();
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => lineColumns.value, undefined, () => visibleLineColumns.value,
  );
  function materialFields(accessoryFlag: 0 | 1) {
    const source = accessoryFlag ? 'materialAccessory' : 'materialItem';
    const permission = accessoryFlag ? 'material:accessory:query' : 'material:item:query';
    return useReferenceFields<PackagingLine>({
      source,
      label: accessoryFlag ? '当前辅料' : '当前面料',
      slot: 'packagingMaterial',
      view: 'detail',
      enabled: () =>
        visible.value && !notice.value && tab.value === 'lines' && hasLines.value &&
        referenceVisible('materialId') &&
        user.hasPermission(permission) && ['code', 'name', 'disabledFlag'].every((key) => user.canViewField(source, key)),
      rows: () => filtered.value,
      id: (line) => line.id || pickedKinds.get(line.materialId) === accessoryFlag ? line.materialId : undefined,
    });
  }
  const fabric = materialFields(0);
  const accessory = materialFields(1);
  const visibleLineColumns = computed(() => [
    ...lineColumns.value,
    ...[fabric, accessory].flatMap((fields) => fields.loading.value || fields.failed.value ? [] : fields.columns.value),
  ]);
  function retryMaterials() {
    for (const fields of [fabric, accessory]) if (fields.failed.value) void fields.reload();
  }
  function clearFilter() {
    partFilter.value = '';
  }
  function picked(items: PickedMaterialItem[]) {
    if (!addLine.value || busy.value) return;
    const existing = draft.value.lines ?? [];
    if (existing.length + items.length > 200) {
      message.warning('每个方案最多 200 行');
      return;
    }
    if (items.some((item) => existing.some((row) => item.id === row.materialId))) {
      message.warning('已存在相同物料，请重新选择');
      return;
    }
    for (const item of items) pickedKinds.set(item.id, item.accessoryFlag);
    draft.value.lines = [
      ...existing,
      ...items.map((item) => ({ materialId: item.id, materialName: item.name ?? undefined, materialCode: item.code ?? undefined, usageQty: '1' })),
    ];
    clearFilter();
  }
  function removeLine(record: PackagingLine) {
    if (!removeAllowed.value || busy.value) return;
    pickedKinds.delete(record.materialId);
    draft.value.lines = draft.value.lines?.filter((item) => item.materialId !== record.materialId);
  }
  function lineCost(row: PackagingLine) {
    if (row.unitPrice == null || row.usageQty == null || !view('lineAmount')) return '—';
    return display('lineAmount', new Decimal(row.usageQty).mul(row.unitPrice).toFixed(6));
  }
  const showValue = (key: string) => display(key, Reflect.get(draft.value, labelKey(key)));
  const mandatory = (key: string) => required(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => view(key) && (mandatory(key) || extra.design.shown(key));
  const groups = computed(() =>
    [
      {
        title: '客户与短溢',
        hint: original.value?.disabledFlag === false ? '启用中，停用后可修改' : '区间含两端，溢装率不能大于短装率。',
        keys: main.filter(shown),
      },
      { title: '箱规与计价', hint: '按整箱计费，尾箱不足一箱按一箱计。', keys: pricing.filter(shown) },
    ].filter((g) => g.keys.length)
  );
  const summary = computed(() =>
    original.value
      ? ['code', 'disabledFlag', 'materialTotal', 'boxPrice', 'createBy', 'createTime', 'updateBy', 'updateTime']
          .filter(view)
          .map((key) => ({ key, title: titles[key], text: display(key, Reflect.get(original.value!, labelKey(key))) }))
      : []
  );
  function pick(value?: { id: Id; name: string }) {
    draft.value.supplierId = value?.id;
    draft.value.supplierName = value?.name;
  }
  function setDecimal(key: string, value: string | null) {
    Reflect.set(draft.value, key, value ?? undefined);
  }
  function clearRecord() {
    pickedKinds.clear();
    extra.discardLoad();
    extra.design.reset({}, false);
    original.value = undefined;
    draft.value = {};
    initial.value = '';
  }
  function reset() {
    revision++;
    visible.value = false;
    busy.value = false;
    notice.value = '';
    retryId.value = undefined;
    clearRecord();
    clearFilter();
  }
  async function requestClose() {
    return !busy.value && (!visible.value || !!(await panel.value?.requestClose()));
  }
  // 所有回填都以详情的版本、包装物行键和动态字段为准。等值更新时服务端可保留原版本。
  async function loadRecord(id: Id | undefined, current: () => boolean, savedVersion?: number, replacedVersion?: number) {
    if (!current() || !can('query') || (id === undefined && !mayWrite())) return false;
    const row = id === undefined ? undefined : (await packagingApi.detail(id)).data;
    if (!current() || !can('query')) return false;
    if (
      id !== undefined &&
      (!row ||
        row.id !== id ||
        !Number.isSafeInteger(row.version) ||
        row.version < (savedVersion ?? 0) ||
        (replacedVersion != null && row.version <= replacedVersion) ||
        row.lines?.some((line) => !line.id))
    ) return false;
    await extra.load(row?.id, row?.version, false, row, mayWrite(row), savedVersion !== undefined);
    if (!current() || !can('query') || !extra.ready.value || extra.problem.value || extra.recordId.value !== id) return false;
    original.value = row;
    draft.value = row
      ? { ...row, lines: row.lines?.map((item) => ({ ...item, rowExtensions: item.rowExtensions ? { ...item.rowExtensions } : undefined })) }
      : { lines: [] };
    initial.value = draftValue(draft.value);
    retryId.value = undefined;
    notice.value = '';
    if (!hasLines.value) {
      tab.value = 'main';
      clearFilter();
    }
    return true;
  }
  async function showModal(id?: Id, replacedVersion?: number) {
    const session = captureSession();
    const permission = user.permissionVersion;
    if (!can('query') || !(await requestClose()) || busy.value || !isCurrentSession(session) || permission !== user.permissionVersion) return false;
    const token = ++revision;
    const current = () => token === revision && isCurrentSession(session);
    busy.value = true;
    try {
      if (!(await loadRecord(id, current, undefined, replacedVersion)) || !current()) {
        if (current()) message.warning(extra.problem.value || '未能读取最新方案，请核对权限后重试');
        return false;
      }
      tab.value = 'main';
      clearFilter();
      visible.value = true;
      return true;
    } catch {
      return false;
    } finally {
      if (token === revision) busy.value = false;
    }
  }
  function lockRecord(text: string, id?: Id, version = 0) {
    notice.value = text;
    retryId.value = id;
    retryVersion = version;
    clearRecord();
  }
  async function readSaved(id: Id, minVersion: number, current: () => boolean) {
    try {
      if (await loadRecord(id, current, minVersion)) {
        await nextTick();
        if (!current()) return false;
        panel.value?.resetChanges();
        return true;
      }
    } catch {
      // 写入已确认，读取失败仅允许重新读取，不能重发保存。
    }
    if (current()) lockRecord('方案已保存，未能读取最新详情。请重新读取方案或在列表中核对。', id, minVersion);
    return false;
  }
  async function retryDetail() {
    if (!visible.value || busy.value || !retryId.value || !can('query')) return;
    const token = revision;
    const session = captureSession();
    busy.value = true;
    try {
      await readSaved(retryId.value, retryVersion, () => token === revision && isCurrentSession(session));
    } finally {
      if (token === revision) busy.value = false;
    }
  }
  async function save() {
    if (!visible.value || !editable.value || busy.value || (original.value && !dirty.value)) return false;
    const session = captureSession();
    const token = revision;
    const current = () => token === revision && visible.value && isCurrentSession(session);
    busy.value = true;
    try {
      for (const key of writable.filter(write)) {
        const value = draft.value[key];
        if (mandatory(key) && (!original.value || required(key) || original.value[key] != null) && (value == null || value === '')) {
          tab.value = 'main';
          message.warning('请填写' + titles[key]);
          return false;
        }
      }
      const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, original.value, write);
      if (issue) {
        tab.value = 'main';
        message.warning(titles[issue.key] + issue.message);
        return false;
      }
      if (!extra.validate()) {
        tab.value = 'main';
        return false;
      }
      const body = changes(draft.value, original.value, write);
      if (write('lines') && hasLines.value && draftValue(draft.value.lines ?? []) !== draftValue(original.value?.lines ?? [])) {
        const invalid = rowFields.missing(draft.value, original.value, (key) => key === 'lines' && write('lines'));
        if (invalid || draft.value.lines?.some((item) => writePart('usageQty') && !item.usageQty)) {
          tab.value = 'lines';
          clearFilter();
          message.warning(invalid?.message || '请填写包装物用量');
          return false;
        }
        const patch = lineChanges(draft.value.lines, original.value?.lines, writePart);
        rowFields.prepare('lines', draft.value, original.value, patch);
        body.lines = patch;
      }
      if (!current() || !editable.value) return false;
      const payload = extra.attach(body);
      const before = original.value;
      const restore = panel.value?.captureScroll?.();
      let id: Id;
      try {
        id = (await packagingApi.save(payload)).data;
      } catch (error) {
        if (!current()) return false;
        const { code } = readSaveFailure(error);
        if (code == null || code === 30004) lockRecord('请求结果未知，请刷新列表核对后再操作。');
        else if (code === 30038 || code === 30005 || code === 403) lockRecord('权限或方案已变化，请重新打开核对。');
        return false;
      }
      if (!current()) return false;
      if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || (before && before.id !== id)) {
        lockRecord('方案已保存，未取得正确的方案标识，请在列表中核对。');
        emit('reloadList');
        return false;
      }
      emit('reloadList', id);
      if (!(await readSaved(id, before?.version ?? 0, current)) || !current()) return false;
      await restore?.();
      if (!current()) return false;
      message.success('方案已保存');
      return true;
    } finally {
      if (token === revision) busy.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => user.permissionsReady], reset, { flush: 'sync' });
  onBeforeUnmount(() => {
    revision++;
  });
  defineExpose({ visible, busy, showModal, requestClose });
</script>
<style scoped>
  .sheet {
    display: grid;
    gap: var(--record-section-gap);
    min-width: 0;
  }
  .main-fields {
    display: contents;
  }
  .fields {
    display: grid;
    gap: 0 16px;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
  }
  .wide {
    grid-column: 1/-1;
  }
  .fields :deep(.ant-input-number) {
    width: 100%;
  }
  .hint {
    color: var(--di-secondary);
    font-size: 12px;
  }
</style>
