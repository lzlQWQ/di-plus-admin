<template>
  <a-button v-if="allowed" data-design-button="批量报价" :disabled="disabled || !targets.length || busy || open" @click="start">批量报价</a-button>
  <RecordPanel
    ref="panel"
    :open="open"
    title="批量报价"
    :initial-dock-width="1120"
    :busy="busy"
    :dirty="dirty"
    :draft="{ common, entries }"
    :save-changes="uncertain || completed ? undefined : submit"
    save-label="生成报价草稿"
    @close="close"
  >
    <div v-if="current" ref="batch" class="batch" :inert="!!checking">
      <a-alert v-if="uncertain" type="warning" show-icon :message="uncertain" />
      <a-alert v-else-if="completed" type="success" show-icon :message="completed" />
      <div class="shared">
        <a-form layout="vertical" class="fields">
          <a-form-item v-for="k in sharedKeys" :key="k" :label="captions[k]" required>
            <SampleField
              kind="quote"
              :field="k"
              :label="captions[k]"
              :row="common"
              :readonly="unavailable"
              @change="(v?: string, label?: string) => assign(common, k, v, label)"
            />
            <ReferenceValues v-if="k === 'customerId'" source="customer" label="客户" :id="referenceId(common.customerId)" :enabled="open && allowed" />
          </a-form-item>
        </a-form>
        <span>共 {{ styleCount }} 款，{{ entries.length }} 张草稿。客户、日期和单头动态字段共用。</span>
      </div>
      <InlineFields v-if="extra.visible.value.length || extra.problem.value" :disabled="locked" :unsaved="true" />
      <RecordTable
        @column-visibility="styleAnchors.changed"
        ref="styleTable"
        class="quote-styles"
        :table-id="TABLE_ID_CONST.BUSINESS.SAMPLE_BATCH_STYLES"
        :columns="[...styleColumns, ...styleFields]"
        :data-source="entries"
        :custom-row="styles.customRow"
        :row-key="styleKey"
        :row-selection="styleSelection"
        size="small"
        bordered
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'clamp(136px, 29dvh, 362px)' }"
        @local-rows="syncStyles"
      >
        <template #action>
          <strong>款号对照</strong>
          <a-button v-if="axes.length" :disabled="locked || !currentVisible || !remaining" @click="pickVariants">追加色码报价</a-button>
          <a-popconfirm
            v-if="entries.length > 1 && currentVisible"
            :key="'remove-' + current.key"
            :title="'从本批移除「' + entryTitle(current) + '」及其用料？'"
            ok-text="移除"
            cancel-text="取消"
            :disabled="locked"
            @confirm="removeEntry"
          >
            <a-button danger :disabled="locked">移除当前报价</a-button>
          </a-popconfirm>
          <span v-if="checking" role="status"><a-spin size="small" /> 正在核对款色和尺码</span>
          <span v-else class="hint">每行生成一张草稿。更改色码前请先清空该行用料。</span>
          <a-button v-if="styleTable?.hasQuery" @click="styleTable.reset()">清除筛选和排序</a-button>
          <span v-if="visibleStyles.length !== entries.length" role="status"
            >当前显示 {{ visibleStyles.length }} 行，仍按全部 {{ entries.length }} 行生成</span
          >
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'code'">
            <strong>{{ entryNumber(record) }} · {{ record.code }}</strong>
            <div class="hint">{{ record.name }}</div>
          </template>
          <template v-else-if="column.dataIndex === 'count'">{{ record.quote.lines.length }}</template>
          <strong v-else-if="column.dataIndex === 'amount'">{{ checkStyle(record)?.amount ?? '—' }}</strong>
          <template v-else-if="column.dataIndex === 'check'">
            <a-tag :color="checkStyle(record)?.issue ? 'warning' : 'success'">{{ checkStyle(record)?.label }}</a-tag>
          </template>
          <div
            v-else
            :title="['color', 'size'].includes(column.dataIndex) && record.quote.lines.length ? '请先移除该行用料，再改款色或尺码' : undefined"
            @focusin="selectStyle(record)"
            @click="selectStyle(record)"
          >
            <SampleField
              kind="quote"
              :field="column.dataIndex"
              :row="record.quote"
              :label="entryTitle(record) + ' ' + captions[column.dataIndex]"
              :placeholder="['color', 'size'].includes(column.dataIndex) ? '请选择' : undefined"
              :parent="record.quote.styleId"
              :readonly="unavailable || (['color', 'size'].includes(column.dataIndex) && !!record.quote.lines.length)"
              @change="(value?: string) => editStyle(record, column.dataIndex, value)"
            />
          </div>
        </template>
        <template #emptyText><a-empty description="没有匹配的款号，可清除筛选后重选" /></template>
      </RecordTable>
      <p v-if="!currentVisible" class="hint">当前款号已被筛选隐藏，请选中其他可见款号或清除筛选。</p>
      <template v-else>
        <RecordTable
          @column-visibility="lineAnchors.changed"
          ref="lineTable"
          :table-id="TABLE_ID_CONST.EMBEDDED.SAMPLE_QUOTES"
          @local-rows="syncLines"
          :key="'lines-' + current.key"
          :columns="[...columns, ...materialFields]"
          :data-source="current.quote.lines"
          :row-key="rowKey"
          :row-selection="selection"
          size="small"
          bordered
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'max(225px, calc(100dvh - 530px))' }"
        >
          <template #action>
            <div class="section">
              <strong :title="current.name">{{ entryTitle(current) }} · 用料 {{ current.quote.lines.length }} 行</strong>
              <QuoteMaterials
                :key="'materials-' + current.key"
                :id="current.quote.styleId"
                :style-version="current.styleVersion"
                :loss="write('lossRate')"
                :color-name="String(current.quote.color || '')"
                :size-name="String(current.quote.size || '')"
                :disabled="locked"
                :lines="current.quote.lines"
                :spec="write('spec')"
                :note="write('lineRemark')"
                v-on="materialEvents"
              />
              <a-button danger :disabled="locked || !selected.length" @click="removeSelected"
                >移除所选{{ selected.length ? '（' + selected.length + '）' : '' }}</a-button
              >
              <a-button v-if="lineTable?.hasQuery" @click="lineTable.reset()">清除用料筛选和排序</a-button>
              <span v-if="current.quote.lines.length && currentCheck?.issue" class="hint" role="status">{{ currentCheck.issue }}</span>
              <strong v-if="showAmount" class="total">预计报价 {{ currentCheck?.amount ?? '—' }} 元</strong>
            </div>
          </template>
          <template #bodyCell="{ column, record }">
            <span v-if="column.dataIndex === 'materialId'">{{ record.materialName }}</span>
            <RowCell v-else-if="column.dynamic" :rows="[record]" :item="column.dynamic" group="lines" :editable="!locked" />
            <SampleField
              v-else
              kind="quote"
              :field="column.dataIndex"
              :label="captions[column.dataIndex]"
              :row="record"
              :readonly="unavailable"
              @change="(v?: string) => editLine(record, column.dataIndex, v)"
            />
          </template>
        </RecordTable>
      </template>
      <QuoteVariants
        v-if="picker"
        :key="'picker-' + picker.entry.key"
        :code="picker.entry.code"
        :options="picker.options"
        :required="axes.filter(required)"
        :existing="existing"
        :remaining="remaining"
        :empty="empty"
        v-on="pickerEvents"
      />
    </div>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy" @click="leave">{{ uncertain || completed ? '关闭' : '取消' }}</a-button>
        <a-button v-if="!completed" type="primary" :disabled="locked" :loading="busy" @click="submit">生成 {{ entries.length }} 张报价草稿</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { canQueryItem, canReadItem } from '/@/api/business/product/item/item-stage';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { referenceId, useSourceColumns } from '/@/components/business/workforce/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, ref, shallowRef, watch, onBeforeUnmount, nextTick } from 'vue';
  import { message } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useRecordList } from '/@/components/framework/record-list';
  import { compareNumber } from '/@/lib/decimal';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { Item } from '/@/api/business/product/item/item-model';
  import { captions, changes, labelKey, numeric, type DocumentRow, type Line } from '/@/api/business/sample/sample-api';
  import { detailHeader } from '../design/detail-page';
  import { quoteBatchApi, type QuoteDraft } from '/@/api/business/sample/quote-batch-api';
  import InlineFields from '../design/inline-fields.vue';
  import RowCell from '../design/row-cell.vue';
  import { useInlineFields } from '../design/inline';
  import { useRowColumns, provideRowSheet } from '../design/row-columns';
  import { mainViolation } from '../design/value-rule';
  import SampleField from './field.vue';
  import QuoteMaterials from './quote-materials.vue';
  import { materialLinks } from './references';
  import QuoteVariants from './quote-variants.vue';
  import { axisKeys, readVariants, validVariant, variantKey, type Axis, type QuoteVariant, type VariantOptions } from './quote-variants';
  import { invalidDecimal, previewAmount, quoteLineWidths } from './quote-actions';

  const props = defineProps<{ targets: Item[]; disabled: boolean }>();
  type Entry = {
    key: number;
    code?: string;
    name?: string;
    styleVersion: number;
    quote: DocumentRow & QuoteVariant & { styleId: string; lines: Line[] };
  };
  const user = useUserStore();
  const sharedKeys = ['customerId', 'date'];
  const fixed = [...sharedKeys, 'styleId', 'lines', 'materialId', 'quantity', 'price'];
  const write = (k: string) => user.canViewField('sampleQuote', k) && user.canEditField('sampleQuoteCreate', k);
  const allowed = computed(
    () =>
      user.permissionsReady &&
      canQueryItem(user) && ['sample:quote:query', 'sample:quote:batchCreate', 'sample:quote:add', 'customer:archive:query'].every((k) =>
        user.hasPermission(k)
      ) &&
      user.canViewField('customer', 'name') &&
      ['materials', 'code', 'name', 'colors', 'sizes'].every((k) => user.canViewField('productItem', k)) &&
      [
        ['material:item:query', 'materialItem'],
        ['material:accessory:query', 'materialAccessory'],
      ].some(([op, mod]) => user.hasPermission(op) && user.canViewField(mod, 'name') && user.canViewField(mod, 'code')) &&
      fixed.every(write)
  );
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const completed = ref('');
  const open = ref(false),
    busy = ref(false),
    uncertain = ref(''),
    initial = ref(''),
    common = ref<Line>({}),
    entries = ref<Entry[]>([]);
  const batch = shallowRef<HTMLElement>();
  const wide = ref(false);
  watch(batch, (node, _, cleanup) => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => (wide.value = entry.contentRect.width >= 680));
    observer.observe(node);
    cleanup(() => observer.disconnect());
  });
  let entrySequence = 0;
  const styleKey = (entry: Entry) => entry.key;
  const styleCount = computed(() => new Set(entries.value.map((e) => e.quote.styleId)).size);
  const remaining = computed(() => 20 - entries.value.length);
  const entryNumber = (entry: Entry) => entries.value.indexOf(entry) + 1;
  const entryTitle = (entry: Entry) =>
    ['第 ' + entryNumber(entry) + ' 行', entry.code, entry.quote.color, entry.quote.size].filter(Boolean).join(' · ');
  const checking = shallowRef<Entry>();
  const picker = shallowRef<{ entry: Entry; options?: VariantOptions }>();
  const changing = computed(() => busy.value || !!checking.value || !!picker.value);
  const styles = useRecordList(() => entries.value, { key: styleKey, disabled: () => changing.value });
  const styleTable = shallowRef<{ hasQuery: boolean; reset(): void }>();
  const lineTable = shallowRef<{ hasQuery: boolean; reset(): void }>();
  const visibleStyles = shallowRef<Entry[]>([]);
  const visibleLines = shallowRef<Line[]>([]);
  const current = computed(() => styles.current);
  const currentVisible = computed(() => !!current.value && visibleStyles.value.includes(current.value));
  const styleSelection = computed(() => ({
    type: 'radio' as const,
    selectedRowKeys: current.value ? [styleKey(current.value)] : [],
    getCheckboxProps: (entry: Entry) => ({ disabled: changing.value, 'aria-label': '选择 ' + entryTitle(entry) }),
    onSelect: selectStyle,
  }));
  function syncStyles(rows: Entry[]) {
    visibleStyles.value = rows;
  }
  function selectStyle(entry: Entry) {
    if (!changing.value && visibleStyles.value.includes(entry)) styles.locate(styleKey(entry));
  }
  async function editStyle(entry: Entry, key: string, value?: string) {
    if (locked.value || !styleKeys.value.includes(key) || !visibleStyles.value.includes(entry)) return;
    const axis = axes.value.find((axis) => axis === key);
    if (axis && entry.quote.lines.length) return;
    selectStyle(entry);
    if (axis && value) {
      checking.value = entry;
      const options = await verifyOptions(entry, [axis]);
      if (checking.value !== entry) return;
      checking.value = undefined;
      if (!options || !canChange(entry) || !axes.value.includes(axis) || entry.quote.lines.length) return;
      if (!validVariant(options, { [axis]: value })) return message.warning(ambiguous);
    }
    entry.quote[key] = value;
  }
  const extra = useInlineFields('sampleQuote'),
    cols = useRowColumns(extra.design);
  provideRowSheet(
    () => current.value?.quote ?? {},
    () => write('lines')
  );
  const dirty = computed(
    () => open.value && !uncertain.value && !completed.value && (extra.dirty.value || initial.value !== JSON.stringify([common.value, entries.value]))
  );
  const unavailable = computed(() => !open.value || props.disabled || busy.value || !!uncertain.value || !!completed.value || !allowed.value || !extra.ready.value);
  const locked = computed(() => unavailable.value || !!checking.value || !!picker.value);
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const required = (key: string) => fixed.includes(key) || !!appearance.value?.requiredFields?.includes(key);
  const styleKeys = computed(() => [...axisKeys, 'laborCost', 'otherCost', 'profitRate', 'remark'].filter((k) => write(k) && extra.design.shown(k)));
  const axes = computed(() => axisKeys.filter((axis) => styleKeys.value.includes(axis)));
  const ambiguous = '款色或尺码名称、编码重复或不可用，请核对款号档案';
  const existing = computed(
    () => new Set(entries.value.filter((e) => e.quote.styleId === current.value?.quote.styleId).map((e) => variantKey(e.quote)))
  );
  const empty = computed(() => {
    const row = current.value?.quote;
    return !!row && !row.lines.length && Object.entries(row).every(([k, value]) => k === 'styleId' || k === 'lines' || value == null || value === '');
  });
  function canChange(entry: Entry) {
    return current.value === entry && currentVisible.value && !unavailable.value && isCurrentSession(session);
  }
  async function verifyOptions(entry: Entry, axes: Axis[], stillOpen = () => true) {
    try {
      const options = await readVariants(entry.quote.styleId, entry.styleVersion, axes);
      if (!options && stillOpen() && entries.value.includes(entry) && isCurrentSession(session))
        message.warning(entry.code + ' · 款号已变化或停用，请重新查询');
      return options;
    } catch {
      if (stillOpen() && entries.value.includes(entry) && isCurrentSession(session))
        message.warning(entry.code + ' · 无法核对色码，请检查档案权限或网络后重试');
    }
  }
  async function pickVariants() {
    const entry = current.value;
    if (!entry || locked.value || !canChange(entry) || !remaining.value || !axes.value.length) return;
    const request = { entry };
    picker.value = request;
    const options = await verifyOptions(entry, axes.value, () => picker.value === request);
    if (picker.value !== request) return;
    picker.value = options && canChange(entry) ? { entry, options } : undefined;
  }
  const pickerEvents = computed(() => {
    const request = picker.value;
    return {
      cancel: () => {
        if (picker.value === request) picker.value = undefined;
      },
      apply: (rows: QuoteVariant[], reuse: boolean) => {
        if (picker.value === request) applyVariants(rows, reuse);
      },
    };
  });
  function applyVariants(rows: QuoteVariant[], reuse: boolean) {
    const { entry, options } = picker.value ?? {};
    if (!entry || !options || !canChange(entry) || !rows.length || (reuse && !empty.value)) return;
    if (rows.length > remaining.value + (reuse ? 1 : 0)) return message.warning('一次最多生成 20 张报价草稿');
    const used = new Set(existing.value);
    for (const row of rows) {
      if (
        (!row.color && !row.size) ||
        !validVariant(options, row) ||
        axisKeys.some((axis) => (row[axis] ? !axes.value.includes(axis) : required(axis) && axes.value.includes(axis)))
      )
        return message.warning(ambiguous);
      const key = variantKey(row);
      if (used.has(key)) return message.warning('本批已有相同款号、客户和色码的报价');
      used.add(key);
    }
    const additions = rows.map(({ color, size }) => ({
      key: ++entrySequence,
      code: entry.code,
      name: entry.name,
      styleVersion: entry.styleVersion,
      quote: { styleId: entry.quote.styleId, color, size, lines: [] },
    }));
    if (reuse) Object.assign(entry.quote, { color: additions[0].quote.color, size: additions[0].quote.size });
    const next = reuse ? entry : additions[0];
    entries.value.splice(entries.value.indexOf(entry) + 1, 0, ...additions.slice(reuse ? 1 : 0));
    picker.value = undefined;
    reveal(next);
  }
  const removeEntry = computed(() => {
    const entry = current.value;
    return () => {
      if (!entry || locked.value || !canChange(entry) || entries.value.length <= 1) return;
      const index = entries.value.indexOf(entry);
      entries.value.splice(index, 1);
      reveal(entries.value[index] ?? entries.value[index - 1]);
    };
  });
  function reveal(entry: Entry) {
    styleTable.value?.reset();
    visibleStyles.value = entries.value;
    styles.locate(styleKey(entry));
    lineTable.value?.reset();
    nextTick(() => batch.value?.querySelector?.<HTMLElement>('.quote-styles tr[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' }));
  }
  const materialEvents = computed(() => {
    const owner = current.value;
    const variant = owner && variantKey(owner.quote);
    const active = () => owner && owner === current.value && variant === variantKey(owner.quote);
    return {
      append: (rows: Line[]) => {
        if (active()) append(rows);
      },
      refresh: (rows: Line[]) => {
        if (active()) refreshMaterials(rows);
      },
    };
  });
  const showAmount = computed(() => user.canViewField('sampleQuote', 'amount'));
  // 每款独立试算。输入一项时不重复校验其他款号的全部用料和动态字段。
  function checkEntry(entry: Entry) {
    return computed(() => {
      const issue = validate(entry.quote, false);
      const label = !entry.quote.lines.length ? '待带入用料' : issue ? '待核对' : '已填写';
      return { issue, label, amount: showAmount.value ? previewAmount(entry.quote) : undefined };
    });
  }
  const checks = computed(() => new Map(entries.value.map((entry) => [styleKey(entry), checkEntry(entry)])));
  const checkStyle = (entry: Entry) => checks.value.get(styleKey(entry))?.value;
  const currentCheck = computed(() => current.value && checkStyle(current.value));
  const styleColumns = computed(() => [
    {
      dataIndex: 'code',
      title: '款号 / 名称',
      width: 202,
      configurable: false,
      fixed: wide.value ? 'left' : undefined,
      headerValue: (entry: Entry) => [entry.code, entry.name].filter(Boolean).join(' '),
    },
    ...axes.value.map((axis) => ({
      dataIndex: axis,
      title: captions[axis] + (required(axis) ? ' *' : ''),
      ...detailHeader(false, (entry: Entry) => entry.quote[axis]),
      width: 118,
    })),
    {
      dataIndex: 'check',
      title: '填写检查',
      width: 112,
      configurable: false,
      headerValue: (entry: Entry) => checkStyle(entry)?.label || '',
    },
    { dataIndex: 'count', title: '用料行', width: 98, align: 'right', ...detailHeader(true, (entry: Entry) => entry.quote.lines.length) },
    ...(showAmount.value
      ? [
          {
            dataIndex: 'amount',
            title: '预计报价（元）',
            width: 154,
            align: 'right',
            ...detailHeader(true, (entry: Entry) => checkStyle(entry)?.amount),
          },
        ]
      : []),
    ...styleKeys.value
      .filter((k) => !['color', 'size'].includes(k))
      .map((key) => ({
        dataIndex: key,
        title: captions[key] + (required(key) ? ' *' : ''),
        ...detailHeader(numeric.has(key), (entry: Entry) => entry.quote[key]),
        width: key === 'remark' ? 208 : 152,
      })),
  ]);
  const lineKeys = computed(() => Object.keys(quoteLineWidths).filter(write));
  const columns = computed(() => [
    ...lineKeys.value.map((k) => ({
      dataIndex: k,
      title: captions[k] + (required(k) ? ' *' : ''),
      ...detailHeader(numeric.has(k), (row: Line) => row[labelKey(k)]),
      width: quoteLineWidths[k],
      fixed: k === 'materialId' && wide.value ? 'left' : undefined,
    })),
    ...cols.columns('lines'),
  ]);
  let session = captureSession(),
    seq = 0;
  const keys = new WeakMap<Line, number>();
  function rowKey(row: Line) {
    if (!keys.has(row)) keys.set(row, ++seq);
    return keys.get(row)!;
  }
  const selected = ref<number[]>([]);
  function syncLines(rows: Line[]) {
    visibleLines.value = rows;
    const keys = new Set(rows.map(rowKey));
    selected.value = selected.value.filter((key) => keys.has(key));
  }
  const selection = computed(() => ({
    selectedRowKeys: selected.value,
    getCheckboxProps: () => ({ disabled: locked.value }),
    onChange(ids: number[]) {
      if (locked.value || !currentVisible.value) return;
      const keys = new Set(visibleLines.value.map(rowKey));
      selected.value = ids.filter((id) => keys.has(id));
    },
  }));
  watch(
    [current, currentVisible],
    ([entry, shown]) => {
      selected.value = [];
      visibleLines.value = shown && entry ? entry.quote.lines : [];
    },
    { flush: 'sync' }
  );
  function removeSelected() {
    if (locked.value || !current.value || !currentVisible.value || !selected.value.length) return;
    const ids = new Set(selected.value);
    const visible = new Set(visibleLines.value);
    current.value.quote.lines = current.value.quote.lines.filter((line) => !visible.has(line) || !ids.has(rowKey(line)));
    selected.value = [];
  }
  function assign(row: Line, key: string, value?: string, label?: string) {
    if (locked.value || !isCurrentSession(session) || row !== common.value || !sharedKeys.includes(key)) return;
    row[key] = value;
    if (key.endsWith('Id')) row[labelKey(key)] = label;
  }
  function editLine(row: Line, key: string, value?: string) {
    if (
      !locked.value &&
      currentVisible.value &&
      isCurrentSession(session) &&
      lineKeys.value.includes(key) &&
      current.value?.quote.lines.includes(row)
    )
      row[key] = value;
  }
  function close() {
    picker.value = checking.value = undefined;
    open.value = false;
    styles.locate(undefined);
    visibleStyles.value = [];
    entries.value = [];
    common.value = {};
    extra.reset();
  }
  watch(() => user.permissionVersion, close);
  onBeforeUnmount(close);
  async function start() {
    if (open.value || !allowed.value || busy.value || props.disabled || !props.targets.length) return;
    if (props.targets.length > 20) return message.warning('一次最多选择 20 款');
    if (props.targets.some((t) => !canReadItem(user, t) || t.ownerSetId || t.disabledFlag || t.version == null)) return message.warning('请选择已启用的独立款号或套装');
    session = captureSession();
    common.value = { date: dayjs().format('YYYY-MM-DD') };
    entries.value = props.targets.map((t) => ({
      key: ++entrySequence,
      code: t.code,
      name: t.name,
      styleVersion: t.version,
      quote: { styleId: t.id, lines: [] },
    }));
    visibleStyles.value = entries.value;
    styles.locate(styleKey(entries.value[0]));
    initial.value = JSON.stringify([common.value, entries.value]);
    uncertain.value = completed.value = '';
    open.value = true;
    await extra.load();
  }
  function refreshMaterials(lines: Line[]) {
    if (
      !currentVisible.value ||
      !current.value ||
      locked.value ||
      !isCurrentSession(session) ||
      !['lossRate', 'quantity', 'spec', 'lines', 'price'].every(write)
    )
      return;
    current.value.quote.lines = lines;
    lineTable.value?.reset();
    syncLines(lines);
    selected.value = [];
  }
  function append(lines: Line[]) {
    if (locked.value || !current.value || !currentVisible.value || !isCurrentSession(session)) return;
    const target = current.value.quote.lines;
    if (entries.value.reduce((n, e) => n + e.quote.lines.length, 0) + lines.length > 500) return message.warning('本批次合计最多 500 行用料');
    target.push(...lines);
    lineTable.value?.reset();
    syncLines(target);
  }
  function validate(quote: DocumentRow, shared = true) {
    const keys = [...(shared ? sharedKeys : []), 'styleId', ...styleKeys.value];
    for (const key of keys) {
      const value = String(quote[key] ?? '').trim();
      if (!value && required(key)) return '请填写' + captions[key];
      if (value && ['laborCost', 'otherCost', 'profitRate'].includes(key) && invalidDecimal(value))
        return captions[key] + '须为非负数，最多 18 位整数和 8 位小数';
    }
    const issue = mainViolation(appearance.value, quote, undefined, write);
    if (issue) return captions[issue.key] + issue.message;
    if (!quote.lines?.length) return '请带入款号用料';
    for (const [index, row] of quote.lines.entries()) {
      if (
        row.lossRate != null &&
        row.lossRate !== '' &&
        (invalidDecimal(row.lossRate) || (compareNumber(String(row.lossRate).trim(), '100') ?? 1) > 0)
      )
        return '第 ' + (index + 1) + ' 行损耗率须在 0 到 100 之间';
      if (invalidDecimal(row.quantity, true)) return '第 ' + (index + 1) + ' 行数量须大于零，最多 18 位整数和 8 位小数';
      if (!String(row.price ?? '').trim()) return '请填写第 ' + (index + 1) + ' 行单价';
      if (invalidDecimal(row.price)) return '第 ' + (index + 1) + ' 行单价须为非负数，最多 18 位整数和 8 位小数';
    }
    return cols.missing(quote, undefined, () => true)?.message;
  }
  async function verifyBatch() {
    // 同款共用一次档案读取，分组限制并发；读失败时仍可修正并重试，尚未请求制单。
    const groups = new Map<string, Entry[]>();
    for (const entry of entries.value) {
      if (!entry.quote.color && !entry.quote.size) continue;
      const id = entry.quote.styleId;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id)!.push(entry);
    }
    const grouped = [...groups.values()];
    for (let i = 0; i < grouped.length; i += 3) {
      const results = await Promise.all(
        grouped.slice(i, i + 3).map(async (group) => {
          const fields = axes.value.filter((key) => group.some((e) => e.quote[key]));
          const options = await verifyOptions(group[0], fields);
          if (!options) return false;
          const problem = group.find((e) => e.styleVersion !== group[0].styleVersion || !validVariant(options, e.quote));
          if (!problem) return true;
          if (entries.value.includes(problem) && isCurrentSession(session)) {
            reveal(problem);
            message.warning(entryTitle(problem) + ' · ' + ambiguous);
          }
          return false;
        })
      );
      if (results.includes(false) || !open.value || props.disabled || !allowed.value || !isCurrentSession(session)) return false;
    }
    return true;
  }
  async function submit() {
    if (!open.value || !entries.value.length || locked.value || !isCurrentSession(session) || !extra.validate()) return;
    if (entries.value.length > 20 || entries.value.reduce((n, e) => n + e.quote.lines.length, 0) > 500)
      return message.warning('每批最多 20 张报价草稿，合计不超过 500 行用料');
    const body: QuoteDraft[] = [];
    const submitted = new Map<string, number>();
    for (const entry of entries.value) {
      const row = { ...entry.quote, ...common.value };
      const key = JSON.stringify([row.styleId, row.customerId, variantKey(entry.quote)]);
      const duplicate = submitted.get(key);
      const error = duplicate ? '款号、客户和色码与第 ' + duplicate + ' 行重复' : validate(row);
      if (error) {
        reveal(entry);
        message.warning(entryTitle(entry) + ' · ' + error);
        return;
      }
      submitted.set(key, entryNumber(entry));
      const lines = entry.quote.lines.map((line) => changes(line, undefined, lineKeys.value));
      cols.prepare('lines', row, undefined, lines);
      body.push({
        styleVersion: entry.styleVersion,
        quote: extra.attach({ ...changes(row, undefined, [...sharedKeys, 'styleId', ...styleKeys.value]), lines }),
      });
    }
    busy.value = true;
    try {
      if (!(await verifyBatch()) || !open.value || !allowed.value || props.disabled || !isCurrentSession(session)) return;
      const restore = panel.value?.captureScroll?.();
      const result = await quoteBatchApi.create(body);
      if (!isCurrentSession(session) || !open.value || !allowed.value) return false;
      const ids = result?.data;
      if (!Array.isArray(ids) || ids.length !== body.length || ids.some((id) => typeof id !== 'string' || !id) || new Set(ids).size !== body.length) {
        uncertain.value = '报价草稿已保存，返回的单据数量不符，请到报价单核对';
        message.warning(uncertain.value);
        return false;
      }
      completed.value = '已生成 ' + ids.length + ' 张报价草稿。需要修改时，请在报价单中打开对应单据。';
      message.success('已生成 ' + ids.length + ' 张报价草稿');
      await nextTick();
      if (!open.value || !isCurrentSession(session)) return false;
      panel.value?.resetChanges?.();
      await restore?.();
      return true;
    } catch (e) {
      if (!isCurrentSession(session) || !open.value) return;
      const { code } = readSaveFailure(e);
      if (!code || code === 30004) uncertain.value = '提交结果未确认，请关闭并到报价单核对，避免重复制单。';
      else if ([30038, 30002, 30005].includes(code)) uncertain.value = '数据或权限已变化，请关闭窗口后重新查询';
      return false;
    } finally {
      busy.value = false;
    }
  }

  const styleAnchors = useReferenceAnchors();
  const lineAnchors = useReferenceAnchors();
  const styleFields = useSourceColumns<Entry>(() => entries.value, () => open.value && allowed.value && styleAnchors.visible('code'), [
    { source: 'productItem', label: '款号', slot: 'style', id: (entry) => entry.quote.styleId },
  ], 'detail');
  const materialFields = useSourceColumns<Line>(() => current.value?.quote.lines ?? [],
    () => open.value && allowed.value && currentVisible.value,
    materialLinks<Line>((row) => row.materialId, () => write('materialId') && lineAnchors.visible('materialId')), 'detail');
</script>
<style scoped>
  .batch {
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
  }
  .shared,
  .section {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .shared .fields {
    flex: 1 1 400px;
  }
  .shared span,
  .quote-styles :deep(.value),
  .hint {
    color: var(--di-secondary);
    margin: 0;
  }
  .section,
  .quote-styles :deep(td) {
    overflow-wrap: anywhere;
  }
  .quote-styles :deep(.ant-tag) {
    margin: 0;
  }
  .total {
    margin-inline-start: auto;
    color: var(--di-link);
  }
  .fields {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(min(152px, 100%), 1fr));
  }
  .fields :deep(.ant-form-item) {
    margin-bottom: 0;
  }
</style>
