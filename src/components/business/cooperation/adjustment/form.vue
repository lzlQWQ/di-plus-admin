<template>
  <RecordPanel
    v-if="draft && document && book && base"
    class="coop-adjustment-panel"
    :open="visible"
    :tracking-ready="visible"
    :title="title"
    :busy="busy"
    :draft="draft"
    :dirty="dirty"
    :change-labels="labels"
    :save-changes="editable ? submit : undefined"
    save-label="提交调整"
    @close="reset"
  >
    <div class="sheet">
      <RecordSection class="sheet-card" title="调整与合同">
        <template #meta>
          <a-tag :color="selected?.status === 'PENDING' ? 'gold' : 'processing'">{{ selected ? states[selected.status] : '当前单据' }}</a-tag>
          <span v-if="view('factoryId')">{{ document.factoryName }}</span>
          <DesignTools :disabled="busy || dirty" :anchors="[{ value: 'record', label: '主记录 · 动态字段' }]" />
          <a-button type="link" class="collapse" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
            {{ collapsed ? '展开单头' : '收起单头' }} <DownOutlined v-if="collapsed" /><UpOutlined v-else />
          </a-button>
        </template>
        <div v-show="!collapsed">
          <a-form :model="draft" layout="vertical" class="head">
            <a-form-item label="调整记录">
              <a-select
                v-model:value="recordId"
                aria-label="调整记录"
                :options="records"
                :disabled="busy || dirty || !book.history.length"
                :dropdown-match-select-width="false"
              />
            </a-form-item>
            <a-form-item v-if="view('extraFee')" label="其他费用（元）" name="extraFee">
              <DecimalNumber
                v-if="editable && access.extraFee"
                v-model:value="draft.extraFee"
                data-change-field="extraFee"
                aria-label="其他费用（元）"
                :disabled="busy"
                :min="0"
                :controls="false"
              />
              <span v-else-if="selected">{{ displayDecimal(selected.oldExtraFee) }} → {{ displayDecimal(selected.extraFee) }}</span>
              <span v-else>{{ displayDecimal(draft.extraFee) }}</span>
            </a-form-item>
            <a-form-item v-if="view('adjustmentReason') && (editable || selected)" class="wide" label="调整原因" name="reason" :required="editable">
              <a-textarea
                v-if="editable"
                v-model:value="draft.reason"
                aria-label="调整原因"
                data-change-field="reason"
                :rows="2"
                :maxlength="300"
                :disabled="busy"
              />
              <span v-else class="read">{{ selected?.reason || '—' }}</span>
            </a-form-item>
          </a-form>
          <span v-if="selected?.updateTime && view('adjustmentTime')" class="hint">最近处理时间 {{ selected.updateTime }}</span>
        </div>
      </RecordSection>
      <section aria-label="调整内容" class="sheet-card">
        <a-tabs v-model:activeKey="tab" size="small">
          <a-tab-pane key="lines" :tab="(selected ? '变更行' : '加工明细') + ' · ' + rows.length" />
          <a-tab-pane v-if="showCrafts" key="crafts" tab="工序计价" />
          <a-tab-pane v-if="view('contractText')" key="contract" tab="合同正文" />
          <a-tab-pane v-if="termColumns.length" key="terms" :tab="'付款分期 · ' + terms.length" />
        </a-tabs>
        <template v-if="tab === 'lines'">
          <p v-if="editable && (access.quantity || access.price)" class="hint">
            目标数量不得低于已占用量，有占用的行不能调价。
            <span v-if="hiddenLimit">部分占用量不可见，提交时由系统核验。</span>
          </p>
          <p v-if="reviewable && !selected?.canApprove" class="hint">审核通过前需有权查看本次变更的全部字段。</p>
          <RecordTable
            :key="recordId"
            row-key="lineId"
            :columns="columns"
            :data-source="rows"
            :scroll="scroll"
            :pagination="false"
            size="small"
            bordered
            data-change-field="lines"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'caption'">{{ caption(record.lineId) }}</template>
              <template v-else-if="column.dataIndex === 'minimum' && record.minimum == null">不可见</template>
              <template v-else-if="column.dataIndex === 'quantity' && editable && access.quantity">
                <DecimalNumber v-model:value="record.quantity" :min="0" :controls="false" :disabled="busy" aria-label="目标数量" />
              </template>
              <template v-else-if="column.dataIndex === 'price'">
                <DecimalNumber
                  v-if="editable && access.price && !occupied(record) && !record.crafts.length"
                  v-model:value="record.price"
                  :min="0"
                  :controls="false"
                  :disabled="busy"
                  aria-label="目标单价"
                />
                <template v-else>{{ displayDecimal(unitPrice(record)) }}</template>
              </template>
              <template v-else-if="column.dataIndex === 'oldQuantity'">{{ displayDecimal(before.get(record.lineId)?.quantity) }}</template>
              <template v-else-if="column.dataIndex === 'oldPrice'">{{ displayDecimal(before.get(record.lineId)?.price) }}</template>
              <template v-else>{{ displayDecimal(record[column.dataIndex]) }}</template>
            </template>
            <template #emptyText>本次未调整加工明细</template>
          </RecordTable>
        </template>
        <template v-else-if="tab === 'crafts' && showCrafts && output">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-select
                v-model:value="outputId"
                class="line-select"
                aria-label="计价产出行"
                :options="outputOptions"
                :dropdown-match-select-width="false"
                :disabled="busy"
              />
              <a-button v-if="editCraft" type="primary" :disabled="busy || output.crafts.length >= 60" @click="output.crafts.push({})">
                <PlusOutlined />添加工序
              </a-button>
              <a-button v-if="editCraft" danger :disabled="busy || !checked.length" @click="remove(output.crafts)">移除所选</a-button>
            </div>
            <div class="table-setting-block">
              <span v-if="view('price')">产出单价 {{ displayDecimal(unitPrice(output)) }}</span>
              <RowSettings v-if="!selected" group="adjustmentCrafts" :disabled="busy || dirty" />
            </div>
          </div>
          <p v-if="editCraft" class="hint">工价合计作为本行单价。移除全部工序后可在加工明细中直接填写单价。</p>
          <RecordTable
            :key="outputId"
            :row-key="rowKey"
            :data-source="output.crafts"
            :columns="craftColumns"
            :row-selection="editCraft ? selection : undefined"
            :scroll="scroll"
            :pagination="false"
            size="small"
            bordered
            data-change-field="lines"
          >
            <template #bodyCell="{ column, record }">
              <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="adjustmentCrafts" :editable="editCraft && !busy" />
              <template v-else-if="column.dataIndex === 'name'">
                <a-input v-if="editCraft" v-model:value="record.name" :maxlength="80" :disabled="busy" aria-label="工序名称" />
                <span v-else>{{ record.name }}</span>
              </template>
              <DecimalNumber v-else-if="editCraft" v-model:value="record.price" :min="0" :controls="false" :disabled="busy" aria-label="工价" />
              <span v-else>{{ displayDecimal(record.price) }}</span>
            </template>
            <template #emptyText>本行无工序拆价</template>
          </RecordTable>
        </template>
        <template v-else-if="tab === 'contract' && view('contractText')">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button
                v-if="templateText && editable && access.contractText"
                :disabled="busy || !!draft.contractText"
                @click="draft.contractText = templateText"
                >带入合同条款</a-button
              >
              <span v-if="view('contractId')">{{ document.contractName }}</span>
            </div>
          </div>
          <a-textarea
            v-if="editable && access.contractText"
            v-model:value="draft.contractText"
            :maxlength="20000"
            :rows="12"
            :disabled="busy"
            aria-label="合同正文"
            data-change-field="contractText"
          />
          <div v-else class="read">{{ (selected ? selected.contractText : draft.contractText) || '暂无合同正文' }}</div>
        </template>
        <template v-else-if="tab === 'terms' && termColumns.length">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button v-if="editTerms" type="primary" :disabled="busy || terms.length >= 60" @click="terms.push({})"
                ><PlusOutlined />添加分期</a-button
              >
              <a-button v-if="editTerms" danger :disabled="busy || !checked.length" @click="remove(terms)">移除所选</a-button>
            </div>
            <div class="table-setting-block">
              <span v-if="view('installmentAmount')">分期合计 {{ total(terms, 'amount') }} 元</span>
              <RowSettings v-if="!selected" group="adjustmentTerms" :disabled="busy || dirty" />
            </div>
          </div>
          <p v-if="editTerms" class="hint">按日期先后填写，最多 60 期。分期合计须等于产出金额加其他费用。</p>
          <RecordTable
            :row-key="rowKey"
            :data-source="terms"
            :columns="termColumns"
            :row-selection="editTerms ? selection : undefined"
            :scroll="scroll"
            :pagination="false"
            size="small"
            bordered
            data-change-field="installments"
          >
            <template #bodyCell="{ column, record }">
              <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="adjustmentTerms" :editable="editTerms && !busy" />
              <template v-else-if="!editTerms">{{
                column.dataIndex === 'amount' ? displayDecimal(record.amount) : record[column.dataIndex] || '—'
              }}</template>
              <a-date-picker
                v-else-if="column.dataIndex === 'date'"
                v-model:value="record.date"
                :disabled="busy"
                value-format="YYYY-MM-DD"
                aria-label="付款日期"
              />
              <DecimalNumber
                v-else-if="column.dataIndex === 'amount'"
                v-model:value="record.amount"
                :min="0"
                :controls="false"
                :disabled="busy"
                aria-label="分期金额"
              />
              <a-input v-else v-model:value="record.note" :maxlength="200" :disabled="busy" aria-label="分期备注" />
            </template>
            <template #emptyText>未安排分期</template>
          </RecordTable>
        </template>
      </section>
    </div>
    <template #footer="{ close }">
      <div class="actions">
        <a-space wrap>
          <a-button :disabled="busy" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="editable"
            type="primary"
            data-design-button="提交调整"
            data-design-key="提交调整"
            :disabled="!dirty"
            :loading="busy"
            @click="submit"
            >提交调整</a-button
          >
          <a-button v-if="reviewable" danger data-design-button="驳回" data-design-key="驳回" :disabled="busy" @click="review('reject')"
            >驳回</a-button
          >
          <a-button
            v-if="reviewable && selected?.canApprove"
            type="primary"
            data-design-button="审核通过"
            data-design-key="审核通过"
            :disabled="busy"
            @click="review('approve')"
            >审核通过</a-button
          >
        </a-space>
        <span v-if="view('totalAmount')">
          总金额
          <template v-if="selected">{{ displayDecimal(selected.oldTotalAmount) }} → </template>
          <strong>{{ displayDecimal(selected ? selected.totalAmount : amount(draft)) }}</strong> 元
        </span>
      </div>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { DownOutlined, PlusOutlined, UpOutlined } from '@ant-design/icons-vue';
  import { Modal, message } from 'ant-design-vue';
  import { can, configs, cooperationApi, labelKey, type DocumentRow } from '/@/api/business/cooperation/cooperation-api';
  import { adjustmentApi } from '/@/api/business/cooperation/adjustment/adjustment-api';
  import type { AdjustmentKind, Adjustments } from '/@/api/business/cooperation/adjustment/adjustment-model';
  import {
    amount,
    adjustmentKind,
    adjustmentSheet,
    initial,
    occupied,
    rights,
    unitPrice,
    validate,
    type Draft,
    type DraftLine,
  } from '/@/components/business/cooperation/adjustment/draft';
  import { text, total } from '/@/components/business/cooperation/components/detail-lines';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import DesignTools from '/@/components/business/design/design-tools.vue';
  import { useDesign } from '/@/components/business/design/page-design';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ kind: AdjustmentKind }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const kind = props.kind;
  const api = adjustmentApi(kind);
  const user = useUserStore();
  const design = useDesign();
  const { designing } = design;
  const rowFields = useRowColumns(design);
  const access = computed(() => rights(kind));
  const view = (key: string) => access.value.view(key);
  const visible = ref(false),
    loading = ref(false),
    busy = ref(false),
    collapsed = ref(false);
  const document = ref<DocumentRow>(),
    book = ref<Adjustments>();
  const draft = ref<Draft>(),
    base = ref<Draft>();
  const tab = ref('lines'),
    recordId = ref(''),
    outputId = ref('');
  const labels = { reason: '调整原因', lines: '加工明细及工序', contractText: '合同正文', installments: '付款分期', extraFee: '其他费用' };
  const states = { APPROVED: '已通过', REJECTED: '已驳回', PENDING: '待审核' };
  const title = computed(() => [configs[kind].title, view('number') && document.value?.number].filter(Boolean).join(' · '));
  const pending = computed(() => book.value?.history.find((item) => item.status === 'PENDING'));
  const selected = computed(() => book.value?.history.find((item) => item.id === recordId.value));
  const records = computed(() => [
    { value: '', label: '当前单据' },
    ...(book.value?.history ?? []).map((item, index, all) => ({
      value: item.id,
      label: ['第 ' + (all.length - index) + ' 次', states[item.status], view('adjustmentTime') && item.createTime].filter(Boolean).join(' · '),
    })),
  ]);
  const editable = computed(() => {
    const a = access.value;
    return (
      visible.value &&
      document.value?.status === 'APPROVED' &&
      !recordId.value &&
      !pending.value &&
      (a.quantity || a.price || a.extraFee || a.contractText || a.installments)
    );
  });
  const reviewable = computed(
    () => visible.value && document.value?.status === 'APPROVED' && selected.value?.status === 'PENDING' && access.value.review
  );
  const templateText = computed(() =>
    view('contractId') && view('contractText') && user.canViewField('basicCovenant', 'covenant') ? book.value?.contractTemplate ?? '' : ''
  );
  const dirty = computed(() => editable.value && draftValue(draft.value) !== draftValue(base.value));
  const origin = computed(() => new Map(document.value?.lines?.map((row, i) => [row.id, { row, index: i + 1 }])));
  function caption(id: Id) {
    const source = origin.value.get(id);
    if (!source) return '原明细已变更';
    const { row, index } = source;
    return [
      index + ' · ' + (row.lineType === 'BOM' ? '用料' : '产出'),
      ...['styleId', 'materialId', 'po', 'color', 'size', 'spec'].filter(view).map((key) => text(row[labelKey(key)])),
    ]
      .filter(Boolean)
      .join(' / ');
  }
  const before = computed(() => {
    if (!selected.value) return new Map(base.value?.lines.map((row) => [row.lineId, row]));
    return new Map(selected.value.lines.map((row) => [row.lineId, { quantity: row.oldQuantity, price: row.oldPrice }]));
  });
  const rows = computed<DraftLine[]>(() =>
    selected.value
      ? selected.value.lines.map((item) => ({
          lineId: item.lineId,
          lineType: text(origin.value.get(item.lineId)?.row.lineType) ?? '',
          price: item.price,
          quantity: item.quantity,
          crafts: item.crafts ?? [],
        }))
      : draft.value?.lines ?? []
  );
  const hiddenLimit = computed(() => rows.value.some((row) => row.minimum == null));
  const columns = computed(() => [
    { title: '原单行 / 款色码或物料', dataIndex: 'caption', width: 252, fixed: 'left' },
    { title: '原数量', dataIndex: 'oldQuantity', width: 120 },
    ...(!selected.value && view('available') ? [{ title: '已占用量', dataIndex: 'minimum', width: 120 }] : []),
    { title: '目标数量', dataIndex: 'quantity' },
    ...(view('price')
      ? [
          { title: '原单价', dataIndex: 'oldPrice', width: 120 },
          { title: '目标单价', dataIndex: 'price' },
        ]
      : []),
  ]);
  const outputs = computed(() => rows.value.filter((row) => row.lineType === 'OUTPUT'));
  const outputOptions = computed(() => outputs.value.map((row) => ({ value: row.lineId, label: caption(row.lineId) })));
  const output = computed(() => outputs.value.find((row) => row.lineId === outputId.value));
  const craftColumns = computed(() => [
    ...(view('craftName') ? [{ title: '工序名称', dataIndex: 'name', width: 250 }] : []),
    ...(view('craftPrice') ? [{ title: '工价（元）', dataIndex: 'price' }] : []),
    ...rowFields.columns('adjustmentCrafts'),
  ]);
  const showCrafts = computed(() => craftColumns.value.length > 0 && outputs.value.length > 0);
  const editCraft = computed(() => editable.value && access.value.crafts && !!output.value && !occupied(output.value));
  const termColumns = computed(() => [
    ...(view('installmentDate') ? [{ title: '付款日期', dataIndex: 'date', width: 176 }] : []),
    ...(view('installmentAmount') ? [{ title: '分期金额（元）', dataIndex: 'amount' }] : []),
    ...(view('installmentNote') ? [{ title: '分期备注', dataIndex: 'note', width: 228 }] : []),
    ...rowFields.columns('adjustmentTerms'),
  ]);
  const terms = computed(() => (selected.value ? selected.value.installments : draft.value?.installments) ?? []);
  const editTerms = computed(() => editable.value && access.value.installments);
  const sheet = computed(() => (draft.value && !selected.value ? { id: document.value?.id, ...adjustmentSheet(draft.value) } : {}));
  provideRowSheet(
    () => sheet.value,
    (group) =>
      can(kind, 'update') &&
      !busy.value &&
      !dirty.value &&
      (group === 'adjustmentCrafts' ? editCraft.value : group === 'adjustmentTerms' && editTerms.value),
    () => base.value && adjustmentSheet(base.value)
  );
  const scroll = computed(() => ({ x: 'max-content', y: collapsed.value ? 'max(260px,calc(100dvh - 350px))' : 'max(240px,calc(100dvh - 520px))' }));
  const checked = ref<number[]>([]);
  const selection = computed(() => ({
    selectedRowKeys: checked.value,
    onChange: (keys: number[]) => {
      checked.value = keys;
    },
  }));
  let sequence = 0;
  const keys = new WeakMap<object, number>();
  function rowKey(row: object) {
    if (!keys.has(row)) keys.set(row, ++sequence);
    return keys.get(row)!;
  }
  function remove(list: object[]) {
    if (busy.value || !editable.value || !checked.value.length) return;
    for (let index = list.length - 1; index >= 0; index--) if (checked.value.includes(rowKey(list[index]))) list.splice(index, 1);
    checked.value = [];
  }
  watch(recordId, () => {
    tab.value = 'lines';
    outputId.value = outputs.value[0]?.lineId ?? '';
  });
  watch([tab, outputId], () => {
    checked.value = [];
  });
  let session = captureSession();
  let epoch = 0;
  let confirmation: ReturnType<typeof Modal.confirm> | undefined;
  function reset() {
    epoch++;
    if (visible.value) designing.value = false;
    confirmation?.destroy();
    confirmation = undefined;
    visible.value = loading.value = busy.value = collapsed.value = false;
    draft.value = base.value = undefined;
    document.value = book.value = undefined;
    checked.value = [];
    tab.value = 'lines';
    outputId.value = recordId.value = '';
  }
  function current(token: number) {
    return token === epoch && isCurrentSession(session) && !!adjustmentKind(kind);
  }
  async function open(id: Id) {
    if (visible.value || loading.value || busy.value || !adjustmentKind(kind)) return;
    const token = ++epoch;
    session = captureSession();
    loading.value = true;
    try {
      const [{ data: original }, { data }] = await Promise.all([cooperationApi(kind).detail(id), api.history(id)]);
      if (!current(token)) return;
      if (
        original.id !== id ||
        original.version == null ||
        original.version !== data.version ||
        !['APPROVED', 'VOID'].includes(original.status ?? '')
      ) {
        message.warning('原单状态或版本已变化，请重新打开');
        emit('reloadList');
        return;
      }
      base.value = initial(original, data, access.value);
      draft.value = initial(original, data, access.value);
      document.value = original;
      book.value = data;
      recordId.value = pending.value?.id ?? '';
      outputId.value = outputs.value[0]?.lineId ?? '';
      visible.value = true;
    } catch {
      if (current(token)) reset();
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function submit() {
    return write('submit');
  }
  function review(action: 'approve' | 'reject') {
    if (!reviewable.value || busy.value || confirmation || !current(epoch)) return;
    const id = recordId.value;
    confirmation = Modal.confirm({
      title: action === 'approve' ? '审核通过并更新原加工单？' : '驳回本次调整申请？',
      okText: action === 'approve' ? '审核通过' : '驳回',
      cancelText: '取消',
      okButtonProps: { danger: action === 'reject' },
      onOk: () => (id === recordId.value ? write(action) : undefined),
      afterClose: () => {
        confirmation = undefined;
      },
    });
  }
  async function write(action: 'submit' | 'approve' | 'reject') {
    const original = document.value;
    if (designing.value || busy.value || !current(epoch) || !original?.id || original.version == null || !base.value || !draft.value) return;
    const token = epoch;
    busy.value = true;
    try {
      if (action === 'submit') {
        if (!editable.value || !dirty.value) return;
        const validated = validate(original, base.value, draft.value, access.value, rowFields);
        if ('error' in validated) {
          tab.value = validated.tab;
          if (validated.lineId) outputId.value = validated.lineId;
          collapsed.value = false;
          message.warning(validated.error);
          return;
        }
        await api.submit(validated.body);
      } else {
        if (!reviewable.value || !selected.value || (action === 'approve' && !selected.value.canApprove)) return;
        await api.review(action, { id: original.id, version: original.version, adjustmentId: selected.value.id });
      }
      if (!current(token)) return;
      message.success({ submit: '调整申请已提交，等待审核', approve: '调整已生效', reject: '调整已驳回' }[action]);
      reset();
      emit('reloadList');
    } catch (error) {
      if (!current(token)) return;
      const failure = error as { data?: { code?: number }; response?: { status?: number } };
      if ((failure?.data?.code == null && failure?.response?.status !== 403) || failure?.data?.code === 30038) {
        reset();
        emit('reloadList');
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  watch(() => [user.loginStamp, user.permissionsReady, user.permissionVersion, user.fieldPermissionMap, access.value], reset);
  onBeforeUnmount(reset);
  defineExpose({ open, visible, loading });
</script>
<style scoped lang="less">
  :global(.record-panel.coop-adjustment-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.coop-adjustment-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .sheet-card {
    min-width: 0;
    padding: 12px;
    background: var(--di-surface);
    border: 1px solid var(--di-line);
    border-radius: var(--ant-border-radius-lg, 8px);
  }
  .sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
    font-variant-numeric: tabular-nums;
  }
  .collapse {
    margin-left: auto;
  }
  .head {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(316px, 100%), 1fr));
    gap: 8px 16px;
    .ant-form-item {
      min-width: 0;
      margin: 0;
    }
    .wide {
      grid-column: 1 / -1;
    }
  }
  .sheet :deep(.ant-input-number),
  .sheet :deep(.ant-picker) {
    width: 100%;
  }
  .line-select {
    width: min(288px, 100%);
  }
  .hint {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .read {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .table-btn-block,
  .table-operate-block,
  .table-setting-block,
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .table-btn-block,
  .actions {
    justify-content: space-between;
  }
  .table-btn-block {
    margin-bottom: 12px;
  }
  .actions {
    width: 100%;
  }
</style>
