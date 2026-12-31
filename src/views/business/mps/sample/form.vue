<template>
  <RecordPanel ref="panel" :open="visible" :title="savedIssue ? '保存结果' : title" :busy="locked"
    :navigation="!savedIssue && original && (!navigation?.recordKey || navigation.recordKey === original.id) ? navigation : undefined"
    :dirty="dirty" :draft="tracked" :tracking-ready="!savedIssue && extra.ready.value" :change-labels="titles"
    :save-changes="!savedIssue && editable ? save : undefined" :save-label="savingLabel" @close="reset">
    <a-alert v-if="savedIssue" type="warning" show-icon :message="savedIssue" />
    <div v-else class="sample-sheet">
      <RecordSection title="借还信息">
        <template #meta>
          <a-tag v-if="original && shown('status')" :color="original.status === 'APPROVED' ? 'success' : undefined">
            {{ displayValue('status', original.status) }}
          </a-tag>
        </template>
        <a-form layout="vertical" class="fields" :model="draft">
          <a-form-item v-for="key in fields" :key="key" :name="key" :data-design-field="key" :class="{ wide: key === 'remark' }"
            :label="titles[key]" :required="write(key) && required(key)">
            <template v-if="!write(key)">
              <span class="readonly">{{ display(key) }}</span>
              <ReferenceValues v-for="item in detailReferences(key)" :key="item.source" v-bind="item" />
              <span v-if="restricted(key)" class="blocked">无修改权限</span>
            </template>
            <a-date-picker v-else-if="key === 'date'" v-model:value="draft.date" value-format="YYYY-MM-DD"
              aria-label="业务日期" :disabled="locked" />
            <CommonSelect v-else-if="key === 'employeeId'" v-model:value="draft.employeeId" type="mpsSampleEmployee"
              remote-search aria-label="经办人" placeholder="搜索经办人" :disabled="locked"
              :historical-labels="original?.employeeId && original.employeeName ? { [original.employeeId]: original.employeeName } : {}" />
            <EnumSelect v-else-if="key === 'purpose'" v-model:value="draft.purpose" enum-name="MPS_SAMPLE_PURPOSE_ENUM"
              aria-label="用途" placeholder="请选择用途" :disabled="locked" @change="changePurpose" />
            <EnumSelect v-else-if="key === 'inspection'" v-model:value="draft.inspection" enum-name="MPS_SAMPLE_INSPECTION_ENUM"
              aria-label="送检类型" placeholder="请选择送检类型" :disabled="locked" />
            <CommonSelect v-else-if="key === 'warehouseId'" v-model:value="draft.warehouseId" type="mpsSampleWarehouse"
              remote-search aria-label="仓库" placeholder="搜索仓库" :disabled="locked" @change="changeWarehouse"
              :historical-labels="original?.warehouseId && original.warehouseName ? { [original.warehouseId]: original.warehouseName } : {}" />
            <div v-else-if="key === 'lotId'" class="lot">
              <span>{{ draft.lotId ? display(key) : draft.warehouseId ? '请选择成品批次' : '请先选择仓库' }}</span>
              <a-button :disabled="locked || !draft.warehouseId" @click="browse">浏览批次</a-button>
            </div>
            <a-input v-else-if="key === 'quantity'" v-model:value.trim="draft.quantity" inputmode="numeric" aria-label="数量"
              :maxlength="12" :disabled="locked" placeholder="请输入正整数件数" />
            <a-textarea v-else-if="key === 'remark'" v-model:value="draft.remark" aria-label="备注" :disabled="locked"
              :maxlength="500" show-count :auto-size="{ minRows: 2, maxRows: 4 }" />
          </a-form-item>
        </a-form>
        <template v-if="returning">
          <p class="hint">每张借出单生成一张归还单，共用本页日期、经办人及补充资料。数量留空即还清该单，部分归还请填件数。</p>
          <RecordTable :data-source="sources" :columns="returnDisplayColumns" @column-visibility="returnAnchors.changed" row-key="id" bordered size="small"
            :pagination="false" :scroll="{ x: 'max-content' }">
            <template #bodyCell="{ column, text, record }">
              <a-input v-if="column.dataIndex === 'returns'" v-model:value.trim="quantities[record.id]" data-change-field="returns"
                :aria-label="'本次归还数量 ' + lineName(record)" inputmode="numeric" :maxlength="12" :disabled="locked" placeholder="全部归还" />
              <template v-else>{{ displayValue(column.dataIndex, text) }}</template>
            </template>
          </RecordTable>
          <div class="approval">
            <a-checkbox v-if="can('approve')" v-model:checked="autoApprove" :disabled="locked || !!autoIssue()"
              data-change-field="autoApprove">归还后立即审核并入库</a-checkbox>
            <span v-if="can('approve') && autoIssue()" class="blocked">{{ autoIssue() }}</span>
            <span v-if="!autoApprove">将生成归还草稿，审核后才入库并扣减待还数量。</span>
          </div>
        </template>
        <p v-else-if="!original && view('number')" class="hint">保存后自动生成单号。借用单审核时从所选批次出库。</p>
        <p v-else-if="original?.kind === 'RETURN' && view('kind') && original.status === 'DRAFT' && view('status')" class="hint">
          归还草稿不占用待还数量。审核时重新核对原借出单余额。
        </p>
        <InlineFields :disabled="!editable || locked" :unsaved="dirty || locked" />
      </RecordSection>
      <RecordSection v-if="sourceKeys.length" title="制单与库存">
        <dl class="facts">
          <div v-for="key in sourceKeys" :key="key" :data-design-field="key">
            <dt>{{ titles[key] }}</dt>
            <dd>
              {{ display(key) }}
              <ReferenceValues v-for="item in detailReferences(key)" :key="item.source" v-bind="item" />
            </dd>
          </div>
        </dl>
      </RecordSection>
      <RecordSection v-if="auditKeys.length" title="记录时间">
        <dl class="facts">
          <div v-for="key in auditKeys" :key="key"><dt>{{ titles[key] }}</dt><dd>{{ display(key) }}</dd></div>
        </dl>
      </RecordSection>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="locked" @click="requestClose">关闭</a-button>
        <a-button v-if="savedIssue && receipt" :disabled="locked" @click="retryRead">重新读取</a-button>
        <template v-else-if="!savedIssue">
          <a-button v-if="editable" type="primary" :loading="busy" :disabled="locked || (!!original && !dirty)" @click="save">
            {{ savingLabel }}
          </a-button>
          <a-button v-if="original?.kind === 'LOAN' && view('kind') && can('return') && can('add')" :disabled="!!reason('return')"
            :title="reason('return')" @click="startReturn">归还样衣</a-button>
          <a-button v-for="op in operations" :key="op" :disabled="!!reason(op)" :title="reason(op)"
            :danger="op === 'delete'" @click="act(op)">{{ actions[op] }}</a-button>
        </template>
      </a-space>
    </template>
    <LotBrowser v-if="browsing && draft.warehouseId && write('lotId')" :key="draft.warehouseId" :warehouse-id="draft.warehouseId"
      :creating="!original" @cancel="browsing = false" @select="selectLot" />
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import dayjs from 'dayjs';
  import { message, Modal } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { mpsSampleApi as api } from '/@/api/business/mps/sample/sample-api';
  import type { SampleRecord, Draft, Lot, Action, Operation, ReturnBody } from '/@/api/business/mps/sample/sample-model';
  import { actions, titles, lotFields, labelKey, displayValue } from '/@/constants/business/mps/sample/sample-const';
  import { above, availableUnits, changes, buildReturn, draftKeys, draftOf, integerText, lotIssue, resource, uncertain,
    useSampleAccess, validId, validQuantity, versioned } from './access';
  import LotBrowser from './components/lot-browser.vue';
  import { useSampleColumns, useSampleDetails } from './references';

  type Receipt = { ids: Id[]; previous?: number; returns?: ReturnBody; op?: Action };
  const props = defineProps<{ navigation?: RecordNavigation; pending?: boolean }>();
  const emit = defineEmits<{ reloadList: [id?: Id]; transition: [op: Action, detail: SampleRecord] }>();
  const user = useUserStore();
  const { can, view, canEdit, editable: mayEdit, newIssue, actionIssue, autoIssue } = useSampleAccess();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields(resource);
  const visible = ref(false);
  const busy = ref(false);
  const browsing = ref(false);
  const original = ref<SampleRecord>();
  const sources = ref<SampleRecord[]>([]);
  const returning = computed(() => !!sources.value.length);
  const draft = ref<Draft>({});
  const baseline = ref<Draft>({});
  const selected = ref<Lot>();
  const quantities = ref<Record<Id, string | undefined>>({});
  const autoApprove = ref(false);
  const savedIssue = ref('');
  const receipt = ref<Receipt>();
  const locked = computed(() => busy.value || browsing.value || props.pending === true);
  const editable = computed(() => original.value ? mayEdit(original.value) : returning.value ?
    !actionIssue('return', sources.value) : !newIssue());
  const savingLabel = computed(() => returning.value ? autoApprove.value ? '确认归还并入库' : '生成归还草稿' : '保存草稿');
  const title = computed(() => {
    if (returning.value) return '归还样衣 · ' + sources.value.length + ' 张借出单';
    if (!original.value) return '新建借用';
    return [view('kind') && original.value.kind ? displayValue('kind', original.value.kind) + '单' : '制单样衣单',
      view('number') && original.value.number].filter(Boolean).join(' · ');
  });
  const tracked = computed(() => ({ ...draft.value, returns: quantities.value, autoApprove: autoApprove.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && !savedIssue.value && (extra.dirty.value || autoApprove.value ||
    Object.values(quantities.value).some(Boolean) || draftKeys.some(key => (draft.value[key] || '') !== (baseline.value[key] || ''))));
  const required = (key: string) => ['date', 'employeeId', 'warehouseId', 'lotId', 'quantity', 'purpose'].includes(key) ||
    !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => view(key) && (required(key) || extra.design.shown(key));
  const write = (key: string) => editable.value && shown(key) && canEdit(key, original.value, returning.value);
  const restricted = (key: string) => editable.value && !write(key) &&
    !(original.value?.kind === 'RETURN' && ['purpose', 'inspection', 'warehouseId', 'lotId'].includes(key));
  const fields = computed(() => draftKeys.filter(key => shown(key) &&
    (!returning.value || ['date', 'employeeId', 'remark'].includes(key)) && (key !== 'inspection' || draft.value.purpose === 'INSPECTION')));
  const sourceKeys = computed(() => {
    if (returning.value) return [];
    const keys: string[] = [];
    if (original.value) {
      if (original.value.kind === 'RETURN' && view('kind') && view('number')) keys.push('sourceId');
      if (original.value.kind === 'LOAN' && view('kind')) keys.push('returnedQuantity', 'remainingQuantity');
      keys.push('stockId');
    }
    if (draft.value.lotId || original.value && !view('lotId')) keys.push(...lotFields.filter(key => key !== 'lotId'));
    return [...keys.filter(shown), ...(selected.value && view('quantity') ? ['available'] : [])];
  });
  const auditKeys = computed(() => original.value ? ['createTime', 'updateTime'].filter(shown) : []);
  function display(key: string) {
    const item = selected.value && (lotFields.some(k => k === key) || key === 'available') ? selected.value : original.value;
    return displayValue(key, item && Reflect.get(item, labelKey(key)));
  }
  const details = useSampleDetails(shown);
  function detailReferences(key: string) {
    if (!visible.value || busy.value || returning.value || savedIssue.value || !extra.ready.value) return [];
    if (key === 'styleId' || key === 'binId') {
      if (selected.value) return details(key, selected.value.value === draft.value.lotId ? selected.value : undefined);
      if (view('lotId') && original.value?.lotId !== draft.value.lotId) return [];
    }
    return details(key, original.value);
  }
  const returnColumns = computed(() => {
    const visibleKeys = ['number', 'mpsLineId', 'styleId', 'color', 'size', 'lotId', 'remainingQuantity'].filter(shown);
    return [...visibleKeys, 'returns'].map((key) => ({
      title: titles[key], dataIndex: labelKey(key), width: key === 'returns' ? 162 : key === 'number' ? 192 : 134,
      ellipsis: key !== 'returns', headerQuery: key === 'returns' ? 'resize' as const : true,
    }));
  });
  const returnAnchors = useReferenceAnchors();
  const returnReferences = useSampleColumns('returns', () => sources.value, shown, key =>
    visible.value && returning.value && !busy.value && !savedIssue.value && extra.ready.value && returnAnchors.visible(key));
  const returnDisplayColumns = computed(() => [...returnColumns.value, ...returnReferences.value]);
  const lineName = (row: SampleRecord) => view('number') && row.number || '第 ' + (sources.value.findIndex(item => item.id === row.id) + 1) + ' 张';
  const operations = computed(() => original.value ? (['approve', 'revoke', 'delete'] as Action[]).filter(can) : []);
  const reason = (op: Operation) => locked.value ? '请等待当前操作完成' : dirty.value ? '请先保存或放弃修改' :
    actionIssue(op, original.value ? [original.value] : []);

  let epoch = 0;
  let session = captureSession();
  let confirm: ReturnType<typeof Modal.confirm> | undefined;
  const current = (token: number) => token === epoch && isCurrentSession(session) && can('query');
  function reset() {
    epoch++;
    confirm?.destroy();
    confirm = undefined;
    extra.discardLoad();
    visible.value = false;
    busy.value = false;
    browsing.value = false;
    original.value = undefined;
    sources.value = [];
    returnAnchors.changed();
    selected.value = undefined;
    draft.value = {};
    baseline.value = {};
    autoApprove.value = false;
    quantities.value = {};
    savedIssue.value = '';
    receipt.value = undefined;
  }
  async function requestClose() {
    if (locked.value || confirm) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function install(token: number, row?: SampleRecord, returns: SampleRecord[] = [], keep = false) {
    const writable = row ? mayEdit(row) : returns.length ? !actionIssue('return', returns) : !newIssue();
    await extra.load(row?.id, row?.version, false, row, writable, keep);
    if (!current(token)) return false;
    if (!extra.ready.value || extra.problem.value) throw new Error('页面字段设置不可用');
    original.value = row;
    sources.value = returns;
    selected.value = undefined;
    quantities.value = {};
    autoApprove.value = false;
    draft.value = row ? draftOf(row, view) : { date: dayjs().format('YYYY-MM-DD') };
    baseline.value = { ...draft.value };
    receipt.value = undefined;
    savedIssue.value = '';
    visible.value = true;
    await nextTick();
    if (!current(token)) return false;
    panel.value?.resetChanges();
    return true;
  }
  async function showModal(id?: Id, returns: SampleRecord[] = []) {
    if (locked.value || !can('query') || confirm || (id && !validId(id))) return;
    const prior = captureSession();
    if (visible.value && !(await requestClose())) return;
    if (!isCurrentSession(prior) || !can('query') || locked.value) return;
    const problem = id ? '' : returns.length ? actionIssue('return', returns) : newIssue();
    if (problem) {
      message.warning(problem);
      return;
    }
    reset();
    session = prior;
    const token = epoch;
    busy.value = true;
    try {
      if (id) {
        const row = (await api.detail(id)).data;
        if (!current(token)) return;
        if (row.id !== id || !versioned(row)) throw new Error('样衣单版本异常');
        await install(token, row);
      } else if (returns.length) {
        const records = await Promise.all(returns.map(row => api.detail(row.id).then(result => result.data)));
        if (!current(token)) return;
        if (actionIssue('return', records) || records.some((row, index) =>
          row.id !== returns[index].id || row.version !== returns[index].version ||
          integerText(row.remainingQuantity) !== integerText(returns[index].remainingQuantity))) {
          message.warning('所选借出单或待还数量已变化，请刷新后重新选择');
          emit('reloadList');
          return;
        }
        await install(token, undefined, records);
      } else {
        await install(token);
      }
    } catch {
      if (current(token)) message.warning(extra.problem.value || '无法读取最新样衣资料，请刷新核对');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function startReturn() {
    if (original.value && !reason('return')) void showModal(undefined, [original.value]);
  }
  function changePurpose() {
    if (draft.value.purpose !== 'INSPECTION') draft.value.inspection = undefined;
    else if (original.value?.purpose === 'INSPECTION' && view('inspection')) draft.value.inspection = original.value.inspection;
  }
  function changeWarehouse() {
    selected.value = undefined;
    draft.value.lotId = undefined;
    browsing.value = false;
  }
  function browse() {
    if (!locked.value && validId(draft.value.warehouseId) && write('lotId')) browsing.value = true;
  }
  function selectLot(row: Lot) {
    if (!browsing.value || !write('lotId') || !isCurrentSession(session) || !validId(draft.value.warehouseId)) return;
    const problem = lotIssue(row, view);
    if (problem) {
      message.warning(problem);
      return;
    }
    selected.value = row;
    draft.value.lotId = row.value;
    browsing.value = false;
  }
  function validate() {
    const data = draft.value;
    const originalRow = original.value;
    if (returning.value) {
      const issue = actionIssue('return', sources.value) || (autoApprove.value && autoIssue());
      if (issue) return issue;
    } else if (!originalRow && newIssue()) return newIssue();
    for (const key of fields.value) {
      if (!write(key)) continue;
      if (required(key) && !data[key]?.trim()) return '请填写' + titles[key];
      if (key.endsWith('Id') && !validId(data[key])) return '请重新选择' + titles[key];
    }
    if (write('quantity') && !returning.value && !validQuantity(data.quantity)) return '数量须为 1 至 999999999999 的整数';
    if (write('remark') && (data.remark?.trim().length ?? 0) > 500) return '备注不能超过 500 字';
    if (data.purpose === 'PHOTO' && baseline.value.inspection && !write('inspection')) return '清空送检类型需先取得修改权限';
    if (!returning.value && write('lotId') && data.lotId !== originalRow?.lotId && data.lotId !== selected.value?.value) return '请重新选择成品批次';
    if (selected.value) {
      const issue = lotIssue(selected.value, view);
      if (issue) return issue;
      if (validQuantity(data.quantity) && above(data.quantity, availableUnits(selected.value.available))) return '借用数量不能超过该批次可用量';
    }
    const invalid = mainViolation(extra.design.schema.value?.appearance, data, originalRow, key => write(key) && !(returning.value && key === 'quantity'));
    if (invalid) return titles[invalid.key] + '　' + invalid.message;
    return '';
  }
  function confirmReturns(body: ReturnBody) {
    return new Promise<boolean>(resolve => {
      const summary = body.records.map((line, index) => {
        const row = sources.value[index];
        return lineName(row) + '　' + (line.quantity || integerText(row.remainingQuantity)) + ' 件';
      });
      confirm = Modal.confirm({
        title: body.autoApprove ? '确认归还并立即审核入库？' : '确认生成 ' + body.records.length + ' 张归还草稿？',
        content: summary.join('　·　'),
        okText: body.autoApprove ? '确认入库' : '生成草稿',
        cancelText: '取消',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
        afterClose: () => { confirm = undefined; resolve(false); },
      });
    });
  }
  function received(row: SampleRecord, index: number, result: Receipt) {
    if (!row || !versioned(row) || row.id !== result.ids[index] || (result.previous != null && row.version <= result.previous)) return false;
    if (!result.returns && view('kind') && row.kind !== (original.value?.kind || 'LOAN')) return false;
    if (result.returns) {
      const line = result.returns.records[index];
      const source = sources.value.find(record => record.id === row.sourceId);
      if (!line || line.id !== row.sourceId || !source || row.kind !== 'RETURN' || row.status !== (result.returns.autoApprove ? 'APPROVED' : 'DRAFT')) return false;
      if (view('quantity') && integerText(row.quantity) !== (line.quantity || integerText(source.remainingQuantity))) return false;
    }
    if (result.op && row.status !== (result.op === 'approve' ? 'APPROVED' : 'DRAFT')) return false;
    if (!result.returns && !result.op && view('status') && row.status !== 'DRAFT') return false;
    const stock = row.kind === 'LOAN' ? 'stockOtherout' : 'stockOtherin';
    if ((result.op === 'approve' || result.returns?.autoApprove) && view('stockId') &&
      user.canViewField(stock, 'number') && !validId(row.stockId)) return false;
    return true;
  }
  async function readBack(token: number, result: Receipt) {
    const restore = panel.value?.captureScroll?.();
    try {
      const records = await Promise.all(result.ids.map(id => api.detail(id).then(r => r.data)));
      if (!current(token)) return false;
      if (records.some((row, index) => !received(row, index, result)) ||
         (result.returns && new Set(records.map(row => row.sourceId)).size !== records.length)) throw new Error('未能核对回执');
      if (!await install(token, records[0], [], true)) return false;
      await restore?.();
      if (records.length > 1 && current(token)) message.success('已逐张核对 ' + records.length + ' 张归还单，当前显示第一张，其余可从列表查看');
      return current(token);
    } catch {
      if (current(token)) {
        receipt.value = result;
        savedIssue.value = '操作已生效，暂未核对全部单据。请重新读取或从列表核对，勿重复提交。';
      }
      return false;
    }
  }
  async function retryRead() {
    if (locked.value || !receipt.value || !can('query') || !isCurrentSession(session)) return;
    const token = epoch;
    busy.value = true;
    try {
      await readBack(token, receipt.value);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function invalidate() {
    receipt.value = undefined;
    savedIssue.value = '操作结果或版本待核对，请关闭后刷新列表，切勿重复提交。';
  }

  async function save() {
    if (locked.value || confirm || !visible.value || savedIssue.value || !current(epoch) || !editable.value ||
      (original.value && !dirty.value)) return false;
    const token = epoch;
    busy.value = true;
    try {
      const problem = validate();
      if (problem) {
        message.warning(problem);
        return false;
      }
      if (!extra.validate()) return false;
      const before = original.value;
      let loan: Record<string, unknown> | undefined;
      let returns: ReturnBody | undefined;
      if (returning.value) {
        const body = buildReturn(sources.value, draft.value, quantities.value, write('remark'), autoApprove.value);
        if (typeof body === 'string') {
          message.warning(body);
          return false;
        }
        for (const [index, line] of body.records.entries()) {
          const quantity = line.quantity || integerText(sources.value[index].remainingQuantity);
          const issue = mainViolation(extra.design.schema.value?.appearance, { quantity }, undefined, key => key === 'quantity');
          if (issue) {
            message.warning('第 ' + (index + 1) + ' 张单　' + issue.message);
            return false;
          }
        }
        returns = extra.attach(body);
        if (!await confirmReturns(returns) || !current(token) || !editable.value || validate() || !extra.validate()) return false;
      } else {
        const patch = changes(draft.value, before ? baseline.value : {}, write);
        if (before) {
          if (!Object.keys(patch).length && !extra.dirty.value) {
            message.info('没有可保存的修改');
            return false;
          }
          Object.assign(patch, { id: before.id, version: before.version });
        }
        loan = extra.attach(patch);
      }
      if (!current(token) || !editable.value) return false;
      let ids: Id[];
      try {
        const config = extra.design.actionConfig();
        ids = returns ? (await api.returns(returns, config)).data : [(await api.save(loan!, config)).data];
      } catch (error) {
        if (current(token) && uncertain(error)) {
          invalidate();
          emit('reloadList');
        }
        return false;
      }
      if (!current(token)) return false;
      if (!Array.isArray(ids) || ids.length !== (returns?.records.length ?? 1) || !ids.every(validId) ||
        new Set(ids).size !== ids.length || (before && before.id !== ids[0])) {
        invalidate();
        emit('reloadList');
        return false;
      }
      try {
        const ok = await readBack(token, { ids, previous: before?.version, returns });
        if (ok && ids.length === 1) message.success(returns ? returns.autoApprove ? '已归还并入库' : '已生成归还草稿' : '已保存草稿');
        return ok;
      } finally {
        if (current(token)) emit('reloadList', ids[0]);
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function matches(row: SampleRecord) {
    return visible.value && !dirty.value && !savedIssue.value && current(epoch) && original.value?.id === row.id &&
      original.value?.version === row.version && original.value?.status === row.status;
  }
  function act(op: Action) {
    if (original.value && !reason(op) && matches(original.value)) emit('transition', op, original.value);
  }
  async function afterTransition(op: Action, previous: SampleRecord) {
    if (!matches(previous)) return;
    if (op === 'delete') {
      reset();
      return;
    }
    await readBack(epoch, { ids: [previous.id], previous: previous.version, op });
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset);
  onBeforeUnmount(reset);
  defineExpose({ showModal, requestClose, matches, afterTransition, invalidate, visible, busy: locked });
</script>
<style scoped>
  .sample-sheet { display: grid; gap: var(--record-section-gap); grid-template-columns: minmax(0, 1fr); }
  .fields, .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 208px), 1fr)); gap: 12px 16px; }
  .fields :deep(.ant-form-item) { margin-bottom: 0; min-width: 0; }
  .fields :deep(.ant-picker) { width: 100%; }
  .wide { grid-column: 1 / -1; }
  .readonly, .facts dd, .lot { overflow-wrap: anywhere; }
  .blocked { display: block; color: var(--ant-color-error, #cf1322); }
  .facts { margin: 0; }
  .facts dt, .hint { color: var(--di-secondary); }
  .facts dd { margin: 4px 0 0; }
  .hint { margin: 12px 0; }
  .approval, .lot { display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap; }
  .approval { margin-top: 12px; }
</style>
