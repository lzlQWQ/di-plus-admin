<template>
  <a-button v-if="allowed" data-design-button="批量报价" :disabled="disabled || !targets.length || busy" @click="start">批量报价</a-button>
  <RecordPanel
    :open="open"
    title="批量报价"
    :initial-dock-width="1120"
    :busy="busy"
    :dirty="dirty"
    :draft="{ common, entries }"
    :save-changes="uncertain ? undefined : submit"
    save-label="生成报价草稿"
    @close="close"
  >
    <div v-if="current" class="batch">
      <a-alert v-if="uncertain" type="warning" show-icon :message="uncertain" />
      <div class="shared">
        <a-form layout="vertical" class="fields">
          <a-form-item v-for="k in sharedKeys" :key="k" :label="captions[k]" required>
            <SampleField
              kind="quote"
              :field="k"
              :label="captions[k]"
              :row="common"
              :readonly="locked"
              @change="(v?: string, label?: string) => assign(common, k, v, label)"
            />
          </a-form-item>
        </a-form>
        <span>共 {{ entries.length }} 款，每款生成一张独立草稿。客户、日期和单头动态字段共用。</span>
      </div>
      <InlineFields v-if="extra.visible.value.length || extra.problem.value" :disabled="locked" :unsaved="true" />
      <a-tabs :active-key="active" size="small" @change="(value: string | number) => (active = Number(value))">
        <a-tab-pane v-for="(entry, i) in entries" :key="i" :tab="entry.code + ' · ' + entry.quote.lines.length + ' 行'" />
      </a-tabs>
      <div class="section">
        <strong>{{ current.code }} · {{ current.name }}</strong>
        <QuoteMaterials
          :id="current.quote.styleId"
          :loss="write('lossRate')"
          :color-name="String(current.quote.color || '')"
          :size-name="String(current.quote.size || '')"
          :disabled="locked"
          :lines="current.quote.lines"
          :spec="write('spec')"
          :note="write('lineRemark')"
          @append="append"
          @refresh="refreshMaterials"
        />
        <a-button danger :disabled="locked || !selected.length" @click="removeSelected">移除所选{{ selected.length ? '（' + selected.length + '）' : '' }}</a-button>
        <span>先选款色、款码，再带入用料。清空明细后可重新选色码。</span>
        <strong v-if="user.canViewField('sampleQuote', 'amount')" class="total">预计报价 {{ previewAmount(current.quote) ?? '—' }} 元</strong>
      </div>
      <a-form layout="vertical" class="fields" :key="'fields-' + current.quote.styleId">
        <a-form-item v-for="key in styleKeys" :key="key" :label="captions[key]" :required="required(key)">
          <SampleField
            kind="quote"
            :field="key"
            :row="current.quote"
            :label="captions[key]"
            :parent="current.quote.styleId"
            :readonly="locked || (['color', 'size'].includes(key) && !!current.quote.lines.length)"
            @change="(value?: string) => (current.quote[key] = value)"
          />
        </a-form-item>
      </a-form>
      <RecordTable
        :table-id="TABLE_ID_CONST.EMBEDDED.SAMPLE_QUOTES"
        :key="'lines-' + current.quote.styleId"
        :columns="columns"
        :data-source="current.quote.lines"
        :row-key="rowKey"
        :row-selection="selection"
        size="small"
        bordered
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'max(225px, calc(100dvh - 530px))' }"
      >
        <template #bodyCell="{ column, record }">
          <span v-if="column.dataIndex === 'materialId'">{{ record.materialName }}</span>
          <RowCell v-else-if="column.dynamic" :rows="[record]" :item="column.dynamic" group="lines" :editable="!locked" />
          <SampleField
            v-else
            kind="quote"
            :field="column.dataIndex"
            :label="captions[column.dataIndex]"
            :row="record"
            :readonly="locked"
            @change="(v?: string) => (record[column.dataIndex] = v)"
          />
        </template>
      </RecordTable>
    </div>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy" @click="leave">{{ uncertain ? '关闭' : '取消' }}</a-button>
        <a-button type="primary" :disabled="locked" :loading="busy" @click="submit">生成 {{ entries.length }} 张报价草稿</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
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
  import { invalidDecimal, previewAmount } from './quote-actions';

  const props = defineProps<{ targets: Item[]; disabled: boolean }>();
  type Entry = { code?: string; name?: string; styleVersion: number; quote: DocumentRow & { styleId: string; lines: Line[] } };
  const user = useUserStore();
  const sharedKeys = ['customerId', 'date'];
  const fixed = [...sharedKeys, 'styleId', 'lines', 'materialId', 'quantity', 'price'];
  const write = (k: string) => user.canViewField('sampleQuote', k) && user.canEditField('sampleQuoteCreate', k);
  const allowed = computed(
    () =>
      user.permissionsReady &&
      ['sample:quote:query', 'sample:quote:batchCreate', 'sample:quote:add', 'product:item:query', 'customer:archive:query'].every((k) =>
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
  const open = ref(false),
    busy = ref(false),
    uncertain = ref(''),
    initial = ref(''),
    common = ref<Line>({}),
    entries = ref<Entry[]>([]),
    active = ref(0);
  const current = computed(() => entries.value[active.value]);
  const extra = useInlineFields('sampleQuote'),
    cols = useRowColumns(extra.design);
  provideRowSheet(
    () => current.value?.quote ?? {},
    () => write('lines')
  );
  const dirty = computed(
    () => open.value && !uncertain.value && (extra.dirty.value || initial.value !== JSON.stringify([common.value, entries.value]))
  );
  const locked = computed(() => busy.value || !!uncertain.value || !allowed.value || !extra.ready.value);
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const required = (key: string) => fixed.includes(key) || !!appearance.value?.requiredFields?.includes(key);
  const styleKeys = computed(() =>
    ['color', 'size', 'laborCost', 'otherCost', 'profitRate', 'remark'].filter((k) => write(k) && extra.design.shown(k))
  );
  const lineKeys = computed(() => ['materialId', 'spec', 'quantity', 'lossRate', 'price', 'lineRemark'].filter(write));
  const columns = computed(() => [
    ...lineKeys.value.map((k) => ({
      dataIndex: k,
      title: captions[k] + (required(k) ? ' *' : ''),
      ...detailHeader(numeric.has(k), (row: Line) => row[labelKey(k)]),
      width: k === 'materialId' ? 250 : 160,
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
  const selection = computed(() => ({
    selectedRowKeys: selected.value,
    getCheckboxProps: () => ({ disabled: locked.value }),
    onChange(ids: number[]) {
      if (!locked.value) selected.value = ids;
    },
  }));
  watch(current, () => (selected.value = []));
  function removeSelected() {
    if (locked.value || !current.value || !selected.value.length) return;
    const ids = new Set(selected.value);
    current.value.quote.lines = current.value.quote.lines.filter((line) => !ids.has(rowKey(line)));
    selected.value = [];
  }
  function assign(row: Line, key: string, value?: string, label?: string) {
    row[key] = value;
    if (key.endsWith('Id')) row[labelKey(key)] = label;
  }
  function close() {
    open.value = false;
    entries.value = [];
    common.value = {};
    extra.reset();
  }
  watch(() => user.permissionVersion, close);
  onBeforeUnmount(close);
  async function start() {
    if (!allowed.value || busy.value || props.disabled || !props.targets.length) return;
    if (props.targets.length > 20) return message.warning('一次最多选择 20 款');
    if (props.targets.some((t) => t.ownerSetId || t.disabledFlag || t.version == null)) return message.warning('请选择已启用的独立款号或套装');
    session = captureSession();
    active.value = 0;
    common.value = { date: dayjs().format('YYYY-MM-DD') };
    entries.value = props.targets.map((t) => ({ code: t.code, name: t.name, styleVersion: t.version, quote: { styleId: t.id, lines: [] } }));
    initial.value = JSON.stringify([common.value, entries.value]);
    uncertain.value = '';
    open.value = true;
    await extra.load();
  }
  function refreshMaterials(lines: Line[]) {
    if (!current.value || locked.value || !isCurrentSession(session) || !['lossRate', 'quantity', 'spec', 'lines', 'price'].every(write)) return;
    current.value.quote.lines = lines;
    selected.value = [];
  }
  function append(lines: Line[]) {
    if (locked.value || !current.value) return;
    const target = current.value.quote.lines;
    if (entries.value.reduce((n, e) => n + e.quote.lines.length, 0) + lines.length > 500) return message.warning('本批次合计最多 500 行用料');
    target.push(...lines);
  }
  function validate(quote: DocumentRow) {
    const keys = [...sharedKeys, 'styleId', ...styleKeys.value];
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
      if (row.lossRate != null && row.lossRate !== '' && (invalidDecimal(row.lossRate) || Number(row.lossRate) > 100))
        return '第 ' + (index + 1) + ' 行损耗率须在 0 到 100 之间';
      if (invalidDecimal(row.quantity, true) || invalidDecimal(row.price))
        return '第 ' + (index + 1) + ' 行数量须大于零，单价须为非负数，最多 18 位整数和 8 位小数';
    }
    return cols.missing(quote, undefined, () => true)?.message;
  }
  async function submit() {
    if (!open.value || !entries.value.length || locked.value || !isCurrentSession(session) || !extra.validate()) return;
    const body: QuoteDraft[] = [];
    for (const [index, entry] of entries.value.entries()) {
      const row = { ...entry.quote, ...common.value };
      const error = validate(row);
      if (error) {
        active.value = index;
        message.warning(entry.code + ' · ' + error);
        return;
      }
      const lines = entry.quote.lines.map((line) => changes(line, undefined, lineKeys.value));
      cols.prepare('lines', row, undefined, lines);
      body.push({
        styleVersion: entry.styleVersion,
        quote: extra.attach({ ...changes(row, undefined, [...sharedKeys, 'styleId', ...styleKeys.value]), lines }),
      });
    }
    busy.value = true;
    try {
      const result = await quoteBatchApi.create(body);
      if (!isCurrentSession(session) || !open.value) return;
      message.success('已生成 ' + result.data.length + ' 张草稿，请到报价单核对并审核');
      close();
    } catch (e) {
      if (!isCurrentSession(session) || !open.value) return;
      const { code } = readSaveFailure(e);
      if (!code || code === 30004) uncertain.value = '提交结果未确认，请关闭并到报价单核对，避免重复制单。';
      else if ([30038, 30002, 30005].includes(code)) uncertain.value = '数据或权限已变化，请关闭窗口后重新查询';
    } finally {
      busy.value = false;
    }
  }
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
  .section span {
    color: var(--ant-color-text-secondary);
  }
  .total {
    margin-inline-start: auto;
    color: var(--ant-color-primary);
  }
  .fields {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(min(152px, 100%), 1fr));
  }
  .fields :deep(.ant-form-item),
  .batch :deep(.ant-tabs-nav) {
    margin-bottom: 0;
  }
</style>
