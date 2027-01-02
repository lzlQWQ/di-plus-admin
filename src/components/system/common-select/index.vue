<template>
  <span class="common-select-shell" :style="[{ width }, $attrs.style as StyleValue]">
    <a-select
      v-bind="$attrs"
      :key="contextRevision"
      :value="selectValue"
      :allow-clear="true"
      :mode="multiple ? 'multiple' : undefined"
      :disabled="disabled || !canLoad"
      :filter-option="remoteSearch ? false : filterByLabel"
      :loading="loading"
      :options="visibleOptions"
      :dropdown-style="dropdownStyle($attrs)"
      :dropdown-match-select-width="dropdownWidth($attrs)"
      :title="selectedReference || ($attrs.title as string | undefined)"
      :aria-description="selectedReference || ($attrs['aria-description'] as string | undefined)"
      :placeholder="placeholder"
      :show-search="true"
      :size="size"
      style="width: 100%; min-width: 0; flex: 1 1 auto"
      @change="events.change"
      @search="events.search"
      @dropdown-visible-change="events.dropdown"
      @focus="events.focus"
      @blur="events.blur"
    >
      <template v-if="canInspect && dropdownOpen" #option="entry">
        <span v-candidate="entry.value" class="reference-option" :title="candidateTitle(entry.value, entry.label) || entry.label">
          <span class="option-label">{{ entry.label }}</span>
          <span v-if="summary(entry.value)" class="option-fields">{{ summary(entry.value) }}</span>
        </span>
      </template>
    </a-select>
    <a-popover
      v-if="inspectable"
      :open="inspectorOpen"
      @update:open="events.inspect"
      placement="bottomRight"
      trigger="click"
      :destroy-tooltip-on-hide="true"
    >
      <template #content>
        <div
          :id="inspectorId"
          v-focus-details
          role="region"
          aria-label="已选档案资料"
          class="reference-details"
          aria-live="polite"
          tabindex="0"
          @keydown="detailsKeydown"
        >
          <div v-for="row in selectedRows" :key="row.value" class="reference-entry">
            <strong>{{ row.label }}</strong>
            <div v-if="summary(row.value)">{{ summary(row.value) }}</div>
          </div>
          <span v-if="readingFields">正在读取档案资料…</span>
          <span v-else-if="!selectedReference">暂无可显示的扩展资料</span>
        </div>
      </template>
      <button
        ref="inspectorButton"
        type="button"
        aria-label="查看已选档案资料"
        :aria-expanded="inspectorOpen"
        :aria-controls="inspectorOpen ? inspectorId : undefined"
        class="inspect-reference"
        :title="selectedReference || '查看已选档案资料'"
        @click.stop
        @mousedown.stop
        @dblclick.stop
        @keydown="inspectorKeydown"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
          <circle cx="8" cy="8" r="6.4" />
          <path d="M8 7v4M8 4.5v.4" stroke-linecap="round" />
        </svg>
      </button>
    </a-popover>
  </span>
</template>

<script setup lang="ts">
  import type { DefaultOptionType, SelectValue } from 'ant-design-vue/es/select';
  import { computed, getCurrentInstance, onMounted, onBeforeUnmount, ref, shallowReactive, shallowRef, watch, type CSSProperties, type ObjectDirective, type StyleValue } from 'vue';
  import { modules } from '/@/components/business/design/modules';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { skuAccess } from '/@/components/business/product/sku/access';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { inspectionAccess } from '/@/api/business/supply/quality-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { employeeSkillRights } from '/@/constants/business/personnel/employee-operation-const';
  import { canReferenceGrade } from '/@/constants/business/personnel/employee-grade-const';
  import { COMMON_SELECT_LOADER_MAP, excludeOptions, type CommonSelectType, type CommonSelectParams } from './loaders';
  import { accessoryReference, inspectionKind, inspectionMaterialId, inspectionMaterialReference, referenceId, selectReference, type ReferenceOption } from './references';
  import { errorReporter } from '/@/lib/error-reporter';
  import { toId, type Id, type IdInput } from '/@/types/id';
  import type { SelectOption } from '/@/types/select-option';

  defineOptions({ name: 'CommonSelect', inheritAttrs: false });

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

  interface CommonSelectOption extends Omit<SelectOption, 'value'>, ReferenceOption {
    disabled?: boolean;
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
  let disposed = false;
  const contextRevision = ref(0);
  onBeforeUnmount(() => {
    disposed = true;
    clearTimeout(searchTimer);
    stopDetailsFocus();
    requestGeneration += 1;
  });
  function handleSearch(value: string) {
    if (!props.remoteSearch) return;
    searchKeyword.value = value.slice(0, 100);
    clearTimeout(searchTimer);
    requestGeneration += 1;
    loading.value = true;
    searchTimer = setTimeout(() => void loadOptions(), 250);
  }
  const loadFailed = ref(false);
  const options = ref<CommonSelectOption[]>([]);
  const optionRevision = ref(0);
  const pagedSelectors: CommonSelectType[] = [
    'personnelGrade',
    'processIncoming',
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
    'mpsSampleEmployee',
    'mpsSampleWarehouse',
    'mpsProduction',
    'dispatchJob',
    'dispatchInspection',
    'taskProduction',
    'notice',
  ];
  const selectValue = ref<Id | Id[] | undefined>(normalizeValue(props.value));
  const selectedIds = computed(() => {
    const current = selectValue.value;
    return Array.isArray(current) ? current : current ? [current] : [];
  });
  const paged = computed(() => pagedSelectors.includes(props.type));
  const selectedLabels = shallowRef(new Map<Id, string>());
  const originalLabels = shallowRef(new Map<Id, string>());
  function displayLabel(value: Id, label?: string) {
    // 企划年度由材料年度字典的四位年份取值，显示文本可以与年份相同。
    const year = props.type === 'annualSource' && props.params.annualSource === 'productYear' && /^[1-9]\d{3}$/.test(value);
    return label && (label !== value || year || props.type === 'processOutsourceFactoryType') ? label : undefined;
  }
  function rememberLabels() {
    if (!paged.value) return;
    const previous = selectedLabels.value;
    const labels = new Map<Id, string>();
    const wanted = new Set(selectedIds.value);
    for (const row of options.value) {
      if (!wanted.delete(row.value)) continue;
      const label = displayLabel(row.value, row.label);
      if (label && !props.excludeValues.includes(row.value)) labels.set(row.value, label);
      if (!wanted.size) break;
    }
    for (const value of wanted) {
      const label = previous.get(value);
      if (label && !props.excludeValues.includes(value)) labels.set(value, label);
    }
    selectedLabels.value = labels;
  }
  function missingLabel(value: Id) {
    if (!canLoad.value) return '—';
    const saved = allowHistory.value ? displayLabel(value, props.historicalLabels?.[value]) : undefined;
    if (paged.value) return saved || selectedLabels.value.get(value) || '—';
    const label = props.historicalLabels ? saved : allowHistory.value ? originalLabels.value.get(value) : undefined;
    if (!label || loading.value || loadFailed.value) return label || '—';
    return label + (props.historicalLabels ? '（已停用）' : '（已失效）');
  }
  const visibleOptions = computed(() => {
    // Select 会把选项的额外属性透传给 DOM，授权单头键和检验业务数据仅在组件内部使用。
    const visible = excludeOptions(options.value, props.excludeValues).map((row) => {
      const label = displayLabel(row.value, row.label) || '—';
      if (inspectionKind(props.type)) {
        return row.disabled == null ? { value: row.value, label } : { value: row.value, label, disabled: row.disabled };
      }
      if (!row.referenceKeys && label === row.label) return row;
      const item = { ...row, label };
      delete item.referenceKeys;
      return item;
    });
    // 所有选择器均需显式给已选项补位，否则 Select 会把当前页外或无权记录的主键当作名称。
    if (!selectedIds.value.length) return visible;
    const known = new Set(visible.map((entry) => entry.value));
    for (const value of new Set(selectedIds.value)) {
      if (!known.has(value)) visible.push({ value, label: missingLabel(value), disabled: !props.multiple });
    }
    return visible;
  });
  const user = useUserStore();
  function authorizedSource(source: ReturnType<typeof selectReference>) {
    if (!source) return;
    const kind = inspectionKind(props.type);
    if (kind) {
      const access = inspectionAccess(kind);
      const mode = props.params.inspectionSource ?? 'RECEIPT';
      if (!access.can('transfer') || !access.viewForSource('sourceId', mode)) return;
      if (source === inspectionMaterialReference(props.type, props.params) && !access.viewForSource('materialId', mode)) return;
    }
    if (accessoryReference(props.type, props.params)) {
      // 销售候选混合两类档案，一类有权不能代另一类放行。
      const permission = source === 'materialItem' ? 'material:item:query' : 'material:accessory:query';
      if (!user.permissionsReady || !user.hasPermission('sales:order:query') || !user.canViewField('salesOrder', 'costs') ||
        !user.canViewField('salesOrder', 'costMaterialId') || !user.hasPermission(permission) ||
        !user.canViewField(source, 'code') || !user.canViewField(source, 'name')) return;
    }
    return source;
  }
  const referenceSource = computed(() => authorizedSource(selectReference(props.type, props.params)));
  const secondarySource = computed(() => authorizedSource(
    accessoryReference(props.type, props.params) ?? inspectionMaterialReference(props.type, props.params)
  ));
  // 业务选项不依赖动态资源开关。切到不同登录身份后，旧表单不能携带原值代新用户查询。
  const owner = { id: user.id, stamp: user.loginStamp };
  const reportPermissions: Partial<Record<CommonSelectType, string>> = {
    stockToolWarehouse: 'stock:tool:query',
    stockConsumeWarehouse: 'stock:consume:query',
    stockFinishedWarehouse: 'stock:finished:query',
    stockSummaryWarehouse: 'stock:summary:query',
    stockReportWarehouse: 'stock:report:query',
    stockWarningWarehouse: 'stock:warning:query',
    stockIncomingWarehouse: 'stock:incoming:query',
  };
  const canLoad = computed(() => {
    if (!user.permissionsReady || user.permissionRefreshing || owner.id !== user.id || owner.stamp !== user.loginStamp) return false;
    const can = (key: string) => user.hasPermission(key);
    const view = (resource: string, key: string) => user.canViewField(resource, key);
    const { type, params } = props;
    if (type === 'user') return can('system:user:query') && (view('systemUser', 'realName') || view('systemUser', 'departmentId'));
    if (type === 'userGroup') return can('system:userGroup:query') || can('coupon:user:grant');
    if (type === 'employeeOperation') return !!params.skillEmployeeId && employeeSkillRights(user).add;
    if (type === 'personnelGrade') return canReferenceGrade(user);
    if (type === 'processIncoming') {
      return can('process:incoming:query') && ['code', 'name', 'enabled'].every((key) => view('processIncoming', key));
    }
    if (type === 'processOutsourceFactoryType') return can('process:outsource:query');
    if (type === 'mpsSampleEmployee') {
      return can('mps:sample:query') && view('mpsSample', 'employeeId') && can('system:user:query') && view('systemUser', 'realName');
    }
    if (type === 'mpsSampleWarehouse') {
      return can('mps:sample:query') && view('mpsSample', 'warehouseId') && can('stock:otherout:query') && can('basic:warehouse:query');
    }
    if (inspectionKind(type)) return !!referenceSource.value;
    if (type === 'fabricQualityInspector' || type === 'accessoryQualityInspector') {
      const access = inspectionAccess(type === 'fabricQualityInspector' ? 'FabricQuality' : 'AccessoryQuality');
      return access.can('transfer') && access.viewForSource('inspectorId', 'RECEIPT');
    }
    if (type === 'palletWarehouse' || type === 'palletLocation') {
      if (!can('basic:pallet:query') || !can('basic:warehouse:query')) return false;
    }
    if (type === 'ruleDepartment') return can('basic:warehouseRule:query') && can('system:department:query');
    if ((type === 'ruleCategory' || type === 'ruleWarehouse') && !can('basic:warehouseRule:query')) return false;
    if (type === 'deliverySupplier' || type === 'freightSupplier') {
      const host = type === 'deliverySupplier' ? 'partnerSupplierAddress' : 'basicFreight';
      if (!can(modules[host].permission + ':query') || !view(host, 'supplierId') || !view('partnerSupplier', 'name')) return false;
    }
    const report = reportPermissions[type];
    if (report && !can(report)) return false;
    if (type === 'stockMaterialMonthWarehouse' && (!can('stock:materialMonth:query') || !can('supply:inbound:inventory'))) return false;
    if (type === 'stockMonthWarehouse' && (!can('stock:month:query') || !can('stock:finished:query') || !can('product:item:query'))) return false;
    if (type === 'mpsProduction' && !['mps:order:query', 'mps:order:add', 'mps:order:transfer', 'order:productionorder:transfer'].every(can)) return false;
    if (type === 'taskProduction' && !['order:task:query', 'order:task:add', 'order:task:assign'].every(can)) return false;
    if (type === 'schedule' && !can('supply:schedule:query')) return false;
    if (type === 'notice' && params.kind && !can('notice:' + params.kind + ':query')) return false;
    if (type === 'finance' && params.financeKind && !can('finance:' + params.financeKind + ':query')) return false;
    if (type === 'sampleRepair' && !can('sample:schedule:query')) return false;
    if (type === 'salesOrder') {
      if (!can('sales:order:query') || (params.salesField && !view('salesOrder', params.salesField))) return false;
      if (accessoryReference(type, params)) return !!(referenceSource.value || secondarySource.value);
      if (params.salesField === 'customerId' && !view('customer', 'name')) return false;
      if (params.salesField === 'skuId') {
        const sku = skuAccess('productBarcode', user);
        return view('salesOrder', 'lines') && (['itemId', 'itemColorId', 'itemSizeId'] as const).every(sku.view);
      }
    }
    const source = selectReference(type, params);
    return !source || can(modules[source].permission + ':query');
  });
  const allowHistory = ref(canLoad.value);

  function dropdownStyle(attrs: Record<string, unknown>): CSSProperties | undefined {
    const style = (attrs['dropdown-style'] ?? attrs.dropdownStyle) as CSSProperties | undefined;
    if (!dropdownOpen.value || !canInspect.value) return style;
    const limit = typeof style?.maxWidth === 'number' ? style.maxWidth + 'px' : style?.maxWidth;
    const minWidth = 'min(440px, calc(100vw - 24px)' + (limit ? ', ' + limit : '') + ')';
    return { minWidth, maxWidth: 'calc(100vw - 24px)', ...style };
  }
  function dropdownWidth(attrs: Record<string, unknown>): number | boolean | undefined {
    const override = attrs['dropdown-match-select-width'] ?? attrs.dropdownMatchSelectWidth;
    if (typeof override === 'number' || typeof override === 'boolean') return override;
    // Ant 默认等宽时不做水平避让。数字宽度兼顾视口右侧定位与虚拟滚动。
    return dropdownOpen.value && canInspect.value ? 440 : undefined;
  }
  const dropdownOpen = ref(false);
  const focused = ref(false);
  const inspectorOpen = ref(false);
  const inspectorId = 'select-reference-' + getCurrentInstance()!.uid;
  const inspectorButton = ref<HTMLButtonElement>();
  let pendingDetails: ResizeObserver | undefined;
  function stopDetailsFocus() {
    pendingDetails?.disconnect();
    pendingDetails = undefined;
  }
  const vFocusDetails: ObjectDirective<HTMLElement> = {
    mounted(el) {
      // Popover 先挂载隐藏内容，再显示浮层。等资料区首次有尺寸，避免隐藏时 focus 无效。
      stopDetailsFocus();
      if (!inspectorOpen.value) return;
      if (typeof ResizeObserver === 'undefined') {
        el.focus?.({ preventScroll: true });
        return;
      }
      const observer = new ResizeObserver(([entry]) => {
        if (pendingDetails !== observer || !entry?.contentRect.width || !entry.contentRect.height) return;
        stopDetailsFocus();
        const { activeElement, body } = el.ownerDocument;
        // 浮层准备期间用户可能已按 Tab 到其他控件，不能再把焦点拉回来。
        if (!inspectorOpen.value || !el.isConnected || (activeElement !== inspectorButton.value && activeElement !== body)) return;
        el.focus({ preventScroll: true });
      });
      pendingDetails = observer;
      observer.observe(el);
    },
    beforeUnmount: stopDetailsFocus,
  };
  function detailsKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' && event.key !== 'Tab') return;
    event.stopPropagation();
    if (event.key === 'Escape') event.preventDefault();
    // Tab 保留默认前进/后退行为，从触发按钮继续，不跳到挂载浮层的页面末尾。
    inspectorOpen.value = false;
    inspectorButton.value?.focus?.({ preventScroll: true });
  }
  function inspectorKeydown(event: KeyboardEvent) {
    // 保留原生按钮 Enter / 空格激活，阻止外层查询表单同时提交。
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
    if (event.key === 'Escape' && inspectorOpen.value) {
      event.stopPropagation();
      event.preventDefault();
      inspectorOpen.value = false;
    }
  }
  function optionId(row: CommonSelectOption) {
    return referenceId(props.type, props.params, row);
  }
  function secondaryId(row: CommonSelectOption) {
    return inspectionKind(props.type) ? inspectionMaterialId(props.type, props.params, row) : optionId(row);
  }
  // 只认当前业务接口返回的有效候选。历史补位、已排除和仅有文字的选项不能凭 ID 反查来源。
  const available = computed(() => {
    const rows = new Map<Id, CommonSelectOption>();
    if ((!referenceSource.value && !secondarySource.value) || loading.value || loadFailed.value) return rows;
    const excluded = new Set(props.excludeValues);
    const wanted = dropdownOpen.value ? undefined : new Set(selectedIds.value);
    for (const entry of options.value) {
      if (wanted && !wanted.has(entry.value)) continue;
      if (!excluded.has(entry.value) && !entry.disabled && typeof entry.value === 'string' && /^[1-9]\d*$/.test(entry.value) &&
        entry.label && entry.label !== '—' && entry.label !== entry.value &&
        ((referenceSource.value && optionId(entry)) || (secondarySource.value && secondaryId(entry)))) rows.set(entry.value, entry);
      if (wanted && rows.size === wanted.size) break;
    }
    return rows;
  });
  const selectedRows = computed(() => {
    const rows: CommonSelectOption[] = [];
    for (const id of new Set(selectedIds.value)) {
      const row = available.value.get(id);
      if (row) rows.push(row);
    }
    return rows;
  });

  // 只收集虚拟列表实际挂载的候选。滚动复用节点时换键，收起后只按需查看已选项。
  const candidates = shallowReactive(new Map<HTMLElement, Id>());
  function rememberCandidate(el: HTMLElement, { value }: { value: unknown }) {
    if (typeof value === 'string' && value) candidates.set(el, value);
    else candidates.delete(el);
  }
  const vCandidate: ObjectDirective<HTMLElement, unknown> = {
    mounted: rememberCandidate,
    updated: rememberCandidate,
    unmounted: (el) => { candidates.delete(el); },
  };
  const renderedCandidates = computed(() => dropdownOpen.value ? [...new Set(candidates.values())] : []);
  const settledCandidates = shallowRef<Id[]>([]);
  watch(renderedCandidates, (ids, previous, cleanup) => {
    const current = settledCandidates.value;
    // 首屏直接读。连续滚动跨过多行时，只读最后停留的候选，收起或卸载时取消等待。
    if (!ids.length || !previous.length || (ids.length === current.length && ids.every((id, i) => id === current[i]))) {
      settledCandidates.value = ids;
      return;
    }
    const timer = setTimeout(() => { settledCandidates.value = ids; }, 80);
    cleanup(() => clearTimeout(timer));
  });
  const referenceRows = computed(() => {
    if (!(dropdownOpen.value || inspectorOpen.value || focused.value)) return [];
    if (dropdownOpen.value && settledCandidates.value !== renderedCandidates.value) return [];
    const ids = new Set(selectedIds.value);
    if (dropdownOpen.value) for (const id of settledCandidates.value) ids.add(id);
    if (!ids.size) return [];
    const rows: CommonSelectOption[] = [];
    for (const id of ids) {
      const row = available.value.get(id);
      if (row) rows.push(row);
    }
    return rows;
  });
  function useOptionFields(source: typeof referenceSource, slot: string, id: typeof optionId) {
    const rows = computed(() => source.value ? referenceRows.value.filter(row => id(row)) : []);
    return useReferenceFields<CommonSelectOption>({
      source: () => source.value,
      slot,
      label: '档案',
      rows: () => rows.value,
      id,
      enabled: () => rows.value.length > 0,
      // 下拉只剩一个候选时，选中前后的来源主键相同。选中或重新获取候选后仍需核对当前资料。
      refreshKey: () => optionRevision.value + ':' + selectedIds.value.join(','),
      view: 'list',
    });
  }
  const primary = useOptionFields(referenceSource, 'select', optionId);
  const secondary = useOptionFields(secondarySource, 'selectMaterial', secondaryId);
  const canInspect = computed(() => primary.available.value || secondary.available.value);
  const inspectable = computed(() => selectedRows.value.some(row =>
    (primary.available.value && optionId(row)) || (secondary.available.value && secondaryId(row))));
  watch(inspectable, (value) => { if (!value) inspectorOpen.value = false; });
  const readingFields = computed(() => (!!referenceSource.value && primary.loading.value) || (!!secondarySource.value && secondary.loading.value));
  const referenceLabels = computed(() => {
    const labels = new Map<Id, string>();
    if (!referenceRows.value.length) return labels;
    for (const [source, fields, id] of [[referenceSource, primary, optionId], [secondarySource, secondary, secondaryId]] as const) {
      if (!source.value || fields.loading.value || fields.failed.value || !fields.columns.value.length) continue;
      for (const row of referenceRows.value) {
        if (!id(row)) continue;
        const parts: string[] = [];
        for (const column of fields.columns.value) {
          const text = column.companyDisplay(row);
          if (text && text !== '—') parts.push(column.title.replace(/^档案·/, '') + ' ' + text);
        }
        if (!parts.length) continue;
        const prefix = fields === secondary && inspectionKind(props.type) ? '物料·' : '';
        const note = prefix + parts.join('　');
        labels.set(row.value, [labels.get(row.value), note].filter(Boolean).join('　'));
      }
    }
    return labels;
  });
  function summary(value: unknown) {
    return typeof value === 'string' ? referenceLabels.value.get(value) : undefined;
  }
  function candidateTitle(value: unknown, label: unknown) {
    const note = summary(value);
    return note && typeof label === 'string' ? label + '　' + note : undefined;
  }
  const selectedReference = computed(() => {
    if (!referenceLabels.value.size) return;
    return selectedRows.value.map(row => candidateTitle(row.value, row.label))
      .filter(Boolean).join('\n') || undefined;
  });
  watch([selectValue, () => props.excludeValues], rememberLabels, { flush: 'sync', deep: true });

  // 查询条件均为标量。比对快照，避免父表单每次重绘时的新对象触发重复请求。
  const queryContext = computed(() => JSON.stringify([props.type, props.remoteSearch, props.params]));
  function revokeOptions() {
    ++requestGeneration;
    ++contextRevision.value;
    clearTimeout(searchTimer);
    stopDetailsFocus();
    inspectorOpen.value = dropdownOpen.value = focused.value = false;
    candidates.clear();
    settledCandidates.value = [];
    searchKeyword.value = '';
    options.value = [];
    selectedLabels.value = new Map();
    loading.value = loadFailed.value = false;
  }
  // 范围缩小可能只换版本，权限点和当前选中键都没变。先同步移除旧名称和浮层，再合并重查。
  // 已存业务主键仍由宿主管理，不从下拉的空响应推断用户要求清空。
  const costSources = () => accessoryReference(props.type, props.params)
    ? [referenceSource.value, secondarySource.value].join(',')
    : undefined;
  watch([() => captureSession().generation, () => user.loginStamp, () => user.id, () => user.departmentId, () => user.permissionVersion, costSources,
    () => user.fieldPermissionMap, () => user.permissionsReady, () => user.permissionRefreshing, canLoad], () => {
    allowHistory.value = false;
    originalLabels.value = new Map();
    revokeOptions();
  }, { flush: 'sync' });
  watch([queryContext, () => props.multiple], () => {
    revokeOptions();
    selectValue.value = normalizeValue(props.value);
  }, { flush: 'sync' });
  watch([queryContext, () => props.historicalLabel, () => props.multiple], () => {
    // 旧接口用顿号拼接多选历史名称。按原始键绑定一次，删除或重排后不能再按当前位置猜测。
    const labels = new Map<Id, string>();
    const source = props.historicalLabel;
    if (allowHistory.value && source && props.type !== 'user') {
      const original = normalizeValue(props.value);
      const ids = Array.isArray(original) ? original : original ? [original] : [];
      const names = props.multiple ? source.split('、') : [source];
      if (ids.length === names.length) {
        ids.forEach((id, index) => {
          const name = displayLabel(id, names[index]);
          if (name) labels.set(id, name);
        });
      }
    }
    originalLabels.value = labels;
  }, { immediate: true });
  watch(
    [contextRevision, () => props.value, () => props.multiple],
    ([context, value, multiple], [previous, old, wasMultiple]) => {
      const selectedBefore = selectValue.value;
      if (value !== old || multiple !== wasMultiple) selectValue.value = normalizeValue(props.value);
      if (context !== previous) {
        if (props.type !== 'sampleRepair') void loadOptions();
      } else if (
        props.remoteSearch &&
        props.type !== 'sampleRepair' &&
        ((!multiple && loading.value && selectedBefore !== selectValue.value) ||
          (typeof selectValue.value === 'string' && !options.value.some((item) => item.value === selectValue.value)))
      ) {
        clearTimeout(searchTimer);
        void loadOptions();
      }
    }
  );

  onMounted(() => {
    // 评审转排期可能一次带入数百条意见，首次展开时再按来源请求。
    if (props.type !== 'sampleRepair') void loadOptions();
  });

  async function loadOptions(): Promise<void> {
    if (disposed || !canLoad.value) return;
    const session = captureSession();
    if (!isCurrentSession(session)) return;
    const generation = ++requestGeneration;
    const current = () => generation === requestGeneration && !disposed && canLoad.value && isCurrentSession(session);
    loading.value = true;
    try {
      const loader = COMMON_SELECT_LOADER_MAP[props.type];
      const params = props.remoteSearch
        ? { ...props.params, keyword: searchKeyword.value, selectedId: typeof selectValue.value === 'string' ? selectValue.value : undefined }
        : props.params;
      const recheck = params.selectedId && ['schedule', 'taskProduction', 'mpsProduction', 'mpsSampleEmployee', 'mpsSampleWarehouse', 'salesOrder'].includes(props.type);
      const data = recheck ? await loader(params, current) : await loader(params);
      if (!current()) return;
      // 候选接口使用字符串主键；保留响应值，不重复格式化。
      options.value = (data ?? []) as CommonSelectOption[];
      optionRevision.value++;
      rememberLabels();
      loadFailed.value = false;
    } catch (error) {
      if (current()) {
        loadFailed.value = true;
        options.value = [];
        selectedLabels.value = new Map();
        errorReporter.captureError(error);
      }
    } finally {
      if (generation === requestGeneration) loading.value = false;
    }
  }

  function handleDropdownVisibleChange(open: boolean): void {
    dropdownOpen.value = open;
    if (open) inspectorOpen.value = false;
    if (open && !loading.value && (loadFailed.value || (props.type === 'sampleRepair' && !options.value.length))) {
      void loadOptions();
    }
  }

  // 旧下拉的点击和搜索也可能晚到。即使重新授权后返回同一个主键，仍只接受本次候选的事件。
  const events = computed(() => {
    const revision = contextRevision.value;
    const page = optionRevision.value;
    const session = captureSession();
    const active = () => !disposed && revision === contextRevision.value && page === optionRevision.value && canLoad.value && isCurrentSession(session);
    return {
      change: (value: SelectValue) => {
        if (active() && !props.disabled && !loading.value) handleChange(value);
      },
      search: (keyword: string) => { if (active() && !props.disabled) handleSearch(keyword); },
      dropdown: (open: boolean) => { if (active()) handleDropdownVisibleChange(open); },
      focus: () => { if (active()) focused.value = true; },
      blur: () => { if (active()) focused.value = false; },
      inspect: (open: boolean) => { if (active() && inspectable.value) inspectorOpen.value = open; },
    };
  });
  function handleChange(value: SelectValue): void {
    const selectedId = normalizeValue(value as IdInput | IdInput[] | undefined);
    // 多选可以移除或重排已保存的停用值。新增项和单选值只能来自当前可选列表。
    const ids = Array.isArray(selectedId) ? selectedId : selectedId == null ? [] : [selectedId];
    const retained = new Set(props.multiple ? selectedIds.value : []);
    if (new Set(ids).size !== ids.length || ids.some((id) => !retained.has(id) && (props.excludeValues.includes(id) ||
      !options.value.some((row) => row.value === id && !row.disabled && row.label !== '—' && displayLabel(id, row.label)?.trim())))) return;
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

<style scoped>
  .common-select-shell {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    min-width: 0;
    vertical-align: middle;
  }
  .inspect-reference {
    display: inline-grid;
    flex: 0 0 28px;
    height: 28px;
    place-items: center;
    padding: 0;
    color: var(--ant-primary-color, #5942bc);
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 4px;
  }
  .inspect-reference:focus-visible,
  .inspect-reference:hover {
    outline: 1px solid currentColor;
    outline-offset: -2px;
  }
  .reference-details {
    max-width: min(440px, 75vw);
    max-height: min(300px, 55vh);
    overflow: auto;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .reference-details:focus-visible {
    outline: 1px solid currentColor;
    outline-offset: 3px;
  }
  .reference-entry + .reference-entry {
    margin-top: 8px;
  }
  .reference-option {
    display: flex;
    align-items: baseline;
    gap: 12px;
    min-width: 0;
  }
  .option-label,
  .option-fields {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .option-label {
    flex: 0 1 auto;
    min-width: 34%;
  }
  .option-fields {
    flex: 1 1 52%;
    font-size: 0.93em;
    opacity: 0.82;
  }
  @media (pointer: coarse), (max-width: 600px) {
    .inspect-reference {
      flex-basis: 44px;
      height: 44px;
    }
    .reference-option {
      /* 两行固定高度，异步补充资料时虚拟列表的行高保持不变。 */
      display: grid;
      grid-template-rows: repeat(2, 1.5em);
      grid-template-columns: minmax(0, 1fr);
      align-items: center;
      gap: 0;
    }
    .option-label:only-child {
      grid-row: 1 / -1;
    }
  }
</style>
