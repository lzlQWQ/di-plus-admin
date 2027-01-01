<template>
  <section v-if="visible" class="closure" aria-label="制单核算分摊归集">
    <div class="actions">
      <a-select v-if="history && events.length" v-model:value="index" aria-label="选择归集记录" class="records" :options="events" />
      <span v-else-if="!history">按原确认修订归集各轮已审和已结转分摊，只计入本制单分得的金额。</span>
      <a-button :disabled="saving || !!pending" :loading="loading" @click="load"><ReloadOutlined />重新核对</a-button>
    </div>
    <a-alert v-if="notice" type="warning" show-icon :message="notice" />
    <a-spin :spinning="loading">
      <a-empty v-if="!notice && !loading && !current" description="暂无已办理的归集记录" />
      <template v-if="current">
        <a-space wrap>
          <a-tag :color="current.state === 'CLOSED' ? 'success' : 'default'">{{ closureTitles[current.state] }}</a-tag>
          <span>确认修订 {{ current.revision }}</span>
          <span v-if="current.seq">归集序号 {{ current.seq }}</span>
          <span v-if="time(current)">{{ time(current) }}</span>
        </a-space>
        <a-alert
          v-if="!history && current.state === 'COLLECTED' && current.current === false"
          type="warning"
          show-icon
          message="分摊依据已变化。以下为最新预览，请核对后重新采集。"
        />
        <dl class="totals">
          <div v-for="(label, key) in metrics" :key="key">
            <dt>{{ label }}</dt>
            <dd>{{ displayDecimal(current[key]) }}</dd>
          </div>
        </dl>
        <p v-if="reasonVisible && current.reason" class="explanation">结案说明 {{ current.reason }}</p>
        <div class="table-btn-block">
          <div class="table-operate-block"><strong>分摊依据</strong><span>共 {{ current.sources.length }} 轮</span></div>
          <div class="table-setting-block">
            <TableOperator
              :model-value="columns"
              :table-id="TABLE_ID_CONST.BUSINESS.MPS_COST_ALLOCATIONS"
              :show-fullscreen="false"
              :refresh="load"
              @update:model-value="setColumns"
            />
          </div>
        </div>
        <a-empty v-if="!columns.length" description="请在列设置中恢复已隐藏的列" />
        <RecordTable
          v-else
          :key="current.revision + '/' + current.seq"
          row-key="number"
          size="small"
          bordered
          :columns="columns"
          :data-source="current.sources"
          :scroll="{ x: 'max-content', y: 'min(40vh, 480px)' }"
          :pagination="false"
        >
          <template #bodyCell="{ column, text }">
            <span v-if="column.dataIndex === 'status'">{{ text === 'APPROVED' ? '已审' : text === 'POSTED' ? '已结转' : '—' }}</span>
            <span v-else-if="column.dataIndex === 'allocated'">{{ displayDecimal(text) }}</span>
            <template v-else>{{ text }}</template>
          </template>
          <template #emptyText>该修订没有已审分摊，归集后沿用原确认成本</template>
        </RecordTable>
        <div v-if="!history" class="actions">
          <span>{{ guidance }}</span>
          <a-button v-if="action" type="primary" :danger="action === 'reopen'" :loading="saving" :disabled="!!pending" @click="begin">
            {{ closureActions[action] }}
          </a-button>
        </div>
      </template>
    </a-spin>
    <a-modal
      :open="!!pending"
      :title="pending ? closureActions[pending] : ''"
      :ok-text="pending ? closureActions[pending] : '确认'"
      :ok-button-props="{ disabled: disabled || saving, danger: pending === 'reopen' }"
      :confirm-loading="saving"
      :closable="!saving"
      :mask-closable="false"
      :keyboard="!saving"
      :cancel-button-props="{ disabled: saving }"
      @cancel="cancel"
      @ok="submit"
    >
      <p>{{ guidance }}</p>
      <a-textarea
        v-if="pending === 'close' && reasonEditable"
        v-model:value="reason"
        aria-label="结案说明"
        placeholder="填写本次核算结案说明"
        :maxlength="300"
        show-count
        :rows="3"
        :disabled="saving"
      />
    </a-modal>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { ReloadOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { costApi } from '/@/api/business/cost/cost-api';
  import {
    closureAction, closureActions, closureReadback, closureTitles, closureUpdate, costAccess,
    type ClosureAction, type CostClosure,
  } from '/@/api/business/cost/cost-model';

  const props = defineProps<{ id: Id; history: boolean }>();
  const emit = defineEmits<{ busy: [value: boolean] }>();
  const user = useUserStore();
  const rights = costAccess(user);
  const visible = computed(() => rights.allocations() && (!props.history || rights.can('history')));
  const reasonVisible = computed(() => user.canViewField('mpsCostClosure', 'reason'));
  const reasonEditable = computed(() => reasonVisible.value && user.canEditField('mpsCostClosure', 'reason'));
  const time = (row: CostClosure) =>
    user.canViewField('mpsCostClosure', 'operationTime') ? row.operationTime?.replace('T', ' ') : undefined;
  const loading = ref(false);
  const saving = ref(false);
  const notice = ref('');
  const pending = ref<ClosureAction>();
  const reason = ref('');
  const entries = ref<CostClosure[]>([]);
  const index = ref(0);
  const current = computed(() => (visible.value ? entries.value[index.value] : undefined));
  const events = computed(() =>
    entries.value.map((row, i) => ({
      value: i,
      label: ['修订 ' + row.revision, '第 ' + row.seq + ' 次', closureTitles[row.state], time(row)].filter(Boolean).join(' · '),
    }))
  );
  const metrics = { totalQuantity: '原确认件数', baseAmount: '原确认总成本', allocated: '已审分摊额', totalAmount: '归集后总成本', unitCost: '归集后单价' };
  const baseColumns: (TableColumn & { align?: 'right' })[] = [
    { title: '分摊单号', dataIndex: 'number', width: 190 },
    { title: '归属日期', dataIndex: 'date', width: 138 },
    { title: '分摊状态', dataIndex: 'status', width: 110 },
    { title: '本制单分摊额', dataIndex: 'allocated', width: 150, align: 'right' },
  ];
  const columns = ref<TableColumn[]>([...baseColumns]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (column) => baseColumns.some((base) => base.dataIndex === column.dataIndex));
  }

  const action = computed(() => {
    if (props.history || !visible.value) return;
    const operation = closureAction(current.value);
    if (!operation || !user.hasPermission('mps:cost:' + operation) || (operation === 'close' && !reasonEditable.value)) return;
    return operation;
  });
  const disabled = computed(() => !pending.value || pending.value !== action.value || (pending.value === 'close' && !reason.value.trim()));
  const guidance = computed(() => {
    if (current.value?.state === 'CLOSED') return '当前按结案值展示。解结后可以调整分摊，原工资及凭证占用继续保留。';
    if (current.value?.current) return '核算结案将冻结这次采集结果，限制撤销确认及改变归集金额的分摊操作。';
    return '采集会保留这一版费用依据，原确认成本和库存保持不变。';
  });
  function begin() {
    if (!saving.value && !loading.value && !pending.value && action.value) {
      reason.value = '';
      pending.value = action.value;
    }
  }
  function cancel() {
    if (saving.value) return;
    pending.value = undefined;
    reason.value = '';
  }
  let generation = 0;
  async function load() {
    if (saving.value || pending.value) return;
    const session = captureSession();
    const token = ++generation;
    const id = props.id;
    const valid = () => token === generation && isCurrentSession(session) && props.id === id && visible.value;
    index.value = 0;
    entries.value = [];
    notice.value = '';
    if (!valid()) return;
    loading.value = true;
    try {
      const rows = props.history ? (await costApi.closures(id)).data : [(await costApi.allocations(id)).data];
      if (!valid()) return;
      if (rows.some((row) => row.id !== id || !Array.isArray(row.sources))) throw new Error('归集记录与制单不匹配');
      entries.value = rows;
    } catch {
      if (valid()) notice.value = '归集资料暂不可用，请核对确认版本、分摊来源和权限后重新读取。';
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  async function submit() {
    const op = pending.value;
    const row = current.value;
    if (saving.value || disabled.value || !row || !op) return;
    const body = closureUpdate(row, op);
    if (!body || body.id !== props.id) return;
    const session = captureSession();
    const token = ++generation;
    const valid = () => token === generation && isCurrentSession(session) && props.id === body.id && visible.value;
    if (!valid()) return;
    saving.value = true;
    emit('busy', true);
    let saved = false;
    try {
      if (op === 'close') await costApi.close({ ...body, reason: reason.value.trim() });
      else await costApi[op](body);
      saved = true;
      if (!valid()) return;
      const { data } = await costApi.allocations(body.id);
      if (!valid()) return;
      if (!closureReadback(body, op, data) || !Array.isArray(data.sources)) throw new Error('归集办理结果已变化');
      entries.value = [data];
      message.success(closureActions[op] + '成功');
    } catch (error) {
      if (!valid()) return;
      entries.value = [];
      const { code } = readSaveFailure(error);
      notice.value = saved ? '操作已受理，暂时无法核实最新状态。请先查归集记录，不要重复提交。'
        : code == null || code === 30004 ? '结果尚未确定。请先查归集记录，不要重复提交。' : '本次办理未完成，请重新核对最新版本。';
    } finally {
      if (token === generation) {
        saving.value = false;
        cancel();
        emit('busy', false);
      }
    }
  }
  watch(visible, (allowed) => {
    if (allowed) void load();
    else {
      generation++;
      loading.value = false;
      saving.value = false;
      entries.value = [];
      cancel();
      emit('busy', false);
    }
  }, { immediate: true });
  onBeforeUnmount(() => {
    generation++;
    if (saving.value) emit('busy', false);
  });
</script>

<style scoped lang="less">
  .closure { display: grid; gap: 12px; min-width: 0; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
  .records { width: min(100%, 380px); }
  .totals { display: grid; grid-template-columns: repeat(auto-fit, minmax(126px, 1fr)); gap: 8px; margin: 12px 0; }
  .totals dt { color: var(--ant-color-text-secondary); }
  .totals dd { font-variant-numeric: tabular-nums; font-weight: 600; overflow-wrap: anywhere; margin: 2px 0 0; }
  .explanation { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
