<!-- 直属库位 @author lzl -->
<template>
  <section v-if="available">
    <a-form class="query-form" :model="query" :disabled="locked || !warehouseId" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('name')" class="query-form-item" label="库位名称"
          ><a-input v-model:value.trim="query.name" allow-clear style="width: 150px"
        /></a-form-item>
        <a-form-item v-if="view('enabled')" class="query-form-item" label="状态"
          ><BooleanSelect v-model:value="query.enabled" true-label="启用" false-label="停用" placeholder="全部"
        /></a-form-item>
        <a-form-item v-if="view('code')" class="query-form-item" label="排序"
          ><EnumSelect v-model:value="query.order" enum-name="LOCATION_ORDER_ENUM" placeholder="编码" width="115px"
        /></a-form-item>
        <a-form-item class="query-form-item"
          ><a-space>
            <a-button type="primary" html-type="submit">查询</a-button>
            <a-button @click="reset">重置</a-button>
          </a-space></a-form-item
        >
      <a-form-item class="query-form-item"><QuickFilter module="basicLocation" :value="extensionFilter" @apply="value => { extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <h3 class="warehouse-caption" v-if="warehouseId">{{ warehouseLabel }}<span v-if="enabled === false">（已停用）</span> · 直属库位</h3>
      <ReferenceValues
        v-if="available && warehouseId && view('warehouseId') && hasLabel('basicWarehouse')"
        source="basicWarehouse" label="所属仓库" :id="warehouseId" :enabled="available && !failed"
      />
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="locked || !warehouseId || enabled === false" @click="create">新建</a-button>
          <a-button :disabled="locked || !list.single" @click="list.single && (companyTools ? companyTools.detail(list.single.id, () => list.open(list.single)) : list.open(list.single))">详情</a-button>
          <a-button v-if="allowed('move')" :disabled="batchDisabled || partial" @click="move">移动</a-button>
          <a-button v-if="allowed('enable')" :disabled="batchDisabled" @click="changeStatus(true)">批量启用</a-button>
          <a-button v-if="allowed('disable')" :disabled="batchDisabled" @click="changeStatus(false)">批量停用</a-button>
          <a-button v-if="allowed('emptyBox')" :disabled="batchDisabled" @click="changeEmptyBox">批量是否空箱</a-button>
          <a-button v-if="can('import')" :disabled="locked" @click="openImport">导入</a-button>
          <a-button v-if="can('export')" v-privilege="'basic:location:export'" :disabled="locked || !warehouseId" @click="exportExcel">导出</a-button>
          <a-button v-if="can('delete')" :disabled="batchDisabled" danger @click="remove">删除</a-button>
          <a-button v-if="canManual" :loading="manualLoading" @click="openManual">操作手册</a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="basicLocation" :columns="columns" :rows="rows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.BASIC_LOCATION"
            :refresh="reloadList"
            @update:model-value="changeColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-empty v-if="!warehouseId" description="请选择一个业务仓库查看库位" />
      <template v-else>
        <a-alert v-if="blocked || failed" type="warning" show-icon :message="blocked || '库位加载失败，请刷新重试'" />
        <RecordTable
          v-bind="list.table"
          :columns="personalListColumns"
          :data-source="rows"
          :loading="loading"
          :query="query"
          @query-change="search"
          :pagination="false"
          size="small"
          bordered
          row-key="id"
        >
          <template #bodyCell="{ column, text }">
            <a-tag v-if="column.dataIndex === 'enabled' && typeof text === 'boolean'" :color="text ? 'success' : 'default'">{{
              text ? '启用' : '停用'
            }}</a-tag>
            <template v-else-if="typeof text === 'boolean'">{{ text ? '是' : '否' }}</template>
            <template v-else-if="column.dataIndex === 'customers' || column.dataIndex === 'accessories'">{{
              names(text, column.dataIndex === 'customers' ? 'customer' : 'materialAccessory')
            }}</template>
          </template>
        </RecordTable>
        <div class="query-table-page">
          <span class="record-count">已选 {{ list.selected.length }} 条</span>
          <a-pagination
            :current="query.pageNum"
            :page-size="query.pageSize"
            show-size-changer
            show-quick-jumper
            show-less-items
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            :total="total"
            :disabled="locked"
            @change="pageChange"
          />
        </div>
      </template>
    </a-card>
    <LocationForm :key="warehouseId" ref="form" :navigation="list.navigation" :warehouse-label="warehouseLabel" @reload-list="saved" />
    <ExcelImport v-if="can('import')" ref="importer" title="库位导入" :columns="locationImportColumns" :api="locationApi" @success="reloadList" />
    <a-modal :open="!!action" :title="action && titles[action]" :mask-closable="false" :closable="!saving" :keyboard="!saving" @cancel="cancel">
      <a-alert v-if="fieldMessage" :message="fieldMessage" :type="fieldWarning ? 'warning' : 'success'" show-icon />
      <p>已选 {{ targets.length }} 个库位：{{ targetLabels }}</p>
      <a-select
        v-if="action === 'move'"
        v-model:value="destination"
        :options="options"
        show-search
        option-filter-prop="label"
        placeholder="选择目标仓库"
        style="width: 100%"
        :disabled="saving || fieldLocked"
        @dropdown-visible-change="warehouseHint.dropdown"
      >
        <template #option="{ label, value }">{{ label }}<ReferenceLabel :detail="warehouseHint.text(value)" /></template>
      </a-select>
      <ReferenceLabel :detail="warehouseHint.selection()" />
      <a-radio-group v-if="action === 'emptyBox'" v-model:value="emptyBox" :disabled="saving || fieldLocked">
        <a-radio :value="true">是，设为空箱</a-radio>
        <a-radio :value="false">否，取消空箱</a-radio>
      </a-radio-group>
      <template #footer
        ><div style="text-align: left">
          <a-space>
            <a-button :disabled="saving" @click="cancel">{{ fieldMessage ? '关闭' : '取消' }}</a-button>
            <a-button
              type="primary"
              :danger="action === 'delete'"
              :loading="saving"
              :disabled="fieldLocked || (action === 'move' && !destination) || (action === 'emptyBox' && !emptyBoxChanged)"
              @click="confirm"
              >{{ action === 'delete' ? '删除' : '确定' }}</a-button
            >
          </a-space>
        </div></template
      >
    </a-modal>
    <a-modal v-if="canManual" :open="!!manual" :title="manual?.title" :footer="null" @cancel="manual = undefined">
      <iframe v-if="manual" class="manual" sandbox="" :title="manual.title" :srcdoc="manual.contentHtml" />
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useArchiveOptions, useArchiveTable } from '/@/components/business/basic/archive-reference';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  const dynamicParams = () => extensionFilter.value ? {extensionFilter:extensionFilter.value} : {};
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { useRoute } from 'vue-router';
  import { message } from 'ant-design-vue';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import { locationApi } from '/@/api/business/basic/location/location-api';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import type { LocationVO, LocationFilter, LocationReference } from '/@/api/business/basic/location/location-model';
  import type { Id } from '/@/types/id';
  import { locationColumns, locationImportColumns } from '/@/constants/business/basic/location/location-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import LocationForm from '/@/views/business/basic/location/form.vue';

  const props = defineProps<{ warehouseId?: Id; warehouseLabel?: string; enabled?: boolean }>();
  const route = useRoute();
  const user = useUserStore();
  const session = captureSession();
  const can = (key: string) => user.hasPermission('basic:location:' + key);
  const view = (field: string) => user.canViewField('basicLocation', field);
  const available = computed(() => user.permissionsReady && isCurrentSession(session) && user.hasPermission('basic:warehouse:query') && can('query'));
  const canManual = computed(() => available.value && user.hasPermission('basic:warehouse:manual') && user.hasPermission('support:helpDoc:query'));
  const manual = ref<{ title: string; contentHtml: string }>();
  const manualLoading = ref(false);
  const form = ref<InstanceType<typeof LocationForm>>();
  const importer = ref<{ open(): void }>();
  type Search = Omit<LocationFilter, 'warehouseId'>;
  const defaultOrder = () => (view('code') ? 'code' : 'id') as Search['order'];
  const query = reactive<Search & { pageNum: number; pageSize: number }>({ pageNum: 1, pageSize: PAGE_SIZE, order: defaultOrder() });
  const applied = ref<Search>({ order: defaultOrder() });
  const rows = ref<LocationVO[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const failed = ref(false);
  const titles = { enable: '批量启用', disable: '批量停用', emptyBox: '批量是否空箱', delete: '删除库位', move: '移动库位' };
  type Action = keyof typeof titles;
  const action = ref<Action>();
  const targets = ref<LocationVO[]>([]);
  const emptyBox = ref<boolean>();
  const fieldMessage = ref('');
  const fieldLocked = ref(false);
  const fieldWarning = ref(false);
  const emptyBoxChanged = computed(() => emptyBox.value !== undefined && targets.value.some((row) => row.isEmptyBox !== emptyBox.value));
  const destination = ref<Id>();
  const options = ref<{ value: Id; label: string }[]>([]);
  const locked = computed(() => loading.value || saving.value || !!action.value || !!form.value?.open);
  let mounted = true;
  let sequence = 0;
  const active = () => mounted && available.value && isCurrentSession(session);
  onBeforeUnmount(() => {
    mounted = false;
    sequence++;
  });
  const list = useRecordList<LocationVO>(() => rows.value, {
    disabled: () => loading.value || saving.value || !!action.value || !!form.value?.saving,
    open: openRecord,
    isOpen: () => !!form.value?.open,
    beforeLeave: leaveEditor,
  });
  const batchDisabled = computed(() => locked.value || !list.selected.length || !!blocked.value);
  const partial = computed(() => {
    const value = applied.value;
    return !!(value.name || value.enabled != null || value.extensionFilter || value.headerFilters?.length || value.headerSort);
  });
  const hasLabel = (resource: string) => user.canViewField(resource, 'name') || user.canViewField(resource, 'code');
  const permitted = computed(() =>
    locationColumns.filter((col) => {
      if (col.dataIndex === 'customers' && (!user.hasPermission('customer:archive:query') || !hasLabel('customer'))) return false;
      if (col.dataIndex === 'accessories' && (!user.hasPermission('material:accessory:query') || !hasLabel('materialAccessory'))) return false;
      return view(col.field ?? col.dataIndex);
    })
  );
  const signature = computed(() => permitted.value.map((col) => col.dataIndex).join(','));
  const columns = ref([...permitted.value]);
  function changeColumns(next: typeof locationColumns) {
    if (!active()) return;
    const allowedFields = new Set(permitted.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedFields.has(col.dataIndex));
  }
  function names(items: LocationReference[] | undefined, resource: string) {
    return (
      items
        ?.map((r) => (user.canViewField(resource, 'name') && r.name) || (user.canViewField(resource, 'code') && r.code))
        .filter(Boolean)
        .join('、') || '—'
    );
  }
  function openRecord(row: LocationVO) {
    if (active() && props.warehouseId) return form.value?.showModal(row.id, props.warehouseId);
  }
  function create() {
    if (active() && can('add') && props.warehouseId && props.enabled !== false && !locked.value)
      void form.value?.showModal(undefined, props.warehouseId);
  }
  watch([available, signature], () => {
    columns.value = [...permitted.value];
    Object.assign(query, { name: undefined, enabled: undefined, order: defaultOrder(), headerFilters: undefined, headerSort: undefined });
    applied.value = { order: defaultOrder() };
    extensionFilter.value = undefined;
  });
  watch(
    [() => props.warehouseId, available, signature, () => user.permissionVersion, () => user.fieldPermissionMap],
    () => {
      sequence++;
      rows.value = [];
      total.value = 0;
      list.clear();
      list.locate(undefined);
      action.value = undefined;
      targets.value = [];
      destination.value = undefined;
      options.value = [];
      emptyBox.value = undefined;
      loading.value = false;
      query.pageNum = 1;
      if (props.warehouseId && active()) void queryPage();
    },
    { immediate: true }
  );
  let pendingRefresh: Promise<boolean> | undefined;
  function saved(id?: Id) {
    pendingRefresh = list.refreshAfterSave(() => queryPage(applied.value, true), id);
    return pendingRefresh;
  }
  async function leaveEditor(): Promise<boolean> {
    if (!form.value?.open) return true;
    const previous = pendingRefresh;
    if (!(await form.value.requestClose())) return false;
    return previous === pendingRefresh || (await pendingRefresh) === true;
  }
  async function queryPage(filter = applied.value, retained = false): Promise<boolean> {
    const editing = retained && (action.value === 'move' || action.value === 'emptyBox');
    if (!props.warehouseId || !active() || (!editing && (saving.value || action.value))) return false;
    const current = ++sequence;
    loading.value = true;
    failed.value = false;
    if (!retained) {
      list.clear();
      list.locate(undefined);
    }
    try {
      const { data } = await locationApi.queryPage({ ...filter, warehouseId: props.warehouseId, pageNum: query.pageNum, pageSize: query.pageSize });
      if (!active() || sequence !== current) return false;
      applied.value = { ...filter };
      total.value = data.total;
      const last = Math.max(1, Math.ceil(data.total / query.pageSize));
      if (query.pageNum > last) {
        query.pageNum = last;
        return await queryPage(filter, retained);
      }
      rows.value = data.list;
      blocked.value = '';
      return true;
    } catch (error) {
      if (active() && sequence === current) {
        rows.value = [];
        total.value = 0;
        failed.value = true;
        errorReporter.captureError(error);
      }
      return false;
    } finally {
      if (current === sequence) loading.value = false;
    }
  }
  function reloadList() {
    return queryPage();
  }
  function search() {
    query.pageNum = 1;
    const { name, enabled, headerFilters, headerSort } = query;
    void queryPage({ name, enabled, order: query.order ?? defaultOrder(), headerFilters, headerSort, ...dynamicParams() });
  }
  function reset() {
    extensionFilter.value = undefined;
    Object.assign(query, { name: undefined, enabled: undefined, order: defaultOrder(), headerFilters: undefined, headerSort: undefined });
    search();
  }
  function pageChange(page: number, size: number) {
    query.pageNum = size === query.pageSize ? page : 1;
    query.pageSize = size;
    void queryPage();
  }
  const targetLabels = computed(
    () =>
      targets.value
        .slice(0, 5)
        .map((row) => (view('name') && row.name) || (view('code') && row.code) || '库位')
        .join('、') + (targets.value.length > 5 ? ' 等' : '')
  );
  function allowed(key: Action) {
    if (!can(key)) return false;
    if (key === 'delete') return true;
    const field = key === 'move' ? 'warehouseId' : key === 'emptyBox' ? 'isEmptyBox' : 'enabled';
    return user.canEditField('basicLocation', field);
  }
  function begin(key: Action) {
    if (!active() || batchDisabled.value || !allowed(key) || (key === 'move' && partial.value)) return;
    fieldMessage.value = '';
    fieldLocked.value = false;
    fieldWarning.value = false;
    targets.value = list.selected.map((row) => ({ ...row }));
    action.value = key;
  }
  function changeStatus(enabled: boolean) {
    begin(enabled ? 'enable' : 'disable');
  }
  function changeEmptyBox() {
    emptyBox.value = undefined;
    begin('emptyBox');
  }
  function remove() {
    begin('delete');
  }
  async function move() {
    if (!active() || batchDisabled.value || partial.value || !allowed('move')) return;
    const current = sequence;
    loading.value = true;
    try {
      const { data } = await warehouseApi.queryTree({ purpose: 'locationTarget' });
      if (current !== sequence || !active()) return;
      options.value = data
        .filter((row) => row.id !== props.warehouseId)
        .map((row) => ({
          value: row.id,
          label: [user.canViewField('basicWarehouse', 'name') && row.name, user.canViewField('basicWarehouse', 'code') && row.code]
            .filter(Boolean)
            .join(' · '),
        }))
        .filter((option) => option.label);
      destination.value = undefined;
      loading.value = false;
      begin('move');
    } catch (error) {
      if (active() && sequence === current) errorReporter.captureError(error);
    } finally {
      if (current === sequence) loading.value = false;
    }
  }
  function cancel() {
    if (!saving.value) action.value = undefined;
  }
  async function confirm() {
    const key = action.value;
    if (!key || !active() || saving.value || fieldLocked.value || !props.warehouseId || !targets.value.length) return;
    const selected = list.selected;
    if (!allowed(key) || selected.length !== targets.value.length ||
        targets.value.some((row, i) => row.id !== selected[i].id || row.version !== selected[i].version)) {
      cancel();
      message.warning('所选库位、版本或权限已变化，请重新选择');
      return;
    }
    const input = { warehouseId: props.warehouseId, rows: targets.value.map(({ id, version }) => ({ id, version })) };
    const current = sequence;
    const editing = key === 'emptyBox' || key === 'move';
    const before = targets.value;
    const value = emptyBox.value;
    const sameAction = () => active() && action.value === key && targets.value === before && props.warehouseId === input.warehouseId;
    let committed = false;
    saving.value = true;
    fieldMessage.value = '';
    try {
      switch (key) {
        case 'delete':
          await locationApi.delete(input);
          break;
        case 'enable':
        case 'disable':
          await locationApi.updateStatus({ ...input, enabled: key === 'enable' });
          break;
        case 'emptyBox':
          if (value === undefined || !emptyBoxChanged.value) return;
          await locationApi.updateEmptyBox({ ...input, emptyBox: value });
          break;
        case 'move':
          if (!destination.value || partial.value || !options.value.some((item) => item.value === destination.value)) return;
          await locationApi.move({ ...input, targetWarehouseId: destination.value });
      }
      if (!sameAction() || current !== sequence) return;
      message.success('已' + titles[key] + ' ' + input.rows.length + ' 条');
      if (editing) {
        committed = true;
        fieldLocked.value = true;
        const refreshed = await saved();
        if (!sameAction()) return;
        const previous = new Map(before.map((row) => [row.id, row.version]));
        if (!refreshed || !allowed(key)) {
          fieldWarning.value = true;
          fieldMessage.value = '已保存，无法核对最新资料。请关闭后刷新列表。';
        } else if (key === 'move') {
          // 迁出后不能继续用原仓库和旧版本发起移动，也不能改用老列表中新定位的其他行。
          fieldWarning.value = rows.value.some((row) => previous.has(row.id));
          fieldMessage.value = fieldWarning.value ? '已保存，请刷新列表核对仓库。' : '库位已移出当前仓库。再次修改请在目标仓库选择这些库位。';
        } else {
          const latest = list.selected;
          if (latest.length === previous.size && latest.every((row) => previous.has(row.id) && Number.isSafeInteger(row.version) &&
              row.version >= previous.get(row.id)! && row.isEmptyBox === value)) {
            targets.value = latest.map((row) => ({ ...row }));
            fieldMessage.value = '已保存，可继续修改所选库位的空箱设置。';
            fieldLocked.value = false;
          } else {
            fieldWarning.value = true;
            fieldMessage.value = '已保存，当前列表无法核对全部原记录。请关闭后重新选择库位。';
          }
        }
        return;
      }
    } catch (error) {
      if (sameAction() && committed) {
        fieldWarning.value = true;
        fieldMessage.value = '已保存，读取最新资料失败。请关闭后刷新列表核对。';
        errorReporter.captureError(error);
      } else if (current === sequence && sameAction()) {
        const { code } = readSaveFailure(error);
        if (!code || code === 30004) blocked.value = '请求结果未知，请刷新核对后再操作';
        if (code === 30038) blocked.value = '库位信息已变化，请刷新核对';
        if (editing && blocked.value) {
          fieldWarning.value = fieldLocked.value = true;
          fieldMessage.value = blocked.value;
        }
        errorReporter.captureError(error);
      }
      return;
    } finally {
      saving.value = false;
      if (!editing && sameAction()) action.value = undefined;
    }
    await reloadList();
  }
  function openImport() {
    if (active() && can('import') && !locked.value) importer.value?.open();
  }
  async function exportExcel() {
    if (!active() || !can('export') || locked.value || !props.warehouseId) return;
    loading.value = true;
    const current = sequence;
    try {
      await locationApi.exportExcel({ ...applied.value, warehouseId: props.warehouseId });
    } catch (error) {
      if (active() && current === sequence) errorReporter.captureError(error);
    } finally {
      if (current === sequence) loading.value = false;
    }
  }
  async function openManual() {
    if (!active() || !canManual.value || manualLoading.value) return;
    const menuId = route.meta.id;
    if (typeof menuId !== 'string') {
      message.warning('未找到当前菜单');
      return;
    }
    manualLoading.value = true;
    try {
      const { data } = (await helpDocApi.queryListByRelation(menuId)) as { data: { id: Id }[] };
      if (!active() || !canManual.value) return;
      if (!data.length) {
        message.info('当前菜单尚未关联操作手册');
        return;
      }
      const detail = await helpDocApi.queryUserDetail(data[0].id);
      if (active() && canManual.value) manual.value = detail.data;
    } catch (error) {
      if (active()) errorReporter.captureError(error);
    } finally {
      manualLoading.value = false;
    }
  }

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => archiveColumns.value,
  );
  const archiveColumns = useArchiveTable(
    () => companyTools.value?.arranged ?? columns.value,
    () => rows.value,
    [
      {
        source: 'customer', label: '客户', slot: 'customers', ids: (row) => row.customerIds ?? row.customers?.map((item) => item.id),
        enabled: () => !loading.value && available.value && !!props.warehouseId && !failed.value &&
          view('customerIds') && hasLabel('customer') &&
          referenceVisible('customers'),
      },
      {
        source: 'materialAccessory', label: '物料', slot: 'accessories', ids: (row) => row.accessoryIds ?? row.accessories?.map((item) => item.id),
        enabled: () => !loading.value && available.value && !!props.warehouseId && !failed.value &&
          view('accessoryIds') && hasLabel('materialAccessory') &&
          referenceVisible('accessories'),
      },
    ]
  );

  const warehouseHint = useArchiveOptions({
    source: 'basicWarehouse', label: '目标仓库', slot: 'moveWarehouse', view: 'detail',
    enabled: () => available.value && action.value === 'move' && can('move') && view('warehouseId') && hasLabel('basicWarehouse'),
    selected: () => destination.value,
    options: () => options.value.map((item) => item.value),
  });
</script>
<style scoped>
  .warehouse-caption {
    font-size: 14px;
    overflow-wrap: anywhere;
    margin: 0 0 12px;
  }
  .manual {
    width: 100%;
    height: 60vh;
    border: 0;
  }
</style>
