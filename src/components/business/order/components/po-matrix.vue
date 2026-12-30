<template>
  <section class="po-matrix" ref="host" aria-label="PO 配码矩阵" data-change-field="lines" @keydown.capture="shortcut">
    <header>
      <div class="summary">
        <strong>PO 配码</strong>
        <span>{{ groups.length }} 行</span>
        <span v-if="lineView('quantity')"
          >合计 <b>{{ total }}</b> 件</span
        >
      </div>
      <a-space wrap :size="8">
        <RowSettings group="poRows" :po-groups="groups.map((g: PoGroup) => g.lines)" />
        <template v-if="editable">
        <a-button type="primary" v-if="canAdd" :disabled="locked || lines.length >= 500" data-design-button="配码·新增PO" data-design-trigger="saved" @click="add"><PlusOutlined />新增 PO</a-button>
        <a-button v-if="canAdd" :disabled="locked || !selected" data-design-button="配码·复制PO" data-design-trigger="saved" @click="copy">复制 PO</a-button>
        <a-button v-if="canNewSize" :disabled="locked" data-design-button="配码·添加尺码" @click="startSize">添加尺码</a-button>
        <a-button v-if="canRatio" :disabled="locked || !selected || !selected.lines[0].itemId" data-design-button="配码·按配比配码" data-design-trigger="saved" @click="startRatio">按配比配码</a-button>
        <a-button v-if="canPrice" :disabled="locked || !selected?.lines[0].itemId" data-design-button="配码·默认单价" data-design-trigger="saved" @click="defaultPrice">默认单价</a-button>
        <a-space-compact>
          <a-button :disabled="locked || selectedIndex <= 0" data-design-button="配码·上移" data-design-trigger="saved" @click="move(-1)"><ArrowUpOutlined />上移</a-button>
          <a-button :disabled="locked || selectedIndex < 0 || selectedIndex >= groups.length - 1" data-design-button="配码·下移" data-design-trigger="saved" @click="move(1)"
            ><ArrowDownOutlined />下移</a-button
          >
        </a-space-compact>
        <a-button v-if="canSize && !fixedVariants" :disabled="locked || !removableSize" data-design-button="配码·移除尺码" data-design-trigger="saved" @click="removeSize">移除尺码</a-button>
        <a-button v-if="!fixedVariants" danger :disabled="locked || !selected || !writable(selected, 'quantity')" data-design-button="配码·删除PO" data-design-trigger="saved" @click="remove">删除 PO</a-button>
        </template>
      </a-space>
    </header>
    <div v-if="editable && lineView('quantity')" class="hint">
      <span>{{ activeLabel }}</span>
      <span>F4 向下复制 · F6 向右复制数量<span v-if="canAdd"> · F10 复制行</span></span>
      <span>从数量格粘贴 Excel 多行多列，空格跳过</span>
    </div>
    <RecordTable
      class="po-sheet"
      row-key="key"
      :columns="[...columns, ...itemFields]"
      :data-source="groups"
      :pagination="false"
      :custom-row="rowAttrs"
      :row-class-name="rowClass"
      :scroll="{ y: 'clamp(264px, calc(100dvh - 430px), 74dvh)' }"
      size="small"
      bordered
    >
      <template #bodyCell="{ column, record: group, index }">
        <RowCell v-if="column.dynamic" group="poRows" :item="column.dynamic" :rows="group.lines" :editable="editable && !locked" />
        <template v-else-if="column.key === 'index'">
          <button class="row-index" type="button" :aria-label="'选择第 ' + (index + 1) + ' 行'" @click="activate(group)">{{ index + 1 }}</button>
        </template>
        <template v-else-if="column.key === 'itemId'">
          <ItemPicker
            v-if="canChangeItem(group)"
            kind="productionOrder"
            :value="group.lines[0].itemId"
            :label="itemText(group.lines[0])"
            :show-code="lineView('itemCode')"
            :show-name="lineView('itemName')"
            :disabled="locked"
            @pick="(id: string, code: string, name: string) => selectItem(group, id, code, name)"
          />
          <span v-else class="cell-text" :title="itemText(group.lines[0])">{{ itemText(group.lines[0]) || '—' }}</span>
        </template>
        <template v-else-if="column.key === 'sum'">
          <strong class="total">{{ rowTotal(group) }}</strong>
        </template>
        <template v-else-if="column.sizeKey !== undefined">
          <div class="qty-cell" :class="{ current: isCurrent(group, column.sizeKey) }" :data-size-index="column.sizeIndex">
            <a-input
              v-if="canEditCell(group, column.sizeKey)"
              :value="textQty(group, column.sizeKey)"
              inputmode="numeric"
              autocomplete="off"
              :disabled="locked"
              :maxlength="12"
              :aria-label="qtyLabel(index, column.sizeKey)"
              @focus="onFocus($event, group, column.sizeKey)"
              @keydown.enter.prevent="nextCell($event)"
              @paste="paste($event, group, column.sizeIndex)"
              @update:value="quantity(group, column.sizeKey, $event)"
            />
            <span v-else class="total">{{ textQty(group, column.sizeKey) || '—' }}</span>
          </div>
        </template>
        <template v-else-if="!writable(group, column.key)">
          <span class="cell-text" :class="{ 'wrap-code': column.key === 'colorCode' }" :title="column.key === 'colorCode' ? group.lines[0].colorCode : undefined">
            {{ cellText(group.lines[0], column.key) }}
          </span>
        </template>
        <PoInput
          v-else-if="column.key === 'po'"
          :value="group.lines[0].po"
          :disabled="locked"
          :maxlength="120"
          aria-label="PO"
          placeholder="PO 号"
          @update:value="setField(group, 'po', $event)"
        />
        <a-input
          v-else-if="column.key === 'colorNameEn'"
          :value="group.lines[0].colorNameEn"
          :disabled="locked"
          :maxlength="180"
          aria-label="英文颜色"
          @update:value="setField(group, 'colorNameEn', $event)"
        />
        <VariantInput
          v-else-if="column.key === 'color' || column.key === 'colorCode'"
          :field="column.key"
          :lines="group.lines"
          :line-write="lineWrite"
          :disabled="locked"
          :catalog="catalogOf(group)"
        />
        <a-date-picker
          v-else-if="column.key === 'dueDate'"
          :value="group.lines[0].dueDate"
          :disabled="locked"
          value-format="YYYY-MM-DD"
          aria-label="交期"
          @update:value="setField(group, 'dueDate', $event)"
        />
        <DecimalNumber
          v-else-if="column.key === 'price'"
          :value="group.lines[0].price"
          :disabled="locked"
          :min="0"
          :controls="false"
          aria-label="单价"
          @update:value="setField(group, 'price', $event)"
        />
      </template>
      <template #emptyText>暂无明细</template>
    </RecordTable>
    <div class="footer" v-if="lineView('quantity') && groups.length">
      <span>分码合计</span>
      <span class="size-total" v-for="size in sizes" :key="size"
        >{{ size || '未分码' }} <b>{{ sizeTotal(size) }}</b></span
      >
    </div>
  </section>
  <a-modal v-model:open="sizeOpen" title="添加尺码" width="400px" ok-text="添加" @ok="addSize">
    <a-input placeholder="输入尺码，如 XS、XL" :maxlength="100" v-model:value="newSize" @press-enter="addSize" />
  </a-modal>
  <a-modal
    v-model:open="ratioOpen"
    title="按配比配码"
    width="min(920px,94vw)"
    ok-text="带入数量"
    :ok-button-props="{ disabled: locked || !!ratioError }"
    @ok="applyRatio"
  >
    <div class="ratio-tools">
      <label for="po-sets">套数</label><a-input-number id="po-sets" v-model:value="sets" :min="1" :max="2147483647" :precision="0" />
      <span>件数 = 配比 × 套数，仅更新填写正数配比的尺码</span>
    </div>
    <RecordTable class="po-sheet" :columns="ratioColumns" :data-source="ratioRows" row-key="label" size="small" bordered :pagination="false">
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'label'">{{ record.label }}</template>
        <DecimalNumber
          v-else-if="record.input"
          :value="ratios.get(column.sizeKey)"
          :min="0"
          :controls="false"
          :aria-label="column.sizeKey + ' 配比'"
          @update:value="ratios.set(column.sizeKey, $event || '')"
        />
        <span v-else>{{ ratioPreview.get(column.sizeKey) || '—' }}</span>
      </template>
    </RecordTable>
    <div class="ratio-note" :class="{ warn: ratioError }">{{ ratioError || '本次分配 ' + ratioTotal + ' 件' }}</div>
  </a-modal>
</template>
<script setup lang="ts">
  import { useLineItems } from '/@/components/business/order/reference-columns';
  import { computed, ref, watch, toRaw, nextTick, onBeforeUnmount, reactive } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { PlusOutlined, ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons-vue';
  import Decimal from 'decimal.js';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import type { Line } from '/@/api/business/order/order-api';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import {
    changeVariant,
    groupLines,
    retainedLines,
    pastedEdits,
    planEdits,
    ratioEdits,
    fillQuantities,
    moveRows,
    type MatrixEdit,
    type PoGroup,
    type ArchiveVariant as Variant,
  } from '/@/components/business/order/components/po-grid';
  import VariantInput from '/@/components/business/order/components/variant-input.vue';
  import PoInput from '/@/components/business/order/components/po-input.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  const rowColumns = useRowColumns();
  const props = defineProps<{
    lines: Line[];
    busy: boolean;
    editable: boolean;
    canAdd: boolean;
    fixedVariants?: boolean;
    canPick: boolean;
    deliveryDate?: string | null;
    lineView: (key: string) => boolean;
    lineWrite: (key: string, line: Line) => boolean;
    describe: (id: string) => Promise<Variant>;
    pick: (line: Line, id: string, code: string, name: string) => Promise<void>;
    duplicate: (line: Line) => Line;
  }>();
  const emit = defineEmits<{ 'update:lines': [lines: Line[]]; savedAction: [key: string] }>();
  const host = ref<HTMLElement>(),
    width = ref(0);
  watch(host, (node, _, cleanup) => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => (width.value = entry.contentRect.width));
    observer.observe(node);
    cleanup(() => observer.disconnect());
  });
  const owner = new WeakMap<Line, number>();
  let next = 0;
  const active = ref<number>(),
    focused = ref<string>();
  const variants = reactive(new Map<string, Variant>());
  const requested = new Set<string>();
  let disposed = false;
  const selecting = ref(false);
  const locked = computed(() => props.busy || selecting.value);
  const canSize = computed(() => props.editable && props.lineView('sizeName') && props.lineView('quantity'));
  const canNewSize = computed(() => canSize.value && props.canAdd && props.lineWrite('sizeName', {}));
  const canRatio = computed(() => canSize.value && !!selected.value && ['ratio', 'ratioQty', 'quantity'].every((k) => writable(selected.value, k)));
  const canPrice = computed(() => props.canPick && props.lineView('itemId') && !!selected.value && writable(selected.value, 'price'));
  const customSizes = ref<string[]>([]);
  const viewSize = (l: Line) => (props.lineView('sizeName') ? l.sizeName || '' : '');

  function assign(lines: Line[], key = ++next) {
    for (const l of lines) owner.set(toRaw(l), key);
    return key;
  }
  // 只在载入新单据时按完整属性归组，已分组的行用稳定行号。新增和复制的空行必须始终独立。
  watch(
    () => props.lines.slice(),
    (lines, previous) => {
      const incoming = lines.filter((l) => !owner.has(toRaw(l)));
      if (incoming.length) {
        const selectedBefore = previous?.find(line => owner.get(toRaw(line)) === active.value && (focused.value == null || viewSize(line) === focused.value));
        const selectedAfter = previous && selectedBefore && incoming.length === lines.length ? retainedLines(previous, incoming).get(selectedBefore) : undefined;
        for (const group of groupLines(incoming, props.lineView('itemId') && props.lineView('sizeName'), rowColumns.fields('poRows').map(f => f.field.code))) {
          const key = assign(group.lines);
          if (selectedAfter && group.lines.includes(selectedAfter)) active.value = key;
        }
      }
    },
    { immediate: true, flush: 'sync' }
  );
  const groups = computed(() => {
    const records = new Map<number, PoGroup>();
    for (const line of props.lines) {
      const key = owner.get(toRaw(line))!;
      let group = records.get(key);
      if (!group) {
        group = { key, lines: [], cells: new Map() };
        records.set(key, group);
      }
      group.lines.push(line);
      group.cells.set(viewSize(line), line);
    }
    return [...records.values()];
  });
  const selected = computed(() => groups.value.find((g) => g.key === active.value) ?? groups.value[0]);
  const selectedIndex = computed(() => groups.value.indexOf(selected.value));
  const selectedSize = computed(() => (focused.value !== undefined && selected.value?.cells.has(focused.value) ? focused.value : undefined));
  const removableSize = computed(() => {
    const line = selectedSize.value && selected.value?.cells.get(selectedSize.value);
    return line && props.lineWrite('sizeName', line) && props.lineWrite('quantity', line);
  });
  const rowClass = (group: PoGroup) => (selected.value?.key === group.key ? 'po-selected' : '');
  const rowAttrs = (group: PoGroup) => ({
    onFocusin: () => {
      if (selected.value?.key !== group.key) activate(group);
    },
    onClick: () => {
      if (selected.value?.key !== group.key) activate(group);
    },
  });
  function activate(group: PoGroup, size?: string) {
    active.value = group.key;
    focused.value = size;
  }
  const activeLabel = computed(() => {
    const idx = groups.value.findIndex((g) => g === selected.value);
    return idx < 0 ? '' : '第 ' + (idx + 1) + ' 行' + (focused.value ? ' · ' + focused.value : '');
  });
  const isCurrent = (group: PoGroup, size: string) => group.key === selected.value?.key && size === focused.value;
  const itemIds = computed(() => (props.lineView('itemId') ? [...new Set(props.lines.map((l) => l.itemId).filter((v): v is string => !!v))] : []));
  watch(
    [itemIds, () => props.canPick, () => props.editable],
    async ([ids, picker, editable], _, cleanup) => {
      if (!picker || !editable) return;
      const session = captureSession();
      let stop = false;
      cleanup(() => (stop = true));
      for (const id of ids) {
        if (stop || disposed || !isCurrentSession(session)) break;
        if (variants.has(id) || requested.has(id)) continue;
        requested.add(id);
        try {
          const detail = await props.describe(id);
          if (!disposed && isCurrentSession(session) && itemIds.value.includes(id)) variants.set(id, detail);
        } catch {
          /* 档案停用时保留原订单里的尺码和颜色。 */
        } finally {
          requested.delete(id);
        }
      }
    },
    { immediate: true }
  );
  const sizes = computed(() => {
    if (!props.lineView('sizeName')) return [''];
    const all = new Set<string>();
    for (const id of itemIds.value) for (const name of variants.get(id)?.sizeName || []) if (name) all.add(name);
    for (const line of props.lines) if (line.sizeName) all.add(line.sizeName);
    for (const name of customSizes.value) all.add(name);
    if (!all.size || props.lines.some((l) => !l.sizeName && (l.id || l.quantity))) all.add('');
    return [...all];
  });
  const columns = computed(() => {
    const wide = width.value >= 960;
    const fields = [
      { title: '行', key: 'index', width: 48, fixed: wide ? 'left' : undefined },
      { title: '款号 · 款名', key: 'itemId', width: 226 },
      { title: 'PO', key: 'po', width: 158 },
      { title: '色号', key: 'colorCode', width: 224 },
      { title: '颜色', key: 'color', width: 133 },
      { title: '英文颜色', key: 'colorNameEn', width: 164 },
      ...rowColumns.columns('poRows'),
      ...(props.lineView('quantity')
        ? sizes.value.map((sizeKey, sizeIndex) => ({ title: sizeKey || '未分码', sizeKey, sizeIndex, key: 'size' + sizeIndex, width: 96 }))
        : []),
      { title: '交期', key: 'dueDate', width: 162 },
      { title: '单价', key: 'price', width: 126 },
      { title: '合计', key: 'sum', width: 108, fixed: wide ? 'right' : undefined },
    ];
    return fields
      .filter((c) => c.key === 'index' || 'dynamic' in c || 'sizeKey' in c || props.lineView(c.key === 'sum' ? 'quantity' : c.key))
      // F4 向下填充和 F6 向右填充依赖原行列顺序，配码矩阵只允许调宽。
      .map((c) => ({
        ...c,
        customCell: () => ({ 'data-po-field': c.key }),
        headerQuery: c.key === 'index' ? false : 'resize' as const,
        headerValue: undefined,
      }));
  });
  function writable(group: PoGroup, key: string) {
    return props.editable && props.lineView(key) && group.lines.every((l) => props.lineWrite(key, l));
  }
  function setField(group: PoGroup, key: 'po' | 'color' | 'colorCode' | 'colorNameEn' | 'dueDate' | 'price', v: string | null | undefined) {
    if (locked.value || !writable(group, key)) return;
    for (const line of group.lines) {
      if (key === 'color' || key === 'colorCode') changeVariant(line, key, v ?? undefined, catalogOf(group), props.lineWrite);
      else line[key] = v ?? undefined;
    }
  }
  const cellText = (l: Line, key: keyof Line) => (key === 'price' ? displayDecimal(l.price) : l[key] || '—');
  const itemText = (l: Line) => [props.lineView('itemCode') && l.itemCode, props.lineView('itemName') && l.itemName].filter(Boolean).join(' · ');
  const catalogOf = (g: PoGroup) => (props.canPick && props.lineView('itemId') ? variants.get(g.lines[0].itemId || '') : undefined);
  const canChangeItem = (g: PoGroup) => props.canPick && writable(g, 'itemId') && g.lines.length === 1 && !g.lines[0].id;
  async function selectItem(g: PoGroup, id: string, code: string, name: string) {
    if (!canChangeItem(g) || locked.value) return;
    const l = g.lines[0];
    if (l.itemId === id) return;
    if (l.itemId) {
      // 原款的配比、客户色及色号不能跟随新款。通用 PO、交期和件数由用户保留。
      for (const field of ['colorCode', 'customerColor', 'customerColorCode', 'colorNameEn', 'ratio', 'ratioQty'] as const) {
        if (props.lineWrite(field, l)) l[field] = undefined;
      }
    }
    activate(g);
    selecting.value = true;
    requested.add(id);
    try {
      await props.pick(l, id, code, name);
      if (!disposed && l.itemId === id) variants.set(id, await props.describe(id));
    } finally {
      selecting.value = false;
      requested.delete(id);
    }
  }
  function sum(lines: Line[]) {
    return lines.reduce((n, l) => n.plus(l.quantity || 0), new Decimal(0)).toFixed();
  }
  const rowTotal = (g: PoGroup) => sum(g.lines);
  const total = computed(() => sum(props.lines));
  const sizeTotal = (size: string) => sum(props.lines.filter((l) => viewSize(l) === size));
  const qtyLabel = (index: number, size: string) => '第 ' + (index + 1) + ' 行 ' + (size || '未分码') + ' 数量';
  function textQty(group: PoGroup, size: string) {
    const v = group.cells.get(size)?.quantity;
    return v == null ? '' : displayDecimal(v);
  }
  function canEditCell(group: PoGroup, size: string) {
    if (!props.editable || !props.lineView('quantity')) return false;
    const line = group.cells.get(size);
    if (line) return props.lineWrite('quantity', line);
    const options = catalogOf(group)?.sizeName;
    if (options?.length && !options.includes(size) && !customSizes.value.includes(size)) return false;
    return !!size && props.canAdd && props.lineWrite('sizeName', {}) && props.lineWrite('quantity', {});
  }
  function submit(edits: MatrixEdit[]) {
    if (locked.value || !props.editable || edits.some((e) => !canEditCell(e.group, e.size))) throw new Error('请核对尺码与数量的编辑权限');
    const { output, owners } = planEdits(edits, { lines: props.lines, canAdd: props.canAdd, write: props.lineWrite, duplicate: base => {
      const copy = props.duplicate(base);
      rowColumns.copy('poRows',base,copy);
      return copy;
    } });
    for (const [l, k] of owners) assign([l], k);
    emit('update:lines', output);
  }
  function quantity(group: PoGroup, size: string, value: string) {
    if (!canEditCell(group, size) || locked.value) return;
    if (!value) {
      const line = group.cells.get(size);
      if (line) line.quantity = undefined;
      return;
    }
    try {
      submit([{ group, size, quantity: value }]);
    } catch (err) {
      message.warning((err as Error).message);
    }
  }
  function onFocus(e: FocusEvent, g: PoGroup, size: string) {
    activate(g, size);
    (e.target as HTMLInputElement).select();
  }
  function nextCell(e: KeyboardEvent) {
    const inputs = Array.from(host.value!.querySelectorAll<HTMLInputElement>('.qty-cell input:not(:disabled)'));
    inputs[inputs.indexOf(e.target as HTMLInputElement) + 1]?.focus();
  }
  function paste(e: ClipboardEvent, g: PoGroup, column: number) {
    const text = e.clipboardData?.getData('text/plain');
    if (!text) return;
    e.preventDefault();
    try {
      const edits = pastedEdits(
        text,
        groups.value,
        sizes.value,
        groups.value.findIndex((v) => v.key === g.key),
        column
      );
      submit(edits);
      if (edits.length > 1) message.success('已带入 ' + edits.length + ' 个数量');
    } catch (err) {
      message.warning((err as Error).message);
    }
  }
  async function jump(key: number, column?: number) {
    active.value = key;
    focused.value = column == null ? undefined : sizes.value[column];
    await nextTick();
    const row = host.value?.querySelector<HTMLElement>('.po-selected');
    if (!row) return;
    const cell =
      column == null
        ? row.querySelector<HTMLElement>('input:not(:disabled)')
        : row.querySelector<HTMLElement>('[data-size-index="' + column + '"] input');
    (cell || row).scrollIntoView({ block: 'nearest', inline: 'center' });
    cell?.focus();
  }
  function add() {
    if (!props.canAdd || locked.value || !props.editable || props.lines.length >= 500) return;
    const line: Line = {};
    if (props.lineWrite('dueDate', line)) line.dueDate = props.deliveryDate || undefined;
    const key = assign([line]);
    emit('update:lines', [...props.lines, line]);
    emit('savedAction', '详情·配码·新增PO');
    void jump(key);
  }
  function copy() {
    const g = selected.value;
    if (!g || locked.value || !props.canAdd || !props.editable) return;
    if (props.lines.length + g.lines.length > 500) return message.warning('每单最多 500 条尺码明细');
    const added = g.lines.map((l) => props.duplicate(l));
    if (added.some((l) => !l.itemId)) return message.warning('无权复制此款号，请新建 PO');
    if (added.length > 1 && added.some((l) => !l.sizeName)) return message.warning('请先检查尺码新增权限');
    const key = assign(added);
    const last = props.lines.indexOf(g.lines[g.lines.length - 1]);
    const out = props.lines.slice();
    out.splice(last + 1, 0, ...added);
    emit('update:lines', out);
    emit('savedAction', '详情·配码·复制PO');
    void jump(key);
  }
  let confirmation: ReturnType<typeof Modal.confirm> | undefined;
  function move(step: -1 | 1) {
    const idx = selectedIndex.value;
    if (locked.value || !props.editable || !groups.value[idx + step] || idx < 0) return;
    const key = selected.value.key;
    emit('update:lines', moveRows(groups.value, idx, step));
    emit('savedAction', step > 0 ? '详情·配码·下移' : '详情·配码·上移');
    void jump(key);
  }
  function confirmOverwrite(title: string, changed: boolean, apply: () => void) {
    if (!changed) return apply();
    const session = captureSession();
    const lines = props.lines;
    confirmation = Modal.confirm({
      title,
      content: '已有内容将被替换，单据保存后生效。',
      okText: '确认覆盖',
      onOk() {
        if (disposed || locked.value || !props.editable || !isCurrentSession(session) || props.lines !== lines) return;
        try {
          apply();
        } catch (err) {
          message.warning((err as Error).message);
        }
      },
    });
  }
  async function defaultPrice() {
    const g = selected.value;
    const id = g?.lines[0].itemId;
    if (!canPrice.value || !id || locked.value) return;
    const session = captureSession();
    selecting.value = true;
    let detail: Variant;
    try {
      detail = await props.describe(id);
    } finally {
      selecting.value = false;
    }
    if (disposed || !isCurrentSession(session) || selected.value?.key !== g.key || g.lines[0].itemId !== id || !canPrice.value) return;
    const price = detail.price;
    if (!price) return message.warning('当前款号没有可用的出货价，请核对档案和字段权限');
    const changed = g.lines.some((l) => l.price != null && displayDecimal(l.price) !== displayDecimal(price));
    confirmOverwrite('将当前 PO 单价设为 ' + displayDecimal(price) + '？', changed, () => {
      if (props.canPick && !locked.value && writable(g, 'price') && g.lines.every((l) => props.lines.includes(l))) {
        const modified = g.lines.some((line) => line.price !== price);
        setField(g, 'price', price);
        if (modified) emit('savedAction', '详情·配码·默认单价');
      }
    });
  }
  function shortcut(e: KeyboardEvent) {
    if (!props.editable || locked.value || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || !['F4', 'F6', 'F10'].includes(e.key))
      return;
    const cell = (e.target as HTMLElement).closest<HTMLElement>('td[data-po-field]');
    const key = Number(cell?.closest('tr')?.getAttribute('data-row-key'));
    const row = groups.value.findIndex((g) => g.key === key);
    const g = groups.value[row];
    if (!cell || !g || !host.value?.contains(cell)) return;
    const field = cell.dataset.poField!;
    const col = cell.querySelector<HTMLElement>('[data-size-index]')?.dataset.sizeIndex;
    if (e.key === 'F10' && !props.canAdd) return;
    if (e.key !== 'F10' && col === undefined && (e.key !== 'F4' || !['po', 'color', 'colorCode', 'colorNameEn', 'dueDate', 'price'].includes(field))) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    activate(g, col == null ? undefined : sizes.value[Number(col)]);
    if (e.key === 'F10') return copy();
    try {
      if (col !== undefined) {
        const allowed = e.key === 'F6' ? sizes.value.filter((s) => canEditCell(g, s)) : sizes.value;
        const edits = fillQuantities(groups.value, allowed, row, allowed.indexOf(sizes.value[Number(col)]), e.key === 'F4' ? 'down' : 'right');
        const changed = edits.some((edit) => {
          const original = edit.group.cells.get(edit.size)?.quantity;
          return !!original && displayDecimal(original) !== edit.quantity;
        });
        confirmOverwrite('复制到 ' + edits.length + ' 个数量格？', changed, () => submit(edits));
      } else {
        const k = field as 'po' | 'color' | 'colorCode' | 'colorNameEn' | 'dueDate' | 'price';
        const targets = groups.value.slice(row + 1);
        if (!targets.length) throw new Error('已是末行');
        if (!writable(g, k) || targets.some((target) => !writable(target, k))) throw new Error('目标列中有只读行，未复制');
        const value = g.lines[0][k];
        if (!value) throw new Error('请先填写要复制的内容');
        const changed = targets.some((target) => target.lines[0][k] && target.lines[0][k] !== value);
        confirmOverwrite('向下复制到 ' + targets.length + ' 行？', changed, () => {
          if (targets.every((target) => writable(target, k))) for (const target of targets) setField(target, k, value);
        });
      }
    } catch (err) {
      message.warning((err as Error).message);
    }
  }
  function confirmRemove(lines: Line[], title: string, button: string) {
    if (props.fixedVariants) return;
    if (!props.editable || locked.value || !lines.length || !lines.every((l) => props.lineWrite('quantity', l)))
      return message.warning('无权移除此行数量');
    const session = captureSession();
    confirmation = Modal.confirm({
      title,
      content: '保存单据后生效。',
      okText: '移除',
      okType: 'danger',
      onOk() {
        if (disposed || locked.value || !props.editable || !isCurrentSession(session) || !lines.every((l) => props.lineWrite('quantity', l))) return;
        if (!lines.every((line) => props.lines.includes(line))) return;
        emit(
          'update:lines',
          props.lines.filter((l) => !lines.includes(l))
        );
        emit('savedAction', button);
        focused.value = undefined;
      },
    });
  }
  function remove() {
    const g = selected.value;
    if (g) confirmRemove(g.lines, '删除当前 PO 行的 ' + g.lines.length + ' 条明细？', '详情·配码·删除PO');
  }
  function removeSize() {
    const g = selected.value,
      size = selectedSize.value;
    if (!g || !size) return;
    const cell = g.cells.get(size);
    if (cell && props.lineWrite('sizeName', cell)) confirmRemove([cell], '移除当前 PO 的 ' + size + ' 数量？', '详情·配码·移除尺码');
  }
  onBeforeUnmount(() => {
    disposed = true;
    confirmation?.destroy();
  });
  const sizeOpen = ref(false),
    newSize = ref('');
  function startSize() {
    newSize.value = '';
    sizeOpen.value = true;
  }
  async function addSize() {
    const size = newSize.value.trim();
    if (!size || size.length > 100) return message.warning('请填写有效尺码');
    if (!canNewSize.value || locked.value) return;
    if (!customSizes.value.includes(size)) customSizes.value.push(size);
    sizeOpen.value = false;
    await nextTick();
    if (selected.value) void jump(selected.value.key, sizes.value.indexOf(size));
  }
  const ratioOpen = ref(false),
    sets = ref(1),
    ratios = reactive(new Map<string, string>());
  const ratioRows = [
    { label: '配比', input: true },
    { label: '件数', input: false },
  ];
  const ratioColumns = computed(() => [
    { key: 'label', title: '尺码', headerQuery: false, width: 100, fixed: 'left' },
    ...[...ratios.keys()].map((sizeKey, i) => ({ title: sizeKey, key: 'ratio' + i, sizeKey, width: 120, headerQuery: 'resize' as const })),
  ]);
  function startRatio() {
    const g = selected.value;
    if (!g || !canRatio.value || locked.value) return;
    ratios.clear();
    for (const s of sizes.value) if (s && canEditCell(g, s)) ratios.set(s, displayDecimal(g.cells.get(s)?.ratio ?? '0'));
    if (!ratios.size) return message.warning('请先添加尺码');
    sets.value = g.lines[0].ratioQty ?? 1;
    ratioOpen.value = true;
  }
  const ratioPlan = computed(() => {
    try {
      if (!selected.value || !ratioOpen.value) return { edits: [], error: '' };
      return { edits: ratioEdits(selected.value, ratios, sets.value), error: '' };
    } catch (err) {
      return { edits: [], error: (err as Error).message };
    }
  });
  const ratioError = computed(() => ratioPlan.value.error);
  const ratioPreview = computed(() => new Map(ratioPlan.value.edits.map((v) => [v.size, v.quantity])));
  const ratioTotal = computed(() => sum(ratioPlan.value.edits));
  function applyRatio() {
    if (!canRatio.value || !ratioOpen.value || ratioError.value || !ratioPlan.value.edits.length) return;
    try {
      submit(ratioPlan.value.edits);
      emit('savedAction', '详情·配码·按配比配码');
      ratioOpen.value = false;
    } catch (err) {
      message.warning((err as Error).message);
    }
  }
  const itemFields = useLineItems<PoGroup>('productionOrder', () => groups.value, group => {
    const item = group.lines[0]?.itemId;
    return item && group.lines.every(line => line.itemId === item) ? item : undefined;
  }, () => props.lineView('itemId') && (props.lineView('itemCode') || props.lineView('itemName')));
</script>
<style scoped lang="less">
  .po-matrix {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 12px;
  }
  header,
  .summary,
  .hint,
  .footer,
  .ratio-tools {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 14px;
  }
  header,
  .hint {
    justify-content: space-between;
  }
  .summary strong {
    font-size: 16px;
  }
  .summary span,
  .hint,
  .ratio-note,
  .footer {
    font-size: 13px;
    color: var(--di-secondary);
  }
  .summary b,
  .total,
  .size-total b {
    color: var(--di-text);
    font-variant-numeric: tabular-nums;
  }
  .total {
    display: block;
    text-align: right;
  }
  .size-total {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .size-total b {
    font-size: 14px;
  }
  .hint > span:first-child,
  .warn {
    color: var(--di-link);
  }
  .po-matrix :deep(.po-sheet) {
    min-width: 0;
    max-width: 100%;
  }
  .po-matrix :deep(.po-sheet .ant-input-number),
  .po-matrix :deep(.po-sheet .ant-select),
  .po-matrix :deep(.po-sheet .ant-picker) {
    width: 100%;
    min-width: 0;
  }
  .po-matrix :deep(.po-sheet .ant-table-cell) {
    vertical-align: middle;
  }
  .po-matrix :deep(.po-sheet .po-selected > td) {
    background-color: color-mix(in srgb, var(--di-link) 6%, var(--di-surface));
  }
  .po-matrix :deep(.po-sheet .po-selected > td:first-child) {
    box-shadow: inset 3px 0 var(--di-link);
  }
  .row-index {
    border: 0;
    background: transparent;
    color: var(--di-link);
    cursor: pointer;
    width: 100%;
    min-height: 30px;
  }
  .qty-cell input {
    padding-inline: 6px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .qty-cell.current input {
    border-color: var(--di-link);
  }
  .cell-text {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cell-text.wrap-code {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .ratio-tools {
    margin: 8px 0 16px;
  }
  .ratio-note {
    margin-top: 14px;
  }
  @container (max-width:620px) {
    header,
    .hint {
      align-items: flex-start;
      flex-direction: column;
    }
    .footer {
      row-gap: 6px;
    }
  }
</style>
