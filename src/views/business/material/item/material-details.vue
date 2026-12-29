<template>
  <a-card v-if="view('locations')" v-show="tab === '货位'" size="small" data-section="货位" title="货位">
    <template #extra>
      <a-button data-design-button="添加货位" v-if="mayAdd" size="small" :disabled="busy" @click="addLocation">添加货位</a-button>
    </template>
    <div v-if="!locations?.length" class="empty">暂无货位</div>
    <div v-for="(row, index) in locations" :key="row.id ?? index" class="detail-line">
      <div class="number">{{ index + 1 }}</div>
      <div class="inputs">
        <label v-if="showSpec && (specNames.length || row.specName)">
          <span>规格</span>
          <a-select :value="row.specName || undefined" :options="specNames" placeholder="选择规格" allow-clear
            :disabled="busy || !editColumn('locationSpecName')" @update:value="patchLocation(index, { specName: $event ?? '' })" />
        </label>
        <label v-if="showColor && (colors?.length || row.colorCode)">
          <span>色号</span>
          <a-select :value="row.colorCode || undefined" :options="colorOptions" placeholder="选择色号" allow-clear
            :disabled="busy || !editColumn('locationColorCode')" @update:value="patchLocation(index, { colorCode: $event ?? '' })" />
        </label>
        <div>
          <div>库位</div>
          {{ [row.warehouseName, row.locationName].filter(Boolean).join(' / ') || '待选择' }}
          <a-tag v-if="row.enabled === false">停用</a-tag>
          <a-button v-if="editColumn('locationId')" type="link" size="small" :disabled="busy" @click="pick(index)">
            {{ row.locationId ? '改选' : '选择库位' }}
          </a-button>
        </div>
      </div>
      <a-button data-design-button="货位·移除" v-if="mayRemove(row)" type="link" danger :disabled="busy" @click="removeLocation(index)">移除</a-button>
      <div v-if="picking === index && editColumn('locationId')" class="location-picker">
        <a-select :value="warehouse" :options="warehouses" show-search option-filter-prop="label" placeholder="选择仓库" @change="chooseWarehouse" />
        <a-select :value="undefined" :disabled="!warehouse" :loading="fetching" :options="options" show-search option-filter-prop="label"
          placeholder="选择启用库位" @change="chooseLocation" />
        <a-button @click="stopPicking">取消</a-button>
      </div>
    </div>
  </a-card>
  <a-card v-if="view('composition')" size="small" v-show="tab === '成分明细'" data-section="成分明细" title="成分明细">
    <template #extra
      ><a-space wrap :size="8"><RowSettings group="elements" /><a-button data-design-button="添加成分" v-if="writable('composition')" size="small" :disabled="busy || (elements?.length ?? 0) >= 100" @click="add('elements')"
        >添加成分</a-button
      ></a-space></template
    >
    <div v-if="!elements?.length" class="empty">暂无成分明细</div>
    <div v-for="(row, index) in elements" :key="index" class="detail-line">
      <div class="number">{{ index + 1 }}</div>
      <div class="inputs">
        <label
          ><span>层次</span
          ><a-input
            :value="row.levelName"
            :maxlength="60"
            :disabled="busy || !writable('composition')"
            @update:value="patch('elements', index, 'levelName', $event)"
        /></label>
        <label
          ><span>成分名称</span
          ><a-input
            :value="row.name"
            :maxlength="80"
            :disabled="busy || !writable('composition')"
            @update:value="patch('elements', index, 'name', $event)"
        /></label>
        <label
          ><span>英文名称</span
          ><a-input
            :value="row.nameEn"
            :maxlength="140"
            :disabled="busy || !writable('composition')"
            @update:value="patch('elements', index, 'nameEn', $event)"
        /></label>
        <label
          ><span>占比（%）</span
          ><a-input-number
            :formatter="decimalInput"
            :value="row.ratio"
            :precision="2"
            :min="0.01"
            :max="100"
            :disabled="busy || !writable('composition')"
            @update:value="patch('elements', index, 'ratio', $event)"
        /></label>
        <label
          ><span>备注</span
          ><a-input
            :value="row.remark"
            :maxlength="300"
            :disabled="busy || !writable('composition')"
            @update:value="patch('elements', index, 'remark', $event)"
        /></label>
      </div>
      <a-space v-if="writable('composition')" :size="8" wrap>
        <a-button data-design-button="成分明细·上移" size="small" :disabled="busy || index === 0" @click="move('elements', index, -1)">上移</a-button>
        <a-button data-design-button="成分明细·下移" size="small" :disabled="busy || index + 1 === elements?.length" @click="move('elements', index, 1)">下移</a-button>
        <a-button data-design-button="成分明细·移除" size="small" danger :disabled="busy" @click="move('elements', index, 0)">移除</a-button>
      </a-space>
      <RowFields group="elements" :row="row" :editable="!busy && writable('composition')" />
    </div>
    <a-space wrap
      ><a-tag v-for="[level, sum] in totals" :key="level" :color="sum === 10000 ? 'green' : 'orange'"
        >{{ level || '未填层次' }} · {{ sum / 100 }}%</a-tag
      ><span class="empty">每层合计须为 100%，保存后更新成分摘要</span></a-space
    ></a-card
  >
  <a-card v-if="view('attributes')" size="small" v-show="tab === '扩展属性'" data-section="扩展属性" title="扩展属性">
    <template #extra
      ><a-space wrap :size="8"><RowSettings group="attributes" /><a-button data-design-button="添加属性" v-if="writable('attributes')" size="small" :disabled="busy || (attributes?.length ?? 0) >= 100" @click="add('attributes')"
        >添加属性</a-button
      ></a-space></template
    >
    <div v-if="!attributes?.length" class="empty">暂无扩展属性</div>
    <div v-for="(row, index) in attributes" :key="index" class="detail-line">
      <div class="number">{{ index + 1 }}</div>
      <div class="inputs">
        <label
          ><span>属性名称</span
          ><a-input
            :value="row.name"
            :maxlength="80"
            :disabled="busy || !writable('attributes')"
            @update:value="patch('attributes', index, 'name', $event)"
        /></label>
        <label
          ><span>属性值</span
          ><a-input
            :value="row.valueText"
            :maxlength="500"
            :disabled="busy || !writable('attributes')"
            @update:value="patch('attributes', index, 'valueText', $event)"
        /></label>
      </div>
      <a-space v-if="writable('attributes')" :size="8" wrap>
        <a-button data-design-button="扩展属性·上移" size="small" :disabled="busy || index === 0" @click="move('attributes', index, -1)">上移</a-button>
        <a-button data-design-button="扩展属性·下移" size="small" :disabled="busy || index + 1 === attributes?.length" @click="move('attributes', index, 1)">下移</a-button>
        <a-button data-design-button="扩展属性·移除" size="small" danger :disabled="busy" @click="move('attributes', index, 0)">移除</a-button>
      </a-space>
      <RowFields group="attributes" :row="row" :editable="!busy && writable('attributes')" />
    </div>
  </a-card>
  <a-card v-if="view('risks')" size="small" v-show="tab === '风险评估'" data-section="风险评估" title="风险评估">
    <template #extra
      ><a-space wrap :size="8"><RowSettings group="risks" /><a-button data-design-button="添加风险" v-if="writable('risks')" size="small" :disabled="busy || (risks?.length ?? 0) >= 100" @click="add('risks')"
        >添加风险</a-button
      ></a-space></template
    >
    <div v-if="!risks?.length" class="empty">暂无风险评估</div>
    <div v-for="(row, index) in risks" :key="index" class="detail-line">
      <div class="number">{{ index + 1 }}</div>
      <div class="inputs">
        <label
          ><span>风险类型</span
          ><a-input
            :value="row.riskType"
            :maxlength="80"
            :disabled="busy || !writable('risks')"
            @update:value="patch('risks', index, 'riskType', $event)"
        /></label>
        <label
          ><span>风险内容</span
          ><a-input
            :value="row.content"
            :maxlength="500"
            :disabled="busy || !writable('risks')"
            @update:value="patch('risks', index, 'content', $event)"
        /></label>
        <label
          ><span>应对方案</span
          ><a-input
            :value="row.advice"
            :maxlength="500"
            :disabled="busy || !writable('risks')"
            @update:value="patch('risks', index, 'advice', $event)"
        /></label>
        <label
          ><span>备注</span
          ><a-input
            :value="row.remark"
            :maxlength="300"
            :disabled="busy || !writable('risks')"
            @update:value="patch('risks', index, 'remark', $event)"
        /></label>
      </div>
      <a-space v-if="writable('risks')" :size="8" wrap>
        <a-button data-design-button="风险评估·上移" size="small" :disabled="busy || index === 0" @click="move('risks', index, -1)">上移</a-button>
        <a-button data-design-button="风险评估·下移" size="small" :disabled="busy || index + 1 === risks?.length" @click="move('risks', index, 1)">下移</a-button>
        <a-button data-design-button="风险评估·移除" size="small" danger :disabled="busy" @click="move('risks', index, 0)">移除</a-button>
      </a-space>
      <RowFields group="risks" :row="row" :editable="!busy && writable('risks')" />
    </div>
  </a-card>
</template>
<script setup lang="ts">
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';

  import { PAGE_SIZE } from '/@/constants/common-const';
  import { decimalInput } from '/@/lib/decimal';
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import { locationApi } from '/@/api/business/basic/location/location-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';
  import { message } from 'ant-design-vue';
  import type { MaterialElement, MaterialAttribute, MaterialRisk, MaterialSpec, MaterialLocationView } from '/@/api/business/material/item/item-model';
  type Group = 'elements' | 'attributes' | 'risks';
  type Permission = 'locations' | 'composition' | 'attributes' | 'risks';
  const emit = defineEmits<{ switch: [tab: string] }>();
  const props = defineProps<{ resource: 'materialItem' | 'materialAccessory'; specs?: MaterialSpec[]; colors?: string[] | null; tab: string; view: (key: Permission) => boolean; writable: (key: Permission) => boolean; busy: boolean }>();
  const elements = defineModel<MaterialElement[]>('elements');
  const attributes = defineModel<MaterialAttribute[]>('attributes');
  const risks = defineModel<MaterialRisk[]>('risks');
  const models = { elements, attributes, risks };
  const locations = defineModel<MaterialLocationView[]>('locations');
  const user = useUserStore();
  const showSpec = computed(() => user.canViewField(props.resource, 'specifications') && user.canViewField(props.resource, 'locationSpecName'));
  const showColor = computed(() => user.canViewField(props.resource, 'colors') && user.canViewField(props.resource, 'locationColorCode'));
  const editColumn = (key: string) => props.writable('locations') && user.canViewField(props.resource, key) && user.canEditField(props.resource, key);
  const specNames = computed(() => props.specs?.flatMap(({ name }) => name?.trim() ? [{ value: name.trim() }] : []) ?? []);
  const colorOptions = computed(() => props.colors?.map((value) => ({ value })));
  const mayAdd = computed(() => editColumn('locationId') &&
    (!specNames.value.length || (showSpec.value && editColumn('locationSpecName'))) &&
    (!props.colors?.length || (showColor.value && editColumn('locationColorCode'))));
  const mayRemove = (row: MaterialLocationView) => !row.id || (editColumn('locationId')
    && (row.specName === '' || (showSpec.value && editColumn('locationSpecName')))
    && (row.colorCode === '' || (showColor.value && editColumn('locationColorCode'))));
  type Option = { value: Id; label: string };
  const session = captureSession();
  const picking = ref<number>();
  const warehouses = ref<Option[]>([]);
  const options = ref<Option[]>([]);
  const warehouse = ref<Id>();
  const fetching = ref(false);
  let generation = 0;
  const current = (request: number) => request === generation && isCurrentSession(session) && props.view('locations') && editColumn('locationId');
  function stopPicking() {
    generation++;
    picking.value = undefined;
    warehouse.value = undefined;
    warehouses.value = [];
    options.value = [];
    fetching.value = false;
  }
  watch(() => [props.tab, props.view('locations'), editColumn('locationId')], stopPicking);
  onBeforeUnmount(stopPicking);
  function patchLocation(index: number, value: MaterialLocationView) {
    locations.value = locations.value?.map((row, i) => i === index ? { ...row, ...value } : row);
  }
  function addLocation() {
    stopPicking();
    locations.value = [...(locations.value ?? []), { specName: '', colorCode: '' }];
  }
  function removeLocation(index: number) {
    stopPicking();
    locations.value = locations.value?.filter((_, i) => i !== index);
  }
  async function pick(index: number) {
    stopPicking();
    picking.value = index;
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
    }
  }
  async function chooseWarehouse(id: Id) {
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
  function chooseLocation(id: Id) {
    const selected = options.value.find((entry) => entry.value === id);
    if (picking.value === undefined || !selected || !current(generation)) return;
    patchLocation(picking.value, { locationId: id, locationName: selected.label, enabled: true, warehouseId: warehouse.value,
      warehouseName: warehouses.value.find((entry) => entry.value === warehouse.value)?.label });
    stopPicking();
  }
  const totals = computed(() => {
    const sums = new Map<string, number>();
    for (const row of elements.value ?? []) {
      const name = row.levelName?.trim() ?? '';
      sums.set(name, (sums.get(name) ?? 0) + Math.round(Number(row.ratio ?? 0) * 100));
    }
    return sums;
  });
  function add(group: Group) {
    const rows = models[group];
    const next = group === 'elements' ? { levelName: elements.value?.at(-1)?.levelName || '面层' } : {};
    rows.value = [...(rows.value ?? []), next];
  }
  // 整行替换，保留打开档案时的快照用于差异提交。
  function patch(group: Group, index: number, field: string, value: unknown) {
    const rows = models[group];
    rows.value = rows.value?.map((row, i) => (i === index ? { ...row, [field]: value } : row));
  }
  function move(group: Group, index: number, step: number) {
    const rows = models[group];
    const next = [...(rows.value ?? [])];
    const [row] = next.splice(index, 1);
    if (step) next.splice(index + step, 0, row);
    rows.value = next;
  }
  function validate() {
    let problem = '';
    let target = '成分明细';
    const editable = (key: Permission) => props.view(key) && props.writable(key);
    if (editable('composition') && elements.value?.some((row) => !row.levelName?.trim() || !row.name?.trim() || !(Number(row.ratio) > 0)))
      problem = '请填写成分层次、名称和占比';
    else if (editable('composition') && [...totals.value.values()].some((sum) => sum !== 10000)) problem = '每层成分占比合计须为 100%';
    else if (editable('attributes') && attributes.value?.some((row) => !row.name?.trim() || !row.valueText?.trim())) {
      target = '扩展属性';
      problem = '请填写属性名称和属性值';
    } else if (editable('risks') && risks.value?.some((row) => !row.riskType?.trim() || !row.content?.trim())) {
      target = '风险评估';
      problem = '请填写风险类型和风险内容';
    }
    if (!problem && editable('locations')) {
      target = '货位';
      const seen = new Set<string>();
      for (const row of locations.value ?? []) {
        const key = JSON.stringify([row.specName || '', row.colorCode || '']);
        if (!row.locationId) problem = '请为每行选择库位';
        else if (showSpec.value && (specNames.value.length ? !specNames.value.some((s) => s.value === row.specName) : row.specName)) problem = '请按当前规格调整货位';
        else if (showColor.value && (props.colors?.length ? !props.colors.includes(row.colorCode ?? '') : row.colorCode)) problem = '请按当前色号调整货位';
        else if (showSpec.value && showColor.value && seen.has(key)) problem = '相同规格和色号只能指定一个货位';
        if (problem) break;
        seen.add(key);
      }
    }
    if (problem) {
      emit('switch', target);
      message.warning(problem);
    }
    return !problem;
  }
  defineExpose({ validate });
</script>
<style scoped lang="less">
  .detail-line {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    padding: 8px 0;
    border-bottom: 1px solid var(--ant-color-split, var(--di-line));
    margin-bottom: 8px;
  }
  .number,
  .empty,
  label span {
    color: var(--ant-color-text-secondary, var(--di-secondary));
    font-size: 13px;
  }
  .inputs {
    display: grid;
    flex: 1 1 420px;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
    gap: 10px;
  }
  .inputs label {
    min-width: 0;
  }
  .location-picker {
    flex-basis: 100%;
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 10px;
  }
  .inputs :deep(.ant-select),
  .inputs :deep(.ant-input-number) {
    width: 100%;
  }
</style>
