import { computed, ref, shallowReactive, shallowRef, watch, type Ref } from 'vue';
import { Modal, message } from 'ant-design-vue';
import { useUserStore } from '/@/store/modules/system/user';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import type { CustomerArchiveVO } from '/@/api/business/customer/customer-model';
import { canReadItem, type Item } from '/@/api/business/product/item/item-model';
import type { Line, Order } from '/@/api/business/order/order-api';
import { assignOrderSku, canReadOrderSku, orderSkuOptions } from '/@/api/business/order/production-sku';
import type { Suggestion } from '/@/components/business/order/components/archive-fill';
import { defaultVariants, type ArchiveVariant } from '/@/components/business/order/components/po-grid';
import {
  canReadPairs, changedVariants, customerDefaults, onlyStyle, productionStyle, styleDefaults, type ProductionStyle,
} from '/@/components/business/order/components/production-item';

type Options = {
  production: boolean;
  draft: Ref<Order>;
  busy: () => boolean;
  fixed: () => boolean;
  mayPick: () => boolean;
  canFill: (field: string) => boolean;
  view: (field: string) => boolean;
  lineView: (field: string) => boolean;
  lineWrite: (key: string, row: Line) => boolean;
  catalog: (item: Item) => ArchiveVariant;
};

export function useProductionStyle(options: Options) {
  const { production, draft, busy, fixed, mayPick, canFill, view, lineView, lineWrite } = options;
  const user = useUserStore();
  const read = (resource: string, key: string) => user.canViewField(resource, key);
  const browser = ref<'item' | 'customer'>();
  const matrixRevision = ref(0);
  const styles = shallowReactive(new Map<string, ProductionStyle>());
  const defaults = new Map<keyof Order, { value: string; source: 'item' | 'customer' }>();
  const selected = shallowRef<Line>();
  const show = computed(() => production && view('lines') && lineView('itemId') && (lineView('itemCode') || lineView('itemName')));
  const manual = computed(() => production && !draft.value.id && !fixed());
  const canChoose = computed(() => manual.value && show.value && mayPick() && canReadItem(user) && canReadPairs(read) &&
    ['itemId', 'quantity', 'color', 'sizeName'].every(key => lineWrite(key, {})));
  const canBrowseCustomer = computed(() => production && !fixed() && canFill('partyId') && read('customer', 'status'));
  const customerFilter = computed(() => view('partyId') && read('customer', 'name') && user.hasPermission('customer:archive:query')
    ? draft.value.partyId : undefined);
  const main = computed(() => show.value ? selected.value || onlyStyle(draft.value.lines) : undefined);
  const label = computed(() => {
    const row = main.value;
    if (!row) {
      const lines = draft.value.lines;
      if (!show.value || !lines?.length) return '';
      return lines.every(line => line.itemId) ? '历史明细含不同款号' : '款号不可见或未记录';
    }
    return [lineView('itemCode') && row.itemCode, lineView('itemName') && row.itemName].filter(Boolean).join(' · ');
  });
  const mayAdd = computed(() => !production || (!fixed() && mayPick() && !!main.value?.itemId &&
    canReadItem(user, styles.get(main.value.itemId)?.item) && canReadPairs(read) &&
    lineWrite('sizeName', {}) && lineWrite('color', {})));

  function reset(source?: Order) {
    matrixRevision.value++;
    browser.value = undefined;
    selected.value = production && lineView('itemId') ? onlyStyle(source?.lines) : undefined;
    styles.clear();
    defaults.clear();
  }
  function open(kind: 'item' | 'customer') {
    if (busy() || browser.value || !(kind === 'item' ? canChoose.value : canBrowseCustomer.value)) return;
    browser.value = kind;
  }
  function clearDefaults(source: 'item' | 'customer', field?: keyof Order) {
    for (const [key, last] of defaults) {
      if (last.source !== source || (field && field !== key)) continue;
      if (canFill(key) && draft.value[key] === last.value) {
        Reflect.set(draft.value, key, undefined);
        if (key.endsWith('Id')) Reflect.set(draft.value, key.slice(0, -2) + 'Name', undefined);
      }
      defaults.delete(key);
    }
  }
  function fill(rows: Suggestion[], source: 'item' | 'customer') {
    for (const { field, value, text } of rows) {
      const old = draft.value[field];
      if (!canFill(field) || (old != null && old !== '')) continue;
      defaults.set(field, { value, source });
      Reflect.set(draft.value, field, value);
      if (field.endsWith('Id')) Reflect.set(draft.value, field.slice(0, -2) + 'Name', text);
    }
  }
  function changeCustomer(value?: string) {
    if (!production || fixed()) return;
    defaults.delete('partyId');
    if (draft.value.partyId === value) return;
    clearDefaults('customer');
    clearDefaults('item', 'customerStyle');
    const item = styles.get(main.value?.itemId ?? '')?.item;
    if (item && value && canReadItem(user, item)) fill(styleDefaults(item, value, read, false).filter(row => row.field === 'customerStyle'), 'item');
  }
  function chooseCustomer(customer: CustomerArchiveVO) {
    if (browser.value !== 'customer' || busy() || !canBrowseCustomer.value) return;
    browser.value = undefined;
    changeCustomer(customer.id);
    draft.value.partyId = customer.id;
    draft.value.partyName = customer.name || undefined;
    fill(customerDefaults(customer, read), 'customer');
  }
  function newLine(): Line {
    const head = main.value;
    if (!production || !head?.itemId || !mayAdd.value || !lineWrite('itemId', {})) return {};
    const row: Line = {
      itemId: head.itemId,
      itemCode: lineView('itemCode') ? head.itemCode : undefined,
      itemName: lineView('itemName') ? head.itemName : undefined,
    };
    const style = styles.get(head.itemId);
    if (style) defaultVariants(row, options.catalog(style.item), lineWrite);
    if (lineWrite('dueDate', row)) row.dueDate = draft.value.deliveryDate || undefined;
    return row;
  }
  function choose(style?: ProductionStyle) {
    if (busy() || !canChoose.value || (style && (browser.value !== 'item' || !canReadItem(user, style.item)))) return;
    browser.value = undefined;
    const row = draft.value;
    const revision = matrixRevision.value;
    const before = main.value?.itemId;
    const session = captureSession();
    const replace = !!before && before !== style?.item.id;
    const snapshot = replace ? JSON.stringify(row.lines) : undefined;
    const linked = () => !!(row.productionBom?.length || row.measurements?.length || row.ratioPlans?.length);
    if (replace && linked()) return message.warning('请先核对并移除关联款号的订单 BOM、分码尺寸或配比方案');
    const apply = () => {
      if (busy() || !canChoose.value || !isCurrentSession(session) || row !== draft.value ||
          revision !== matrixRevision.value || (style && !canReadItem(user, style.item)) ||
          before !== main.value?.itemId || (replace && linked())) return;
      if (replace && snapshot !== JSON.stringify(row.lines)) return message.warning('明细已变化，请重新确认换款');
      matrixRevision.value++;
      clearDefaults('item');
      selected.value = style ? { itemId: style.item.id, itemCode: style.item.code, itemName: style.item.name } : undefined;
      styles.clear();
      if (style) {
        const { item } = style;
        styles.set(item.id, style);
        options.catalog(item);
        fill(styleDefaults(item, customerFilter.value, read, canFill('partyId')), 'item');
      }
      if (replace || !row.lines?.length) row.lines = style ? [newLine()] : [];
    };
    if (replace && row.lines?.length) {
      Modal.confirm({
        title: style ? '更换主款并重新配码？' : '清空主款和配码？',
        content: '将移除本单的 ' + row.lines.length + ' 条配码明细及原款自动带入的资料。手工指定的单头资料会保留。',
        okText: style ? '更换主款' : '清空主款',
        cancelText: '取消',
        onOk: apply,
      });
    } else apply();
  }

  // 历史草稿可保留已停用的色码，仅新增和改色码的行受当前款档案约束。
  function remember(item: Item) {
    if (!production || fixed() || !mayPick() || !canReadItem(user, item) || !canReadPairs(read)) return;
    try {
      const style = productionStyle(item, read);
      styles.set(item.id, style);
      return style.item;
    } catch {
      return;
    }
  }
  function accepts(row: Line, sizeName?: string) {
    if (!production || fixed()) return true;
    const style = styles.get(row.itemId || '');
    return !!style && canReadItem(user, style.item) && style.accepts({ color: row.color, colorCode: row.colorCode, sizeName });
  }
  const showSku = computed(() => production && view('lines') && canReadOrderSku(user));
  function mayEditSku(line: Line) {
    return showSku.value && !fixed() && !draft.value.skuSelectionLocked && mayPick() && canReadPairs(read) &&
      lineWrite('skuId', line) && (!line.id || typeof line.skuRecorded === 'boolean');
  }
  function skuChoices(line: Line) {
    const source = line.itemId && styles.get(line.itemId);
    if (!mayEditSku(line) || !source || !source.skuRows) return [];
    return orderSkuOptions(user, source.item, source.skuRows(line), draft.value.brandId);
  }
  function chooseSku(line: Line, value?: { value: string }) {
    if (busy() || !mayEditSku(line) || !draft.value.lines?.includes(line)) return;
    const selected = value ? skuChoices(line).find(row => row.value === value.value) : undefined;
    if (value && !selected) return message.warning('规格已不可用，请刷新款号后重新选择');
    assignOrderSku(line, selected);
  }
  // 纵向明细和配码矩阵共用同一行对象。换款色码只撤下该行旧选择，保留其他 PO 和交期。
  watch(() => production ? new Map((draft.value.lines || []).map(line => [
    line, JSON.stringify([line.itemId, line.colorCode, line.color, line.sizeName]),
  ])) : undefined, (next, before) => {
    if (!before || !next) return;
    for (const [line, key] of next) {
      if (line.skuId && before.has(line) && before.get(line) !== key && mayEditSku(line)) assignOrderSku(line);
    }
  });
  function changes(initial: Order) {
    return changedVariants(draft.value.lines ?? [], initial.lines ?? []);
  }
  return { browser, show, manual, canChoose, canBrowseCustomer, customerFilter, main, label, mayAdd,
    matrixRevision, open, reset, choose, chooseCustomer, changeCustomer, newLine, remember, accepts, changes, styles,
    showSku, mayEditSku, skuChoices, chooseSku };
}
