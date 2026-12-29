<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="draft.number || '进出口发票与费用申请'"
    :busy="busy"
    :navigation="old ? props.navigation : undefined"
    :dirty="dirty"
    :draft="{ ...draft, extensions: extra.design.values.value }"
    :change-labels="labels"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    @close="close"
  >
    <div class="trade-sheet">
      <RecordSection title="单据信息">
        <template #meta
          ><a-tag v-if="view('status') && draft.status" color="processing">{{ draft.status }}</a-tag></template
        >
        <a-form layout="vertical" :model="draft" :disabled="busy">
          <a-row :gutter="16">
            <a-col v-if="view('kind')" :xs="24" :md="12" :xl="8">
              <a-form-item label="业务类型" required>
                <a-select :value="draft.kind" :disabled="!!old || !write('kind')" @change="changeKind">
                  <a-select-option v-for="kind in allowedKinds" :key="kind" :value="kind">{{ kind }}</a-select-option>
                </a-select>
              </a-form-item>
            </a-col>
            <a-col v-if="(draft.kind !== '费用申请' || canWorkshop) && view('sourceNumber') && view('sourceId')" :xs="24" :md="12" :xl="8">
              <a-form-item
                :label="invoice ? '销售出库单' : draft.kind === '费用申请' ? '车间检验任务' : '采购入库单'"
                :required="draft.kind !== '费用申请'"
              >
                <a-input-group compact>
                  <a-input
                    :value="draft.sourceNumber"
                    readonly
                    :style="{ width: old ? '100%' : 'calc(100% - 112px)' }"
                    :placeholder="draft.kind === '费用申请' ? '可选车间检验任务' : '请选择已过账来源'"
                  />
                  <a-button v-if="!old && can('source') && write('sourceId')" @click="openSource">{{
                    invoice ? '选择待开票' : draft.kind === '费用申请' ? '选择检验单' : '选择入库单'
                  }}</a-button>
                </a-input-group>
              </a-form-item>
            </a-col>
            <a-col v-if="view('goods') && draft.kind !== '费用申请'" :xs="24" :md="12" :xl="8"
              ><a-form-item label="货品或批次">{{ draft.goods || '—' }}</a-form-item></a-col
            >
            <a-col v-for="key in info" :key="key" :xs="12" :md="8" :xl="6">
              <a-form-item :label="labels[key]">{{ displayDecimal(draft[key]) }}</a-form-item>
            </a-col>
            <a-col v-if="invoice && view('declarePrice')" :xs="12" :md="8" :xl="6">
              <a-form-item required label="申报价">
                <a-input-number
                  v-model:value="draft.declarePrice"
                  :disabled="!write('declarePrice')"
                  :formatter="decimalInput"
                  :precision="6"
                  :string-mode="true"
                  :min="0"
                  class="full"
                />
              </a-form-item>
            </a-col>
            <a-col v-if="invoice && view('verified') && old" :xs="12" :md="8" :xl="6"
              ><a-form-item label="核价">{{ draft.verified == null ? '—' : draft.verified ? '已核价' : '待核价' }}</a-form-item></a-col
            >
            <a-col v-if="view('feeName') && view('feeId')" :xs="24" :md="12" :xl="8">
              <a-form-item :required="!invoice" :label="feeLabel">
                <CommonSelect
                  v-if="write('feeId') && canFee"
                  v-model:value="draft.feeId"
                  type="basicTrade"
                  allow-clear
                  :historical-labels="old?.feeId && old.feeName ? { [old.feeId]: old.feeName } : {}"
                  :placeholder="'请选择' + feeLabel"
                />
                <span v-else>{{ draft.feeName || '—' }}</span>
              </a-form-item>
            </a-col>
            <a-col v-if="view('feeAmount')" :xs="24" :md="12" :xl="8">
              <a-form-item :required="!invoice || !!draft.feeId" label="费用金额">
                <a-input-number
                  v-model:value="draft.feeAmount"
                  :disabled="!write('feeAmount') || !canFee"
                  :formatter="decimalInput"
                  :precision="2"
                  :string-mode="true"
                  class="full"
                  :min="0"
                />
              </a-form-item>
            </a-col>
            <a-col v-if="view('voucher')" :xs="24" :md="12" :xl="8">
              <a-form-item label="凭证编号"
                ><a-input
                  v-model:value.trim="draft.voucher"
                  :maxlength="100"
                  :disabled="!write('voucher')"
                  :placeholder="draft.kind === '费用申请' ? '确认申请前请填写凭证编号' : '凭证编号'"
              /></a-form-item>
            </a-col>
            <a-col v-if="view('remark')" :xs="24">
              <a-form-item label="事由" :required="draft.kind === '费用申请'"
                ><a-textarea
                  v-model:value="draft.remark"
                  :disabled="!write('remark')"
                  :maxlength="500"
                  :auto-size="{ minRows: 2, maxRows: 5 }"
                  :placeholder="invoice ? '申报价与原价不同时请填写差异说明' : '填写申请事由'"
              /></a-form-item>
            </a-col>
            <a-col v-if="view('expenseNumber') && draft.expenseNumber" :span="24"
              ><a-form-item label="关联异常费用单">{{ draft.expenseNumber }}</a-form-item></a-col
            >
            <a-col v-if="view('reason') && draft.reason" :span="24"><a-alert :message="'退回原因 ' + draft.reason" type="warning" show-icon /></a-col>
          </a-row>
          <InlineFields :disabled="!editable || busy" :unsaved="dirty || busy" />
        </a-form>
      </RecordSection>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">取消</a-button>
        <a-button v-if="editable" type="primary" :disabled="!!old && !dirty" :loading="busy" @click="save">保存</a-button>
        <a-button
          v-for="action in operations"
          :key="action"
          :disabled="busy || dirty"
          :danger="['void', 'reject'].includes(action)"
          @click="openReview(action)"
          >{{ actions[action] }}</a-button
        >
      </a-space>
    </template>
    <a-modal
      v-model:open="sourceOpen"
      :title="invoice ? '待开票出库货品' : draft.kind === '费用申请' ? '已确认或已出结果的车间检验' : '已过账采购入库批次'"
      :width="900"
      :footer="null"
    >
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-radio-group v-if="draft.kind === '费用申请'" v-model:value="qualityStatus" button-style="solid" aria-label="检验状态" @change="lookup">
            <a-radio-button value="CONFIRMED">已确认</a-radio-button>
            <a-radio-button value="RESULT">已出结果</a-radio-button>
          </a-radio-group>
          <a-input
            v-model:value="search"
            allow-clear
            :placeholder="draft.kind === '费用申请' ? '检验单号' : '单号、货品或批次'"
            :maxlength="100"
            @press-enter="lookup"
          />
          <a-button type="primary" :loading="searching" @click="lookup">查询</a-button>
          <a-button
            @click="
              search = '';
              qualityStatus = 'CONFIRMED';
              lookup();
            "
            >重置</a-button
          >
        </div>
        <div class="table-setting-block">
          <TableOperator v-model="sourceColumns" :table-id="TABLE_ID_CONST.BUSINESS.TRADE_FEE_SOURCE" :refresh="lookup" :show-fullscreen="false" />
        </div>
      </div>
      <RecordTable
        :columns="sourceColumns"
        :data-source="candidates"
        :row-key="invoice ? 'sourceLineId' : 'sourceId'"
        :loading="searching"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 360 }"
        size="small"
        bordered
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'sourceNumber'" @click="selectSource(record)">{{ text }}</a>
          <span v-else-if="column.dataIndex === 'quantity' || column.dataIndex === 'price'">{{ displayDecimal(text) }}</span>
        </template>
      </RecordTable>
      <div v-if="draft.kind === '费用申请'" class="query-table-page">
        <span>点击检验单号带入</span>
        <a-pagination
          :current="qualityPage"
          :page-size="qualitySize"
          :total="qualityTotal"
          :disabled="searching"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="qualityCandidates"
        />
      </div>
      <span v-else>点击来源单号带入。最多显示 100 条，请按单号缩小范围。</span>
    </a-modal>
    <a-modal :open="!!review" :title="review ? actions[review] : ''" :closable="!busy" :mask-closable="false" @cancel="review = undefined">
      <p>{{ reviewText }}</p>
      <a-textarea v-if="review === 'reject'" v-model:value="operation.reason" placeholder="请填写退回原因" :maxlength="300" />
      <a-form v-if="showTransfer" layout="vertical" :model="operation">
        <a-form-item label="供应商"
          ><CommonSelect
            v-model:value="operation.partnerId"
            type="finance"
            :params="{ financeKind: 'payableexpense', financeField: 'partnerId', partnerType: 'SUPPLIER' }"
            remote-search
            :historical-labels="{}"
        /></a-form-item>
        <a-form-item label="币种"
          ><CommonSelect
            v-model:value="operation.currencyId"
            type="finance"
            :params="{ financeKind: 'payableexpense', financeField: 'currencyId' }"
            remote-search
            :historical-labels="{}"
        /></a-form-item>
        <a-form-item label="汇率"
          ><a-input-number v-model:value="operation.exchangeRate" :string-mode="true" :precision="6" :min="0" :formatter="decimalInput"
        /></a-form-item>
        <a-form-item label="科目"
          ><CommonSelect
            v-model:value="operation.subjectId"
            type="finance"
            :params="{ financeKind: 'payableexpense', financeField: 'subjectId' }"
            remote-search
            :historical-labels="{}"
        /></a-form-item>
      </a-form>
      <template #footer>
        <div class="foot">
          <a-space
            ><a-button :disabled="busy" @click="review = undefined">取消</a-button
            ><a-button type="primary" :loading="busy" @click="execute">确定</a-button></a-space
          >
        </div>
      </template>
    </a-modal>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import type { Id } from '/@/types/id';
  import { displayDecimal, decimalInput } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { tradeFeeApi as api } from '/@/api/business/finance/tradefee/tradefee-api';
  import { workshopApi } from '/@/api/business/quality/workshop/workshop-api';
  import {
    kinds,
    available,
    actions,
    labels,
    patch,
    type Review,
    type FeeRow,
    type FeeSource,
    type FeeReview,
  } from '/@/api/business/finance/tradefee/tradefee-model';

  const props = defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const extra = useInlineFields('financeTradeFee');
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const visible = ref(false),
    busy = ref(false),
    searching = ref(false),
    sourceOpen = ref(false);
  const old = ref<FeeRow>(),
    draft = ref<Partial<FeeRow>>({});
  const initial = ref('');
  const search = ref(''),
    candidates = ref<FeeSource[]>([]);
  const review = ref<Review>();
  const operation = ref<Partial<FeeReview>>({});
  const qualityPage = ref(1),
    qualitySize = ref(PAGE_SIZE),
    qualityTotal = ref(0);
  const qualityStatus = ref('CONFIRMED'),
    qualityKeyword = ref('');
  const sourceColumns = ref<{ title: string; dataIndex: string; width: number }[]>([]);
  const can = (key: string) => user.permissionsReady && user.hasPermission('finance:tradefee:' + key);
  const view = (key: string) => user.canViewField('financeTradeFee', key);
  const canWorkshop = computed(
    () =>
      user.hasPermission('quality:workshop:query') && view('quantity') && (old.value ? !!draft.value.sourceId : can('source') && write('sourceId'))
  );
  const canFee = computed(
    () => user.hasPermission('basic:trade:query') && ['tradeKind', 'name', 'price', 'unit'].every((k) => user.canViewField('basicTrade', k))
  );
  const dirty = computed(() => visible.value && (initial.value !== JSON.stringify(draft.value) || extra.dirty.value));
  const editable = computed(
    () =>
      can('query') &&
      view('status') &&
      view('kind') &&
      (old.value ? can('update') && ['草稿', '已退回'].includes(old.value.status ?? '') : can('add'))
  );
  const write = (key: string) =>
    editable.value &&
    view(key) &&
    user.canEditField(old.value ? 'financeTradeFee' : 'financeTradeFeeCreate', key) &&
    (key !== 'declarePrice' || !old.value || can('refresh'));
  const allowedKinds = computed(() =>
    old.value
      ? [old.value.kind ?? '']
      : kinds.filter((kind) => {
          if (kind === '出口发票')
            return (
              can('source') &&
              write('sourceId') &&
              write('sourceLineId') &&
              ['sourceNumber', 'goods', 'quantity', 'price', 'declarePrice'].every(view)
            );
          if (!canFee.value || !write('feeId') || !write('feeAmount') || !view('feeName')) return false;
          return kind === '进口费用' ? can('source') && write('sourceId') && ['sourceNumber', 'goods', 'quantity'].every(view) : write('remark');
        })
  );
  const invoice = computed(() => draft.value.kind === '出口发票');
  const info = computed(() =>
    (['quantity', 'price', 'amount'] as const).filter((k) => view(k) && (invoice.value || (k === 'quantity' && !!draft.value.sourceId)))
  );
  const feeLabel = computed(() => (invoice.value ? '出口费用' : draft.value.kind === '进口费用' ? '进口费用' : '外贸费用'));
  const transferAccess = computed(
    () =>
      can('convert') &&
      user.hasPermission('finance:payableexpense:query') &&
      user.hasPermission('finance:payableexpense:add') &&
      ['partnerId', 'currencyId', 'subjectId', 'exchangeRate', 'amount', 'reason', 'date', 'partnerType', 'lines'].every(
        (k) => user.canViewField('financePayableexpense', k) && user.canEditField('financePayableexpenseCreate', k)
      )
  );
  const operations = computed(() =>
    old.value && view('kind') && view('status')
      ? available(old.value).filter(
          (k) =>
            can(k) &&
            (k !== 'reject' || (user.canEditField('financeTradeFee', 'reason') && (old.value?.status !== '已审核' || can('finance')))) &&
            (k !== 'refresh' || user.canEditField('financeTradeFee', 'declarePrice')) &&
            (k !== 'convert' || transferAccess.value)
        )
      : []
  );
  const showTransfer = computed(
    () => transferAccess.value && (review.value === 'convert' || (review.value === 'approve' && invoice.value && !!draft.value.feeId))
  );
  const reviewText = computed(() => {
    if (review.value === 'convert') return '按当前费用金额生成一张应付异常费用草稿。';
    if (review.value === 'approve' && invoice.value && draft.value.feeId) return '公司开启审核转费用时，请一并填写目标资料。仅生成应付异常费用草稿。';
    if (review.value === 'refresh') return '将以原出库单价覆盖申报价，需要重新核价。';
    if (review.value?.startsWith('un') && draft.value.expenseId) return '将一并作废尚未修改的异常费用草稿。已处理的目标单据需先撤销。';
    return review.value ? '确定' + actions[review.value] + '当前单据？' : '';
  });
  let session = captureSession(),
    epoch = 0,
    lookupToken = 0;
  function changeKind(kind: string) {
    if (old.value || !allowedKinds.value.includes(kind)) return;
    draft.value = { kind, remark: draft.value.remark, voucher: draft.value.voucher };
    candidates.value = [];
  }
  function close() {
    ++epoch;
    ++lookupToken;
    visible.value = false;
    busy.value = false;
    sourceOpen.value = false;
    review.value = undefined;
    candidates.value = [];
    old.value = undefined;
    draft.value = {};
    operation.value = {};
  }
  async function requestClose() {
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function showModal(id?: Id) {
    if (busy.value || !can('query') || (visible.value && !(await requestClose()))) return;
    const token = ++epoch;
    session = captureSession();
    busy.value = true;
    try {
      const row = id ? await api.detail(id) : undefined;
      if (token !== epoch || !isCurrentSession(session)) return;
      old.value = row;
      if (!id && (!write('kind') || !allowedKinds.value.length)) {
        message.warning('缺少业务类型、来源或费用项目的新增权限，请先核对授权');
        return;
      }
      await extra.load(row?.id, row?.version, false, row, editable.value);
      if (token !== epoch || !isCurrentSession(session)) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面配置未就绪');
        return;
      }
      draft.value = row ? { ...row } : { kind: allowedKinds.value[0] };
      initial.value = JSON.stringify(draft.value);
      visible.value = true;
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function openSource() {
    if (!write('sourceId') || !can('source')) return;
    search.value = '';
    qualityStatus.value = 'CONFIRMED';
    qualityTotal.value = 0;
    sourceOpen.value = true;
    sourceColumns.value = ['sourceNumber', 'goods', 'quantity', ...(invoice.value ? ['price'] : [])]
      .filter(view)
      .map((dataIndex) => ({ dataIndex, title: labels[dataIndex], width: dataIndex === 'goods' ? 320 : 175 }));
    void lookup();
  }
  async function lookup() {
    if (!can('source') || !draft.value.kind || !isCurrentSession(session)) return;
    if (draft.value.kind === '费用申请') {
      qualityKeyword.value = search.value.trim();
      return qualityCandidates(1, qualitySize.value);
    }
    const token = ++lookupToken;
    searching.value = true;
    candidates.value = [];
    try {
      const data = await api.sources(draft.value.kind, search.value);
      if (token === lookupToken && isCurrentSession(session) && sourceOpen.value) candidates.value = data;
    } finally {
      if (token === lookupToken) searching.value = false;
    }
  }
  async function qualityCandidates(pageNum: number, pageSize: number) {
    if (!canWorkshop.value || !isCurrentSession(session) || !sourceOpen.value) return;
    const token = ++lookupToken;
    searching.value = true;
    candidates.value = [];
    try {
      const { data } = await workshopApi.page({ pageNum, pageSize, status: qualityStatus.value, keyword: qualityKeyword.value });
      if (token !== lookupToken || !isCurrentSession(session) || !sourceOpen.value || !canWorkshop.value) return;
      qualityPage.value = pageNum;
      qualitySize.value = pageSize;
      qualityTotal.value = data.total;
      candidates.value = data.list
        .filter((task) => task.number && task.inspectionQty)
        .map((task) => ({
          sourceId: task.id,
          sourceVersion: task.version,
          sourceNumber: task.number!,
          goods: '车间检验',
          quantity: task.inspectionQty!,
        }));
    } finally {
      if (token === lookupToken) searching.value = false;
    }
  }
  function selectSource(row: FeeSource) {
    if (!can('source') || !write('sourceId') || !isCurrentSession(session)) return;
    Object.assign(draft.value, row, { declarePrice: invoice.value && view('declarePrice') ? row.price : undefined });
    sourceOpen.value = false;
  }
  function openReview(key: Review) {
    if (!operations.value.includes(key) || busy.value || dirty.value) return;
    operation.value = {};
    review.value = key;
  }
  function failed(error: unknown) {
    const e = error as { code?: number; response?: { status?: number; data?: { code?: number } } };
    const code = e?.response?.data?.code ?? e?.code;
    if (code === 30004 || code === 30038 || (code == null && e?.response?.status !== 403)) {
      message.warning('提交结果未明，请刷新核对后再操作');
      close();
      emit('reloadList');
    }
  }
  async function execute() {
    if (!old.value || !review.value || busy.value || dirty.value || !operations.value.includes(review.value) || !isCurrentSession(session)) return;
    const action = review.value,
      token = epoch;
    if (action === 'reject' && !operation.value.reason?.trim()) {
      message.warning('请填写退回原因');
      return;
    }
    busy.value = true;
    try {
      await api.review(action, { id: old.value.id, version: old.value.version, ...operation.value });
      if (token !== epoch || !isCurrentSession(session)) return;
      message.success('已' + actions[action]);
      close();
      emit('reloadList');
    } catch (error) {
      if (token === epoch && isCurrentSession(session)) failed(error);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function save() {
    if (!editable.value || busy.value || !visible.value || !isCurrentSession(session)) return;
    const token = epoch;
    busy.value = true;
    try {
      if (!extra.validate()) return;
      if (!old.value && draft.value.kind !== '费用申请' && !draft.value.sourceId) {
        message.warning('请先选择来源');
        return;
      }
      if ((!invoice.value || draft.value.feeId || draft.value.feeAmount) && (!draft.value.feeId || !draft.value.feeAmount)) {
        message.warning('请填写费用项目及费用金额');
        return;
      }
      const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old.value, write);
      if (issue) {
        message.warning(issue.message);
        return;
      }
      const body = extra.attach(patch(draft.value, old.value, write));
      try {
        await api.save(body);
      } catch (error) {
        if (token === epoch && isCurrentSession(session)) failed(error);
        return;
      }
      if (token !== epoch || !isCurrentSession(session)) return;
      message.success('已保存');
      close();
      emit('reloadList');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  watch(
    () => can('query'),
    (allowed) => {
      if (!allowed) close();
    }
  );
  onBeforeUnmount(close);
  defineExpose({ visible, busy, showModal, requestClose });
</script>
<style scoped>
  .trade-sheet {
    display: grid;
    gap: var(--record-section-gap);
    min-width: 0;
  }
  .full {
    width: 100%;
  }
  .foot {
    text-align: left;
  }
</style>
