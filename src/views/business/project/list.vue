<template>
  <section class="project-list">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('name')" label="名称" class="query-form-item">
          <a-input v-model:value="query.name" placeholder="输入名称" allow-clear />
        </a-form-item>
        <a-form-item v-if="view('status')" label="状态" class="query-form-item">
          <a-select v-model:value="query.status" :options="statuses" allow-clear placeholder="全部状态" style="width: 140px" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <QuickFilter :module="resource" :value="query.extensionFilter" @apply="filter" />
            <a-button type="primary" html-type="submit">查询</a-button>
            <a-button @click="reset">重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :loading="opening === 'new'" :disabled="busy || !canCreate" @click="create">
            <PlusOutlined />新建
          </a-button>
          <a-button :disabled="busy || !selected" @click="selected && list.open(selected)">详情</a-button>
          <a-button v-if="kind === 'design' && showAllocation" :disabled="busy || opened || !selected" @click="openAllocation">企划分配</a-button>
          <a-button
            v-for="op in buttons"
            :key="op"
            :danger="['reverse', 'cancel', 'reject'].includes(op)"
            :disabled="busy || opened"
            @click="choose(op)"
          >
            {{ caption(op) }}
          </a-button>
          <a-button v-if="user.hasPermission('support:dataChangeLog:query') && view('status')" :disabled="busy || !selected" @click="history"
            >变更记录</a-button
          >
          <a-button v-if="can('export')" :disabled="busy" @click="download">导出</a-button>
          <CompanyTools
            ref="company"
            :module="resource"
            inline-values
            :columns="tableColumns"
            :rows="records"
            :targets="list.targets"
            :unsaved="opened"
            @changed="reloadList()"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :table-id="tableId"
            :model-value="tableColumns"
            :refresh="load"
            @columns-state="referenceSettingsChanged"
            @update:model-value="updateColumns"
          />
        </div>
      </div>
      <RecordTable
        ref="table"
        v-bind="list.table"
        row-key="id"
        size="small"
        bordered
        :loading="busy && !opening"
        :columns="personalListColumns"
        :data-source="records"
        :query="query"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, record }">
          <a-button v-if="column.dataIndex === 'number'" type="link" @click.stop="list.open(record)">{{ record.number }}</a-button>
          <a-tag v-else-if="column.dataIndex === 'status'">{{ stages[record.status] }}</a-tag>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          show-size-changer
          show-quick-jumper
          :show-total="showTableTotal"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :disabled="busy"
          @change="paginate"
        />
      </div>
    </a-card>
    <ProjectForm ref="panel" :kind="kind" :navigation="list.navigation" @open="opened = true" @close="opened = false" @reload-list="reloadList" />
    <BidClosing v-if="kind === 'bid'" ref="closing" :allowed="buttons" :target-id="selected?.id" @reload-list="reloadList" />
    <DesignAllocation v-if="kind === 'design'" ref="allocation" @reload-list="reloadList" />
    <a-modal
      :open="!!pending"
      :title="caption(pending)"
      centered
      :width="byLine ? 'min(1120px, 96vw)' : undefined"
      :closable="!busy"
      :keyboard="!busy"
      :mask-closable="false"
      @cancel="!busy && (pending = '')"
    >
      <p v-if="!awardBlocked">{{ modalProject?.number }} {{ modalProject?.name }}</p>
      <a-alert v-if="awardBlocked" type="warning" :message="awardBlocked" />
      <a-alert v-else-if="savedAward" type="success" message="标段结果已登记，以下为最新结果。" />
      <a-alert
        v-if="pending === 'revoke' && selected?.status === 'AWARDED'"
        type="warning"
        message="撤审将清除中标结果和已登记合同。如已登记保证金退回，请先逐笔撤销。"
      />
      <a-alert v-if="pending === 'reverse'" type="warning" message="撤销会作废本单生成的所有草稿。已审核的目标单需先撤审。" />
      <a-alert v-if="pending === 'item'" type="info" message="每个未关联款号的明细将新建一款。请在款号档案完善款色和尺码后再生成样品订单。" />
      <a-alert
        v-if="pending === 'transfer'"
        type="info"
        :message="kind === 'design' ? '每行生成一张样品订单草稿。' : '每行按单件用量和材料单价生成一张报价草稿。'"
      />
      <a-form v-if="!awardBlocked || byLine" layout="vertical" :disabled="busy || awardReadOnly">
        <a-form-item v-if="byLine" label="各标段结果" required>
          <a-form-item-rest>
            <AwardResults ref="results" v-model="awardRows" :view="view" :disabled="busy || awardReadOnly || !buttons.includes('award')" />
          </a-form-item-rest>
        </a-form-item>
        <a-form-item v-else-if="decision" label="结果" required>
          <a-radio-group v-model:value="passed">
            <a-radio :value="true">{{ kind === 'design' ? '通过' : '中标' }}</a-radio>
            <a-radio :value="false">{{ kind === 'design' ? '未通过' : '未中标' }}</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="comment" :label="pending === 'special' ? '立项特批原因' : byLine ? '项目结果说明' : '意见'" required>
          <a-textarea v-model:value="opinion" :maxlength="500" :rows="3" />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-space wrap class="footer">
          <span v-if="byLine" aria-live="polite">
            整单 {{ awardRows.length }} 个标段，中标 {{ won }} 个，未中标 {{ awardCount - won }} 个，未登记 {{ awardRows.length - awardCount }} 个
          </span>
          <a-button :disabled="busy" @click="pending = ''">{{ awardReadOnly ? '关闭' : '取消' }}</a-button>
          <a-button v-if="!awardReadOnly" type="primary" :loading="busy" :disabled="busy || incomplete" @click="act">
            {{ byLine ? '提交全部标段（' + awardRows.length + '）' : '确定' }}
          </a-button>
        </a-space>
      </template>
    </a-modal>
    <a-modal v-model:open="historyOpen" title="变更记录" :footer="null">
      <a-list :data-source="events" :locale="{ emptyText: '暂无记录' }">
        <template #renderItem="{ item }"
          ><a-list-item>{{ item.occurTime }} · {{ item.operation }}</a-list-item></template
        >
      </a-list>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, ref, reactive, watch, onMounted } from 'vue';
  import { message } from 'ant-design-vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useRecordList, type RecordTableHandle } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useProjectSave } from '/@/views/business/project/use-project-save';
  import {
    available,
    awardPayload,
    columns,
    labels,
    operations,
    stages,
    type ProjectQuery,
    type Project,
    type Kind,
    type Row,
  } from '/@/api/business/project/project-model';
  import ProjectForm from '/@/views/business/project/form.vue';
  import AwardResults from '/@/views/business/project/components/award-results.vue';
  import BidClosing from '/@/views/business/project/components/bid-closing.vue';
  import DesignAllocation from '/@/views/business/project/components/design-allocation.vue';

  const { kind } = defineProps<{ kind: Kind }>();
  const resource = kind === 'design' ? 'designTask' : 'bidProject';
  const tableId = kind === 'design' ? TABLE_ID_CONST.BUSINESS.DESIGN_TASK : TABLE_ID_CONST.BUSINESS.BID_PROJECT;
  const user = useUserStore();
  const view = (key: string) => user.canViewField(resource, key);
  const can = (action: string) => user.hasPermission('project:' + kind + ':' + action);
  const required = [
    'name',
    'dueDate',
    'customerId',
    'employeeId',
    'lines',
    ...columns(kind).filter((key) => !['lineRemark', 'styleId'].includes(key)),
  ];
  const canCreate = computed(() => view('status') && required.every((key) => view(key) && user.canEditField(resource + 'Create', key)));
  const records = ref<Project[]>([]);
  const total = ref(0);
  const { api, busy, begin: beginAward, end: endAward, blocked: awardBlocked, persist: saveAward } = useProjectSave(
    kind,
    () => can('query') && ['lines', 'status', 'passed', 'opinion'].every(view),
    clearAward,
    reloadList
  );
  const opening = ref<'new' | 'detail'>();
  const opened = ref(false);
  const query = reactive<ProjectQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const panel = ref<InstanceType<typeof ProjectForm>>();
  const table = ref<RecordTableHandle>();
  const closing = ref<InstanceType<typeof BidClosing>>();
  const allocation = ref<InstanceType<typeof DesignAllocation>>();
  const showAllocation = computed(() => kind === 'design' && can('query') && ['lines', 'itemName', 'series', 'designerId', 'status'].every(view));
  const edit = (key: string) => view(key) && user.canEditField(resource, key);
  const company = ref<InstanceType<typeof CompanyTools>>();
  let savedRefresh: Promise<void> | undefined;
  async function leave() {
    if (panel.value && !(await panel.value.requestClose())) return false;
    // 用户明确选择保存并退出后，等列表核对完成，再让上下条或分页使用最新记录。
    await savedRefresh;
    return true;
  }
  const list = useRecordList<Project>(() => records.value, {
    disabled: () => busy.value,
    beforeLeave: leave,
    isOpen: () => opened.value,
    open: (row) => showForm(row.id),
  });
  const selected = computed(() => list.single);
  const events = ref<{ operation: string; occurTime: string }[]>([]);
  const historyOpen = ref(false);
  const keys = ['number', 'name', 'customerId', 'status', 'dueDate', 'remark', 'createTime', 'updateTime'];
  const canReadCustomer = computed(() =>
    user.permissionsReady && can('query') && view('customerId') && user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name')
  );
  const viewColumn = (key: string) => key === 'customerId' ? canReadCustomer.value : view(key);
  const tableColumns = ref<TableColumn[]>([]);
  function updateColumns(next: TableColumn[]) {
    tableColumns.value = permittedColumns(next, (c) => keys.includes(c.dataIndex) && viewColumn(c.dataIndex));
  }
  watch(
    () => keys.filter(viewColumn),
    (visible) => {
      tableColumns.value = visible.map((key) => ({ key, dataIndex: key, title: labels[key], width: key === 'number' ? 212 : 186, ellipsis: true }));
    },
    { immediate: true }
  );
  // 分页接口按权限成对返回客户键和名称。旧响应缺少这对字段时仅跳过展示，保留列设置。
  function customer({ customerId: id, customerIdLabel: label }: Project) {
    if (typeof label !== 'string' || !label.trim() || typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id)) return;
    return { id, label };
  }
  const arranged = computed(() => company.value?.arranged ?? tableColumns.value);
  const customerIndex = computed(() => arranged.value.findIndex((column) => column.dataIndex === 'customerId'));
  const customerVisible = computed(() => canReadCustomer.value && customerIndex.value >= 0 && records.value.some(customer));
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => tableColumns.value, () => company.value, () => displayColumns.value,
  );
  const { columns: customerColumns } = useReferenceFields<Project>({
    source: 'customer', label: labels.customerId, slot: 'customerId',
    enabled: () => customerVisible.value && referenceVisible('customerId'),
    rows: () => records.value,
    id: (row) => customer(row)?.id,
  });
  const displayColumns = computed(() => {
    const base = arranged.value;
    const index = customerIndex.value;
    if (index < 0) return base;
    const visible = customerVisible.value ? [{
      ...base[index],
      headerQuery: 'resize' as const,
      companyDisplay: (row: Project) => customerVisible.value ? customer(row)?.label ?? '—' : '—',
    }, ...customerColumns.value] : [];
    return [...base.slice(0, index), ...visible, ...base.slice(index + 1)];
  });
  const statuses = Object.entries(stages)
    .filter(([s]) => !(kind === 'design' ? ['SUBMITTED', 'AWARDED', 'ARCHIVED'] : ['FINISHED', 'REVIEWED']).includes(s))
    .map(([value, label]) => ({ value, label }));
  const pending = ref('');
  const passed = ref<boolean>();
  const opinion = ref('');
  const decision = computed(() => ['award', 'review'].includes(pending.value));
  const comment = computed(() => decision.value || ['reject', 'special'].includes(pending.value));
  const awardRows = ref<Row[]>([]);
  const savedAward = ref<Pick<Project, 'number' | 'name'>>();
  const awardReadOnly = computed(() => !!savedAward.value || !!awardBlocked.value);
  const modalProject = computed(() => savedAward.value ?? selected.value);
  const results = ref<InstanceType<typeof AwardResults>>();
  const won = computed(() => awardRows.value.filter((row) => row.passed === true).length);
  const awardCount = computed(() => awardRows.value.filter((row) => row.passed !== undefined).length);
  const byLine = computed(() => pending.value === 'award' && awardRows.value.length > 0);
  const awards = computed(() => (byLine.value ? awardPayload(awardRows.value) : undefined));
  const incomplete = computed(
    () => (comment.value && !opinion.value.trim()) ||
      (decision.value && (byLine.value ? !awards.value || !results.value?.ready : passed.value === undefined))
  );
  let awardTarget: { id: string; version: number; session: ReturnType<typeof captureSession> } | undefined;
  const canAward = () => can('award') && ['lines', 'status', 'passed', 'opinion'].every(view);
  const buttons = computed(() =>
    available(kind, selected.value?.status).filter((op) => {
      if (op === 'award') return canAward();
      if (!can(op) || !view('lines') || !view('status')) return false;
      const target = kind === 'design' ? 'sample:order:' : 'sample:quote:';
      if (op === 'item')
        return user.hasPermission('product:item:add') && canQueryItem(user) && user.canEditField(resource, 'styleId');
      if (op === 'transfer' || op === 'reverse')
        return view('targetId') && user.hasPermission(target + 'query') && user.hasPermission(target + (op === 'transfer' ? 'add' : 'void'));
      if (op === 'review') return view('passed') && view('opinion');
      if (op === 'special') return view('specialReason');
      if (op === 'contract')
        return (
          selected.value?.passed === true &&
          view('passed') &&
          view('quantity') &&
          view('styleId') &&
          ['contractNo', 'deliveryDate', 'orderPrice', 'lines'].every(edit)
        );
      if (op === 'deposit' || op === 'reverseDeposit') {
        return (
          view('passed') &&
          view('depositAmount') &&
          edit('depositReturns') &&
          (op === 'reverseDeposit' || (view('fileId') && user.hasPermission('support:file:upload')))
        );
      }
      return op !== 'reject' || view('opinion');
    })
  );
  const caption = (op: string) => (op === 'transfer' ? (kind === 'design' ? '生成样品订单' : '生成报价单') : operations[op]);
  function setAwards(lines: Row[]) {
    awardRows.value = lines.map(({ id, itemName, targetId, targetIdLabel, quantity, passed, opinion }, index) => ({
      id,
      itemName,
      targetId,
      targetIdLabel,
      quantity,
      passed: typeof passed === 'boolean' ? passed : undefined,
      opinion,
      seq: index + 1,
    }));
  }
  function clearAward() {
    awardTarget = undefined;
    savedAward.value = undefined;
    awardRows.value = [];
    opinion.value = '';
  }
  function currentAward() {
    return !!awardTarget && isCurrentSession(awardTarget.session) && selected.value?.id === awardTarget.id
      && selected.value.version === awardTarget.version && buttons.value.includes('award') && canAward();
  }
  watch([pending, selected, () => selected.value?.version, buttons], () => {
    if (pending.value === 'award' && !awardReadOnly.value && !currentAward()) pending.value = '';
    if (pending.value !== 'award') {
      endAward();
      if (awardTarget || savedAward.value) clearAward();
    }
  });
  async function openAllocation() {
    if (busy.value || opened.value || !selected.value || !showAllocation.value) return;
    const project = selected.value;
    const session = captureSession();
    busy.value = true;
    try {
      const detail = await api.detail(project.id);
      if (!isCurrentSession(session) || !showAllocation.value || selected.value?.id !== project.id) return;
      if (detail.id !== project.id || detail.version !== project.version || detail.status !== project.status || !detail.lines?.length) {
        message.warning('任务已变化或明细不可见，请刷新后再试');
        return;
      }
      allocation.value?.showModal(detail);
    } finally {
      busy.value = false;
    }
  }
  async function choose(op: string) {
    const project = selected.value;
    if (busy.value || pending.value || !project || !buttons.value.includes(op)) return;
    awardRows.value = [];
    if (['award', 'contract', 'deposit', 'reverseDeposit'].includes(op)) {
      const session = captureSession();
      const { id, version, status } = project;
      busy.value = true;
      try {
        const detail = await api.detail(id);
        if (!isCurrentSession(session) || selected.value?.id !== id || !buttons.value.includes(op)) return;
        if (detail.id !== id || selected.value.version !== version || detail.version !== version || detail.status !== status || !detail.lines?.length) {
          message.warning('项目已变化或明细不可见，请刷新后重新选择');
          return;
        }
        if (op !== 'award') {
          closing.value?.showModal(op, detail);
          return;
        }
        if (detail.lines.some((row) => !row.id) || new Set(detail.lines.map((row) => row.id)).size !== detail.lines.length) {
          message.warning('标段不完整或重复，请刷新后重新选择');
          return;
        }
        beginAward();
        awardTarget = { id, version, session };
        setAwards(detail.lines);
      } finally {
        busy.value = false;
      }
    }
    passed.value = undefined;
    opinion.value = '';
    pending.value = op;
  }
  async function act() {
    if (busy.value || incomplete.value || !selected.value || !buttons.value.includes(pending.value)) return;
    if (pending.value === 'award') {
      if (awardReadOnly.value || !byLine.value || !currentAward()) return;
      const { id, version } = selected.value;
      const payload = { id, version, opinion: opinion.value.trim(), passed: undefined, awards: awards.value };
      const restore = results.value?.captureScroll();
      const saved = await saveAward(
        selected.value,
        () => api.transition('award', payload),
        (detail) => {
          if (detail.status !== 'AWARDED' || !detail.lines?.length || detail.lines.some((row) => typeof row.passed !== 'boolean')) return false;
          savedAward.value = { number: detail.number, name: detail.name };
          setAwards(detail.lines);
          opinion.value = detail.opinion ?? '';
          return true;
        },
        '标段结果已登记'
      );
      if (saved) await restore?.();
      return;
    }
    busy.value = true;
    const session = captureSession();
    const { id, version } = selected.value;
    try {
      await api.transition(pending.value, {
        id,
        version,
        opinion: comment.value ? opinion.value.trim() : undefined,
        passed: decision.value && !byLine.value ? passed.value : undefined,
      });
      if (!isCurrentSession(session)) return;
      message.success('操作成功');
      pending.value = '';
    } catch (error) {
      if (!isCurrentSession(session)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      // 业务校验失败保留输入，结果未明或版本冲突时退出旧确认框并重新核对列表。
      if (code != null && code !== 30004 && code !== 30038) return;
      if (code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
      pending.value = '';
    } finally {
      busy.value = false;
    }
    await load();
  }
  async function history() {
    if (!selected.value || busy.value) return;
    const session = captureSession();
    busy.value = true;
    try {
      const result = await api.history(selected.value.id);
      if (isCurrentSession(session)) {
        events.value = result;
        historyOpen.value = true;
      }
    } finally {
      busy.value = false;
    }
  }
  async function download() {
    if (busy.value) return;
    busy.value = true;
    try {
      await api.exportExcel(query);
    } finally {
      busy.value = false;
    }
  }
  async function showForm(id?: string) {
    if (busy.value || (id ? !can('query') : !can('add') || !canCreate.value)) return;
    busy.value = true;
    opening.value = id ? 'detail' : 'new';
    try {
      await panel.value?.showModal(id);
    } finally {
      opening.value = undefined;
      busy.value = false;
    }
  }
  async function create() {
    if (!busy.value && (await leave())) return showForm();
  }
  const load = () => queryPage(false);
  function reloadList(id?: string) {
    const session = captureSession();
    const previous = savedRefresh;
    savedRefresh = (async () => {
      if (previous) await previous;
      if (busy.value) {
        await new Promise<void>((resolve) => {
          const stop = watch(busy, (loading) => {
            if (!loading) {
              stop();
              resolve();
            }
          });
        });
      }
      if (!isCurrentSession(session) || !can('query')) return;
      try {
        const restore = table.value?.captureScroll?.();
        const refreshed = await list.refreshAfterSave(() => queryPage(true), id);
        if (refreshed && isCurrentSession(session)) await restore?.();
      } catch {
        if (isCurrentSession(session)) message.warning('列表刷新失败，请手动刷新核对');
      }
    })();
    return savedRefresh;
  }
  async function queryPage(retain: boolean) {
    if (busy.value || !can('query')) return false;
    busy.value = true;
    const session = captureSession();
    try {
      const page = await api.page(query);
      if (!isCurrentSession(session) || !can('query')) return false;
      if (!retain) {
        list.clear();
        list.locate(undefined);
      }
      records.value = page.list;
      total.value = page.total;
      return true;
    } finally {
      busy.value = false;
    }
  }
  async function paginate(page: number, size: number) {
    if (busy.value || !(await leave())) return;
    query.pageNum = size === query.pageSize ? page : 1;
    query.pageSize = size;
    await load();
  }
  function search() {
    return paginate(1, query.pageSize);
  }
  function reset() {
    Object.assign(query, { name: undefined, status: undefined, extensionFilter: undefined, headerFilters: undefined, headerSort: undefined });
    return search();
  }
  function filter(value?: string) {
    query.extensionFilter = value;
    return search();
  }
  onMounted(load);
</script>
<style scoped>
  .project-list {
    min-width: 0;
  }
  .footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
