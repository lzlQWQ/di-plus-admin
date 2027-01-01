<template>
  <section v-if="can('query')">
    <a-alert v-if="!available.length" type="warning" show-icon message="请核对工序原档及面料开发单或正式面料的查询与字段权限" />
    <template v-else>
    <a-form :model="query" class="query-form" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="原档类型">
          <a-radio-group :value="kind" :disabled="blocked" button-style="solid" @change="pickKind">
            <a-radio-button v-for="item in available" :key="item.value" :value="item.value">{{ item.desc }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item class="query-form-item" label="原档">
          <CommonSelect :key="kind + epoch" type="materialProcess" :params="{ processField: 'ownerId', processSource: kind }"
            :value="query.ownerId" :historical-label="ownerLabel" :disabled="blocked" remote-search
            placeholder="按编号或名称查找" width="220px" @option-change="choose" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.status" :options="statusOptions" width="115px" placeholder="全部状态" :disabled="blocked" @change="search" />
        </a-form-item>
        <a-form-item v-if="keywords.length" class="query-form-item" label="关键词">
          <a-input v-model:value.trim="query.keyword" allow-clear :maxlength="100" :placeholder="keywordHint" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="defaults({})"><ReloadOutlined />重置</a-button>
            <QuickFilter :key="epoch" :module="resource" :base="base" :value="query.extensionFilter" @apply="filter" @apply-defaults="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked || !canCreate" data-design-button="新建" @click="form?.open()">
            <PlusOutlined />新建工序档案
          </a-button>
          <a-button :disabled="blocked || !list.single" data-design-button="详情" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-if="can('update')" :disabled="blocked || !permitted('update', list.single)" data-design-button="编辑"
            @click="list.single && list.open(list.single)">编辑</a-button>
          <a-button v-if="can('approve')" data-design-button="审核" :disabled="!eligible('approve')" @click="confirmAction('approve')">审核</a-button>
          <a-button v-if="can('unapprove')" data-design-button="撤销审核" :disabled="!eligible('unapprove')" @click="confirmAction('unapprove')">撤销审核</a-button>
          <a-button v-if="kind === 'DEVELOPMENT' && can('transfer') && relation('FABRIC')" data-design-button="同步至正式面料"
            :disabled="blocked || !permitted('transfer', list.single)" @click="openTransfer">同步至正式面料</a-button>
          <a-button v-if="can('delete')" danger :disabled="!eligible('delete')" data-design-button="删除" @click="confirmAction('delete')">删除</a-button>
          <a-button v-if="can('export')" v-privilege="'material:process:export'" data-design-button="导出" :loading="exporting"
            :disabled="blocked || !applied" @click="download">导出</a-button>
          <CompanyTools
            ref="company"
            :key="epoch"
            :module="resource"
            :columns="columns"
            :rows="rows"
            inline-values
            :targets="list.targets"
            :unsaved="!!form?.dirty"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch + '-' + tableId"
            :model-value="columns"
            :table-id="tableId"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon :message="title + '加载失败，请重新查询'" />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :columns="personalListColumns"
        :data-source="rows"
        :query="query"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        size="small"
        bordered
        @query-change="search"
      >
        <template #bodyCell="{ column, record }">
          <a v-if="column.dataIndex === primary && record[primary]" @click.stop="list.open(record)" @dblclick.stop>{{ record[primary] }}</a>
          <template v-else-if="keys.includes(column.dataIndex)">{{ display(record, column.dataIndex) }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :disabled="busy"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="page"
        />
      </div>
    </a-card>
    <ProcessForm :key="'form' + epoch" ref="form" :kind="kind" :owner="query.ownerId"
      :navigation="form?.recordId === list.current?.id ? list.navigation : undefined" @saved="saved" />
    <TransferPanel v-if="transferring" :key="'transfer' + epoch" :source="transferring" @close="transferring = undefined" @saved="refresh" />
    </template>
  </section>
  <a-alert v-else-if="user.permissionsReady" type="warning" show-icon message="无权查询面料加工工序" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { MaterialProcess, OwnerKind, ProcessAction, ProcessQuery } from '/@/api/business/material/process/process-model';
  import type { Id } from '/@/types/id';
  import { materialProcessApi as api } from '/@/api/business/material/process/process-api';
  import { isOwner, isStatus, ownerKinds, resource, sourceInfo, statusOptions, title } from '/@/constants/business/material/process/process-const';
  import { access, actionKey, display, labels, fields, searchable, validOwner } from './rules';
  import ProcessForm from './form.vue';
  import TransferPanel from './transfer.vue';

  const user = useUserStore();
  const { view, can, add, relation, permitted } = access(user);
  const primary = 'number';
  const tableId = TABLE_ID_CONST.BUSINESS.MATERIAL_PROCESS;
  const available = computed(() => ownerKinds.filter((item) => relation(item.value)));
  const kind = ref<OwnerKind>('DEVELOPMENT');
  const ownerLabel = ref<string>();
  const transferring = shallowRef<MaterialProcess>();
  const query = reactive<ProcessQuery>({ pageNum: 1, pageSize: PAGE_SIZE, ownerKind: kind.value });
  const applied = shallowRef<ProcessQuery>();
  const rows = ref<MaterialProcess[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0),
    epoch = ref(0);
  const company = shallowRef<InstanceType<typeof CompanyTools>>(),
    form = shallowRef<InstanceType<typeof ProcessForm>>();
  const loading = ref(false),
    exporting = ref(false),
    switching = ref(false),
    failed = ref(false);
  const busy = computed(() => loading.value || exporting.value || switching.value || !!form.value?.busy);
  const blocked = computed(() => busy.value || !!form.value?.isOpen || !!transferring.value);
  const canCreate = computed(() => add(kind.value));
  const keys = computed(() => fields.filter((key) => view(key) && (key !== 'ownerId' || relation(kind.value))));
  const keywords = computed(() => searchable.filter(view));
  const keywordHint = computed(() => keywords.value.map((key) => labels[key]).join(' / '));
  const list = useRecordList<MaterialProcess>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.open(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => keys.value.some((key) => key === col.dataIndex));
  }
  const base = computed(() => {
    const values: Record<string, string> = {};
    if (keywords.value.length && query.keyword) values.keyword = query.keyword.trim();
    if (view('status') && isStatus(query.status)) values.status = query.status;
    return values;
  });
  let sequence = 0;
  async function reload(retain = false): Promise<boolean> {
    if (!relation(kind.value)) return false;
    const token = ++sequence,
      session = captureSession();
    const current = () => token === sequence && isCurrentSession(session) && relation(kind.value);
    const params: ProcessQuery = retain && applied.value ? { ...applied.value, pageNum: query.pageNum } : {
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      keyword: base.value.keyword,
      ownerKind: kind.value,
      ownerId: query.ownerId,
      status: view('status') && isStatus(query.status) ? query.status : undefined,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.map((filter) => ({ ...filter })),
      headerSort: query.headerSort ? { ...query.headerSort } : undefined,
    };
    if (!retain) {
      list.clear();
      list.locate(undefined);
    }
    if (!retain) applied.value = undefined;
    failed.value = false;
    loading.value = true;
    try {
      const { data } = await api.queryPage(params);
      if (!current()) return false;
      if (data.list.some((row) => !validOwner(row, params.ownerKind) || (params.ownerId && params.ownerId !== row.ownerId))) {
        throw new Error('原档或工序范围已变化');
      }
      total.value = Number(data.total);
      if (!data.list.length && query.pageNum > 1 && total.value <= (query.pageNum - 1) * query.pageSize) {
        query.pageNum = Math.max(1, Math.ceil(total.value / query.pageSize));
        return await reload(retain);
      }
      rows.value = data.list;
      applied.value = params;
      return true;
    } catch (error) {
      if (!current()) return false;
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function page(pageNum: number, pageSize: number) {
    if (switching.value || exporting.value || !((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const search = () => page(1, query.pageSize);
  const refresh = () => page(query.pageNum, query.pageSize);
  const saved = (id?: Id) => {
    void list.refreshAfterSave(() => reload(true), id);
  };
  function filter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function defaults(values: Record<string, string>, extensionFilter?: string) {
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.keyword = keywords.value.length ? values.keyword?.slice(0, 100) : undefined;
    query.status = view('status') && isStatus(values.status) ? values.status : undefined;
    query.ownerId = undefined;
    ownerLabel.value = undefined;
    filter(extensionFilter);
  }
  async function download() {
    if (blocked.value || !can('export') || !applied.value) return;
    exporting.value = true;
    const session = captureSession();
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1 });
    } catch (error) {
      if (isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  function choose(id?: Id, label?: string) {
    if (blocked.value || !relation(kind.value)) return;
    query.ownerId = id;
    ownerLabel.value = label;
    void search();
  }
  function pickKind(event: { target: { value: unknown } }) {
    const next = event.target.value;
    if (!blocked.value && isOwner(next) && relation(next)) kind.value = next;
  }
  function openTransfer() {
    if (!blocked.value && list.single && permitted('transfer', list.single)) transferring.value = list.single;
  }
  const captions = { approve: '审核', unapprove: '撤销审核', delete: '删除' };
  const eligible = (action: ProcessAction) => !blocked.value && permitted(action, list.single);
  function confirmAction(action: ProcessAction) {
    const row = list.single;
    if (!row || !eligible(action)) return;
    const session = captureSession(), revision = epoch.value;
    const current = () => revision === epoch.value && isCurrentSession(session);
    const input = actionKey(row);
    const caption = captions[action];
    switching.value = true;
    Modal.confirm({
      title: '确认' + caption + (view(primary) && row[primary] ? '「' + row[primary] + '」' : '当前' + title) + '？',
      content: row.ownerLabel,
      okText: caption,
      cancelText: '取消',
      okType: action === 'delete' ? 'danger' : 'primary',
      async onOk() {
        if (!current() || !permitted(action, row) || row.id !== input.id || row.version !== input.version || row.ownerVersion !== input.ownerVersion) return;
        try {
          await api[action](input);
          if (current()) message.success(caption + '成功');
        } catch (error) {
          if (current()) {
            if (!readSaveFailure(error).code) message.warning('结果未知，请刷新核对，不要重复提交');
            errorReporter.captureError(error);
          }
        } finally {
          if (current()) await reload();
        }
      },
      afterClose() {
        if (current()) switching.value = false;
      },
    });
  }
  watch(available, (items) => {
    if (!items.some((item) => item.value === kind.value) && items.length) kind.value = items[0].value;
  }, { immediate: true });
  watch(
    [
      () => kind.value,
      () => relation(kind.value),
      () => user.sessionGeneration,
      () => user.permissionVersion,
      () => can('query'),
      () => keys.value.join(','),
      () => fields.filter((key) => user.canEditField(resource, key)).join(','),
      () => fields.filter((key) => user.canEditField(resource + 'Create', key)).join(','),
    ],
    () => {
      sequence++;
      epoch.value++;
      loading.value = false;
      rows.value = [];
      total.value = 0;
      list.clear();
      applied.value = undefined;
      columns.value = keys.value.map((dataIndex) => ({
        dataIndex,
        key: dataIndex,
        title: labels[dataIndex],
        ellipsis: true,
        width: dataIndex.endsWith('Time') ? 185 : ['ownerId', 'remark'].includes(dataIndex) ? 205 : 155,
        headerQuery: ['createBy', 'updateBy', 'approvedBy', 'ownerId', 'ownerKind', 'status'].includes(dataIndex) ? 'resize' : true,
      }));
      switching.value = false;
      transferring.value = undefined;
      ownerLabel.value = undefined;
      Object.assign(query, {
        pageNum: 1,
        keyword: undefined,
        ownerKind: kind.value,
        ownerId: undefined,
        status: undefined,
        headerFilters: undefined,
        headerSort: undefined,
        extensionFilter: undefined,
      });
      void reload();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    sequence++;
    epoch.value++;
  });
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...ownerFields.value],
  );
  const { columns: ownerFields } = useReferenceFields<MaterialProcess>({
    source: () => sourceInfo[kind.value].module, label: '原档', slot: 'owner', rows: () => rows.value, id: (row) => row.ownerId,
    enabled: () => relation(kind.value) && referenceVisible('ownerId') && !loading.value && !failed.value,
  });
</script>
