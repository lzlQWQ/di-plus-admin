<template>
  <section v-if="available" class="migration">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('batchNo')" label="来源批次号" class="query-form-item">
          <a-input v-model:value.trim="query.batchNo" allow-clear placeholder="输入来源批次号" :maxlength="64" />
        </a-form-item>
        <a-form-item v-if="view('sourceSystem')" label="来源系统" class="query-form-item">
          <EnumSelect v-model:value="query.sourceSystem" enum-name="SRM_MIGRATION_SOURCE_ENUM" width="128px" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="view('objectType')" label="对象类型" class="query-form-item">
          <EnumSelect
            v-model:value="query.objectType"
            enum-name="SRM_MIGRATION_OBJECT_ENUM"
            width="148px"
            placeholder="全部"
            :hidden-option="can('reconcile') ? [] : ['RECONCILE']"
          />
        </a-form-item>
        <a-form-item v-if="view('state')" label="批次状态" class="query-form-item">
          <EnumSelect v-model:value="query.state" enum-name="SRM_MIGRATION_STATE_ENUM" width="128px" placeholder="全部" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit">查询</a-button>
            <a-button @click="reset">重置</a-button>
            <QuickFilter :module="resource" :value="query.extensionFilter" @apply="filterFields" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <main>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="!failedOnly && can('precheck')" type="primary" :disabled="busy || form?.open" @click="form?.showModal()"
            ><PlusOutlined />新建预检</a-button
          >
          <a-button
            :disabled="busy || !list.single"
            :title="!list.single ? '请选择一个批次' : undefined"
            @click="list.single && list.open(list.single)"
            >详情</a-button
          >
          <CompanyTools
            ref="company"
            inline-values
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="!!form?.dirty"
            @changed="reset"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :table-id="TABLE_ID_CONST.SRM.MIGRATION"
            :model-value="columns"
            :refresh="load"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="批次加载失败，请刷新重试" />
      <RecordTable
        v-bind="list.table"
        row-key="id"
        :columns="company?.arranged ?? columns"
        :query="query"
        :data-source="rows"
        :pagination="false"
        :loading="busy"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'batchNo' && text" href="#" @click.prevent.stop="list.open(record)">{{ text }}</a>
          <EnumTag v-else-if="column.dataIndex === 'state'" enum-name="SRM_MIGRATION_STATE_ENUM" :value="text" />
          <EnumTag v-else-if="column.dataIndex === 'sourceSystem'" enum-name="SRM_MIGRATION_SOURCE_ENUM" :value="text" />
          <EnumTag v-else-if="column.dataIndex === 'objectType'" enum-name="SRM_MIGRATION_OBJECT_ENUM" :value="text" />
          <a-tag v-else-if="column.dataIndex === 'failCount' && text > 0" color="error">{{ text }} 行异常</a-tag>
          <template v-else-if="column.dataIndex === 'cutoffTime' || column.dataIndex === 'createTime'">{{ text?.replace('T', ' ') || '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="busy"
          show-size-changer
          show-quick-jumper
          show-less-items
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="paginate"
        />
      </div>
    </main>
    <MigrationForm :key="signature" ref="form" :navigation="list.navigation" @reload-list="saved" />
  </section>
  <a-result v-else-if="user.permissionsReady" status="403" title="没有迁移批次查询权限" />
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import { migrationApi } from '/@/api/business/srm/migration/migration-api';
  import type { Batch, MigrationQuery } from '/@/api/business/srm/migration/migration-model';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { resource, batchLabels, sourceLabels, lineLabels } from '/@/constants/business/srm/migration/migration-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import MigrationForm from '/@/views/business/srm/migration/form.vue';
  import { canReadIncident } from '/@/api/business/srm/incident/incident-model';

  defineOptions({ name: 'SrmMigrationList' });
  const user = useUserStore();
  const session = captureSession();
  const can = (action: string) => user.permissionsReady && user.hasPermission('srm:migration:' + action);
  const view = (key: string) => user.canViewField(resource, key);
  const props = defineProps<{ failedOnly?: boolean }>();
  const available = computed(() => can('query') && isCurrentSession(session) && (!props.failedOnly || canReadIncident('migration')));
  const signature = computed(() =>
    [
      user.loginStamp,
      user.permissionVersion,
      available.value,
      props.failedOnly,
      ...['precheck', 'reconcile', 'resolve', 'retry', 'import', 'exempt'].map(can),
      ...[...Object.keys(batchLabels), ...Object.keys(sourceLabels), ...Object.keys(lineLabels), 'lines'].flatMap((key) => [
        view(key),
        user.canEditField(resource + 'Create', key),
      ]),
      user.canEditField(resource, 'reason'),
    ].join(',')
  );
  const rows = ref<Batch[]>([]);
  const query = ref<MigrationQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const busy = ref(false);
  const failed = ref(false);
  const columns = ref<TableColumn[]>([]);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const form = ref<InstanceType<typeof MigrationForm>>();
  const list = useRecordList<Batch>(() => rows.value, {
    disabled: () => busy.value || !available.value,
    isOpen: () => !!form.value?.open,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => (company.value ? company.value.detail(row.id, () => form.value?.showModal(row.id)) : form.value?.showModal(row.id)),
  });
  function setColumns(input: TableColumn[]) {
    columns.value = permittedColumns(input, (c) => Object.hasOwn(batchLabels, c.dataIndex) && view(c.dataIndex));
  }
  let sequence = 0;
  onBeforeUnmount(() => {
    sequence++;
  });
  function saved(id?: string) {
    return list.refreshAfterSave(() => load(true), id);
  }
  async function load(retain = false) {
    const token = ++sequence;
    if (!retain) list.clear();
    failed.value = false;
    busy.value = available.value;
    if (!available.value) return;
    try {
      const { data } = await migrationApi.page({ ...query.value, failedOnly: props.failedOnly || undefined });
      if (token !== sequence || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = data.total;
    } catch (error) {
      if (token === sequence && isCurrentSession(session)) {
        failed.value = true;
        rows.value = [];
        total.value = 0;
        errorReporter.captureError(error);
      }
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  async function navigate(next: MigrationQuery) {
    if (form.value?.open && !(await form.value.requestClose())) return;
    list.locate(undefined);
    query.value = next;
    await load();
  }
  function search() {
    return navigate({ ...query.value, pageNum: 1 });
  }
  function filterFields(value?: string) {
    return navigate({ ...query.value, pageNum: 1, extensionFilter: value });
  }
  function reset() {
    return navigate({ pageNum: 1, pageSize: query.value.pageSize });
  }
  function paginate(page: number, size: number) {
    return navigate({ ...query.value, pageNum: query.value.pageSize === size ? page : 1, pageSize: size });
  }
  watch(
    signature,
    () => {
      rows.value = [];
      total.value = 0;
      query.value = { pageNum: 1, pageSize: query.value.pageSize };
      setColumns(
        Object.entries(batchLabels).map(([dataIndex, title]) => ({
          dataIndex,
          title,
          width: dataIndex === 'batchNo' ? 200 : dataIndex.endsWith('Time') ? 188 : 128,
        }))
      );
      void load();
    },
    { immediate: true }
  );
  defineExpose({ requestClose: () => form.value?.requestClose() ?? true });
</script>
<style scoped>
  .migration,
  main {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    min-width: 0;
    height: 100%;
  }
  main {
    background: var(--di-surface);
    padding: 12px 16px;
    border-radius: 8px;
  }
</style>
