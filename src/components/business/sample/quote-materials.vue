<template>
  <a-button v-if="allowed" data-design-button="带入款号用料" data-design-trigger="saved" :disabled="disabled || visible" @click="show"
    >带入款号用料</a-button
  >
  <a-modal v-if="visible" :open="visible" title="带入款号用料" :width="1056" @cancel="close">
    <a-spin :spinning="loading" :tip="source ? '正在复核款号用料' : '正在读取款号用料'">
      <div class="preview">
        <a-alert v-if="problem" type="warning" show-icon :message="problem" />
        <template v-else-if="source">
          <ReferenceValues source="productItem" label="款号" :id="source.id" :enabled="canSeeSource()" />
          <div class="variants">
            <a-select
              v-if="colors.length"
              v-model:value="color"
              aria-label="款色"
              :disabled="!!colorName || loading"
              placeholder="款色 · 仅通用"
              allow-clear
              :options="colors"
              :dropdown-match-select-width="false"
              @change="pickColor"
            >
              <template #option="{ label, colorId }">
                {{ label }}
                <small v-if="colorNote(colorId)" class="source-note">{{ colorNote(colorId) }}</small>
              </template>
            </a-select>
            <a-select
              v-if="sizes.length"
              v-model:value="size"
              aria-label="款码"
              :disabled="!!sizeName || loading"
              placeholder="款码 · 仅通用"
              allow-clear
              :options="sizes"
              :dropdown-match-select-width="false"
              @change="pickSize"
            >
              <template #option="{ label, sizeId }">
                {{ label }}
                <small v-if="sizeNote(sizeId)" class="source-note">{{ sizeNote(sizeId) }}</small>
              </template>
            </a-select>
            <a-checkbox v-if="canPrice" v-model:checked="prices" :disabled="loading">带入同单位采购价</a-checkbox>
            <a-checkbox v-if="loss && spec && lines.some((row: Line) => row.materialId)" v-model:checked="refresh" :disabled="loading"
              >更新已有行用量</a-checkbox
            >
          </div>
          <div v-if="colorNote(selectedColor) || sizeNote(selectedSize)" class="variants">
            <small v-if="colorNote(selectedColor)" class="source-note">{{ colorNote(selectedColor) }}</small>
            <small v-if="sizeNote(selectedSize)" class="source-note">{{ sizeNote(selectedSize) }}</small>
          </div>
          <div v-if="refresh" class="hint">只更新物料和规格唯一匹配的净用量和损耗率。勾选带价时仅补同单位的空白单价。</div>
          <div v-else class="hint">按款色和款码追加单件{{ loss ? '净用量和损耗率' : '含损耗用量' }}，包含通用行。单价缺失或单位不一致请手填。</div>
          <RecordTable
            @column-visibility="rowAnchors.changed"
            ref="table"
            :table-id="TABLE_ID_CONST.BUSINESS.SAMPLE_QUOTE_MATERIALS_PICKER"
            :columns="[...columns, ...materialFields]"
            :data-source="choices"
            :row-selection="selection"
            :custom-row="choiceRow"
            row-key="key"
            size="small"
            bordered
            :pagination="false"
            :scroll="{ x: 'max-content', y: 'clamp(156px, calc(100dvh - 378px), 510px)' }"
            @local-rows="syncVisible"
          >
            <template #action>
              <strong>可用用料 {{ choices.length }} 行</strong>
              <span role="status">已选 {{ selected.length }} 行</span>
              <a-button v-if="selected.length" :disabled="loading" @click="checked = []">取消选择</a-button>
              <a-button v-if="table?.hasQuery" :disabled="loading" @click="table.reset()">清除筛选和排序</a-button>
            </template>
            <template #bodyCell="{ column, record, text }">
              <template v-if="column.dataIndex === 'materialName'">
                <strong>{{ record.materialName }}</strong>
                <div v-if="existing.has(record.materialId)" class="hint">报价中已有此物料</div>
              </template>
              <template v-else-if="column.dataIndex === 'spec' && record.oversizedSpec">规格过长，需手填</template>
              <template v-else-if="column.dataIndex === 'price' && text == null">单价待填</template>
              <template v-else-if="column.align === 'right'">{{ displayDecimal(text) }}</template>
              <template v-else>{{ text || '—' }}</template>
            </template>
            <template #emptyText>
              <a-empty :description="choices.length ? '没有匹配的用料，可清除筛选后重选' : '没有符合当前款色、款码的可用用料'" />
            </template>
          </RecordTable>
        </template>
      </div>
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button @click="close">取消</a-button>
        <a-button v-if="problem" type="primary" :disabled="loading || disabled" @click="show">重新读取</a-button>
        <a-button v-else type="primary" :disabled="!selected.length || loading || disabled" @click="apply">
          {{ refresh ? '更新所选用量' : '追加所选' }}（{{ selected.length }}）
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { canQueryItem, canReadItem } from '/@/api/business/product/item/item-stage';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useSourceColumns, useOptionNotes, referenceId } from '/@/components/business/workforce/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { sampleApi } from '/@/api/business/sample/sample-api';
  import { refreshUsage } from '/@/api/business/sample/sample-drafts';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { gross, type Item, type StyleMaterial } from '/@/api/business/product/item/item-model';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import type { Line } from '/@/api/business/sample/sample-api';
  import { uniqueChoices } from './quote-variants';
  import { materialLinks } from './references';
  const props = defineProps<{
    loss: boolean;
    id: string;
    styleVersion?: number;
    spec: boolean;
    note: boolean;
    disabled: boolean;
    lines: Line[];
    colorName?: string;
    sizeName?: string;
  }>();
  const emit = defineEmits<{ append: [items: Line[]]; refresh: [items: Line[]] }>();
  const refresh = ref(false);
  const problem = ref('');
  const user = useUserStore();
  const allowed = computed(
    () =>
      user.permissionsReady &&
      canQueryItem(user) &&
      ['materials', 'colors', 'sizes'].every((k) => user.canViewField('productItem', k))
  );
  const visible = ref(false),
    loading = ref(false),
    source = ref<Item>(),
    prices = ref(false);
  const color = ref<string>(),
    size = ref<string>();
  const selectedColor = ref<string>();
  const selectedSize = ref<string>();
  const options = (rows: { code: string; name: string; disabledFlag?: boolean; colorId?: string; sizeId?: string }[] = []) =>
    rows.filter((x) => x.code && !x.disabledFlag).map((x) => ({
      value: x.code, label: [x.code, x.name].filter(Boolean).join(' · '), colorId: x.colorId, sizeId: x.sizeId,
    }));
  const colors = computed(() => options(source.value?.colors)),
    sizes = computed(() => options(source.value?.sizes));
  const canUse = (accessory?: boolean) =>
    user.hasPermission(accessory ? 'material:accessory:query' : 'material:item:query') &&
    ['name', 'code'].every((field) => user.canViewField(accessory ? 'materialAccessory' : 'materialItem', field));
  const sourceField = (accessory: boolean | undefined, field: string) => user.canViewField(accessory ? 'materialAccessory' : 'materialItem', field);
  const priceVisible = (accessory?: boolean) =>
    canUse(accessory) && ['purchasePrice', 'purchaseUnitId', 'processUnitId'].every((field) => sourceField(accessory, field));
  const canPrice = computed(() => priceVisible(true) || priceVisible(false));
  const existing = computed(() => new Set(props.lines.map((row) => row.materialId)));
  const keys = new WeakMap<StyleMaterial, number>();
  let sequence = 0;
  function rowKey(row: StyleMaterial) {
    if (row.id) return row.id;
    if (!keys.has(row)) keys.set(row, ++sequence);
    return keys.get(row)!;
  }
  const choices = computed(() =>
    (source.value?.materials ?? []).flatMap((row, index) => {
      const snap = row.snapshot;
      if (
        !row.materialId ||
        !snap?.name ||
        !snap.code ||
        !canUse(snap.accessory) ||
        !row.quantity ||
        (row.styleColor && row.styleColor !== color.value) ||
        (row.styleSize && row.styleSize !== size.value)
      )
        return [];
      const quantity = props.loss ? row.quantity : gross(row);
      if (compareNumber(quantity, '0') !== 1) return [];
      const unit = sourceField(snap.accessory, 'processUnitId') ? snap.processUnit : undefined;
      const spec = props.spec && sourceField(snap.accessory, 'specifications') ? row.specName : undefined;
      const colorNumber = sourceField(snap.accessory, 'colors') ? row.colorNumber : undefined;
      const price =
        priceVisible(snap.accessory) && unit && unit === snap.purchaseUnit && snap.purchasePrice != null
          ? displayDecimal(snap.purchasePrice)
          : undefined;
      return [
        {
          key: rowKey(row),
          seq: index + 1,
          materialId: row.materialId,
          accessory: snap.accessory,
          materialName: snap.code + ' · ' + snap.name,
          quantity,
          lossRate: props.loss ? row.lossRate ?? '0' : undefined,
          unit,
          price,
          spec: spec && spec.length <= 120 ? spec : undefined,
          oversizedSpec: !!spec && spec.length > 120,
          lineRemark: props.note
            ? [row.usageName, colorNumber, row.styleColor, row.styleSize, unit].filter(Boolean).join(' · ') || undefined
            : undefined,
        },
      ];
    })
  );
  const table = shallowRef<{ hasQuery: boolean; reset(): void }>();
  // 同一物料可按不同部位重复出现，按来源行定位，不能用物料编号去重。
  const checked = ref<(string | number)[]>([]);
  const matched = shallowRef<Set<string | number>>(new Set());
  const selected = computed(() => {
    const requested = new Set(checked.value);
    return choices.value.filter((row) => requested.has(row.key) && matched.value.has(row.key));
  });
  type Choice = (typeof choices.value)[number];
  const columns = computed(() => [
    { title: '行', dataIndex: 'seq', width: 46, headerQuery: false },
    { title: '面辅料', dataIndex: 'materialName', width: 250, configurable: false },
    ...(props.spec ? [{ title: '规格', dataIndex: 'spec', width: 116 }] : []),
    {
      title: props.loss ? '净用量' : '含损耗用量',
      dataIndex: 'quantity',
      width: props.loss ? 115 : 134,
      align: 'right',
      configurable: false,
      ...detailHeader(true, (row: Choice) => row.quantity),
    },
    { title: '单位', dataIndex: 'unit', width: 90 },
    ...(props.loss
      ? [{ title: '损耗率（%）', dataIndex: 'lossRate', width: 132, align: 'right', ...detailHeader(true, (row: Choice) => row.lossRate) }]
      : []),
    ...(prices.value && canPrice.value
      ? [{ title: '同单位采购价', dataIndex: 'price', width: 152, align: 'right', ...detailHeader(true, (row: Choice) => row.price) }]
      : []),
    ...(props.note ? [{ title: '明细备注', dataIndex: 'lineRemark', width: 174 }] : []),
  ]);
  function syncVisible(rows: Choice[]) {
    matched.value = new Set(rows.map((row) => row.key));
    checked.value = checked.value.filter((key) => matched.value.has(key));
  }
  function pick(keys: (string | number)[]) {
    if (!loading.value && !props.disabled && visible.value) checked.value = keys.filter((key) => matched.value.has(key));
  }
  const selection = computed(() => ({
    selectedRowKeys: checked.value,
    getCheckboxProps: (row: Choice) => ({ disabled: loading.value || props.disabled, 'aria-label': '选择第 ' + row.seq + ' 行' }),
    onChange: pick,
  }));
  function choiceRow(row: Choice) {
    function toggle() {
      pick(checked.value.includes(row.key) ? checked.value.filter((key) => key !== row.key) : [...checked.value, row.key]);
    }
    return {
      tabindex: 0,
      'aria-selected': checked.value.includes(row.key),
      onClick(event: MouseEvent) {
        if (event.detail < 2 && !(event.target as Element)?.closest?.('input, label, button, .ant-table-selection-column')) toggle();
      },
      onKeydown(event: KeyboardEvent) {
        if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        toggle();
      },
    };
  }
  let token = 0,
    session = captureSession();
  function close() {
    ++token;
    visible.value = false;
    loading.value = false;
    source.value = undefined;
    checked.value = [];
    matched.value = new Set();
    problem.value = '';
    size.value = color.value = undefined;
    selectedColor.value = selectedSize.value = undefined;
    prices.value = refresh.value = false;
  }
  watch(choices, () => {
    checked.value = [];
    table.value?.reset();
  });
  watch(
    () => [props.id, props.styleVersion, props.colorName, props.sizeName, props.loss, props.spec, props.note, allowed.value, user.permissionVersion],
    close
  );
  onBeforeUnmount(close);
  async function show() {
    close();
    if (!allowed.value || props.disabled) return;
    const t = ++token;
    session = captureSession();
    visible.value = loading.value = true;
    try {
      const [{ data }, active] = await Promise.all([itemApi.detail(props.id), sampleApi('quote').options('materialId', undefined, props.id)]);
      const usable = new Set(active.data.map((option) => option.id));
      if (t !== token || !isCurrentSession(session)) return;
      if (data.id !== props.id || !canReadItem(user, data) || data.disabledFlag) {
        problem.value = '款号已停用或不可访问，请核对来源后重新读取。';
        return;
      }
      if (props.styleVersion != null && (data.version !== props.styleVersion || data.ownerSetId)) {
        problem.value = '款号已变化，请关闭批量报价，重新查询款号档案。';
        return;
      }
      source.value = { ...data, materials: data.materials?.filter((row) => usable.has(row.materialId)) };
      const row = source.value.materials?.find(
        (r) =>
          r.quantity &&
          r.snapshot?.name &&
          r.snapshot.code &&
          canUse(r.snapshot.accessory) &&
          (r.styleColor || r.styleSize) &&
          (!r.styleColor || colors.value.some((c) => c.value === r.styleColor)) &&
          (!r.styleSize || sizes.value.some((s) => s.value === r.styleSize))
      );
      const matchColor = uniqueChoices(data.colors).find((c) => c.name === props.colorName);
      const matchSize = uniqueChoices(data.sizes).find((s) => s.name === props.sizeName);
      if ((props.colorName && !matchColor) || (props.sizeName && !matchSize)) {
        close();
        return message.warning('无法唯一匹配该款色或款码，请核对款号档案');
      }
      // 只分色或只分码时，另一维初始仅取通用行，用户仍可主动指定筛选。
      color.value = matchColor?.code || (props.sizeName ? undefined : row?.styleColor || colors.value[0]?.value);
      size.value = matchSize?.code || (props.colorName ? undefined : row?.styleSize || sizes.value[0]?.value);
    } catch {
      if (t === token && isCurrentSession(session)) problem.value = '无法读取款号用料，请检查网络和档案权限后重试。';
    } finally {
      if (t === token) loading.value = false;
    }
  }
  async function apply() {
    if (!visible.value || !allowed.value || !isCurrentSession(session) || props.disabled || loading.value || !selected.value.length) return;
    if (refresh.value) {
      if (!props.loss || !props.spec || !source.value || selected.value.some((row) => row.oversizedSpec)) return message.warning('请先核对报价规格');
      const t = token;
      loading.value = true;
      try {
        const { data } = await itemApi.detail(props.id);
        if (t !== token || !isCurrentSession(session) || !allowed.value || !props.spec || props.disabled || !refresh.value) return;
        if (data.id !== props.id || !canReadItem(user, data) || data.disabledFlag || data.version == null || data.version !== source.value.version) {
          close();
          return message.warning('款号用料已变化，请重新选择');
        }
        const rows = selected.value;
        const next = rows.every((row) => !row.oversizedSpec)
          ? refreshUsage(props.lines, choices.value, rows, prices.value && canPrice.value)
          : undefined;
        if (!next) return message.warning('所选物料和规格须在用料与报价中各出现一次，请核对后再更新');
        emit('refresh', next);
        close();
      } finally {
        if (t === token) loading.value = false;
      }
      return;
    }
    emit(
      'append',
      selected.value.map(({ materialId, materialName, quantity, lossRate, price, spec, lineRemark }) => ({
        materialId,
        materialName,
        quantity,
        lossRate,
        price: prices.value && canPrice.value ? price : undefined,
        spec,
        lineRemark,
      }))
    );
    close();
  }

  const canSeeSource = () => visible.value && !loading.value && allowed.value && !problem.value && source.value?.id === props.id &&
    user.hasPermission('sample:quote:query') && user.canViewField('sampleQuote', 'styleId');
  const rowAnchors = useReferenceAnchors();
  const materialFields = useSourceColumns<Choice>(() => choices.value, () => canSeeSource() && rowAnchors.visible('materialName'),
    materialLinks<Choice>((row) => row.materialId,
      () => user.canViewField('sampleQuote', 'materialId') && user.canViewField('sampleQuote', 'lines'),
      (row) => row.accessory));
  const colorNote = useOptionNotes(() => colors.value, () => canSeeSource() && user.canViewField('sampleQuote', 'color'), [
    { source: 'productColor', slot: 'color', label: '颜色', id: (row) => row.colorId },
  ]);
  const sizeNote = useOptionNotes(() => sizes.value, () => canSeeSource() && user.canViewField('sampleQuote', 'size'), [
    { source: 'productSize', slot: 'size', label: '尺码', id: (row) => row.sizeId },
  ]);
  // 初始筛选可以来自历史色码文字。仅用候选自带的档案键显示选中值，绝不从色码文字反推。
  function pickColor(value: unknown, option?: { colorId?: unknown }) {
    selectedColor.value = value ? referenceId(option?.colorId) : undefined;
  }
  function pickSize(value: unknown, option?: { sizeId?: unknown }) {
    selectedSize.value = value ? referenceId(option?.sizeId) : undefined;
  }
</script>
<style scoped>
  .preview {
    display: grid;
    gap: 12px;
    min-height: 120px;
    grid-template-columns: minmax(0, 1fr);
  }
  .variants {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  .variants .ant-select {
    width: min(100%, 204px);
  }
  .preview :deep(.ant-table-row) {
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .source-note {
    display: block;
    white-space: normal;
    overflow-wrap: anywhere;
    max-width: min(560px, 80vw);
  }
  .hint {
    color: var(--di-secondary);
  }
</style>
