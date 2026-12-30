<template>
  <div v-if="canMatch(document)" class="matches">
    <div class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-if="mayCreate" type="primary" :disabled="blocked || !hasQuota" @click="edit()"><PlusOutlined />新增{{ verb }}</a-button>
        <a-button v-if="mayEdit" :disabled="blocked || !editable(list.current)" @click="edit(list.current)">修改草稿</a-button>
        <a-button
          v-for="op in transitions"
          :key="op.key"
          :danger="op.key !== 'confirm'"
          :disabled="blocked || !allowed(op.key, list.current)"
          @click="ask(op.key)"
          >{{ op.title }}</a-button
        >
        <a-button :disabled="blocked" :loading="loading" @click="stale ? reload() : load()">刷新</a-button>
        <a-button
          v-if="can('export')"
          v-privilege="meta.permission + 'export'"
          :disabled="blocked || !canExport"
          :loading="exporting"
          title="导出本单双方均有导出权的全部核销记录，包含表头临时筛选以外的记录"
          @click="exportRecords"
          >导出本单核销</a-button
        >
      </div>
      <div v-if="balance != null" class="quota">
        本单剩余<strong>{{ displayDecimal(balance) }}</strong
        >{{ document.currencyName }}
      </div>
    </div>
    <a-alert v-if="stale" type="warning" show-icon message="单据已变更，请重新加载最新版本">
      <template #action><a-button :disabled="blocked" @click="reload">重新加载</a-button></template>
    </a-alert>
    <a-alert v-else-if="failed" type="error" show-icon message="记录加载失败，请刷新重试" />
    <template v-else-if="columns.length">
      <div class="hint">
        <template v-if="source && document.status === 'POSTED'">
          {{
            surcharge
              ? '正向费用草稿只占本单额度，确认转单后增加目标可付金额。未转单余额可在付款单中选用。'
              : '草稿预占双方额度，作废草稿或撤回已确认记录可释放额度。'
          }}{{ verb }}不重复记账。
        </template>
        <template v-else-if="!source"
          >{{ meta.payable ? '在预付款单中发起抵扣，或在应付异常费用单中发起转单。' : '在预收款单中发起抵扣。' }}此处可查关联记录。</template
        >
        <template v-else>已冲销，仅供查阅。</template>
      </div>
      <RecordTable
        @column-visibility="historyAnchors.changed"
        :table-id="TABLE_ID_CONST.EMBEDDED.FINANCE_MATCH"
        row-key="id"
        size="small"
        bordered
        :data-source="page?.list ?? []"
        :columns="columns"
        :custom-row="list.customRow"
        :pagination="false"
        :loading="loading"
        :scroll="{ x: 'max-content', y: 'max(220px, calc(100dvh - 475px))' }"
        :local-value="cell"
        @rows-change="visibleRows = $event"
      >
        <template #bodyCell="{ record, column }">
          <a-tag v-if="column.dataIndex === 'status' && record.status" :color="statusColors[record.status]">{{ cell(record, 'status') }}</a-tag>
          <span v-else>{{ cell(record, column.dataIndex) }}</span>
        </template>
        <template #emptyText>暂无可见的{{ verb }}记录</template>
      </RecordTable>
    </template>
    <a-alert v-else type="info" message="当前角色没有可查看的核销字段" />
    <RecordPanel
      v-if="open"
      ref="panel"
      :open="open"
      :title="(readbackIssue ? '' : before ? (canChange ? '修改' : '查看') : '新增') + verb + ' · ' + document.number"
      :dialog-width="760"
      :busy="writing"
      :draft="tracked"
      :change-labels="{ targetId: '目标单据', amount: '本次金额', remark: '备注' }"
      :dirty="readbackIssue ? false : undefined"
      :save-changes="canChange ? save : undefined"
      save-label="保存草稿"
      @close="close"
    >
      <a-alert v-if="readbackIssue" type="warning" show-icon :message="readbackIssue" />
      <div v-else class="match-editor">
        <div class="quota">
          <strong>{{ document.partnerName }}</strong
          >{{ document.currencyName }}
          <ReferenceValues v-if="partner && document.partnerName" v-bind="partner" inline
            :enabled="view('partnerType') && view('partnerId', document.partnerType)" />
          <ReferenceValues v-if="document.currencyName" source="basicCurrency" label="币种" :id="document.currencyId" inline :enabled="view('currencyId')" />
          <span v-if="currentBalance != null">本单剩余 {{ displayDecimal(currentBalance) }}</span>
        </div>
        <template v-if="!before">
          <div class="search">
            <a-input
              v-model:value="keyword"
              :disabled="writing"
              :maxlength="100"
              allow-clear
              aria-label="目标单据编号"
              placeholder="搜索对账单、期初或调账单编号"
              @press-enter="search"
            />
            <a-button :disabled="writing || searching" :loading="searching" @click="search">查询</a-button>
            <a-button v-if="candidateTable?.hasQuery" :disabled="writing || searching" @click="candidateTable.reset()">清除表头筛选与排序</a-button>
          </div>
          <div class="hint">
            请选择同一往来对象、同币种的已过账单据。对账单还须已结算。
            {{ surcharge ? '正向费用可转入余额为零的目标，按费用单剩余额度填写。' : '抵减金额不能超过双方的剩余额度。' }}
          </div>
          <div v-if="candidates.length >= 100" class="hint">当前显示前 100 条，输入目标单号可缩小范围。</div>
          <RecordTable
            @column-visibility="candidateAnchors.changed"
            ref="candidateTable"
            :table-id="TABLE_ID_CONST.EMBEDDED.FINANCE_CANDIDATES"
            row-key="targetId"
            size="small"
            bordered
            :data-source="candidates"
            :columns="candidateColumns"
            :custom-row="picker.customRow"
            :record-view="picker.table.recordView"
            :pagination="false"
            :loading="searching"
            :scroll="{ x: 'max-content', y: 'max(134px, min(30dvh, 300px))' }"
            data-change-field="targetId"
          >
            <template #bodyCell="{ record, column }">
              <a-radio
                v-if="column.dataIndex === 'picked'"
                :checked="picker.current?.targetId === record.targetId"
                :disabled="writing || searching"
                :aria-label="'选择' + record.targetNumber"
                @change="pickCandidate(record)"
              />
              <span v-else-if="column.dataIndex === 'remaining'">{{ displayDecimal(record.remaining) }}</span>
              <span v-else-if="column.dataIndex === 'targetKind'">{{ config(record.targetKind).title }}</span>
              <span v-else>{{ record.targetNumber }}</span>
            </template>
            <template #emptyText>{{ searchFailed ? '查询失败，请重试' : candidates.length ? '当前筛选没有匹配的单据' : '未找到可用目标，请核对单号、权限和剩余额度' }}</template>
          </RecordTable>
        </template>
        <a-form layout="vertical" :model="tracked">
          <div class="detail-grid">
            <a-form-item name="targetId" label="目标单据" :required="!before">
              <div class="readonly">{{ target?.targetNumber || '请在上方选择单据' }}</div>
              <ReferenceValues
                v-if="target && mayReadOther(target.targetKind)"
                :source="config(target.targetKind).resource"
                :label="config(target.targetKind).title"
                :id="target.targetId"
                :enabled="open && !!target.targetNumber && !searchFailed && !readbackIssue"
              />
            </a-form-item>
            <a-form-item label="本次金额（原币）" name="amount" :required="amountWrite">
              <div class="amount">
                <DecimalNumber
                  v-model:value="amount"
                  :controls="false"
                  :disabled="!amountWrite || writing"
                  aria-label="本次金额"
                  placeholder="最多 2 位小数"
                />
                <a-button v-if="amountWrite" :disabled="writing || !limit" @click="amount = limit">填入上限</a-button>
              </div>
              <div v-if="!amountWrite" class="blocked">无修改权限</div>
              <div v-if="limit != null" class="hint">本次可用 {{ displayDecimal(limit) }}{{ before ? '（含本行已预占）' : '' }}</div>
            </a-form-item>
          </div>
          <a-form-item v-if="showRemark" label="备注" name="remark">
            <a-textarea v-model:value="remark" :disabled="!remarkWrite || writing" :rows="2" :maxlength="500" aria-label="核销备注" />
            <div v-if="!remarkWrite" class="blocked">无修改权限</div>
          </a-form-item>
        </a-form>
      </div>
      <template #footer="{ close: requestClose }">
        <a-space wrap>
          <a-button :disabled="writing" @click="requestClose">{{ before && !changed || readbackIssue ? '关闭' : '取消' }}</a-button>
          <a-button v-if="canChange" type="primary" :loading="writing" :disabled="searching || !target || !changed" @click="save">保存草稿</a-button>
          <span v-if="canChange" class="hint">保存即预占额度</span>
        </a-space>
      </template>
    </RecordPanel>
  </div>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, nextTick, ref, onBeforeUnmount, onMounted } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import {
    financeApi,
    type Kind,
    type FinanceDocument,
    type FinanceMatch,
    type MatchPage,
    type MatchAction,
    type MatchSave,
    type MatchTarget,
  } from '/@/api/business/finance/finance-api';
  import { useFinanceAccess, config, auditTime, matchLimit, matchIssue, financeKinds } from '/@/api/business/finance/finance-model';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useTypedReferences } from './reference-fields';
  import { documentReference } from './document-references';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ kind: Kind; document: FinanceDocument; disabled: boolean; refreshDocument: () => Promise<boolean> }>();
  const emit = defineEmits<{ locked: [value: boolean]; failed: [error: unknown]; stale: [] }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const readbackIssue = ref('');
  const api = financeApi(props.kind);
  const user = useUserStore();
  const { canMatch, writeMatch, meta, can, view, canReadMatchRemark } = useFinanceAccess(props.kind);
  const source = meta.matchSource;
  const partner = computed(() => documentReference(props.document, 'partnerId'));
  const verb = props.kind === 'payableexpense' ? '转单' : meta.payable && !source ? '核销' : '抵扣';
  const surcharge = computed(() => props.kind === 'payableexpense' && !!props.document.totalAmount && !props.document.totalAmount.startsWith('-'));
  const page = ref<MatchPage>();
  const loading = ref(false),
    failed = ref(false),
    stale = ref(false);
  const open = ref(false),
    writing = ref(false),
    searching = ref(false),
    searchFailed = ref(false);
  const session = captureSession();
  const alive = () => !disposed && isCurrentSession(session) && canMatch(props.document);
  let disposed = false;
  let searchEpoch = 0;
  let dialog: ReturnType<typeof Modal.confirm> | undefined;
  const exporting = ref(false);
  const blocked = computed(() => props.disabled || loading.value || writing.value || open.value || exporting.value);
  const canExport = computed(
    () => can('export') && page.value?.list.some((row) => user.hasPermission(config(source ? row.targetKind : row.sourceKind).permission + 'export'))
  );
  async function exportRecords() {
    if (!alive() || blocked.value || !canExport.value || !props.document.id) return;
    exporting.value = true;
    try {
      await api.exportMatches(props.document.id);
    } catch {
      errorReporter.captureError(new Error('财务核销导出失败'));
    } finally {
      exporting.value = false;
    }
  }
  const balance = computed(() => (view('matchRemaining') ? page.value?.remaining : undefined));
  const hasQuota = computed(() => !!balance.value && /[1-9]/.test(balance.value));
  const canStart = computed(() => source && props.document.status === 'POSTED' && canMatch(props.document));
  const mayCreate = computed(
    () =>
      canStart.value && view('matchRemaining') && writeMatch(props.document, 'matchTargetId', true) && writeMatch(props.document, 'matchAmount', true)
  );
  const mayEdit = computed(
    () => canStart.value && (writeMatch(props.document, 'matchAmount', false) || writeMatch(props.document, 'matchRemark', false))
  );
  const statusLabels: Record<string, string> = { DRAFT: '草稿', CONFIRMED: '已确认', VOID: '已作废', WITHDRAWN: '已撤回' };
  const statusColors: Record<string, string> = { DRAFT: 'gold', CONFIRMED: 'success', VOID: 'default', WITHDRAWN: 'orange' };
  const ops = {
    confirm: { title: '确认' + verb, permission: 'matchConfirm', status: 'DRAFT' },
    withdraw: { title: '撤回', permission: 'matchWithdraw', status: 'CONFIRMED' },
    void: { title: '作废草稿', permission: 'matchVoid', status: 'DRAFT' },
  };
  const transitions = computed(() =>
    canStart.value ? (Object.keys(ops) as MatchAction[]).filter((key) => can(ops[key].permission)).map((key) => ({ key, title: ops[key].title })) : []
  );
  const documents = Object.fromEntries(financeKinds.map((kind) => {
    const { title, resource } = config(kind);
    return [kind, { label: title, source: resource }];
  }));
  function mayReadOther(kind: Kind) {
    if (!alive() || !view('matchTargetId') || !financeKinds.includes(kind)) return false;
    const { permission, resource } = config(kind);
    return user.hasPermission(permission + 'query') && user.hasPermission(permission + 'matchQuery')
      && user.canViewField(resource, 'number') && user.canViewField(resource, 'matchTargetId');
  }
  const historyAnchors = useReferenceAnchors();
  const candidateAnchors = useReferenceAnchors();
  const historyFields = useTypedReferences<FinanceMatch>(documents, {
    slot: 'match',
    rows: () => page.value?.list ?? [],
    type: (row) => source ? row.targetKind : row.sourceKind,
    id: (row) => source ? row.targetId : row.sourceId,
    enabled: () => !loading.value && !stale.value && !failed.value && alive() && historyAnchors.visible('number'),
    allowed: (row) => source ? !!row.targetNumber && mayReadOther(row.targetKind) : !!row.sourceNumber && mayReadOther(row.sourceKind),
  });
  const columns = computed(() => [
    ...[
      { title: '状态', dataIndex: 'status', grant: 'matchStatus', width: 120 },
      { title: source ? '目标类型' : '来源类型', dataIndex: 'kind', grant: 'matchTargetId', width: 168 },
      { title: source ? '目标单号' : '来源单号', dataIndex: 'number', grant: 'matchTargetId', width: 212 },
      { title: verb + '金额（原币）', dataIndex: 'amount', grant: 'matchAmount', width: 180, align: 'right' },
      { title: source ? '目标剩余' : '来源剩余', dataIndex: 'otherRemaining', grant: 'matchRemaining', width: 148, align: 'right' },
      { title: '备注', dataIndex: 'remark', grant: 'matchRemark', width: 210 },
      { title: '创建时间', dataIndex: 'createTime', grant: 'createTime', width: 188 },
      { title: '更新时间', dataIndex: 'updateTime', grant: 'updateTime', width: 188 },
    ].filter((c) => view(c.grant)),
    ...historyFields.value,
  ]);
  function cell(row: FinanceMatch, key: string) {
    const kind = source ? row.targetKind : row.sourceKind;
    if (key === 'kind') return kind ? config(kind).title : '—';
    if (key === 'number') return (source ? row.targetNumber : row.sourceNumber) || '—';
    if (key === 'amount') return displayDecimal(row.amount);
    if (key === 'otherRemaining') return displayDecimal(source ? row.remaining : row.sourceRemaining);
    if (key === 'status') return row.status ? statusLabels[row.status] : '—';
    if (key === 'remark') return kind && canReadMatchRemark(kind) ? row.remark || '—' : '—';
    return auditTime(row[key === 'createTime' ? 'createTime' : 'updateTime']);
  }
  const visibleRows = ref<FinanceMatch[]>([]);
  const list = useRecordList(() => visibleRows.value, {
    disabled: () => blocked.value,
    open: (row) => {
      if (editable(row)) edit(row);
    },
  });
  function validSource(row: FinanceMatch) {
    return (
      !!page.value &&
      row.sourceId === props.document.id &&
      row.sourceVersion === page.value.version &&
      row.sourceKind === props.kind &&
      !!row.targetId &&
      !!row.amount &&
      row.version != null &&
      row.targetVersion != null
    );
  }
  function editable(row?: FinanceMatch) {
    return (
      !!row &&
      row.status === 'DRAFT' &&
      mayEdit.value &&
      validSource(row) &&
      (writeMatch(props.document, 'matchAmount', false) || canReadMatchRemark(row.targetKind))
    );
  }
  function allowed(op: MatchAction, row?: FinanceMatch) {
    return !!row && canStart.value && validSource(row) && row.status === ops[op].status && can(ops[op].permission);
  }
  async function load() {
    if (!alive() || blocked.value || !props.document.id) return;
    loading.value = true;
    failed.value = stale.value = false;
    page.value = undefined;
    list.locate(undefined);
    try {
      const { data } = await api.matches(props.document.id);
      if (!alive()) return;
      if (data.version !== props.document.version) stale.value = true;
      else page.value = data;
    } catch {
      if (alive()) failed.value = true;
    } finally {
      if (alive()) loading.value = false;
    }
  }
  const before = ref<FinanceMatch>();
  const candidates = ref<MatchTarget[]>([]);
  const candidateTable = ref<{ hasQuery: boolean; reset(): void }>();
  const picker = useRecordList(() => candidates.value, {
    key: (row) => row.targetId,
    disabled: () => writing.value || searching.value,
    open: () => {},
  });
  const candidateFields = useTypedReferences<MatchTarget>(documents, {
    slot: 'target',
    rows: () => candidates.value,
    type: (row) => row.targetKind,
    id: (row) => row.targetId,
    enabled: () => open.value && !readbackIssue.value && !before.value && mayCreate.value && !searching.value && !searchFailed.value &&
      candidateAnchors.visible('targetNumber'),
    allowed: (row) => !!row.targetNumber && mayReadOther(row.targetKind),
  });
  const candidateColumns = computed(() => [
    { title: '选择', dataIndex: 'picked', width: 60, headerQuery: false },
    { title: '单据类型', dataIndex: 'targetKind', width: 160, headerValue: (row: MatchTarget) => config(row.targetKind).title },
    { title: '单据编号', dataIndex: 'targetNumber', width: 216 },
    { title: '目标剩余（原币）', dataIndex: 'remaining', width: 170, align: 'right', ...detailHeader(true, (row: MatchTarget) => row.remaining) },
    ...candidateFields.value,
  ]);
  function pickCandidate(row: MatchTarget) {
    if (!alive() || !open.value || before.value || !mayCreate.value || searching.value || writing.value || !candidates.value.includes(row)) return;
    // 与按回车选择同一路径。筛选前已触发的单选事件也只能定位到当前结果内的行。
    void picker.open(row);
  }
  const keyword = ref('');
  const amount = ref<string | null>(),
    remark = ref('');
  const target = computed(() => before.value ?? picker.current);
  const canChange = computed(() => !readbackIssue.value && (before.value ? editable(before.value) : mayCreate.value));
  const currentBalance = computed(() => (view('matchRemaining') ? target.value?.sourceRemaining ?? balance.value : undefined));
  const limit = computed(() => matchLimit(currentBalance.value, target.value?.remaining, before.value?.amount, surcharge.value));
  const amountWrite = computed(() => canChange.value && writeMatch(props.document, 'matchAmount', !before.value) && view('matchRemaining'));
  const remarkVisible = computed(() => !!target.value && canReadMatchRemark(target.value.targetKind));
  const remarkWrite = computed(() => canChange.value && remarkVisible.value && writeMatch(props.document, 'matchRemark', !before.value));
  const showRemark = computed(() => remarkVisible.value && (!!before.value || remarkWrite.value));
  const tracked = computed(() => ({ targetId: target.value?.targetId, amount: amount.value, remark: remark.value }));
  const amountChanged = computed(() => amountWrite.value && displayDecimal(amount.value) !== displayDecimal(before.value?.amount));
  const remarkChanged = computed(() => remarkWrite.value && remark.value.trim() !== (before.value?.remark ?? ''));
  const changed = computed(() => amountChanged.value || remarkChanged.value);
  async function search() {
    if (!alive() || !props.document.id || !open.value || before.value || !mayCreate.value || searching.value || writing.value) return;
    const epoch = ++searchEpoch;
    searching.value = true;
    searchFailed.value = false;
    candidates.value = [];
    picker.locate(undefined);
    try {
      const { data } = await api.candidates(props.document.id, keyword.value.trim());
      if (epoch !== searchEpoch || !alive() || !mayCreate.value) return;
      if (data.some((row) => row.sourceVersion !== page.value?.version)) {
        close();
        stale.value = true;
        page.value = undefined;
        return;
      }
      candidates.value = data;
    } catch {
      if (epoch === searchEpoch && alive()) searchFailed.value = true;
    } finally {
      if (epoch === searchEpoch) searching.value = false;
    }
  }
  function edit(row?: FinanceMatch) {
    if (!alive() || blocked.value || (row ? !editable(row) : !mayCreate.value || !hasQuota.value)) return;
    readbackIssue.value = '';
    before.value = row;
    amount.value = row?.amount;
    remark.value = row && canReadMatchRemark(row.targetKind) ? row.remark ?? '' : '';
    keyword.value = '';
    open.value = true;
    if (!row) void search();
  }
  function close() {
    ++searchEpoch;
    open.value = searching.value = false;
    candidates.value = [];
    picker.locate(undefined);
    before.value = undefined;
    amount.value = undefined;
    remark.value = '';
    readbackIssue.value = '';
  }
  function invalidate(reason?: string) {
    stale.value = true;
    page.value = undefined;
    emit('stale');
    if (!reason) return;
    readbackIssue.value = reason;
    candidates.value = [];
    picker.locate(undefined);
    before.value = undefined;
    amount.value = undefined;
    remark.value = '';
  }
  // 核销会同时变更来源和目标版本。先刷新单头，再读取与该版本一致的核销数据。
  async function refreshPage() {
    const id = props.document.id;
    if (!id || !(await props.refreshDocument()) || !alive() || props.document.id !== id) return false;
    const { data } = await api.matches(id);
    if (!alive() || props.document.id !== id || data?.version !== props.document.version) return false;
    page.value = data;
    stale.value = failed.value = false;
    return true;
  }
  async function reload() {
    if (!alive() || blocked.value) return;
    loading.value = true;
    emit('locked', true);
    try {
      if (!(await refreshPage()) && alive()) invalidate();
    } catch {
      if (alive()) invalidate();
    } finally {
      loading.value = false;
      if (!disposed) emit('locked', false);
    }
  }
  async function submit(run: () => Promise<unknown>, success: string) {
    if (!alive() || writing.value || props.disabled) return;
    writing.value = true;
    emit('locked', true);
    try {
      await run();
      if (!alive()) return;
      message.success(success);
      try {
        if (!(await refreshPage()) && alive()) invalidate();
      } catch {
        if (alive()) invalidate();
      }
    } catch (error) {
      if (alive()) {
        emit('failed', error);
      }
    } finally {
      writing.value = false;
      if (!disposed) emit('locked', false);
    }
  }
  async function save() {
    const row = before.value;
    const pick = target.value;
    if (
      !open.value ||
      !alive() ||
      writing.value || props.disabled || !canChange.value ||
      !pick ||
      !page.value ||
      !props.document.id ||
      searching.value ||
      !changed.value ||
      (row ? !editable(row) : !mayCreate.value || pick.sourceVersion !== page.value.version)
    )
      return false;
    const body: MatchSave = {
      sourceId: props.document.id,
      sourceVersion: page.value.version,
      targetId: pick.targetId,
      targetVersion: pick.targetVersion,
    };
    if (row) Object.assign(body, { id: row.id, version: row.version });
    if (!row || amountChanged.value) {
      const value = amount.value?.trim() ?? '';
      const issue = matchIssue(value, limit.value);
      if (issue) return message.warning(issue);
      body.amount = value;
    }
    if (remarkChanged.value) body.remark = remark.value.trim();
    const restore = panel.value?.captureScroll?.();
    writing.value = true;
    emit('locked', true);
    try {
      const response = await api.saveMatch(body);
      if (!alive() || !open.value) return false;
      try {
        const id = response?.data;
        if (!(await refreshPage()) || !id || (row && id !== row.id)) throw new Error('未能读取最新核销记录');
        const latest = page.value?.list.find((entry) => entry.id === id);
        if (!latest || !validSource(latest) || latest.targetId !== body.targetId || latest.targetKind !== pick.targetKind ||
          latest.sourceVersion <= body.sourceVersion || latest.targetVersion <= body.targetVersion || (row && latest.version <= row.version)) {
          throw new Error('核销记录或关联单据版本未确认');
        }
        before.value = latest;
        amount.value = latest.amount;
        remark.value = canReadMatchRemark(latest.targetKind) ? latest.remark ?? '' : '';
        candidates.value = [];
        picker.locate(undefined);
        list.locate(id);
        await nextTick();
        if (!alive() || !open.value) return false;
        panel.value?.resetChanges?.();
        await restore?.();
        if (!alive() || !open.value) return false;
        message.success(latest.status === 'DRAFT' ? '草稿已保存，额度已预占' : '保存成功，记录状态已更新');
        return true;
      } catch (error) {
        if (alive() && open.value) {
          invalidate('草稿已保存，但无法确认最新记录或额度。请关闭后重新加载核销记录。');
          errorReporter.captureError(error);
        }
        return false;
      }
    } catch (error) {
      if (alive() && open.value) {
        const code = (error as { data?: { code?: number } })?.data?.code;
        if (!code || code === 30004 || code === 30038) {
          invalidate(code === 30038 ? '核销资料已变化，请关闭后重新加载。' : '请求结果未知，请关闭后重新加载核销记录并核对额度。');
        }
      }
      return false;
    } finally {
      writing.value = false;
      if (!disposed) emit('locked', false);
    }
  }
  function ask(op: MatchAction) {
    const row = list.current;
    if (!alive() || blocked.value || dialog || !row || !allowed(op, row)) return;
    dialog = Modal.confirm({
      title: ops[op].title + '「' + row.targetNumber + '」？',
      content: verb + '金额 ' + displayDecimal(row.amount) + ' ' + (props.document.currencyName ?? '') + '。' + transitionHint(op),
      okText: ops[op].title,
      cancelText: '取消',
      okType: op === 'confirm' ? 'primary' : 'danger',
      onOk: () => {
        if (allowed(op, row) && row === list.current)
          return submit(
            () => api.matchTransition(op, row),
            op === 'confirm' ? '已确认' + verb : surcharge.value ? '已恢复费用额度' : '已释放双方额度'
          );
      },
      afterClose: () => {
        dialog = undefined;
      },
    });
  }
  function transitionHint(op: MatchAction) {
    if (surcharge.value) {
      if (op === 'confirm') return '将增加目标可付金额，不重复记账。';
      if (op === 'withdraw') return '将扣回目标增加的额度。已用于付款或抵扣的部分须先解除占用。';
      return '本次操作将释放费用单预占额度，该记录不能恢复。';
    }
    return op === 'confirm' ? '仅确认已预占的额度，不重复记账。' : '本次操作将释放双方额度，该记录不能恢复。';
  }
  onMounted(load);
  onBeforeUnmount(() => {
    disposed = true;
    ++searchEpoch;
    dialog?.destroy();
  });
</script>
<style scoped lang="less">
  .matches,
  .match-editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .table-btn-block,
  .table-operate-block,
  .quota,
  .amount,
  .search {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .table-btn-block {
    justify-content: space-between;
  }
  .quota,
  .hint {
    color: var(--di-secondary);
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  .quota strong {
    color: var(--di-text);
    font-size: 15px;
  }
  .search :deep(.ant-input-affix-wrapper),
  .amount :deep(.ant-input-number) {
    flex: 1 1 150px;
    min-width: 0;
  }
  .detail-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
    gap: 12px 16px;
    margin-bottom: 12px;
  }
  .match-editor :deep(.ant-form-item) {
    margin: 0;
    min-width: 0;
  }
  .readonly {
    line-height: 32px;
    overflow-wrap: anywhere;
  }
  .blocked {
    color: var(--ant-color-error, #d4380d);
    font-size: 12px;
  }
</style>
