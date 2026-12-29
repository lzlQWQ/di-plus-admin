<template>
  <a-select
    v-model:value="selectValue"
    :allow-clear="true"
    :mode="multiple ? 'multiple' : undefined"
    :disabled="disabled"
    :filter-option="remoteSearch ? false : filterByLabel"
    :loading="loading"
    :options="visibleOptions"
    :placeholder="placeholder"
    :show-search="true"
    :size="size"
    :style="{ width }"
    @change="handleChange"
    @search="handleSearch"
    @dropdown-visible-change="handleDropdownVisibleChange"
  />
</template>

<script setup lang="ts">
  import type { DefaultOptionType, SelectValue } from 'ant-design-vue/es/select';
  import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
  import { COMMON_SELECT_LOADER_MAP, excludeOptions, type CommonSelectType, type CommonSelectParams } from './loaders';
  import { errorReporter } from '/@/lib/error-reporter';
  import { toId, type Id, type IdInput } from '/@/types/id';
  import type { SelectOption } from '/@/types/select-option';

  defineOptions({ name: 'CommonSelect' });

  interface CommonSelectProps {
    type: CommonSelectType;
    params?: CommonSelectParams;
    value?: IdInput | IdInput[] | null;
    multiple?: boolean;
    placeholder?: string;
    width?: string;
    size?: 'large' | 'middle' | 'small';
    disabled?: boolean;
    remoteSearch?: boolean;
    excludeValues?: Id[];
    /** 历史币种不在当前有效期内时，仅回显接口授权的原始标签。 */
    historicalLabel?: string | null;
    /** 按原关联键回显已授权的名称，多选移除或换序不串位。 */
    historicalLabels?: Readonly<Record<Id, string>>;
  }

  interface CommonSelectOption extends Omit<SelectOption, 'value'> {
    value: Id;
  }

  const props = withDefaults(defineProps<CommonSelectProps>(), {
    placeholder: '请选择',
    width: '100%',
    size: 'middle',
    disabled: false,
    multiple: false,
    remoteSearch: false,
    excludeValues: () => [],
    params: () => ({}),
  });

  const emit = defineEmits<{
    'update:value': [value: Id | Id[] | undefined];
    change: [value: Id | Id[] | undefined];
    'option-change': [value: Id | undefined, label?: string];
  }>();

  const loading = ref(false);
  const searchKeyword = ref('');
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let requestGeneration = 0;
  onBeforeUnmount(() => {
    clearTimeout(searchTimer);
    requestGeneration += 1;
  });
  function handleSearch(value: string) {
    if (!props.remoteSearch) return;
    searchKeyword.value = value.slice(0, 100);
    clearTimeout(searchTimer);
    requestGeneration += 1;
    searchTimer = setTimeout(() => void loadOptions(), 250);
  }
  const loadFailed = ref(false);
  const options = ref<CommonSelectOption[]>([]);
  const pagedSelectors: CommonSelectType[] = [
    'personnelEmployee',
    'personnelTeam',
    'schedule',
    'sampleRepair',
    'fabricQualitySource',
    'fabricQualityInspector',
    'accessoryQualitySource',
    'accessoryQualityInspector',
    'stockMonthWarehouse',
    'stockMaterialMonthWarehouse',
    'mpsProduction',
    'dispatchJob',
    'dispatchInspection',
    'taskProduction',
    'notice',
  ];
  const visibleOptions = computed(() => {
    const visible = excludeOptions(options.value, props.excludeValues);
    // 远程搜索结果只有当前一页，已选行不在本页时保留授权标签，不能将主键显示为名称。
    if (pagedSelectors.includes(props.type)) {
      const entries = visible.map((entry) => ({ ...entry, label: entry.label && entry.label !== entry.value ? entry.label : '—' }));
      const value = selectValue.value;
      if (typeof value !== 'string' || entries.some((entry) => entry.value === value)) return entries;
      const label = props.historicalLabels?.[value] || selectedLabel.value || '—';
      return [...entries, { value, label: label === value ? '—' : label, disabled: true }];
    }
    if (props.historicalLabels) {
      const known = new Set(visible.filter((entry) => entry.label).map((entry) => entry.value));
      const selected = Array.isArray(selectValue.value) ? selectValue.value : selectValue.value ? [selectValue.value] : [];
      return [
        ...visible.filter((entry) => entry.label),
        ...selected
          .filter((id) => !known.has(id))
          .map((value) => {
            const label = props.historicalLabels?.[value];
            return { value, label: label ? label + (loading.value || loadFailed.value ? '' : '（已停用）') : '—', disabled: !props.multiple };
          }),
      ];
    }
    if (!['ruleWarehouse', 'ruleDepartment', 'ruleCategory', 'basicTrade', 'freightSupplier', 'basicTransport', 'basicBankAccount', 'basicDeliveryCompany', 'basicDeliveryAddress', 'customer', 'productBrand', 'productStandard', 'user', 'basicDeliveryCategory', 'deliverySupplier', 'basicCompany', 'basicCountry', 'basicCurrency', 'supplySubject'].includes(props.type)) return visible;
    // 候选加载中或当前员工不在可见范围时，阻止 Select 默认将主键作为标签展示。
    const selected = Array.isArray(selectValue.value) ? selectValue.value : selectValue.value ? [selectValue.value] : [];
    const known = new Set(visible.map((entry) => entry.value));
    return [
      ...visible.map((entry) => ({ ...entry, label: entry.label && entry.label !== entry.value ? entry.label : '—' })),
      ...selected
        .filter((id) => !known.has(id))
        .map((value) => ({
          value,
          label:
            props.type !== 'user' && props.historicalLabel
              ? (props.multiple ? props.historicalLabel.split('、')[selected.indexOf(value)] || '—' : props.historicalLabel) + '（已失效）'
              : '—',
          disabled: true,
        })),
    ];
  });
  const selectValue = ref<Id | Id[] | undefined>(normalizeValue(props.value));
  const selectedLabel = ref<string>();
  watch(selectValue, (value) => {
    selectedLabel.value = options.value.find((item) => item.value === value)?.label;
  }, { flush: 'sync' });

  // 查询条件均为标量。比对快照，避免父表单每次重绘时的新对象触发重复请求。
  const queryContext = computed(() => JSON.stringify([props.type, props.remoteSearch, props.params]));
  watch(
    [queryContext, () => props.value, () => props.multiple],
    ([context], [previous]) => {
      selectValue.value = normalizeValue(props.value);
      if (context !== previous) {
        // 切换单据或上游关联后，旧上下文的候选和缓存名称均不能继续使用。
        clearTimeout(searchTimer);
        searchKeyword.value = '';
        options.value = [];
        selectedLabel.value = undefined;
        void loadOptions();
      } else if (
        props.remoteSearch &&
        props.type !== 'sampleRepair' &&
        typeof selectValue.value === 'string' &&
        !options.value.some((item) => item.value === selectValue.value)
      ) {
        void loadOptions();
      }
    }
  );

  onMounted(() => {
    // 评审转排期可能一次带入数百条意见，首次展开时再按来源请求。
    if (props.type !== 'sampleRepair') void loadOptions();
  });

  async function loadOptions(): Promise<void> {
    const generation = ++requestGeneration;
    loading.value = true;
    try {
      const loader = COMMON_SELECT_LOADER_MAP[props.type];
      const data = await loader(
        props.remoteSearch
          ? { ...props.params, keyword: searchKeyword.value, selectedId: typeof selectValue.value === 'string' ? selectValue.value : undefined }
          : props.params
      );
      if (generation !== requestGeneration) return;
      // 候选接口使用字符串主键；保留响应值，不重复格式化。
      options.value = (data ?? []) as CommonSelectOption[];
      const current = options.value.find((option) => option.value === selectValue.value);
      if (current) selectedLabel.value = current.label;
      loadFailed.value = false;
    } catch (error) {
      if (generation === requestGeneration) {
        loadFailed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (generation === requestGeneration) loading.value = false;
    }
  }

  function handleDropdownVisibleChange(open: boolean): void {
    if (open && (loadFailed.value || (props.type === 'sampleRepair' && !loading.value && !options.value.length))) {
      void loadOptions();
    }
  }

  function handleChange(value: SelectValue): void {
    const selectedId = normalizeValue(value as IdInput | IdInput[] | undefined);
    selectValue.value = selectedId;
    emit('update:value', selectedId);
    emit('change', selectedId);
    if (!props.multiple && !Array.isArray(selectedId)) {
      emit('option-change', selectedId, options.value.find((item) => item.value === selectedId)?.label);
    }
  }

  function filterByLabel(input: string, option?: DefaultOptionType): boolean {
    return typeof option?.label === 'string' && option.label.toLocaleLowerCase().includes(input.toLocaleLowerCase());
  }

  function normalizeValue(value: IdInput | IdInput[] | null | undefined): Id | Id[] | undefined {
    if (props.multiple) return Array.isArray(value) ? value.map(toId) : [];
    return value === null || value === undefined || Array.isArray(value) ? undefined : toId(value);
  }
</script>
