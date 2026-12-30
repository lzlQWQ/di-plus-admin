<!-- 仓库档案详情 @author lzl -->
<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :dialog-width="940"
    :navigation="original && original.id === navigation?.recordKey ? navigation : undefined"
    :busy="saving"
    :title="savedNotice ? '仓库档案' : !original ? '新建仓库' : readOnly ? '仓库详情' : '编辑仓库'"
    :draft="draft"
    :dirty="savedNotice ? false : extra.dirty.value || undefined"
    :change-labels="{ ...warehouseLabels, extensions: '动态字段' }"
    :tracking-ready="!loading"
    :save-changes="readOnly || blocked ? undefined : save"
    @close="close"
  >
    <template #sections><ArchiveTabBar v-if="open && !loading && !savedNotice && tabs.length" v-model="tab" :tabs="tabs" /></template>
    <a-alert v-if="savedNotice" type="warning" show-icon :message="savedNotice" />
    <a-spin v-else :spinning="loading">
      <a-form ref="form" v-if="open && !loading" layout="vertical" :model="draft" :disabled="saving" class="archive-form">
        <a-alert type="warning" show-icon v-if="blocked" :message="blocked" />
        <ArchiveColumns>
          <a-card
            v-for="group in visibleGroups"
            :style="{ display: group.section === tab ? undefined : 'none' }"
            :key="group.title"
            :title="group.title"
            size="small"
          >
            <a-form-item v-for="field in group.fields" :key="field" :name="field" :data-change-field="field" :rules="rules(field)">
              <template v-if="!(field in warehouseFlags)" #label>
                {{ warehouseLabels[field] }}<span v-if="!readOnly && !hasEdit(field)" class="no-edit">【无修改权限】</span>
              </template>
              <a-input v-if="field === 'parentId'" disabled :value="parentLabel" />
              <a-input
                v-else-if="field === 'name' || field === 'code'"
                v-model:value.trim="draft[field]"
                :maxlength="field === 'name' ? 160 : 255"
                :placeholder="field === 'code' && !original ? '留空自动生成' : undefined"
                :disabled="saving || !editable(field)"
              />
              <EnumSelect
                v-else-if="field === 'type' || field === 'warehouseType'"
                v-model:value="draft[field]"
                :enum-name="field === 'type' ? 'WAREHOUSE_TYPE_ENUM' : 'WAREHOUSE_QUALITY_ENUM'"
                :disabled="saving || !editable(field)"
                @change="field === 'type' && checkType()"
              />
              <a-checkbox
                v-else-if="field in warehouseFlags"
                v-model:checked="draft[field as keyof typeof warehouseFlags]"
                :disabled="saving || !editable(field)"
              >
                {{ warehouseLabels[field] }}<span v-if="!readOnly && !hasEdit(field)" class="no-edit">【无修改权限】</span>
              </a-checkbox>
              <CommonSelect
                v-else-if="field === 'customerId' || field === 'companyId' || field === 'departmentId'"
                v-model:value="draft[field]"
                :type="sources[field].type"
                :historical-labels="history(field)"
                :disabled="saving || !editable(field)"
                width="100%"
              />
              <DictSelect
                v-else-if="field === 'produceUnit'"
                :value="draft.produceUnit ?? undefined"
                @update:value="draft.produceUnit = $event"
                :options="units"
                width="100%"
                :disabled="saving || !editable(field)"
              />
              <a-input-number
                v-else-if="field === 'heavyGoodsMaxLayerNo'"
                v-model:value="draft.heavyGoodsMaxLayerNo"
                :min="0"
                :max="2147483647"
                :precision="0"
                style="width: 100%"
                :disabled="saving || !editable(field)"
              />
              <a-select
                v-else-if="field === 'warehouseInId'"
                :value="draft.warehouseInId"
                :options="transferOptions"
                show-search
                option-filter-prop="label"
                allow-clear
                :disabled="saving || !editable(field)"
                @change="changeTransfer"
                @dropdown-visible-change="transferHint.dropdown"
              >
                <template #option="{ label, value }">{{ label }}<ReferenceLabel :detail="transferHint.text(value)" /></template>
              </a-select>
              <a-select
                v-else-if="field === 'locationInId'"
                v-model:value="draft.locationInId"
                :options="locationOptions"
                show-search
                option-filter-prop="label"
                allow-clear
                :loading="locationsLoading"
                :disabled="saving || !editable(field) || !draft.warehouseInId"
                @dropdown-visible-change="locationHint.dropdown"
              >
                <template #option="{ label, value }">{{ label }}<ReferenceLabel :detail="locationHint.text(value)" /></template>
              </a-select>
              <a-textarea v-else-if="field === 'remark'" v-model:value="draft.remark" :maxlength="255" :disabled="saving || !editable(field)" />
              <a-input
                v-else-if="field === 'floor' || field === 'jstWarehouseMainCode' || field === 'jstWarehouseCode' || field === 'oracleNsErpId'"
                v-model:value.trim="draft[field]"
                :maxlength="field === 'floor' ? 5 : field === 'jstWarehouseMainCode' ? 20 : 50"
                :disabled="saving || !editable(field)"
              />
              <small v-if="field === 'isNegative'">仅作档案记录，批次库存不足仍禁止过账。</small>
              <small v-else-if="field === 'orderMateClose'">公司启用「订单结案限制物料业务」后生效。</small>
              <ReferenceValues
                v-if="field === 'parentId' && group.section === tab && hasLabel('basicWarehouse')"
                source="basicWarehouse" label="上级仓库" :id="draft.parentId" :enabled="available() && view('parentId')"
              />
              <ReferenceLabel v-if="field === 'warehouseInId'" :detail="transferHint.selection()" />
              <ReferenceLabel v-if="field === 'locationInId'" :detail="locationHint.selection()" />
            </a-form-item>
          </a-card>
        </ArchiveColumns>
        <InlineFields :unsaved="!!panel?.dirty" v-if="!loading" :disabled="readOnly || !!blocked || saving" />
        <ArchiveSummary v-if="original" :fields="archiveSummaryFields(original, view, user.administratorFlag)" />
      </a-form>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button v-if="!readOnly" type="primary" :loading="saving" :disabled="loading || !!blocked || !extra.ready.value" data-design-button="保存" @click="save()">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useArchiveOptions } from '/@/components/business/basic/archive-reference';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { computed, ref, onBeforeUnmount, type ComputedRef } from 'vue';
  import { useStorageArchiveSave } from './archive-save';
  import { message, type FormInstance } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import ArchiveColumns from '/@/components/business/archive-columns.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { archiveSummaryFields } from '/@/components/business/archive-summary';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { locationApi } from '/@/api/business/basic/location/location-api';
  import type { WarehouseVO, WarehouseAddDTO } from '/@/api/business/basic/warehouse/warehouse-model';
  import { warehouseLabels, warehouseFlags } from '/@/constants/business/basic/warehouse/warehouse-const';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { PARTNER_FACTORY_DICT_CODES } from '/@/constants/business/partner/factory/factory-const';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { useArchiveTabs } from '/@/components/business/archive-tabs';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  const props = defineProps<{ navigation?: RecordNavigation; parents: WarehouseVO[] }>();
  const emit = defineEmits<{ (e: 'reloadList', id?: Id): void }>();
  type Field = keyof WarehouseAddDTO;
  type Group = { section: string; title: string; fields: Field[] };
  const fields = Object.keys(warehouseLabels) as Field[];
  const user = useUserStore();
  const session = captureSession();
  const open = ref(false);
  const saving = ref(false);
  const loading = ref(false);
  const blocked = ref('');
  const extra = useInlineFields('basicWarehouse');
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const form = ref<FormInstance>();
  const draft = ref<Partial<WarehouseAddDTO>>({});
  const original = ref<WarehouseVO>();
  let sequence = 0;
  let mounted = true;
  onBeforeUnmount(() => {
    mounted = false;
    sequence++;
  });
  const can = (action: string) => user.hasPermission('basic:warehouse:' + action);
  const available = () => mounted && isCurrentSession(session) && user.permissionsReady && can('query');
  const active = (current: number) => available() && current === sequence && open.value;
  const readOnly: ComputedRef<boolean> = computed((): boolean => !!savedNotice.value || !can(original.value ? 'update' : 'add'));
  const hasEdit = (field: Field) => !readOnly.value && user.canEditField('basicWarehouse', field);
  function writable(field: Field) {
    return view(field) && hasEdit(field) && field !== 'parentId';
  }
  function hasLabel(resource: string) {
    return user.canViewField(resource, 'name') || user.canViewField(resource, 'code');
  }
  function nameOf(resource: string, name?: string | null, code?: string | null) {
    return ((user.canViewField(resource, 'name') && name) || '') + (user.canViewField(resource, 'code') && code ? '【' + code + '】' : '') || '—';
  }
  const dict = useDictStore();
  const units = computed(() =>
    dict
      .getDictData(PARTNER_FACTORY_DICT_CODES.PRODUCE_UNIT)
      .map((entry: { id: string; dataLabel: string; disabledFlag: boolean }) => ({ ...entry, dataValue: entry.dataLabel }))
  );
  const sources = {
    customerId: { type: 'customer', allowed: () => user.hasPermission('customer:archive:query') && hasLabel('customer') },
    companyId: { type: 'basicCompany', allowed: () => user.hasPermission('basic:company:query') && user.canViewField('basicCompany', 'name') },
    departmentId: { type: 'department', allowed: () => user.hasPermission('system:department:query') },
  } as const;
  function history(key: keyof typeof sources) {
    const row = original.value;
    if (!row || !row[key]) return {};
    const label =
      key === 'customerId' ? nameOf('customer', row.customerName, row.customerCode) : key === 'companyId' ? row.companyName : row.departmentName;
    return { [row[key]]: label || '—' };
  }
  const parentLabel = computed(() => {
    const row = props.parents.find((item) => item.id === draft.value.parentId);
    return row ? nameOf('basicWarehouse', row.name, row.code) : '—';
  });
  function view(field: string) {
    if (!user.canViewField('basicWarehouse', field)) return false;
    if (field in sources) return sources[field as keyof typeof sources].allowed();
    if (field === 'warehouseInId') return hasLabel('basicWarehouse');
    if (field === 'locationInId') return user.hasPermission('basic:location:query') && hasLabel('basicLocation');
    return true;
  }
  function editable(field: Field) {
    if (!writable(field)) return false;
    if (field === 'cardAgainIn') return draft.value.type === 3 || draft.value.type === 4;
    if (field === 'warehouseInId' && draft.value.locationInId && !writable('locationInId')) return false;
    return true;
  }
  function checkType() {
    if (writable('cardAgainIn') && !editable('cardAgainIn')) draft.value.cardAgainIn = false;
  }
  const { tabs, tab, resetTab, revealField } = useArchiveTabs('basicWarehouse', view);
  const groups: Group[] = [
    {
      section: '库存与业务',
      title: '出入库与库存',
      fields: [
        'imsDistinguishStock',
        'isAddStock',
        'cardAgainIn',
        'isNegative',
        'includingTax',
        'imsInOutCount',
        'isExtractStock',
        'notReserveStock',
      ],
    },
    {
      section: '库存与业务',
      title: '订单与调拨',
      fields: [
        'apsOrder',
        'orderMateClose',
        'isTransit',
        'isAutoAllot',
        'imsOrderClose',
        'imsStockDiffOrder',
        'genBillDefaultPrice',
        'isDict',
        'emptyBoxUnbindLocation',
      ],
    },
    { section: '外部编号', title: '外部编号', fields: ['jstWarehouseMainCode', 'jstWarehouseCode', 'oracleNsErpId'] },
    { section: '基本信息', title: '仓库信息', fields: ['parentId', 'code', 'name', 'type', 'warehouseType', 'enabled', 'remark'] },
    {
      section: '基本信息',
      title: '业务关联',
      fields: ['customerId', 'companyId', 'departmentId', 'produceUnit', 'floor', 'heavyGoodsMaxLayerNo', 'warehouseInId', 'locationInId'],
    },
  ];
  type Option = { value: Id; label: string; disabled?: boolean };
  const transferOptions = ref<Option[]>([]);
  const locationOptions = ref<Option[]>([]);
  const locationsLoading = ref(false);
  let locationRequest = 0;
  function withHistory(options: Option[], value: Id | null | undefined, label: string, enabled?: boolean | null) {
    if (value && !options.some((option) => option.value === value)) {
      options.push({ value, label: label + (enabled === false ? '（已停用）' : ''), disabled: true });
    }
    return options;
  }
  function transferChoices(rows: WarehouseVO[]) {
    const row = original.value;
    return withHistory(
      rows.map((item) => ({ value: item.id, label: nameOf('basicWarehouse', item.name, item.code) })),
      row?.warehouseInId,
      nameOf('basicWarehouse', row?.warehouseInName, row?.warehouseInCode),
      row?.warehouseInEnabled
    );
  }
  let transferRequest = 0;
  async function loadTransfers(current: number) {
    const request = ++transferRequest;
    transferOptions.value = transferChoices([]);
    if (!editable('warehouseInId')) return;
    try {
      const { data } = await warehouseApi.queryTree({ purpose: 'transfer' });
      if (active(current) && request === transferRequest) transferOptions.value = transferChoices(data);
    } catch (error) {
      if (active(current) && request === transferRequest) errorReporter.captureError(error);
    }
  }
  function changeTransfer(value?: Id) {
    if (!editable('warehouseInId') || value === draft.value.warehouseInId) return;
    draft.value.warehouseInId = value;
    draft.value.locationInId = undefined;
    void loadLocations(sequence);
  }
  async function loadLocations(current: number) {
    const request = ++locationRequest;
    const row = original.value;
    const warehouseId = draft.value.warehouseInId;
    locationOptions.value = withHistory(
      [],
      draft.value.locationInId,
      nameOf('basicLocation', row?.locationInName, row?.locationInCode),
      row?.locationInEnabled
    );
    locationsLoading.value = false;
    if (!warehouseId || !writable('locationInId') || (warehouseId === row?.warehouseInId && row.warehouseInEnabled === false)) return;
    locationsLoading.value = true;
    try {
      const options: Option[] = [];
      for (let pageNum = 1; ; pageNum++) {
        const { data } = await locationApi.queryPage({ warehouseId, pageNum, pageSize: PAGE_SIZE, enabled: true });
        if (!active(current) || request !== locationRequest) return;
        options.push(...data.list.map((item) => ({ value: item.id, label: nameOf('basicLocation', item.name, item.code) })));
        if (!data.list.length || options.length >= data.total) break;
      }
      locationOptions.value = withHistory(
        options,
        draft.value.locationInId,
        nameOf('basicLocation', row?.locationInName, row?.locationInCode),
        row?.locationInEnabled
      );
    } catch (error) {
      if (active(current) && request === locationRequest) errorReporter.captureError(error);
    } finally {
      if (request === locationRequest) locationsLoading.value = false;
    }
  }
  const visibleGroups = computed(() =>
    groups.map((group) => ({ ...group, fields: group.fields.filter(view) })).filter((group) => group.fields.length)
  );
  function rules(field: Field) {
    if (!editable(field)) return;
    if (field === 'name' || (field === 'code' && original.value))
      return [{ required: true, whitespace: true, message: '请输入' + warehouseLabels[field] }];
    if (field === 'type' || field === 'warehouseType') return [{ required: true, message: '请选择' + warehouseLabels[field] }];
  }
  function initial(parentId?: Id) {
    const values: Partial<WarehouseAddDTO> = { parentId, enabled: true, type: 1, warehouseType: 1, imsDistinguishStock: true, isAddStock: true };
    for (const flag of Object.keys(warehouseFlags) as (keyof typeof warehouseFlags)[]) values[flag] ??= false;
    return values;
  }
  function fill(row: WarehouseVO | undefined, current: number, parentId?: Id) {
    original.value = row;
    const source = row ?? initial(parentId);
    const values: Partial<WarehouseAddDTO> = {};
    for (const key of fields) {
      if (!view(key)) continue;
      const value = source[key];
      if (value != null) Object.assign(values, { [key]: Array.isArray(value) ? [...value] : value });
    }
    draft.value = values;
    void loadTransfers(current);
    void loadLocations(current);
  }
  async function showModal(id?: Id, parentId?: Id) {
    if (!available() || saving.value) return;
    if (!id) {
      if (!can('add') || !parentId) return;
      const missing = (['name', 'parentId'] as const).filter((field) => !view(field) || !user.canEditField('basicWarehouse', field));
      if (missing.length) {
        message.warning('缺少修改权限：' + missing.map((key) => warehouseLabels[key]).join('、'));
        return;
      }
    }
    const current = ++sequence;
    blocked.value = '';
    savedNotice.value = '';
    open.value = true;
    loading.value = true;
    original.value = undefined;
    draft.value = {};
    try {
      const row = id ? (await warehouseApi.queryDetail(id)).data : undefined;
      if (!active(current)) return;
      if (id && (row?.id !== id || row.version == null || !Number.isSafeInteger(row.version) || row.root)) {
        message.warning('仓库详情或版本不符，请刷新列表');
        close();
        return;
      }
      await extra.load(row?.id, row?.version);
      if (!active(current)) return;
      fill(row, current, parentId);
      resetTab();
    } catch (error) {
      if (active(current)) {
        close();
        errorReporter.captureError(error);
      }
    } finally {
      if (current === sequence) loading.value = false;
    }
  }
  function normalized(value: unknown) {
    if (typeof value === 'string') return value.trim() || null;
    return value ?? null;
  }
  function changes() {
    const row = original.value;
    const values: Partial<WarehouseAddDTO> = {};
    for (const key of fields) {
      if (!writable(key)) continue;
      const value = normalized(draft.value[key]);
      if (row ? draftValue(value) === draftValue(normalized(row[key])) : value == null) continue;
      Object.assign(values, { [key]: value });
    }
    return values;
  }
  const { save, savedNotice } = useStorageArchiveSave<WarehouseVO, Partial<WarehouseAddDTO>>({
    open, loading, saving, blocked, readOnly, original, panel, form, extra,
    sequence: () => sequence,
    active,
    close,
    clearRecord() {
      original.value = undefined;
      draft.value = {};
      locationRequest++;
      transferRequest++;
      transferOptions.value = [];
      locationOptions.value = [];
      locationsLoading.value = false;
    },
    revealField,
    check() {
      if (draft.value.cardAgainIn && writable('type') && draft.value.type !== 3 && draft.value.type !== 4 && original.value?.type !== draft.value.type) {
        message.warning('更改类型需要同时关闭「允许多次入库」，请联系管理员授权');
        return false;
      }
      return true;
    },
    changes,
    create: (values) => warehouseApi.create(extra.attach({ ...values, parentId: draft.value.parentId!, name: draft.value.name!.trim() })),
    update: (values, id, version) => warehouseApi.update(extra.attach({ ...values, id, version })),
    read: warehouseApi.queryDetail,
    matches: (row) => !row.root,
    fill,
    reload: (id) => emit('reloadList', id),
  });
  function close() {
    open.value = false;
    sequence++;
  }
  function requestClose() {
    return panel.value?.requestClose();
  }
  defineExpose({ showModal, requestClose, open, saving });

  const transferHint = useArchiveOptions({
    source: 'basicWarehouse', label: '调入仓库', slot: 'transfer', view: 'detail',
    enabled: () => available() && open.value && !loading.value && !savedNotice.value && tab.value === '基本信息' && view('warehouseInId'),
    selected: () => draft.value.warehouseInId,
    options: () => transferOptions.value.map((item) => item.value),
  });

  const locationHint = useArchiveOptions({
    source: 'basicLocation', label: '调入库位', slot: 'location', view: 'detail',
    enabled: () => available() && open.value && !loading.value && !savedNotice.value && tab.value === '基本信息' && view('locationInId'),
    selected: () => draft.value.locationInId,
    options: () => locationOptions.value.map((item) => item.value),
  });
</script>
<style scoped lang="less">
  .archive-form {
    display: grid;
    gap: var(--record-section-gap);
  }
  .no-edit {
    color: var(--ant-error-color, #cf1322);
  }
</style>
