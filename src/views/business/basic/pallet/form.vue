<template>
  <RecordPanel
    ref="panel"
    :open="opened"
    :title="creating ? '新建托盘' : sheet.code || sheet.name || '托盘详情'"
    :navigation="creating ? undefined : navigation"
    :busy="busy"
    :dirty="dirty"
    :draft="draft"
    :tracking-ready="ready"
    :change-labels="labels"
    :save-changes="dirty ? save : undefined"
    @close="opened = false"
  >
    <a-spin :spinning="busy">
      <a-alert v-if="failed" type="error" message="读取失败，请检查档案、仓库和装箱来源授权" />
      <a-form v-else-if="ready" layout="vertical" :model="sheet" :disabled="busy || stale">
        <a-card size="small" :bordered="false">
          <template #title>
            <a-space wrap>
              <a-button v-if="!creating" type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开' : '收起' }}主档</a-button>
              <a-tag v-if="sheet.loaded != null" :color="sheet.loaded ? 'blue' : 'default'">{{ sheet.loaded ? '非空盘' : '空盘' }}</a-tag>
              <span v-if="sheet.boxCount != null">{{ sheet.boxCount }} 箱</span><span v-if="sheet.quantity != null">{{ sheet.quantity }} 件</span>
            </a-space>
          </template>
          <template #extra><DesignTools :disabled="busy || dirty" :id="sheet.id" :anchors="[{ value: 'record', label: '托盘资料' }]" /></template>
          <a-row v-show="!collapsed" :gutter="16">
            <a-col v-if="view('code') && design.shown('code')" :xs="24" :md="12">
              <a-form-item label="托盘编码" name="code" :required="!creating && codeEditable">
                <a-input
                  v-model:value="sheet.code"
                  :maxlength="50"
                  :disabled="!codeEditable"
                  :placeholder="codeEditable ? (creating ? '留空自动发号，也可录入旧编码' : '请输入托盘编码') : undefined"
                />
              </a-form-item>
            </a-col>
            <a-col v-if="view('name')" :xs="24" :md="12">
              <a-form-item label="托盘名称" name="name" :required="edit('name') && !loadingBox">
                <a-input v-model:value="sheet.name" :maxlength="100" :disabled="!edit('name') || loadingBox" />
              </a-form-item>
            </a-col>
            <a-col v-if="source(false) && design.shown('warehouseId')" :xs="24" :md="12">
              <a-form-item label="仓库" name="warehouseId">
                <CommonSelect
                  v-if="edit('warehouseId') && !sheet.loaded"
                  type="palletWarehouse"
                  :value="sheet.warehouseId ?? undefined"
                  :disabled="loadingBox || (!!sheet.locationId && (!edit('locationId') || !source(true)))"
                  @update:value="changeWarehouse"
                  :historical-label="sheet.warehouseId === initial.warehouseId ? initial.warehouseName : undefined"
                  remote-search
                  placeholder="选择成品仓或共用仓"
                />
                <a-input v-else disabled :value="sheet.warehouseName || '—'" />
              </a-form-item>
            </a-col>
            <a-col v-if="source(false) && source(true) && design.shown('locationId')" :xs="24" :md="12">
              <a-form-item label="库位" name="locationId">
                <CommonSelect
                  v-if="edit('locationId')"
                  :key="sheet.warehouseId ?? ''"
                  type="palletLocation"
                  :value="sheet.locationId ?? undefined"
                  :params="{ warehouseId: sheet.warehouseId ?? undefined }"
                  :disabled="!sheet.warehouseId || loadingBox || (sheet.loaded === true && !sheet.lines)"
                  @update:value="sheet.locationId = Array.isArray($event) ? $event[0] : $event"
                  :historical-label="sheet.locationId === initial.locationId ? initial.locationName : undefined"
                  remote-search
                  :placeholder="sheet.warehouseId ? '选择本仓空闲库位' : '先选仓库'"
                />
                <a-input v-else disabled :value="sheet.locationName || '—'" />
              </a-form-item>
            </a-col>
            <a-col v-if="positionHint" :span="24" class="position-hint">
              <a-alert show-icon type="info" :message="positionHint" />
            </a-col>
            <a-col v-if="view('remark') && design.shown('remark')" :span="24">
              <a-form-item label="备注" name="remark">
                <a-textarea
                  :value="sheet.remark ?? undefined"
                  @update:value="sheet.remark = $event"
                  :maxlength="500"
                  :disabled="!edit('remark') || loadingBox"
                  :rows="2"
                />
              </a-form-item>
            </a-col>
            <FieldSlot after="record" :disabled="!editable || loadingBox" />
          </a-row>
        </a-card>
        <a-card v-if="!creating" size="small" :bordered="false" class="detail">
          <a-tabs v-if="sheet.lines || historyAccess" v-model:active-key="tab">
            <a-tab-pane v-if="sheet.lines && view('lines')" key="lines" tab="在盘箱贴">
              <a-space wrap>
                <a-button v-if="canLoad" :disabled="dirty || !sheet.warehouseId" @click="tab = 'load'">扫码装盘</a-button>
                <RowSettings group="lines" :disabled="busy || dirty || stale" />
              </a-space>
              <RecordTable
                :data-source="sheet.lines"
                :columns="columns"
                :table-id="TABLE_ID_CONST.BUSINESS.BASIC_PALLET_LINES"
                row-key="id"
                :pagination="false"
                :scroll="{ x: 'max-content' }"
                size="small"
                bordered
              >
                <template #bodyCell="{ column, record, text }">
                  <RowCell
                    v-if="column.dynamic"
                    :item="column.dynamic"
                    :rows="[record]"
                    group="lines"
                    :editable="edit('lines') && !stale && !loadingBox"
                  />
                  <a-popconfirm
                    v-else-if="column.dataIndex === 'actions'"
                    title="确认将这箱从托盘卸下？"
                    :disabled="busy || dirty || stale"
                    @confirm="submit('unload', record.id)"
                  >
                    <a-button type="link" :disabled="busy || dirty || stale">卸盘</a-button>
                  </a-popconfirm>
                  <template v-else>{{ text ?? '—' }}</template>
                </template>
              </RecordTable>
            </a-tab-pane>
            <a-tab-pane v-if="canLoad" key="load" tab="装盘">
              <a-form-item label="已封箱箱码" required>
                <a-input
                  v-model:value.trim="boxCode"
                  :maxlength="100"
                  :disabled="!sheet.warehouseId || edited"
                  placeholder="绑定仓库后，扫描同仓已封箱的箱贴"
                />
              </a-form-item>
              <RowFields group="lines" :row="newRow" :editable="!edited && !busy && !stale" />
            </a-tab-pane>
            <a-tab-pane v-if="historyAccess" key="history" tab="变更记录">
              <a-empty v-if="!history.length" description="暂无变更记录" />
              <a-list v-else :data-source="history" size="small">
                <template #renderItem="{ item }"
                  ><a-list-item>{{ item.occurTime }} {{ item.operation }}</a-list-item></template
                >
              </a-list>
            </a-tab-pane>
          </a-tabs>
          <ArchiveSummary :fields="audit" />
        </a-card>
      </a-form>
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">取消</a-button>
        <a-button v-if="ready && (editable || loadingBox)" type="primary" :loading="busy" :disabled="stale || (!creating && !dirty)" @click="save">
          {{ loadingBox ? '确认装盘' : '保存' }}
        </a-button>
        <a-popconfirm
          v-if="ready && !creating && can('delete')"
          title="确认删除此空托盘？"
          :disabled="busy || dirty || stale || sheet.loaded"
          @confirm="submit('delete')"
        >
          <a-button danger :disabled="busy || dirty || stale || sheet.loaded">删除</a-button>
        </a-popconfirm>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, watch, nextTick, onBeforeUnmount } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';
  import { palletApi } from '/@/api/business/basic/pallet/pallet-api';
  import { palletChanges, type Pallet, type PalletHistory, type PalletLine } from '/@/api/business/basic/pallet/pallet-model';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { archiveSummaryFields } from '/@/components/business/archive-summary';
  import { useDesign, fieldIssue } from '/@/components/business/design/page-design';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import DesignTools from '/@/components/business/design/design-tools.vue';
  import FieldSlot from '/@/components/business/design/field-slot.vue';
  import { missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';

  defineProps<{ navigation: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore(),
    design = useDesign(),
    rowFields = useRowColumns();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const opened = ref(false),
    busy = ref(false),
    ready = ref(false),
    failed = ref(false),
    stale = ref(false),
    collapsed = ref(false);
  const sheet = ref<Partial<Pallet>>({}),
    initial = ref<Partial<Pallet>>({}),
    history = ref<PalletHistory[]>([]);
  const boxCode = ref(''),
    newRow = ref<Partial<PalletLine>>({}),
    tab = ref('lines');
  const creating = computed(() => !sheet.value.id);
  const can = (action: string) => user.permissionsReady && user.hasPermission('basic:pallet:' + action);
  const view = (key: string) => user.canViewField('basicPallet', key);
  const editable = computed(() => can(creating.value ? 'add' : 'update'));
  const edit = (key: string) => editable.value && view(key) && user.canEditField(creating.value ? 'basicPalletCreate' : 'basicPallet', key);
  const lineView = (key: string) => user.canViewField('basicPalletLine', key);
  function source(location: boolean) {
    const resource = location ? 'basicLocation' : 'basicWarehouse';
    return (
      view(location ? 'locationId' : 'warehouseId') &&
      user.hasPermission(location ? 'basic:location:query' : 'basic:warehouse:query') &&
      (user.canViewField(resource, 'name') || user.canViewField(resource, 'code'))
    );
  }
  const positionHint = computed(() => {
    if (creating.value || !editable.value || !source(false)) return '';
    if (sheet.value.loaded && source(true) && edit('locationId') && design.shown('locationId')) {
      return sheet.value.lines
        ? '托盘上有箱贴，可直接改到本仓空闲库位。换仓前请先卸下全部箱贴。'
        : '托盘上有箱贴，调整库位需要在盘箱贴及装箱来源查看权限。';
    }
    if (sheet.value.warehouseId !== initial.value.warehouseId && initial.value.warehouseId) {
      return sheet.value.warehouseId
        ? '保存时将解除原仓位并绑定新仓位。如需指定库位，请在本次保存前选好。'
        : '保存时将解除仓库和库位绑定。';
    }
    return '';
  });
  const lineAction = computed(
    () => !!sheet.value.lines && lineView('boxCode') && user.canEditField('basicPallet', 'lines') && user.hasPermission('stock:packing:query')
  );
  const canLoad = computed(() => lineAction.value && can('load') && user.canEditField('basicPalletLineCreate', 'boxCode') && source(false));
  const historyAccess = computed(() => user.hasPermission('support:dataChangeLog:query'));
  const audit = computed(() => archiveSummaryFields(sheet.value, view, user.administratorFlag));
  const labels = {
    code: '托盘编码',
    name: '托盘名称',
    warehouseId: '仓库',
    locationId: '库位',
    remark: '备注',
    lines: '在盘箱贴',
    boxCode: '箱码',
    extensions: '动态字段',
    newRow: '装盘明细',
  };
  const columns = computed(() => [
    ...Object.entries({ boxCode: '箱码', quantity: '件数' })
      .filter(([k]) => lineView(k))
      .map(([dataIndex, title]) => ({ title, dataIndex, width: 190 })),
    ...rowFields.columns('lines'),
    ...(lineAction.value && can('unload') ? [{ dataIndex: 'actions', title: '操作', width: 90, headerQuery: false }] : []),
  ]);
  provideRowSheet(
    () => sheet.value,
    (key) => edit(key) && !busy.value && !stale.value,
    () => initial.value
  );
  const draft = computed(() => ({ ...sheet.value, extensions: design.patch.value, boxCode: boxCode.value, newRow: newRow.value }));
  const edited = computed(() => JSON.stringify(sheet.value) !== JSON.stringify(initial.value) || Object.keys(design.patch.value).length > 0);
  const loadingBox = computed(() => !!boxCode.value || !!Object.keys(newRow.value.rowExtensions ?? {}).length);
  const codeEditable = computed(() => edit('code') && !loadingBox.value && design.shown('code'));
  const dirty = computed(() => ready.value && !stale.value && (edited.value || loadingBox.value));
  function changeWarehouse(value?: Id | Id[]) {
    const id = Array.isArray(value) ? value[0] : value;
    if (sheet.value.warehouseId === id) return;
    sheet.value.warehouseId = id;
    sheet.value.locationId = undefined;
  }
  let sequence = 0;
  async function showModal(id?: Id) {
    if (busy.value || !can('query')) return;
    const token = ++sequence,
      session = captureSession();
    opened.value = true;
    ready.value = false;
    busy.value = true;
    failed.value = false;
    stale.value = false;
    collapsed.value = false;
    boxCode.value = '';
    newRow.value = {};
    sheet.value = {};
    initial.value = {};
    history.value = [];
    try {
      if (!design.schema.value) await design.refresh();
      if (token !== sequence || !isCurrentSession(session)) return;
      const doc: Partial<Pallet> = id ? (await palletApi.queryDetail(id)).data : {};
      if (token !== sequence || !isCurrentSession(session)) return;
      sheet.value = doc;
      initial.value = JSON.parse(JSON.stringify(doc));
      tab.value = doc.lines ? 'lines' : 'history';
      design.reset(doc, !id);
      if (id) design.opened(id);
      ready.value = true;
      await nextTick();
      panel.value?.resetChanges();
    } catch {
      if (token === sequence) failed.value = true;
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  watch([tab, () => sheet.value.id], async ([key, id]) => {
    const token = sequence,
      session = captureSession();
    if (key !== 'history' || !id || !historyAccess.value) return;
    try {
      const { data } = await palletApi.history(id);
      if (token === sequence && isCurrentSession(session)) history.value = data;
    } catch {
      if (token === sequence) message.error('变更记录读取失败');
    }
  });
  async function submit(action: 'save' | 'unload' | 'load' | 'delete', lineId?: Id) {
    if (busy.value || stale.value || !ready.value || !can('query')) return;
    const token = sequence,
      session = captureSession();
    busy.value = true;
    try {
      const doc = sheet.value;
      if (action === 'save') {
        if (!editable.value) return;
        if (!creating.value && codeEditable.value && !doc.code?.trim()) {
          collapsed.value = false;
          return message.warning('请填写托盘编码');
        }
        if (edit('name') && !doc.name?.trim()) return message.warning('请填写托盘名称');
        const appearance = design.schema.value?.appearance,
          before = creating.value ? undefined : initial.value;
        if (missingRequired(appearance, doc, before, edit)) return message.warning('请补齐必填项目');
        const issue =
          mainViolation(appearance, doc, before, edit) ??
          fieldIssue(design.fields.value, design.values.value, design.initial.value, creating.value) ??
          rowFields.missing(doc, before, edit);
        if (issue) return message.warning(issue.message);
        const body = palletChanges(doc, initial.value, edit);
        body.extensions = design.patch.value;
        if (doc.id && doc.version != null) {
          const changes: NonNullable<typeof body.lineChanges> = {};
          if (edit('lines'))
            for (const line of doc.lines ?? []) {
              const patch: Partial<PalletLine> = {};
              if (rowFields.patch('lines', line, initial.value.lines?.find((v) => v.id === line.id), patch) && patch.rowExtensions)
                changes[line.id] = patch.rowExtensions;
            }
          if (Object.keys(changes).length) body.lineChanges = changes;
          await palletApi.update({ ...body, id: doc.id, version: doc.version });
        } else await palletApi.create(body);
      } else {
        if (!doc.id || doc.version == null || !can(action)) return;
        const key = { id: doc.id, version: doc.version };
        if (edited.value) return message.warning('请先保存托盘修改');
        if (action === 'load') {
          if (!canLoad.value || !boxCode.value || !doc.warehouseId) return message.warning('请绑定仓库并扫描箱码');
          const issue = rowFields.missing({ lines: [newRow.value] }, undefined, () => true);
          if (issue) return message.warning(issue.message);
          const patch: Partial<PalletLine> = {};
          rowFields.patch('lines', newRow.value, undefined, patch);
          await palletApi.load({ ...key, boxCode: boxCode.value, rowExtensions: patch.rowExtensions });
        } else if (action === 'unload' && lineId && lineAction.value) await palletApi.unload({ ...key, lineId });
        else if (action === 'delete') await palletApi.delete(key);
        else return;
      }
      if (token !== sequence || !isCurrentSession(session)) return;
      message.success('托盘已更新');
      ready.value = false;
      opened.value = false;
      emit('reloadList');
    } catch (error) {
      if (token !== sequence || !isCurrentSession(session)) return;
      const { code } = readSaveFailure(error);
      if (code == null || code === 30004) {
        stale.value = true;
        Modal.warning({ title: '保存结果待核对', content: '请重新查询托盘及箱贴状态后再操作。' });
      }
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  const save = () => submit(loadingBox.value ? 'load' : 'save');
  const requestClose = () => panel.value?.requestClose() ?? true;
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], () => {
    sequence++;
    opened.value = false;
    busy.value = false;
    ready.value = false;
    sheet.value = {};
    initial.value = {};
    history.value = [];
    boxCode.value = '';
    newRow.value = {};
  });
  onBeforeUnmount(() => {
    sequence++;
  });
  defineExpose({ showModal, requestClose, busy, opened });
</script>
<style scoped>
  .position-hint {
    margin-bottom: 12px;
  }
  .detail {
    margin-top: 12px;
  }
</style>
