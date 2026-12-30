<template>
  <div class="scope-editor">
    <div class="permission-tools">
      <slot name="notice" />
      <div style="margin-bottom:10px; color:var(--di-secondary)">需要按经办人、跟单或动态人员字段补充查看范围时，请在「字段权限」中选择「本人关联只读」。</div>
      <div class="role-query">
        <a-input v-model:value="keyword" allow-clear placeholder="搜索业务名称、说明或当前范围" class="keyword"><template #prefix><SearchOutlined /></template></a-input>
        <a-select v-model:value="moduleNames" mode="multiple" :max-tag-count="1" allow-clear show-search option-filter-prop="label"
          placeholder="全部模块" class="module-filter" :options="moduleCounts.map(item=>({label:item.name+' · '+item.count,value:item.name}))" />
        <EnumSelect v-model:value="filter" :options="options" placeholder="所有数据范围" width="156px" />
        <a-radio-group v-model:value="state" button-style="solid">
          <a-radio-button value="all">全部</a-radio-button>
          <a-radio-button value="granted">已授权</a-radio-button>
          <a-radio-button value="missing">未授权</a-radio-button>
          <a-radio-button v-if="!props.effectiveMode" value="changed">已变更</a-radio-button>
        </a-radio-group>
        <a-button @click="reset">重置</a-button>
      </div>
      <div class="table-btn-block">
        <div v-if="canEdit" class="table-operate-block">
          <a-button :type="batchOpen ? 'primary' : 'default'" @click="toggleBatch">{{ batchOpen ? '收起批量设置' : '批量设置' }}</a-button>
          <a-button :disabled="!previous" @click="undo">撤销上一步</a-button>
        </div>
        <div class="table-setting-block">匹配 {{ filtered.length }} / {{ dataScopeList.length }} 项</div>
      </div>
      <div v-if="canEdit && batchOpen" class="table-btn-block">
        <div class="table-operate-block">
          <a-select
            v-model:value="businesses"
            mode="multiple"
            allow-clear
            show-search
            option-filter-prop="label"
            :max-tag-count="1"
            :options="businessOptions"
            class="module-filter"
            placeholder="限定业务（可多选）"
          />

          <EnumSelect v-model:value="target" :options="available" placeholder="批量设置范围" width="155px" />
          <DepartmentTreeSelect
            v-if="target === custom"
            source="options"
            v-model:value="departments"
            :multiple="true"
            width="200px"
            placeholder="选择指定部门"
          />
          <a-select
            v-if="target === warehouseView"
            mode="multiple"
            placeholder="批量选择仓库（不含下级）"
            option-filter-prop="label"
            style="width: 240px"
            :options="batchOptions"
            v-model:value="selectedWarehouses"
          />
          <a-button :disabled="!filtered.length || target === undefined" @click="batch">应用到 {{ filtered.length }} 项</a-button>
        </div>
      </div>
    </div>
    <div ref="list" class="role-scroll">
      <ScopeSelection
        v-model="selectedDataScopeList"
        :definitions="pageRows"
        :warehouses="props.warehouses"
        :header-query="headerQuery"
        @query-change="page = 1"
        :changed-types="changedTypes"
        :readonly="!canEdit"
        :effective-mode="props.effectiveMode"
      />
    </div>
    <div class="role-footer">
      <span v-if="canEdit">已变更 {{ changedTypes.size }} 项</span>
      <a-pagination
        v-if="filtered.length"
        v-model:current="page"
        v-model:page-size="size"
        :total="filtered.length"
        :page-size-options="sizes"
        size="small"
        show-size-changer
        show-less-items
        show-quick-jumper
        :show-total="showTableTotal"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { message, Modal } from 'ant-design-vue';
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { areScopeListsEqual, type DataScopeDefinitionVO, type WarehouseGrant } from '/@/api/system/permission-model';
  import type { ScopeSelection as ScopeSelectionItem } from '/@/api/system/role-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ScopeSelection from './scope-selection.vue';
  import {
    captureList, captureScopeHeaders, captureWords, pageFor, readScopeHeaders, readWords, restoreList, type ScopePosition,
  } from '../../permission-position';
  const userStore = useUserStore();

  const props = defineProps<{
    definitions: DataScopeDefinitionVO[];
    warehouses: Map<number, WarehouseGrant>;
    modelValue: ScopeSelectionItem[];
    original: ScopeSelectionItem[];
    readonly: boolean;
    effectiveMode?: boolean;
    position?: ScopePosition;
  }>();
  const emit = defineEmits<{ 'update:modelValue': [value: ScopeSelectionItem[]]; positionApplied: [] }>();
  const canEdit = computed(() => !props.readonly && !props.effectiveMode);
  const dataScopeList = computed(() => props.definitions);
  const originalDataScopeList = computed(() => props.original);
  const previous = ref<ScopeSelectionItem[]>();
  const selectedDataScopeList = computed({
    get: () => props.modelValue,
    set: (items: ScopeSelectionItem[]) => {
      if (!canEdit.value || areScopeListsEqual(props.modelValue, items)) return;
      previous.value = props.modelValue;
      emit('update:modelValue', items);
    },
  });
  function undo() {
    if (!previous.value || !canEdit.value) return;
    emit('update:modelValue', previous.value);
    previous.value = undefined;
  }
  let scopeRequestSeq = 0;
  onBeforeUnmount(() => scopeRequestSeq++);
  watch(
    () => props.modelValue,
    () => scopeRequestSeq++
  );
  const warehouseView = DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_WAREHOUSES.value;
  const selectedWarehouses = ref<Id[]>([]);
  const custom = DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value;
  const options = [{ value: 'none', desc: '未设置' }, ...Object.values(DATA_SCOPE_VIEW_TYPE_ENUM)];
  const moduleNames = ref<string[]>([]);
  function moduleOf(type: number) {
    if (type === 1) return '系统';
    if (type >= 101 && type <= 108) return '款号';
    if(type===301||type===302)return '仓库授权';
    if (type === 201 || type === 202) return '物料';
    if (type >= 401 && type <= 405) return '订单与采购';
    if (type >= 505 && type <= 514) return '仓储';
    if (type >= 517 && type <= 521) return '生产';
    if (type === 522 || type === 523) return '结算';
    if (type >= 701 && type <= 716) return '外协管理';
    if (type >= 721 && type <= 732) return '库存管理';
    if (type >= 741 && type <= 746) return '往来财务';
    if (type === 751 || type === 752) return '面辅料检验';
    return '其他';
  }
  const moduleCounts = computed(() => {
    const counts = new Map<string,number>();
    dataScopeList.value.forEach((item) => {
      const name = moduleOf(item.dataScopeType);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    });
    return [...counts].map(([name, count]) => ({ name, count }));
  });
  const keyword = ref('');
  const batchOpen = ref(false);
  function toggleBatch() {
    batchOpen.value = !batchOpen.value;
    if (!batchOpen.value) {
      businesses.value = [];
      target.value = undefined;
      departments.value = [];
    }
  }
  const businesses = ref<number[]>([]);
  const businessOptions = computed(() => dataScopeList.value.map((row) => ({ label: row.dataScopeTypeName, value: row.dataScopeType })));
  const filter = ref<number | string>();
  const state = ref('all');
  const target = ref<number | string>();
  const departments = ref<Id[]>([]);
  const page = ref(1);
  // 每个指定部门选择器会加载部门树，限制同一页的并发请求量。
  const sizes = PAGE_SIZE_OPTIONS;
  const size = ref(PAGE_SIZE);
  const list = ref<HTMLElement>();

  const selections = computed(() => new Map(selectedDataScopeList.value.map((item) => [item.dataScopeType, item])));
  const changedTypes = computed(() => {
    if (props.effectiveMode) return new Set<number>();
    const original = new Map(originalDataScopeList.value.map((item) => [item.dataScopeType, item]));
    const changed = new Set<number>();
    for (const { dataScopeType } of dataScopeList.value) {
      const before = original.get(dataScopeType);
      const after = selections.value.get(dataScopeType);
      if (!areScopeListsEqual(before ? [before] : [], after ? [after] : [])) changed.add(dataScopeType);
    }
    return changed;
  });
  const headerQuery = ref<HeaderQuery>({});
  const filtered = computed(() => {
    const term = keyword.value.trim().toLowerCase();
    const matches = dataScopeList.value.filter((row) => {
      if (moduleNames.value.length && !moduleNames.value.includes(moduleOf(row.dataScopeType))) return false;
      if (businesses.value.length && !businesses.value.includes(row.dataScopeType)) return false;
      const names = namesFor(row);
      if (filter.value !== undefined && !names.some(({ value }) => value === filter.value)) return false;
      if(state.value==='granted'&&!selections.value.has(row.dataScopeType))return false;
      if(state.value==='missing'&&selections.value.has(row.dataScopeType))return false;
      if (state.value==='changed' && !changedTypes.value.has(row.dataScopeType)) return false;
      const text = [row.dataScopeTypeName, row.dataScopeTypeDesc, ...names.map(({ desc }) => desc)].join(' ').toLowerCase();
      return term.split(/\s+/).every((word) => text.includes(word));
    });
    // 表头条件同时约束分页和“应用到全部匹配项”，避免误改被筛掉的业务。
    return queryLocal(matches, headerQuery.value, (row, key) => {
      if (key === 'dataScopeTypeName') return row.dataScopeTypeName;
      if (key === 'dataScopeTypeDesc') return row.dataScopeTypeDesc;
      return namesFor(row)
        .map(({ desc }) => desc)
        .join('、');
    });
  });
  // 同时修改查询和操作范围时，只能选择所有匹配业务都允许授予的仓库。
  const batchOptions = computed(() => {
    const lists = filtered.value.map((row) => props.warehouses.get(row.dataScopeType)?.options ?? []);
    const others = lists.slice(1).map((list) => new Set(list.map(({ value }) => value)));
    return lists[0]?.filter(({ value }) => others.every((ids) => ids.has(value))) ?? [];
  });
  watch(batchOptions, () => {
    selectedWarehouses.value = [];
  });
  const available = computed(() =>
    options.filter(({ value }) => value === 'none' || filtered.value.every((row) => row.viewTypeList.some((item) => item.viewType === value)))
  );
  const pageRows = computed(() => filtered.value.slice((page.value - 1) * size.value, page.value * size.value));
  function searchCatalog() {
    return [
      ...dataScopeList.value.map(row => ({ id: String(row.dataScopeType), text: [row.dataScopeTypeName, row.dataScopeTypeDesc].join(' ') })),
      ...options.map(option => ({ id: 'option.' + option.value, text: option.desc })),
    ];
  }
  function capturePosition(): ScopePosition {
    const catalog = searchCatalog();
    const modules = moduleNames.value.flatMap(name => {
      const current = dataScopeList.value.find(row => moduleOf(row.dataScopeType) === name);
      return current ? [current.dataScopeType] : [];
    });
    return {
      ...captureList(list.value), modules, words: captureWords(catalog, keyword.value),
      headers: captureScopeHeaders(catalog, headerQuery.value), filter: filter.value, state: state.value,
      page: page.value, size: size.value,
    };
  }
  if (props.position && !props.effectiveMode) {
    const position = props.position;
    const catalog = searchCatalog();
    const allowed = new Set(dataScopeList.value.map(row => row.dataScopeType));
    moduleNames.value = [...new Set(position.modules.filter(type => allowed.has(type)).map(moduleOf))];
    keyword.value = readWords(catalog, position.words);
    headerQuery.value = readScopeHeaders(catalog, position.headers);
    if (options.some(entry => entry.value === position.filter)) filter.value = position.filter;
    state.value = position.state;
    if (sizes.includes(String(position.size))) size.value = position.size;
    const index = filtered.value.findIndex(row => String(row.dataScopeType) === position.row?.key);
    page.value = pageFor({ page: position.page, size: size.value }, filtered.value.length, index);
    onMounted(() => {
      restoreList(list.value, position);
      emit('positionApplied');
    });
  }
  watch([moduleNames, keyword, businesses, filter, state, size], () => {
    page.value = 1;
    scrollTop();
  });
  watch(page, scrollTop);
  watch(filtered, (items) => {
    page.value = Math.min(page.value, Math.ceil(items.length / size.value) || 1);
    if (!available.value.some((item) => item.value === target.value)) target.value = undefined;
  });
  function scrollTop() {
    if (list.value) list.value.scrollTop = 0;
  }
  function reset() {
    if (batchOpen.value) toggleBatch();
    moduleNames.value=[];
    headerQuery.value = {};
    keyword.value = '';
    businesses.value = [];
    filter.value = undefined;
    state.value='all';
    page.value = 1;
    scrollTop();
  }

  function namesFor(row: DataScopeDefinitionVO) {
    const values = selectedDataScopeList.value.filter((item) => item.dataScopeType === row.dataScopeType).map((item) => item.viewType);
    return options.filter((option) => (values.length ? values.some((value) => value === option.value) : option.value === 'none'));
  }
  function focusScope(label = '') {
    reset();
    keyword.value = label;
    previous.value = undefined;
  }
  defineExpose({ focusScope, capturePosition });
  function batch() {
    const value = target.value;
    const choice = available.value.find((entry) => entry.value === value);
    if (!choice || !canEdit.value || !filtered.value.length) return;
    if (value === custom && !departments.value.length) return message.warning('请为指定部门范围选择部门');
    const warehouseIds = batchOptions.value.filter(({ value }) => selectedWarehouses.value.includes(value)).map(({ value }) => value);
    if (value === warehouseView && !warehouseIds.length) return message.warning('请为指定仓库范围选择仓库');
    const types = new Set(filtered.value.map((item) => item.dataScopeType));
    const request = scopeRequestSeq;
    const selectedDepartments = [...departments.value];
    const snapshot = captureSession(userStore.getToken);
    Modal.confirm({
      title: '将 ' + types.size + ' 项业务设为「' + choice.desc + '」？',
      content: '应用到全部查询结果，含其他页。保存后生效。',
      okText: '应用更改',
      cancelText: '取消',
      onOk() {
        if (request !== scopeRequestSeq || !canEdit.value || !isCurrentSession(snapshot, userStore.getToken)) return;
        const next = selectedDataScopeList.value.filter((item) => !types.has(item.dataScopeType));
        if (typeof value === 'number') {
          types.forEach((dataScopeType) =>
            next.push({
              dataScopeType,
              viewType: value,
              departmentIds: value === custom ? selectedDepartments.slice() : [],
              ...(value === warehouseView && { warehouseIds: [...warehouseIds] }),
            })
          );
        }
        selectedDataScopeList.value = next;
        target.value = undefined;
        departments.value = [];
        selectedWarehouses.value = [];
      },
    });
  }
</script>
<style scoped lang="less">
  @import '../role-tree/index.less';
</style>
