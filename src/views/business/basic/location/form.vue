<!-- 库位档案详情 @author lzl -->
<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :dialog-width="940"
    :navigation="original && original.id === navigation?.recordKey ? navigation : undefined"
    :busy="saving"
    :title="savedNotice ? '库位档案' : !original ? '新建库位' : readOnly ? '库位详情' : '编辑库位'"
    :draft="draft"
    :dirty="savedNotice ? false : extra.dirty.value || undefined"
    :change-labels="{ ...locationLabels, extensions: '动态字段' }"
    :tracking-ready="!loading"
    :save-changes="readOnly || blocked ? undefined : save"
    @close="close"
  >
    <a-alert v-if="savedNotice" type="warning" show-icon :message="savedNotice" />
    <a-spin v-else :spinning="loading">
      <a-form ref="form" v-if="open && !loading" layout="vertical" :model="draft" :disabled="saving" class="archive-form">
        <a-alert type="warning" show-icon v-if="blocked" :message="blocked" />
        <ArchiveColumns>
          <a-card v-for="group in visibleGroups" :key="group.title" :title="group.title" size="small">
            <a-form-item v-for="field in group.fields" :key="field" :name="field" :data-change-field="field" :rules="rules(field)">
              <template v-if="!flags.includes(field)" #label>
                {{ locationLabels[field] }}<span v-if="!readOnly && !hasEdit(field)" class="no-edit">【无修改权限】</span>
              </template>
              <a-input v-if="field === 'warehouseId'" disabled :value="warehouseLabel" />
              <a-input
                v-else-if="field === 'name' || field === 'code'"
                v-model:value.trim="draft[field]"
                :maxlength="field === 'name' ? 100 : 50"
                :placeholder="field === 'code' && !original ? '留空自动生成' : undefined"
                :disabled="saving || !editable(field)"
              />
              <CommonSelect
                v-else-if="field === 'customerIds'"
                v-model:value="draft.customerIds"
                multiple
                type="customer"
                :historical-labels="customerLabels"
                :disabled="saving || !editable(field)"
                width="100%"
              />
              <a-select
                v-else-if="field === 'accessoryIds'"
                v-model:value="draft.accessoryIds"
                mode="multiple"
                :options="materials"
                show-search
                option-filter-prop="label"
                allow-clear
                :loading="materialsLoading"
                :disabled="saving || !editable(field)"
                @dropdown-visible-change="materialHint.dropdown"
              >
                <template #option="{ label, value }">{{ label }}<ReferenceLabel :detail="materialHint.text(value)" /></template>
              </a-select>
              <a-checkbox
                v-else-if="field === 'enabled' || field === 'isEmptyBox' || field === 'replenishEmptyBox' || field === 'boxBackToWarehouse'"
                v-model:checked="draft[field]"
                :disabled="saving || !editable(field)"
                >{{ field === 'enabled' ? '启用' : locationLabels[field]
                }}<span v-if="!readOnly && (!hasEdit(field) || (field === 'enabled' && !editable(field)))" class="no-edit">【无修改权限】</span></a-checkbox
              >
              <a-input-number
                v-else
                v-model:value="draft[field]"
                :min="0"
                :max="2147483647"
                :precision="0"
                style="width: 100%"
                :disabled="saving || !editable(field)"
              />
              <ReferenceValues
                v-if="field === 'warehouseId' && hasLabel('basicWarehouse')"
                source="basicWarehouse" label="所属仓库" :id="draft.warehouseId" :enabled="available() && view('warehouseId')"
              />
              <ReferenceLabel v-if="field === 'accessoryIds'" :detail="materialHint.selection()" />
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
        <a-button v-if="!original && !readOnly" :disabled="loading || saving || !!blocked || !extra.ready.value" @click="save(true)">保存并继续</a-button>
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
  import { useStorageArchiveSave } from '../warehouse/archive-save';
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
  import type { LocationVO, LocationAddDTO, LocationReference } from '/@/api/business/basic/location/location-model';
  import { locationLabels } from '/@/constants/business/basic/location/location-const';
  import { materialAccessoryApi } from '/@/api/business/material/item/item-api';
  defineProps<{ navigation?: RecordNavigation; warehouseLabel?: string }>();
  const emit = defineEmits<{ (e: 'reloadList', id?: Id): void }>();
  type Field = keyof LocationAddDTO;
  type Group = { title: string; fields: Field[] };
  const fields = Object.keys(locationLabels) as Field[];
  const user = useUserStore();
  const session = captureSession();
  const open = ref(false);
  const saving = ref(false);
  const loading = ref(false);
  const blocked = ref('');
  const extra = useInlineFields('basicLocation');
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const form = ref<FormInstance>();
  const draft = ref<Partial<LocationAddDTO>>({});
  const original = ref<LocationVO>();
  let sequence = 0;
  let mounted = true;
  onBeforeUnmount(() => {
    mounted = false;
    sequence++;
  });
  const can = (action: string) => user.hasPermission('basic:location:' + action);
  const available = () =>
    mounted && isCurrentSession(session) && user.permissionsReady && can('query') && user.hasPermission('basic:warehouse:query');
  const active = (current: number) => available() && current === sequence && open.value;
  const readOnly: ComputedRef<boolean> = computed((): boolean => !!savedNotice.value || !can(original.value ? 'update' : 'add'));
  const hasEdit = (field: Field) => !readOnly.value && user.canEditField('basicLocation', field);
  function writable(field: Field) {
    return view(field) && hasEdit(field) && field !== 'warehouseId';
  }
  function hasLabel(resource: string) {
    return user.canViewField(resource, 'name') || user.canViewField(resource, 'code');
  }
  function nameOf(resource: string, name?: string | null, code?: string | null) {
    return ((user.canViewField(resource, 'name') && name) || '') + (user.canViewField(resource, 'code') && code ? '【' + code + '】' : '') || '—';
  }
  function view(field: string) {
    if (!user.canViewField('basicLocation', field)) return false;
    if (field === 'customerIds') return user.hasPermission('customer:archive:query') && hasLabel('customer');
    if (field === 'accessoryIds') return user.hasPermission('material:accessory:query') && hasLabel('materialAccessory');
    return true;
  }
  function editable(field: Field) {
    if (field === 'enabled' && !can(original.value?.enabled === false ? 'enable' : 'disable')) return false;
    return writable(field);
  }
  const flags: Field[] = ['enabled', 'isEmptyBox', 'replenishEmptyBox', 'boxBackToWarehouse'];
  const groups: Group[] = [
    { title: '库位信息', fields: ['warehouseId', 'code', 'name', 'customerIds', 'accessoryIds', 'enabled'] },
    { title: '存储与料箱', fields: ['capacityQty', 'shelfNo', 'layerNo', 'layerHeight', 'isEmptyBox', 'replenishEmptyBox', 'boxBackToWarehouse'] },
  ];
  const customerLabels = computed(() =>
    Object.fromEntries((original.value?.customers ?? []).map((row) => [row.id, nameOf('customer', row.name, row.code)]))
  );
  const materialsLoading = ref(false);
  const choices = ref<{ value: Id; label: string }[]>([]);
  const materialsReady = ref(false);
  // 历史项仅在选中期间回显，移除后不进入可选范围。
  const materials = computed(() => {
    const known = new Set(choices.value.map((option) => option.value));
    const previous = new Map((original.value?.accessories ?? []).map((item) => [item.id, item]));
    const history = (draft.value.accessoryIds ?? [])
      .filter((id) => !known.has(id))
      .map((value) => {
        const item = previous.get(value);
        return { value, label: nameOf('materialAccessory', item?.name, item?.code) + (materialsReady.value ? '（已停用）' : '') };
      });
    return [...choices.value, ...history];
  });
  let materialRequest = 0;
  async function loadMaterials(current: number) {
    const request = ++materialRequest;
    const option = (item: LocationReference) => ({ value: item.id, label: nameOf('materialAccessory', item.name, item.code) });
    choices.value = [];
    materialsReady.value = false;
    materialsLoading.value = false;
    if (!editable('accessoryIds')) return;
    materialsLoading.value = true;
    try {
      const options: { value: Id; label: string }[] = [];
      for (let pageNum = 1; ; pageNum++) {
        const { data } = await materialAccessoryApi.queryPage({ disabledFlag: false, pageNum, pageSize: PAGE_SIZE });
        if (!active(current) || request !== materialRequest) return;
        options.push(...data.list.map(option));
        if (!data.list.length || options.length >= data.total) break;
      }
      choices.value = options;
      materialsReady.value = true;
    } catch (error) {
      if (active(current) && request === materialRequest) errorReporter.captureError(error);
    } finally {
      if (active(current) && request === materialRequest) materialsLoading.value = false;
    }
  }
  const visibleGroups = computed(() =>
    groups.map((group) => ({ ...group, fields: group.fields.filter(view) })).filter((group) => group.fields.length)
  );
  function rules(field: Field) {
    if (!editable(field)) return;
    if (field === 'name' || (field === 'code' && original.value))
      return [{ required: true, whitespace: true, message: '请输入' + locationLabels[field] }];
  }
  function initial(warehouseId: Id) {
    const values: Partial<LocationAddDTO> = {
      warehouseId,
      enabled: true,
      isEmptyBox: false,
      replenishEmptyBox: false,
      boxBackToWarehouse: false,
      customerIds: [],
      accessoryIds: [],
    };

    return values;
  }
  function fill(row: LocationVO | undefined, current: number, warehouseId?: Id) {
    original.value = row;
    const source = row ?? initial(warehouseId!);
    const values: Partial<LocationAddDTO> = {};
    for (const key of fields) {
      if (!view(key)) continue;
      const value = source[key];
      if (value != null) Object.assign(values, { [key]: Array.isArray(value) ? [...value] : value });
    }
    draft.value = values;
    void loadMaterials(current);
  }
  async function showModal(id: Id | undefined, warehouseId: Id) {
    if (!available() || saving.value) return;
    if (!id) {
      if (!can('add') || !warehouseId) return;
      const missing = (['name', 'warehouseId'] as const).filter((field) => !view(field) || !user.canEditField('basicLocation', field));
      if (missing.length) {
        message.warning('缺少修改权限：' + missing.map((key) => locationLabels[key]).join('、'));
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
      const row = id ? (await locationApi.queryDetail(id)).data : undefined;
      if (!active(current)) return;
      if (id && (row?.id !== id || row.version == null || !Number.isSafeInteger(row.version) || (row.warehouseId && row.warehouseId !== warehouseId))) {
        message.warning('库位详情或版本不符，请刷新列表');
        close();
        return;
      }
      await extra.load(row?.id, row?.version);
      if (!active(current)) return;
      fill(row, current, warehouseId);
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
    if (Array.isArray(value)) return [...new Set(value)].sort();
    if (typeof value === 'string') return value.trim() || null;
    return value ?? null;
  }
  function changes() {
    const row = original.value;
    const values: Partial<LocationAddDTO> = {};
    for (const key of fields) {
      if (!writable(key)) continue;
      const value = normalized(draft.value[key]);
      if (row ? draftValue(value) === draftValue(normalized(row[key])) : value == null) continue;
      Object.assign(values, { [key]: value });
    }
    return values;
  }
  const { save, savedNotice } = useStorageArchiveSave<LocationVO, Partial<LocationAddDTO>>({
    open, loading, saving, blocked, readOnly, original, panel, form, extra,
    sequence: () => sequence,
    active,
    close,
    clearRecord() {
      original.value = undefined;
      draft.value = {};
      materialRequest++;
      choices.value = [];
      materialsReady.value = false;
      materialsLoading.value = false;
    },
    changes,
    create: (values) => locationApi.create(extra.attach({ ...values, warehouseId: draft.value.warehouseId!, name: draft.value.name!.trim() })),
    update: (values, id, version) => locationApi.update(extra.attach({ ...values, id, version })),
    read: locationApi.queryDetail,
    matches: (row) => !row.warehouseId || !draft.value.warehouseId || row.warehouseId === draft.value.warehouseId,
    fill,
    nextLocation() {
      draft.value = initial(draft.value.warehouseId!);
      for (const key of fields) if (!view(key)) delete draft.value[key];
    },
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

  const materialHint = useArchiveOptions({
    source: 'materialAccessory', label: '物料', slot: 'materials', view: 'detail',
    enabled: () => available() && open.value && !loading.value && !savedNotice.value && view('accessoryIds'),
    selected: () => draft.value.accessoryIds,
    names: () => materials.value,
    options: () => materials.value.map((item) => item.value),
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
