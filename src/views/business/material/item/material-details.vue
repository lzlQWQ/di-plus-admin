<template>
  <MaterialGrid
    v-if="view('locations')"
    ref="locationGrid"
    v-model="locations"
    group="locations"
    title="货位"
    add-label="添加货位"
    :table-id="tables.locations"
    :fields="locationFields"
    :active="tab === '货位'"
    :editable="writable('locations')"
    :can-add="mayAdd"
    :may-remove="mayRemove"
    :new-row="blankLocation"
    :busy="busy"
    @visible="syncLocations"
  >
    <template #default="{ row, line, column, label, patch }">
      <a-select
        v-if="column.dataIndex === 'specName' || column.dataIndex === 'colorCode'"
        :value="row[column.dataIndex] || undefined"
        :aria-label="label"
        :data-material-field="column.dataIndex"
        :options="column.options"
        :placeholder="column.dataIndex === 'specName' ? '选择规格' : '选择色号'"
        allow-clear
        show-search
        :disabled="busy || !editColumn(column.permission)"
        @update:value="editColumn(column.permission) && patch(line, { [column.dataIndex]: $event ?? '' })"
      />
      <template v-else-if="column.dataIndex === 'warehouseName'">
        <a-select
          v-if="picking === line"
          :value="warehouse"
          :options="warehouses"
          :loading="loadingWarehouses"
          :disabled="busy || !editColumn('locationId')"
          :aria-label="label"
          show-search
          option-filter-prop="label"
          placeholder="选择仓库"
          @dropdown-visible-change="warehouseOpen = $event"
          @change="chooseWarehouse(line, $event)"
        >
          <template #option="{ label: title, value }">
            <span>{{ title }}</span><small v-if="warehouseHint(value)" class="reference-hint">{{ warehouseHint(value) }}</small>
          </template>
        </a-select>
        <span v-else class="location-name">{{ row.warehouseName || '—' }}</span>
      </template>
      <div v-else-if="column.dataIndex === 'locationName'" class="location-cell">
        <template v-if="picking === line">
          <a-select
            :value="undefined"
            :disabled="!warehouse || busy || !editColumn('locationId')"
            :loading="fetching"
            :options="options"
            :aria-label="label"
            show-search
            option-filter-prop="label"
            placeholder="选择启用库位"
            @dropdown-visible-change="locationOpen = $event"
            @change="chooseLocation(line, $event)"
          >
            <template #option="{ label: title, value }">
              <span>{{ title }}</span><small v-if="locationHint(value)" class="reference-hint">{{ locationHint(value) }}</small>
            </template>
          </a-select>
          <a-button @click="stopPicking">取消</a-button>
        </template>
        <template v-else>
          <span class="location-name">{{ row.locationName || '待选择' }}</span>
          <a-tag v-if="row.enabled === false">停用</a-tag>
          <a-button v-if="editColumn('locationId')" data-material-field="locationName" type="link" size="small" :disabled="busy" @click="pick(line)">
            {{ row.locationId ? '改选' : '选择库位' }}
          </a-button>
        </template>
      </div>
    </template>
  </MaterialGrid>
  <MaterialGrid
    v-for="entry in visibleGroups"
    :key="entry.group"
    :ref="(grid: unknown) => register(entry.group, grid)"
    v-model="models[entry.group].value"
    :group="entry.group"
    :title="entry.title"
    :add-label="entry.addLabel"
    :table-id="tables[entry.group]"
    :fields="entry.fields"
    :active="tab === entry.title"
    :editable="writable(entry.permission)"
    :new-row="entry.group === 'elements' ? newElement : undefined"
    :busy="busy"
    reorder
  >
    <template #default="{ row, line, label, column, patch }">
      <DecimalNumber
        v-if="column.dataIndex === 'ratio'"
        :value="row.ratio"
        :aria-label="label"
        data-material-field="ratio"
        :min="0.01"
        :max="100"
        :precision="2"
        :disabled="busy || !writable(entry.permission)"
        @update:value="patch(line, { ratio: $event })"
      />
      <a-textarea
        v-else-if="column.maxlength >= 300"
        :data-material-field="column.dataIndex"
        :aria-label="label"
        :value="row[column.dataIndex] ?? undefined"
        :maxlength="column.maxlength"
        :auto-size="{ minRows: 1, maxRows: 4 }"
        :disabled="busy || !writable(entry.permission)"
        @update:value="patch(line, { [column.dataIndex]: $event })"
      />
      <a-input
        v-else
        :data-material-field="column.dataIndex"
        :aria-label="label"
        :value="row[column.dataIndex] ?? undefined"
        :maxlength="column.maxlength"
        :disabled="busy || !writable(entry.permission)"
        @update:value="patch(line, { [column.dataIndex]: $event })"
      />
    </template>
    <template v-if="entry.group === 'elements'" #footer>
      <span class="hint">整单分层合计</span>
      <a-tag v-for="[level, sum] in totals" :key="level" :color="sum.equals(100) ? 'green' : 'orange'">
        {{ level || '未填层次' }} · {{ sum.toFixed() }}%
      </a-tag>
      <span class="hint">每层合计须为 100%，保存后更新成分摘要</span>
    </template>
  </MaterialGrid>
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import Decimal from 'decimal.js';
  import { message } from 'ant-design-vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import { locationApi } from '/@/api/business/basic/location/location-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';
  import { materialColorOptions, type MaterialColor } from '/@/api/business/material/item/item-model';
  import type { MaterialElement, MaterialAttribute, MaterialRisk, MaterialSpec, MaterialLocationView } from '/@/api/business/material/item/item-model';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import MaterialGrid from '/@/views/business/material/item/components/material-grid.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useChoiceReferences } from './components/reference-columns';

  type Group = 'elements' | 'attributes' | 'risks';
  type Permission = 'locations' | 'composition' | 'attributes' | 'risks';
  const emit = defineEmits<{ switch: [tab: string] }>();
  const props = defineProps<{ resource: 'materialItem' | 'materialAccessory'; specs?: MaterialSpec[]; colors?: MaterialColor[] | null; tab: string; view: (key: Permission) => boolean; writable: (key: Permission) => boolean; busy: boolean }>();
  const elements = defineModel<MaterialElement[]>('elements');
  const attributes = defineModel<MaterialAttribute[]>('attributes');
  const risks = defineModel<MaterialRisk[]>('risks');
  const models = { elements, attributes, risks };
  const locations = defineModel<MaterialLocationView[]>('locations');
  const tables = computed(() => props.resource === 'materialAccessory' ? TABLE_ID_CONST.ACCESSORY_DETAILS : TABLE_ID_CONST.FABRIC_DETAILS);
  type Grid = InstanceType<typeof MaterialGrid>;
  const locationGrid = ref<Grid>();
  const grids = new Map<Group, Grid>();
  function register(group: Group, grid: unknown) {
    if (grid) grids.set(group, grid as Grid);
    else grids.delete(group);
  }

  const groups = [
    {
      group: 'elements', title: '成分明细', permission: 'composition', addLabel: '添加成分',
      fields: [
        { dataIndex: 'levelName', title: '层次 *', maxlength: 60, width: 146 },
        { dataIndex: 'name', title: '成分名称 *', maxlength: 80, width: 184 },
        { dataIndex: 'ratio', title: '占比（%） *', width: 162, align: 'right', ...detailHeader(true, (row: MaterialElement) => row.ratio) },
        { dataIndex: 'nameEn', title: '英文名称', maxlength: 140, width: 204 },
        { dataIndex: 'remark', title: '备注', maxlength: 300, width: 240 },
      ],
    },
    {
      group: 'attributes', title: '扩展属性', permission: 'attributes', addLabel: '添加属性',
      fields: [
        { dataIndex: 'name', title: '属性名称 *', maxlength: 80, width: 208 },
        { dataIndex: 'valueText', title: '属性值 *', maxlength: 500, width: 384 },
      ],
    },
    {
      group: 'risks', title: '风险评估', permission: 'risks', addLabel: '添加风险',
      fields: [
        { dataIndex: 'riskType', title: '风险类型 *', maxlength: 80, width: 166 },
        { dataIndex: 'content', title: '风险内容 *', maxlength: 500, width: 276 },
        { dataIndex: 'advice', title: '应对方案', maxlength: 500, width: 260 },
        { dataIndex: 'remark', title: '备注', maxlength: 300, width: 208 },
      ],
    },
  ] as const;
  const visibleGroups = computed(() => groups.filter(group => props.view(group.permission)));
  const newElement = () => ({ levelName: elements.value?.at(-1)?.levelName || '面层' });
  const totals = computed(() => {
    const sums = new Map<string, Decimal>();
    for (const row of elements.value ?? []) {
      const name = row.levelName?.trim() ?? '';
      sums.set(name, (sums.get(name) ?? new Decimal(0)).plus(row.ratio || 0));
    }
    return sums;
  });

  const user = useUserStore();
  const showSpec = computed(() => user.canViewField(props.resource, 'specifications') && user.canViewField(props.resource, 'locationSpecName'));
  const showColor = computed(() => user.canViewField(props.resource, 'colors') && user.canViewField(props.resource, 'locationColorCode'));
  const editColumn = (key: string) => props.view('locations') && props.writable('locations') && user.canViewField(props.resource, key) && user.canEditField(props.resource, key);
  const specNames = computed(() => props.specs?.flatMap(({ name }) => name?.trim() ? [{ value: name.trim() }] : []) ?? []);
  const colorOptions = computed(() => materialColorOptions(props.colors));
  const mayAdd = computed(() => editColumn('locationId') &&
    (!specNames.value.length || (showSpec.value && editColumn('locationSpecName'))) &&
    (!colorOptions.value.length || (showColor.value && editColumn('locationColorCode'))));
  const mayRemove = (row: MaterialLocationView) => !row.id || (editColumn('locationId')
    && (row.specName === '' || (showSpec.value && editColumn('locationSpecName')))
    && (row.colorCode === '' || (showColor.value && editColumn('locationColorCode'))));
  const blankLocation = () => ({ specName: '', colorCode: '' });
  const showLocationReferences = () => props.tab === '货位' && props.view('locations') &&
    user.canViewField(props.resource, 'locationId') && user.hasPermission('basic:warehouse:query') &&
    user.hasPermission('basic:location:query') && user.canViewField('basicLocation', 'name');
  const showWarehouseReferences = () => showLocationReferences() &&
    ['code', 'name'].some((key) => user.canViewField('basicWarehouse', key));
  const locationFieldsSource = useReferenceFields<MaterialLocationView>({
    source: 'basicLocation', label: '当前库位', slot: 'materialLocation', rows: () => locations.value ?? [],
    id: (row) => row.locationId, enabled: showLocationReferences, view: 'detail',
  });
  const warehouseFields = useReferenceFields<MaterialLocationView>({
    source: 'basicWarehouse', label: '当前仓库', slot: 'materialWarehouse', rows: () => locations.value ?? [],
    // 选择新仓库仅是查找范围。确认具体货位后，才按对应仓库展示。
    id: (row) => row.locationId ? row.warehouseId : undefined, enabled: showWarehouseReferences, view: 'detail',
  });
  const locationFields = computed(() => [
    ...(showSpec.value && (specNames.value.length || locations.value?.some(row => row.specName))
      ? [{ dataIndex: 'specName', title: '规格', width: 198, permission: 'locationSpecName', options: specNames.value, configurable: false }] : []),
    ...(showColor.value && (colorOptions.value.length || locations.value?.some(row => row.colorCode))
      ? [{ dataIndex: 'colorCode', title: '色号', width: 168, permission: 'locationColorCode', options: colorOptions.value, configurable: false }] : []),
    { dataIndex: 'warehouseName', title: '仓库', width: 222, configurable: false },
    { dataIndex: 'locationName', title: '库位 *', width: 292, headerValue: (row: MaterialLocationView) =>
      [row.locationName || '待选择', row.enabled === false ? '停用' : ''].join(' ').trim() },
    ...warehouseFields.columns.value,
    ...locationFieldsSource.columns.value,
  ]);
  type Option = { value: Id; label: string };
  const session = captureSession();
  const picking = ref<string>();
  const warehouses = ref<Option[]>([]);
  const options = ref<Option[]>([]);
  const warehouse = ref<Id>();
  const loadingWarehouses = ref(false);
  const fetching = ref(false);
  const warehouseOpen = ref(false);
  const locationOpen = ref(false);
  const warehouseHint = useChoiceReferences('basicWarehouse', '仓库', 'materialWarehouseChoice',
    () => warehouses.value, () => warehouseOpen.value && !!picking.value && editColumn('locationId') && showWarehouseReferences());
  const locationHint = useChoiceReferences('basicLocation', '库位', 'materialLocationChoice',
    () => options.value, () => locationOpen.value && !!picking.value && editColumn('locationId') && showLocationReferences());
  let generation = 0;
  let shown: string[] = [];
  function syncLocations(keys: string[]) {
    shown = keys;
    if (picking.value && !shown.includes(picking.value)) stopPicking();
  }
  const current = (request: number) => request === generation && isCurrentSession(session) && props.tab === '货位' &&
    !!picking.value && shown.includes(picking.value) && !props.busy && editColumn('locationId');
  function stopPicking() {
    generation++;
    picking.value = undefined;
    warehouseOpen.value = locationOpen.value = false;
    warehouse.value = undefined;
    warehouses.value = [];
    options.value = [];
    loadingWarehouses.value = false;
    fetching.value = false;
  }
  watch([() => props.tab, () => props.busy, () => editColumn('locationId')], stopPicking);
  onBeforeUnmount(stopPicking);
  async function pick(key: string) {
    if (!shown.includes(key) || props.busy || !editColumn('locationId') || !isCurrentSession(session)) return;
    stopPicking();
    picking.value = key;
    loadingWarehouses.value = true;
    const request = generation;
    try {
      const { data } = await warehouseApi.queryTree({ purpose: 'material' });
      if (!current(request)) return;
      warehouses.value = data.flatMap((row) => {
        const label = [row.code, row.name].filter(Boolean).join(' · ');
        return !row.root && label ? [{ label, value: row.id }] : [];
      });
    } catch (error) {
      if (current(request) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (request === generation) loadingWarehouses.value = false;
    }
  }
  async function chooseWarehouse(key: string, id: Id) {
    if (picking.value !== key || !current(generation) || !warehouses.value.some(item => item.value === id)) return;
    const request = ++generation;
    warehouse.value = id;
    options.value = [];
    fetching.value = true;
    try {
      const loaded: Option[] = [];
      for (let pageNum = 1; ; pageNum++) {
        const { data } = await locationApi.queryPage({ warehouseId: id, enabled: true, pageNum, pageSize: PAGE_SIZE });
        if (!current(request)) return;
        for (const row of data.list) if (row.name) loaded.push({ value: row.id, label: row.name });
        if (!data.list.length || pageNum * PAGE_SIZE >= data.total) break;
      }
      options.value = loaded;
    } catch (error) {
      if (current(request) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (request === generation) fetching.value = false;
    }
  }
  function chooseLocation(key: string, id: Id) {
    const selected = options.value.find((entry) => entry.value === id);
    if (key !== picking.value || !selected || !current(generation)) return;
    locationGrid.value?.patch(key, {
      locationId: id, locationName: selected.label, enabled: true, warehouseId: warehouse.value,
      warehouseName: warehouses.value.find((entry) => entry.value === warehouse.value)?.label,
    });
    stopPicking();
  }

  // 保存仍检查整份草稿。命中被过滤的行时清除查排，定位到首次出错的原行。
  function invalid(group: Group | 'locations', index: number, field: string, text: string) {
    const title = groups.find(item => item.group === group)?.title ?? '货位';
    emit('switch', title);
    message.warning(title + '第 ' + (index + 1) + ' 行，' + text);
    void nextTick(() => (group === 'locations' ? locationGrid.value : grids.get(group))?.reveal(index, field));
    return false;
  }
  function validate() {
    const editable = (key: Permission) => props.view(key) && props.writable(key);
    if (editable('composition')) {
      for (const [i, row] of (elements.value ?? []).entries()) {
        if (!row.levelName?.trim()) return invalid('elements', i, 'levelName', '请填写层次');
        if (!row.name?.trim()) return invalid('elements', i, 'name', '请填写成分名称');
        if (!new Decimal(row.ratio || 0).gt(0)) return invalid('elements', i, 'ratio', '请填写有效占比');
      }
      for (const [level, sum] of totals.value) {
        if (!sum.equals(100)) {
          const index = elements.value?.findIndex(row => row.levelName?.trim() === level) ?? 0;
          return invalid('elements', index, 'ratio', '每层成分占比合计须为 100%');
        }
      }
    }
    if (editable('attributes')) {
      const seen = new Map<string, number>();
      for (const [i, row] of (attributes.value ?? []).entries()) {
        const name = row.name?.trim();
        if (!name) return invalid('attributes', i, 'name', '请填写属性名称');
        if (seen.has(name)) return invalid('attributes', i, 'name', '属性名称与第 ' + seen.get(name) + ' 行重复');
        seen.set(name, i + 1);
        if (!row.valueText?.trim()) return invalid('attributes', i, 'valueText', '请填写属性值');
      }
    }
    if (editable('risks')) {
      for (const [i, row] of (risks.value ?? []).entries()) {
        if (!row.riskType?.trim()) return invalid('risks', i, 'riskType', '请填写风险类型');
        if (!row.content?.trim()) return invalid('risks', i, 'content', '请填写风险内容');
      }
    }
    if (editable('locations')) {
      const seen = new Set<string>();
      for (const [i, row] of (locations.value ?? []).entries()) {
        const key = JSON.stringify([row.specName || '', row.colorCode || '']);
        if (editColumn('locationId') && !row.locationId) return invalid('locations', i, 'locationName', '请选择库位');
        if (showSpec.value && editColumn('locationSpecName') && (specNames.value.length ? !specNames.value.some(s => s.value === row.specName) : row.specName)) {
          return invalid('locations', i, 'specName', '请按当前规格调整货位');
        }
        if (showColor.value && editColumn('locationColorCode') && colorOptions.value.some((o) => o.disabled && o.value === row.colorCode)) {
          return invalid('locations', i, 'colorCode', '货位色号对应多种颜色，请核对物料档案');
        }
        if (showColor.value && editColumn('locationColorCode') && (colorOptions.value.length ? !colorOptions.value.some((o) => o.value === row.colorCode) : row.colorCode)) {
          return invalid('locations', i, 'colorCode', '请按当前色号调整货位');
        }
        if (showSpec.value && showColor.value && (editColumn('locationSpecName') || editColumn('locationColorCode')) && seen.has(key)) {
          return invalid('locations', i, editColumn('locationSpecName') ? 'specName' : 'colorCode', '相同规格和色号只能指定一个货位');
        }
        seen.add(key);
      }
    }
    return true;
  }
  defineExpose({ validate });
</script>
<style scoped>
  .reference-hint {
    display: block;
    color: var(--di-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hint {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .location-cell {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .location-cell :deep(.ant-select),
  .location-name {
    min-width: 0;
    flex: 1;
  }
  .location-name {
    overflow-wrap: anywhere;
    white-space: normal;
  }
</style>
