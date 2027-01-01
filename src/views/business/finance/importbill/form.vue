<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="draft.number || '进口单'"
    :initial-dock-width="1240"
    :busy="busy || !!pending || sourceOpen || !!feePanel?.visible"
    :navigation="saved && saved.id === props.currentId ? props.navigation : undefined"
    :dirty="dirty"
    :draft="{ ...draft, extensions: extra.design.values.value }"
    :change-labels="labels"
    :tracking-ready="extra.ready.value"
    :save-changes="editable && !locked ? save : undefined"
    @close="close"
  >
    <a-alert v-if="savedProblem" type="warning" show-icon :message="savedProblem" />
    <template v-else>
      <RecordSection title="单据信息">
        <template #meta>
          <a-tag v-if="view('status') && draft.status" :color="draft.status === '已审核' ? 'success' : 'default'">{{ draft.status }}</a-tag>
          <span v-if="view('approvedTime') && draft.approvedTime">审核时间 {{ draft.approvedTime }}</span>
        </template>
        <a-form layout="vertical" :model="draft" :disabled="locked">
          <a-row :gutter="16">
            <a-col v-for="key in head" :key="key" :xs="24" :md="12" :xl="key === 'remark' ? 24 : 6">
              <a-form-item :label="labels[key]" :required="required(key)" :data-change-field="key">
                <template v-if="key === 'departurePortId' || key === 'arrivalPortId'">
                  <CommonSelect
                    v-if="write(key) && rights.trade"
                    v-model:value="draft[key]"
                    type="basicTrade"
                    :params="{ tradeKind: '港口' }"
                    :historical-labels="portHistory(key)"
                    :placeholder="'请选择' + labels[key]"
                    allow-clear
                  />
                  <template v-else>
                    <span>{{ portName(key) || '—' }}</span>
                    <ReferenceValues
                      source="basicTrade"
                      :label="labels[key]"
                      :id="draft[key]"
                      :enabled="rights.trade && !!draft[key] && !!portName(key) && !busy"
                    />
                  </template>
                </template>
                <a-date-picker
                  v-else-if="dates.has(key)"
                  v-model:value="draft[key]"
                  value-format="YYYY-MM-DD"
                  class="full"
                  :disabled="!write(key) || locked"
                  :placeholder="'请选择' + labels[key]"
                />
                <a-textarea
                  v-else-if="key === 'remark'"
                  v-model:value="draft.remark"
                  :maxlength="500"
                  :auto-size="{ minRows: 2, maxRows: 5 }"
                  :disabled="!write(key) || locked"
                  placeholder="备注"
                />
                <a-input
                  v-else
                  v-model:value.trim="draft[key]"
                  :maxlength="100"
                  :disabled="!write(key) || locked"
                  :placeholder="labels[key]"
                  allow-clear
                />
              </a-form-item>
            </a-col>
          </a-row>
          <InlineFields :disabled="!editable || locked" :unsaved="dirty || locked" />
        </a-form>
      </RecordSection>
      <BillLines
        v-if="draft.lines && rights.source"
        v-model="draft.lines"
        :saved="saved"
        :busy="locked"
        :renew="renew"
        @add="sourceOpen = true"
        @renew="renew = true"
      />
      <a-alert v-else-if="view('lines')" type="warning" show-icon message="入库来源不可完整读取，请核对原单、仓库和物料权限" />
      <RecordSection v-if="saved && rights.showFees && saved.fees?.length" child title="关联进口费用">
        <a-list :data-source="saved.fees" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }">
          <template #renderItem="{ item }">
            <a-list-item>
              <a-space wrap>
                <a-button type="link" :disabled="locked || dirty" @click="openFee(item.id)">{{ item.number }}</a-button>
                <a-tag>{{ item.status }}</a-tag>
                <ReferenceValues source="financeTradeFee" label="进口费用" :id="item.id" :enabled="rights.showFees && !busy" />
              </a-space>
            </a-list-item>
          </template>
        </a-list>
      </RecordSection>
    </template>
    <template #footer>
      <a-alert v-if="submitIssue" type="warning" show-icon :message="submitIssue" />
      <a-space wrap>
        <a-button :disabled="busy || !!pending || sourceOpen" @click="requestClose">{{ dirty && !submitIssue ? '取消' : '关闭' }}</a-button>
        <a-button v-if="savedProblem && receipt" :loading="busy" @click="retry">重新读取</a-button>
        <a-button v-if="editable" type="primary" :disabled="locked || (!!saved && !dirty)" :loading="busy" @click="save">保存</a-button>
        <a-button
          v-for="action in operations"
          :key="action"
          :disabled="locked || dirty"
          :danger="action === 'void'"
          @click="pending = action"
        >{{ titles[action] }}</a-button>
      </a-space>
    </template>
    <SourcePicker
      v-if="sourceOpen && rights.replace && draft.lines"
      :existing="draft.lines"
      @choose="choose"
      @cancel="sourceOpen = false"
    />
    <ChargeDialog
      v-if="pending === 'charge' && saved && rights.operations.includes('charge')"
      :bill="saved"
      :busy="busy"
      @cancel="pending = undefined"
      @submit="execute"
    />
    <a-modal
      v-else-if="pending && pending !== 'charge' && saved"
      :open="true"
      :title="'确认' + titles[pending]"
      :confirm-loading="busy"
      :ok-text="titles[pending]"
      :ok-button-props="{ danger: pending === 'void' }"
      :cancel-button-props="{ disabled: busy }"
      :mask-closable="false"
      :closable="!busy"
      :keyboard="!busy"
      @ok="execute()"
      @cancel="pending = undefined"
    >
      <p>{{ saved.number || '当前进口单' }} · {{ warnings[pending] }}</p>
    </a-modal>
    <TradeFeeForm ref="feePanel" @reload-list="feeChanged" />
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import dayjs from 'dayjs';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { importBillApi as api } from '/@/api/business/finance/importbill/importbill-api';
  import {
    access, cloneBill, editableHead, labels, prepare, refreshed, resource, titles, validReceipt,
    type Action, type Bill, type Charge, type Source,
  } from '/@/api/business/finance/importbill/importbill-model';
  import TradeFeeForm from '/@/views/business/finance/tradefee/form.vue';
  import SourcePicker from './components/source-picker.vue';
  import BillLines from './components/bill-lines.vue';
  import ChargeDialog from './components/charge.vue';

  const props = defineProps<{ navigation?: RecordNavigation; currentId?: Id }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const extra = useInlineFields(resource);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const feePanel = ref<InstanceType<typeof TradeFeeForm>>();
  const visible = ref(false);
  const busy = ref(false);
  const sourceOpen = ref(false);
  const renew = ref(false);
  const saved = ref<Bill>();
  const draft = ref<Partial<Bill>>({});
  const initial = ref('');
  const savedProblem = ref('');
  const submitIssue = ref('');
  const receipt = ref<{ id: Id; previous?: number }>();
  const pending = ref<Action | 'charge'>();
  const rights = computed(() => access(user, saved.value));
  const recordId = computed(() => visible.value ? saved.value?.id : undefined);
  const view = (key: string) => rights.value.see(resource, key);
  const locked = computed(() => busy.value || !!savedProblem.value || !!submitIssue.value || !!pending.value || sourceOpen.value
    || !!feePanel.value?.visible || !!feePanel.value?.busy);
  const editable = computed(() => !savedProblem.value && !submitIssue.value && (saved.value ? rights.value.edit : rights.value.create));
  const write = (key: string) => editable.value && rights.value.write(key);
  const required = (key: string) => ['billDate', 'voyage', 'departurePortId', 'arrivalPortId'].includes(key)
    || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const dates = new Set(['billDate', 'etd', 'eta', 'declarationDate']);
  const head = computed(() => editableHead.filter(view));
  const operations = computed(() => !savedProblem.value && !submitIssue.value ? rights.value.operations : []);
  const dirty = computed(() => visible.value && !savedProblem.value && !submitIssue.value
    && (renew.value || draftValue(draft.value) !== initial.value || extra.dirty.value));
  const warnings = {
    approve: '请核对航次、港口、报关与装箱资料，审核后可转出费用。',
    unapprove: '反审后回到草稿。所有转出的费用必须已作废。',
    void: '作废后将释放关联入库批次，不能恢复。',
  };
  type Port = 'departurePortId' | 'arrivalPortId';
  const portName = (key: Port) => key === 'departurePortId' ? saved.value?.departurePortName : saved.value?.arrivalPortName;
  function portHistory(key: Port) {
    const id = saved.value?.[key];
    const name = portName(key);
    return id && name ? { [id]: name } : {};
  }

  let generation = 0;
  let session = captureSession();
  const current = (token: number) => token === generation && isCurrentSession(session) && rights.value.can('query');
  function close() {
    ++generation;
    extra.discardLoad();
    extra.design.reset({}, false);
    visible.value = false;
    busy.value = false;
    saved.value = undefined;
    draft.value = {};
    initial.value = '';
    savedProblem.value = '';
    submitIssue.value = '';
    pending.value = undefined;
    receipt.value = undefined;
    sourceOpen.value = false;
    renew.value = false;
  }
  async function requestClose() {
    if (busy.value || pending.value || sourceOpen.value || feePanel.value?.visible) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function fill(row: Bill | undefined, token: number) {
    const canEdit = row ? access(user, row).edit : access(user).create;
    await extra.load(row?.id, row?.version, false, row, canEdit);
    if (!current(token) || !extra.ready.value || extra.problem.value) return false;
    if (!row && !access(user).create) return false;
    saved.value = row;
    draft.value = row ? cloneBill(row) : { billDate: dayjs().format('YYYY-MM-DD'), lines: [] };
    renew.value = false;
    initial.value = draftValue(draft.value);
    return true;
  }
  async function showModal(id?: Id) {
    if (busy.value || !rights.value.can('query') || (visible.value && !(await requestClose()))) return;
    if (!id && !access(user).create) return;
    session = captureSession();
    const token = ++generation;
    busy.value = true;
    try {
      const row = id ? await api.detail(id) : undefined;
      if (!current(token)) return;
      if (id && (!row || row.id !== id || !Number.isSafeInteger(row.version) || row.version < 0)) {
        message.warning('进口单已变化，请刷新列表后重新打开');
        return;
      }
      if (!(await fill(row, token))) {
        if (current(token)) message.warning(extra.problem.value || '请核对页面配置和进口单权限');
        return;
      }
      if (current(token)) visible.value = true;
    } finally {
      if (token === generation) busy.value = false;
    }
  }

  function choose(rows: Source[]) {
    if (!current(generation) || !visible.value || !sourceOpen.value || !rights.value.replace || busy.value) return;
    const previous = draft.value.lines || [];
    const ids = [...previous, ...rows].map((row) => row.sourceId);
    if (ids.length > 50 || new Set(ids).size !== ids.length) {
      message.warning('请核对批次数量，同一批次不可重复选择');
      return;
    }
    draft.value.lines = [...previous, ...rows.map((row) => ({ ...row, packing: [] }))];
    sourceOpen.value = false;
  }
  function failed(error: unknown) {
    const e = error as { code?: number; response?: { status?: number; data?: { code?: number } } };
    const code = e?.response?.data?.code ?? e?.code;
    if (code === 30038 || code === 30005 || e?.response?.status === 403) {
      close();
      message.warning('单据授权已变化，请重新打开并核对权限');
      emit('reloadList');
    } else if (code === 30004 || typeof code !== 'number') {
      // 未明确成功或失败时只允许核对原录入，禁止自动重试。
      submitIssue.value = '提交结果未明，请刷新列表核对单据和关联费用后再操作。';
      pending.value = undefined;
      emit('reloadList');
    }
  }
  function readFailed() {
    saved.value = undefined;
    draft.value = {};
    initial.value = '';
    savedProblem.value = receipt.value ? '单据已保存，但未能读取最新版本。请重新读取，切勿重复提交。'
      : '未取得有效回执，请关闭后刷新列表核对，切勿重复提交。';
    emit('reloadList');
    return false;
  }
  async function readSaved(token: number) {
    const target = receipt.value;
    if (!target) return readFailed();
    try {
      const row = await api.detail(target.id);
      if (!current(token) || !visible.value) return false;
      if (!refreshed(row, target.id, target.previous) || !(await fill(row, token))) {
        return current(token) ? readFailed() : false;
      }
    } catch {
      return current(token) ? readFailed() : false;
    }
    if (!current(token)) return false;
    savedProblem.value = '';
    receipt.value = undefined;
    await nextTick();
    if (!current(token)) return false;
    panel.value?.resetChanges?.();
    emit('reloadList', target.id);
    return true;
  }
  async function retry() {
    if (!current(generation) || busy.value || !savedProblem.value || !receipt.value) return;
    const token = generation;
    busy.value = true;
    try {
      if (await readSaved(token)) message.success('已读取最新版本');
    } finally {
      if (token === generation) busy.value = false;
    }
  }

  async function save() {
    if (!visible.value || !current(generation) || !editable.value || locked.value || (saved.value && !dirty.value)) return false;
    if (!extra.validate()) return false;
    const violation = mainViolation(extra.design.schema.value?.appearance, draft.value, saved.value, write);
    if (violation) {
      message.warning(violation.message);
      return false;
    }
    for (const key of head.value) {
      if (required(key) && write(key) && !draft.value[key]?.trim()) {
        message.warning('请填写' + labels[key]);
        return false;
      }
    }
    const previous = saved.value;
    const prepared = prepare(draft.value, previous, user, renew.value);
    if (!prepared.body) {
      message.warning(prepared.issue);
      return false;
    }
    const body = extra.attach(prepared.body);
    if (previous && !Object.keys(body).some((key) => !['id', 'version'].includes(key))) {
      message.info('没有需要提交的修改');
      return false;
    }
    const token = generation;
    const restore = panel.value?.captureScroll?.();
    busy.value = true;
    try {
      let id: Id;
      try {
        id = await api.save(body);
      } catch (error) {
        if (current(token)) failed(error);
        return false;
      }
      if (!current(token)) return false;
      receipt.value = validReceipt(id, previous) ? { id, previous: previous?.version } : undefined;
      if (!(await readSaved(token))) return false;
      await restore?.();
      if (current(token)) message.success('进口单已保存');
      return current(token) && !dirty.value;
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  async function execute(charge?: Charge) {
    const action = pending.value;
    const row = saved.value;
    if (!row || !action || !operations.value.includes(action) || !current(generation) || busy.value || dirty.value) return;
    if (action === 'charge' && (!charge || charge.id !== row.id || charge.version !== row.version)) return;
    const token = generation;
    const restore = panel.value?.captureScroll?.();
    busy.value = true;
    try {
      let result: Id;
      try {
        result = action === 'charge' ? await api.charge(charge!) : await api.review(action, { id: row.id, version: row.version });
      } catch (error) {
        if (current(token)) failed(error);
        return;
      }
      if (!current(token)) return;
      pending.value = undefined;
      // 转出返回首张费用主键，后续仍须从原进口单回读新版本。
      receipt.value = validReceipt(result, action === 'charge' ? undefined : row) ? { id: row.id, previous: row.version } : undefined;
      if (!(await readSaved(token))) return;
      await restore?.();
      if (current(token)) message.success(action === 'charge' ? '已生成进口费用草稿' : '进口单已' + titles[action]);
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  function openFee(id: Id) {
    if (!locked.value && !dirty.value && current(generation) && rights.value.showFees && saved.value?.fees?.some((fee) => fee.id === id)) {
      void feePanel.value?.showModal(id);
    }
  }
  async function feeChanged() {
    const row = saved.value;
    if (!row || !current(generation) || busy.value || dirty.value || !rights.value.showFees) return;
    const token = generation;
    try {
      const latest = await api.detail(row.id);
      if (!current(token) || !visible.value || saved.value !== row || dirty.value || !rights.value.showFees) return;
      if (latest.id !== row.id || latest.version !== row.version) {
        submitIssue.value = '进口单已有更新，请关闭后重新打开';
        emit('reloadList');
        return;
      }
      row.fees = latest.fees;
      draft.value.fees = latest.fees;
      initial.value = draftValue(draft.value);
    } catch {
      if (current(token)) submitIssue.value = '无法核对最新费用状态，请关闭后重新打开';
    }
  }
  watch(() => user.permissionVersion, close);
  watch(() => rights.value.can('query'), (allowed) => { if (!allowed) close(); });
  watch(() => visible.value && !isCurrentSession(session), (stale) => { if (stale) close(); });
  onBeforeUnmount(close);
  defineExpose({ visible, busy, recordId, showModal, requestClose });
</script>

<style scoped>
  .full { width: 100%; }
</style>
