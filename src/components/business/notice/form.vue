<template>
  <RecordPanel
    ref="panel"
    class="notice-panel"
    :open="visible"
    :title="savedIssue ? '保存结果' : title"
    :navigation="savedIssue ? undefined : original && (navigation?.recordKey == null || navigation.recordKey === original.id) ? navigation : undefined"
    :busy="locked"
    :dirty="!savedIssue && dirty"
    :draft="tracked"
    :change-labels="titles"
    :tracking-ready="!savedIssue && extra.ready.value"
    :save-changes="savedIssue ? undefined : editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <a-alert v-if="savedIssue" type="warning" show-icon :message="savedIssue" />
    <div v-else class="notice-sheet">
      <RecordSection class="sheet-card" title="单据信息">
        <template #meta>
          <a-tag v-if="status" :color="colors[status]">{{ states[status] }}</a-tag>
          <span v-if="collapsed" class="summary">{{ summary }}</span>
          <a-button type="link" class="collapse" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
            {{ collapsed ? '展开单头' : '收起单头' }} <DownOutlined v-if="collapsed" /><UpOutlined v-else />
          </a-button>
        </template>
        <div v-show="!collapsed">
          <p v-if="canViewAllot() && original?.allotNumbers?.length">
            关联调拨单 {{ original.allotNumbers.join('、') }}，请在库存调拨单中核对过账状态。
          </p>
          <p v-if="view('applicationId') && original?.applicationIdLabel">
            原领料申请
            <a-button type="link" :disabled="locked" @click="openParent">{{ original.applicationIdLabel }}</a-button>
            <ReferenceValues inline :source="meta.resource" label="原领料申请" :id="original.applicationId" :enabled="!collapsed && view('number')" />
          </p>
          <p v-if="view('countId') && original?.countIdLabel">余料盘点单 {{ original.countIdLabel }}</p>
          <ReferenceValues v-if="original?.countIdLabel" source="stockCount" label="余料盘点" :id="original.countId" :enabled="!collapsed && view('countId')" />
          <p v-if="view('forceReason') && original?.forceReason">强制出库原因 {{ original.forceReason }}</p>
          <a-form :model="draft" class="header-grid" layout="vertical">
            <a-form-item
              v-for="key in mainFields"
              :key="key"
              :name="key"
              :label="key === 'sourceId' ? sourceTitle : titles[key]"
              :data-design-field="key"
              :required="write(key) && required(key)"
            >
              <template v-if="!write(key)">
                <router-link v-if="key === 'sourceId' && sourceLink && !dirty" :to="sourceLink">{{ label(key) }}</router-link>
                <router-link
                  v-else-if="key === 'mpsId' && draft.mpsId && draft.mpsIdLabel && !dirty"
                  :to="{ path: '/business/mps/order/list', query: { usageId: draft.mpsId } }"
                  >{{ label(key) }}</router-link
                >
                <span v-else class="readonly">{{ label(key) }}</span>
                <ReferenceValues v-if="key === 'sourceId' && draft.sourceType" inline :source="sourceModules[draft.sourceType]" :label="sourceTitle" :id="draft.sourceId" :enabled="!collapsed && shown(key) && source(draft.sourceType)" />
                <ReferenceValues v-else-if="key === 'mpsId'" inline source="mpsOrder" label="制单" :id="draft.mpsId" :enabled="!collapsed && shown(key)" />
                <ReferenceValues v-else-if="key === 'warehouseId'" inline source="basicWarehouse" label="发料仓" :id="draft.warehouseId" :enabled="!collapsed && shown(key)" />
                <span v-if="editable" class="blocked">无修改权限</span>
              </template>
              <a-select
                v-else-if="key === 'sourceType'"
                :value="draft.sourceType"
                aria-label="来源类型"
                :disabled="locked || sourceLocked || !write('sourceId')"
                @change="changeSource"
              >
                <a-select-option v-for="type in availableSources()" :key="type" :value="type">{{ sources[type] }}</a-select-option>
              </a-select>
              <CommonSelect
                v-else-if="key === 'warehouseId' || key === 'sourceId' || key === 'mpsId'"
                :key="key + ':' + (key === 'warehouseId' ? '' : draft.sourceType) + (key === 'mpsId' ? draft.sourceId : '')"
                type="notice"
                remote-search
                :params="options[key]"
                :value="draft[key]"
                :aria-label="key === 'sourceId' ? sourceTitle : titles[key]"
                :placeholder="'搜索' + (key === 'sourceId' ? sourceTitle : titles[key])"
                :historical-labels="labels(draft[key], label(key))"
                :disabled="locked || referenceLocked(key)"
                @option-change="(id?: Id, text?: string) => setOption(key, id, text)"
              />
              <a-date-picker
                v-else-if="key === 'date' || key === 'dueDate'"
                v-model:value="draft[key]"
                value-format="YYYY-MM-DD"
                :aria-label="titles[key]"
                :disabled="busy"
              />
            </a-form-item>
          </a-form>
          <div v-if="independentSource" class="lock-hint">
            {{ draft.sourceType === 'stock' ? '来源仓与发料仓一致，只能按选定的库存批次领用。' : '请先选择款号和发料仓，再按款号用料填写本次领用量。' }}
            配库后按批次生成其他出库草稿，过账后扣减库存。冲销后请先作废出库单。
          </div>
          <div v-if="editable && sourceLocked" class="lock-hint">
            {{ lines.length ? '来源已锁定。如需更换，请先移除通知明细。' : '当前制单只读，暂不能更换来源。' }}
          </div>
          <InlineFields :disabled="!editable || busy" :unsaved="dirty || busy" />
        </div>
      </RecordSection>
      <section v-if="tabs.length" class="sheet-card work">
        <a-tabs v-model:activeKey="tab" size="small">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.title" :disabled="locked" />
        </a-tabs>
        <div v-show="tab === 'lines'" v-if="view('lines')">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button
                v-if="mayAppend"
                type="primary"
                :disabled="locked || !draft.sourceId || (independentSource && !draft.warehouseId)"
                data-design-button="选择来源明细"
                data-design-trigger="saved"
                @click="picking = true"
                ><PlusOutlined />{{ draft.sourceType === 'stock' ? '导入库存物料' : draft.sourceType === 'style' ? '导入款 BOM' : '选择来源明细' }}</a-button
              >
              <a-button
                v-if="write('lines')"
                :disabled="busy || !selected.length"
                danger
                data-design-button="移除明细"
                data-design-trigger="saved"
                @click="remove"
                >移除所选</a-button
              >
              <RowSettings group="lines" :disabled="busy || dirty" />
            </div>
            <div class="table-setting-block">
              <span>已选 {{ selected.length }} 行</span>
            </div>
          </div>
          <p v-if="editable" class="hint">
            {{
              !mayAppend
                ? '请核对来源单、剩余用量的查看权及明细填写权'
                : !draft.sourceId
                ? '先选择来源单，再带入需要领用的明细。'
                : '保存草稿即登记领料申请。需要分批领用时，在出库计划中拆批审核，余量保留在原申请。'
            }}
          </p>
          <p v-else-if="status === 'APPROVED' && available.includes('allocate')" class="hint">
            在「配库明细」中自动分配或按批次拆分数量。配库只预占可用库存。
          </p>
          <RecordTable
            @column-visibility="rowAnchors.changed"
            :table-id="TABLE_ID_CONST.NOTICE_LINES[kind]"
            :row-key="rowKey"
            :columns="sourceDisplayColumns"
            ref="detailTable"
            :data-source="lines"
            :local-page="localPage"
            @local-rows="syncRows"
            @query-change="queryChanged"
            :pagination="false"
            :row-selection="write('lines') ? { selectedRowKeys: checked, preserveSelectedRowKeys: true, onChange: select } : undefined"
            :scroll="{ x: 'max-content', y: collapsed ? 'max(260px,calc(100dvh - 350px))' : 'max(240px,calc(100dvh - 500px))' }"
            size="small"
            bordered
            data-change-field="lines"
          >
            <template #bodyCell="{ record, column }">
              <span v-if="column.dataIndex === 'idx'">{{ rowNumber(record) }}</span>
              <RowCell v-else-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
              <template v-else-if="view(column.dataIndex)">
                <template v-if="!write(column.dataIndex)">
                  <span v-if="numeric.has(column.dataIndex)" class="decimal">{{ displayDecimal(record[column.dataIndex]) }}</span>
                  <span v-else class="readonly">{{ record[labelKey(column.dataIndex)] || '—' }}</span>
                </template>
                <span v-else-if="column.dataIndex === 'demand'" class="readonly">{{ record.demandLabel || '—' }}</span>
                <DecimalNumber
                  v-else-if="column.dataIndex === 'quantity'"
                  v-model:value="record.quantity"
                  :controls="false"
                  :disabled="busy"
                  aria-label="通知数量"
                  placeholder="大于零"
                />
                <a-textarea
                  v-else-if="column.dataIndex === 'lineRemark'"
                  v-model:value="record.lineRemark"
                  :maxlength="500"
                  :disabled="busy"
                  aria-label="明细备注"
                  :auto-size="{ minRows: 1, maxRows: 4 }"
                />
                <span v-if="editable && lineKeys.some((key: string) => key === column.dataIndex) && !write(column.dataIndex)" class="blocked"
                  >无修改权限</span
                >
              </template>
            </template>
            <template #emptyText>{{ lines.length ? '没有符合筛选条件的明细' : mayAppend ? '点击「选择来源明细」带入需要领用的物料' : '暂无明细' }}</template>
          </RecordTable>
          <div v-if="hasPages" class="query-table-page">
            <span class="record-count">已选 {{ selected.length }} 行</span>
            <a-pagination
              :current="page"
              :page-size="size"
              :total="matched.length"
              :disabled="busy"
              show-less-items
              show-size-changer
              show-quick-jumper
              :page-size-options="PAGE_SIZE_OPTIONS"
              :show-total="showTableTotal"
              @change="switchPage"
            />
          </div>
        </div>
        <AllocationPanel
          v-if="showAllocation && original"
          v-show="tab === 'allocations'"
          :key="original.id"
          ref="allocation"
          :kind="kind"
          :notice="original"
            :active="tab === 'allocations'"
          :busy="busy"
        />
        <a-form v-if="tab === 'plan' && original" :model="plan" layout="vertical">
          <template v-if="available.includes('split')">
            <p class="hint">拆出一批后，本申请保留待审余量。最后一批直接审核本单。</p>
            <div class="header-grid">
              <a-form-item label="申请明细" required>
                <a-select v-model:value="plan.splitLineId" :disabled="locked" :options="planLines" placeholder="选择待拆批的申请行">
                    <template #option="{ value, label }">
                      {{ label }}
                      <small v-if="describeSplit(splitMaterials.get(value))" style="display:block;white-space:normal">{{ describeSplit(splitMaterials.get(value)) }}</small>
                    </template>
                  </a-select>
                  <ReferenceValues v-if="plan.splitLineId" inline :source="materialSource()" label="物料" :id="splitMaterials.get(plan.splitLineId)" :enabled="showSplitMaterial" />
              </a-form-item>
              <a-form-item label="本批数量" required>
                <DecimalNumber v-model:value="plan.splitQuantity" :disabled="locked" :controls="false" />
              </a-form-item>
              <a-form-item label="计划出库日期" required>
                <a-date-picker v-model:value="plan.planDate" :disabled="locked" value-format="YYYY-MM-DD" />
              </a-form-item>
            </div>
          </template>
          <a-form-item v-if="available.includes('forceOut')" required label="强制出库原因">
            <a-textarea v-model:value="plan.forceReason" :maxlength="200" :disabled="locked" :rows="3" placeholder="提交后须由另一人复核" />
          </a-form-item>
          <template v-if="available.includes('countResidue')">
            <p class="hint">按库存批次录入实际剩余量。未填写的批次不转盘点，实盘为零请填 0。</p>
            <div class="header-grid">
              <a-form-item v-for="lot in residueLots" :key="lot.id" :label="lot.label">
                <DecimalNumber v-model:value="residues[lot.id]" :disabled="locked" :controls="false" />
                  <ReferenceValues inline source="supplyInventory" label="库存批次" :id="lot.id" :enabled="view('allocations') && view('lotId')" />
              </a-form-item>
            </div>
          </template>
        </a-form>
        <div v-if="shown('issueImages')" v-show="tab === 'images'">
          <FileUpload
            :key="original?.id || 'new'"
            :default-file-list="draft.issueFiles || []"
            multiple
            accept=".jpg,.jpeg,.png,.webp"
            :max-upload-size="9"
            button-text="添加图片"
            :disabled="busy || !write('issueImages') || !user.hasPermission('support:file:upload') || !imagesComplete"
            @pending="uploading = $event"
            @change="changeImages"
          />
          <p v-if="!imagesComplete">部分原图不可用，已保留关联。</p>
        </div>
        <a-form v-if="tab === 'remark' && shown('remark')" :model="draft" layout="vertical">
          <a-form-item label="备注" name="remark" data-design-field="remark" :required="write('remark') && required('remark')">
            <a-textarea v-model:value="draft.remark" :rows="4" :maxlength="500" :disabled="busy || !write('remark')" aria-label="备注" />
            <span v-if="editable && !write('remark')" class="blocked">无修改权限</span>
          </a-form-item>
        </a-form>
      </section>
      <ArchiveSummary :fields="audit" />
    </div>
    <template #footer="{ close }">
      <a-button v-if="savedIssue" @click="requestClose">关闭</a-button>
      <div v-else class="notice-actions">
        <a-space wrap>
          <a-button :disabled="locked" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
          <a-button v-if="editable" type="primary" data-design-button="保存" :loading="busy" :disabled="locked || planDirty || (!!original && !dirty)" @click="save"
            >保存草稿</a-button
          >
          <a-button
            v-for="op in available"
            :key="op"
            :danger="op === 'void' || op === 'delete'"
            :type="['allocate', 'transfer', 'approve'].includes(op) ? 'primary' : 'default'"
            :data-design-button="actions[op]"
            :data-design-key="actions[op]"
            :disabled="locked || blocked(op)"
            :title="blocked(op) ? '请先保存或放弃更改' : actionHint(op)"
            @click="transition(op)"
            >{{ op === 'transfer' && independentSource ? '转其他出库' : actions[op] }}</a-button
          >
        </a-space>
        <a-space wrap class="summary">
          <span v-if="view('totalQuantity')"
            >通知合计 <strong>{{ displayDecimal(totalQuantity) }}</strong></span
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>
  <DemandPicker v-if="picking" :draft="draft" :kind="kind" @close="picking = false" @add="append" />
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useProductionReferences, noticeDocuments } from '/@/components/business/mps/reference-columns';
  import { nextTick, ref, computed, watch, onBeforeUnmount } from 'vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import dayjs from 'dayjs';
  import { Modal, message } from 'ant-design-vue';
  import { DownOutlined, UpOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { useInlineFields } from '/@/components/business/design/inline';

  import { mainViolation } from '/@/components/business/design/value-rule';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';

  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { noticeApi } from '/@/api/business/notice/notice-api';
  import type { Action, Kind, Line, Notice, Source, IssuePlan } from '/@/api/business/notice/notice-model';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import {
    actions,
    operations,
    colors,
    states,
    numeric,
    titles,
    auditKeys,
    auditText,
    useAccess,
    independent,
    mandatory,
    lineKeys,
    lineColumns,
    labelKey,
    sources,
    headers,
    effects,
  } from './access';
  import { changed, quantityIssue, sumQuantity } from './lines';
  import DemandPicker from './demand-picker.vue';
  import AllocationPanel from './allocation.vue';
  const { kind } = defineProps<{ kind: Kind; navigation?: RecordNavigation }>();
  const api = noticeApi(kind);
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const { meta, can, view, write: canWrite, missing, allowed, hasSources, availableSources, source, canChoose, mayUseDemand, canViewAllot } = useAccess(kind);
  const savedIssue = ref('');
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields(meta.resource);
  const rows = useRowColumns(extra.design);
  const busy = ref(false),
    visible = ref(false),
    collapsed = ref(false),
    tab = ref('lines');
  const draft = ref<Partial<Notice>>({}),
    original = ref<Notice>();
  const picking = ref(false);
  const allocation = ref<InstanceType<typeof AllocationPanel>>();
  const uploading = ref(false);
  const locked = computed(() => busy.value || picking.value || uploading.value);
  const showAllocation = computed(
    () => !!original.value && view('allocations') && (allowed(original.value, 'allocate') || !!original.value.allocations?.length)
  );
  const lines = computed(() => draft.value.lines ?? []);
  const prior = computed(() => new Map(original.value?.lines?.map((row) => [row.id, row])));
  const checked = ref<Id[]>([]);
  const initial = ref('');
  let epoch = 0,
    sequence = 0;
  let session = captureSession();
  let confirm: ReturnType<typeof Modal.confirm> | undefined;
  const trackKeys = new WeakMap<Line, string>();
  function rowKey(row: Line) {
    if (row.id) return row.id;
    if (!trackKeys.has(row)) trackKeys.set(row, 'new-' + ++sequence);
    return trackKeys.get(row)!;
  }
  function select(keys: Id[]) {
    if (!busy.value && write('lines')) checked.value = keys;
  }
  const selected = computed(() => lines.value.filter((row) => checked.value.includes(rowKey(row))));
  const plan = ref<IssuePlan>({});
  const residues = ref<Record<Id, string | null>>({});
  const planOps: Action[] = ['split', 'forceOut', 'countResidue'];
  const planLines = computed(() => (original.value?.lines ?? []).filter(line => line.id && line.demandLabel && line.quantity)
    .map(line => ({ value: line.id, label: line.demandLabel + ' · 待审 ' + displayDecimal(line.quantity) })));
  const residueLots = computed(() => {
    const labels = new Map<Id, string>();
    for (const item of original.value?.allocations ?? []) {
      if (item.lotId && item.lotIdLabel && item.targetId) labels.set(item.lotId, item.lotIdLabel);
    }
    return Array.from(labels, ([id, label]) => ({ id, label }));
  });
  const planDirty = computed(() => Object.values(plan.value).some(Boolean) || Object.values(residues.value).some(value => value != null && value !== ''));
  const tracked = computed(() => ({ ...draft.value, plan: plan.value, residues: residues.value, extensions: extra.design.values.value }));
  const formDirty = computed(() => extra.dirty.value || initial.value !== draftValue(draft.value));
  const dirty = computed(() => visible.value && (allocation.value?.dirty || planDirty.value || formDirty.value));
  const blocked = (op: Action) => formDirty.value || (!!allocation.value?.dirty && op !== 'allocate') || (planDirty.value && !planOps.includes(op));
  const imagesComplete = computed(() => (draft.value.issueImages?.split(',').filter(Boolean) ?? []).every(id =>
    draft.value.issueFiles?.some(file => file.id === id)));
  function changeImages(files: UploadPreviewFile[]) {
    if (!write('issueImages') || busy.value || !imagesComplete.value || files.length > 9 || files.some(file => !file.id)) return;
    draft.value.issueImages = files.map(file => file.id).join(',');
    draft.value.issueFiles = files;
  }
  const title = computed(
    () => meta.title + (original.value ? (view('number') && original.value.number ? ' · ' + original.value.number : '') : ' · 新建')
  );
  const status = computed(() => (view('status') ? original.value?.status : undefined));
  const available = computed(() => operations.filter((op) => allowed(original.value, op)));
  const editable = computed(
    () =>
      can('query') &&
      (original.value
        ? status.value === 'DRAFT' && !original.value.allotNumbers?.length && can('update') && hasSources(original.value)
        : can('add'))
  );
  const write = (key: string) => editable.value && canWrite(key, !original.value);
  const required = (key: string) => mandatory(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => view(key) && (required(key) || extra.design.shown(key));
  const mainFields = computed(() =>
    headers.filter((key) => key !== 'remark' && (key !== 'mpsId' || draft.value.sourceType === 'plan') && shown(key))
  );
  const tabs = computed(() => [
    ...(view('lines') ? [{ key: 'lines', title: '单据明细（' + lines.value.length + '）' }] : []),
    ...(planOps.some(op => available.value.includes(op)) ? [{ key: 'plan', title: status.value === 'TRANSFERRED' ? '实盘余料' : '出库计划' }] : []),
    ...(shown('issueImages') ? [{ key: 'images', title: '出库图片' }] : []),
    ...(showAllocation.value
      ? [{ key: 'allocations', title: '配库明细' + (original.value?.allocations?.length ? '（' + original.value.allocations.length + '）' : '') }]
      : []),
    ...(shown('remark') ? [{ key: 'remark', title: '备注' }] : []),
  ]);
  watch(tabs, (items) => {
    if (!items.some((i) => i.key === tab.value)) tab.value = items[0]?.key ?? '';
  });
  const audit = computed(() =>
    original.value
      ? auditKeys
          .filter((k) => view(k))
          .map((k) => ({ key: k, title: titles[k], text: k.endsWith('Time') ? auditText(original.value?.[k]) : original.value?.[k] || '—' }))
      : []
  );
  function actionHint(op: Action) {
    if (independentSource.value && op === 'transfer') return '按每个配库行生成其他出库草稿，审核、过账仍在其他出库单办理。';
    if (independentSource.value && op === 'void') return '已转出时，请先冲销已过账的批次，并作废所有关联其他出库单。';
    return effects[op];
  }
  const sourceModules = { ...noticeDocuments, stock: 'basicWarehouse', style: 'productItem' } as const;
  const independentSource = computed(() => independent(draft.value.sourceType));
  const sourceTitle = computed(() => draft.value.sourceType === 'stock' ? '来源仓' : draft.value.sourceType === 'style' ? '来源款号' : titles.sourceId);
  const sourceLocked = computed(() => !!lines.value.length || !!(draft.value.mpsId && !write('mpsId')));
  const sourceLink = computed(() => {
    const { sourceType, sourceId, sourceIdLabel } = draft.value;
    if (sourceType === 'stock') return;
    if (!sourceId || !sourceType || !sourceIdLabel || !source(sourceType)) return;
    return {
      path: sourceType === 'style' ? '/business/product/item/list'
        : sourceType === 'plan' ? '/business/order/production-order/list' : '/business/cooperation/' + sourceType + '/list',
      query: { usageId: sourceId },
    };
  });
  const referenceLocked = (key: string) =>
    key === 'warehouseId' ? draft.value.sourceType === 'stock' || (independentSource.value && sourceLocked.value) :
    (key === 'sourceId' && draft.value.sourceType === 'stock' && !write('warehouseId')) ||
    (sourceLocked.value || !canChoose(draft.value.sourceType) || !draft.value.sourceType || (key === 'mpsId' && !draft.value.sourceId));
  const options = computed(() => {
    const { sourceType, sourceId, id } = draft.value;
    return {
      sourceId: { kind, field: 'sourceId' as const, sourceType, id },
      mpsId: { kind, field: 'mpsId' as const, sourceType, sourceId, id },
      warehouseId: { kind, field: 'warehouseId' as const, id },
    };
  });
  function changeSource(value: unknown) {
    if (
      locked.value ||
      sourceLocked.value ||
      !write('sourceType') ||
      !write('sourceId') ||
      !canChoose(value as Source) ||
      (value === 'stock' && !write('warehouseId')) ||
      draft.value.sourceType === value
    )
      return;
    draft.value.sourceType = value as Source;
    setOption('sourceId');
  }
  function setOption(key: 'sourceId' | 'mpsId' | 'warehouseId', id?: Id, text?: string) {
    if (locked.value || referenceLocked(key) || !write(key)) return;
    if (key === 'sourceId' && draft.value.sourceType === 'stock') {
      draft.value.warehouseId = id;
      draft.value.warehouseIdLabel = text;
    }
    if (key === 'sourceId' && draft.value.sourceId !== id) {
      draft.value.mpsId = undefined;
      draft.value.mpsIdLabel = undefined;
    }
    draft.value[key] = id;
    draft.value[`${key}Label`] = text;
  }
  function label(key: string): string {
    if (key === 'sourceType') return draft.value.sourceType ? sources[draft.value.sourceType] : '—';
    return Reflect.get(draft.value, labelKey(key)) || '—';
  }
  const summary = computed(() =>
    ['sourceId', 'warehouseId', 'dueDate']
      .filter(shown)
      .map(label)
      .filter((text) => text !== '—')
      .join(' · ')
  );
  const totalQuantity = computed(() => (editable.value && view('lines') ? sumQuantity(lines.value) : draft.value.totalQuantity));
  const labels = (id?: Id, label?: string) => (id && label ? { [id]: label } : {});
  const mayAppend = computed(() => write('lines') && mayUseDemand(draft.value.sourceType) && lineKeys.filter(required).every(write));
  const widths: Record<string, number> = {
    demand: 256,
    materialId: 200,
    spec: 145,
    color: 128,
    unit: 85,
    remaining: 128,
    quantity: 138,
    lineRemark: 210,
  };
  const columns = computed(() => [
    { dataIndex: 'idx', title: '行', width: 50, headerQuery: false },
    ...lineColumns
      .filter(shown)
      .map((key) => ({
        dataIndex: key,
        title: titles[key] + (write(key) && required(key) ? ' *' : ''),
        width: widths[key],
        ...detailHeader(numeric.has(key), (row: Line) => Reflect.get(row, labelKey(key))),
      })),
    ...rows.columns('lines'),
  ]);
  provideRowSheet(
    () => draft.value,
    () => write('lines') && !busy.value,
    () => original.value
  );
  // 仅渲染当前页的控件，勾选、校验、提交始终以整单为准。
  const { detailTable, page, size, rowNumber, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal } =
    useDetailPage(lines, checked, rowKey);
  function ask(title: string, action: () => void | Promise<void>, danger = false) {
    if (confirm || busy.value) return;
    const token = epoch;
    confirm = Modal.confirm({
      title,
      okText: '确认',
      cancelText: '取消',
      okType: danger ? 'danger' : 'primary',
      onOk: () => {
        if (token === epoch && isCurrentSession(session) && !busy.value) return action();
      },
      afterClose: () => {
        if (token === epoch) confirm = undefined;
      },
    });
  }

  function copyLine(row: Line) {
    const result: Line = {};
    for (const key of lineKeys.filter(write)) if (row[key] != null) result[key] = row[key];
    for (const key of ['demandLabel', 'materialId', 'materialIdLabel', 'spec', 'color', 'unit'] as const)
      if (view(key.replace('Label', ''))) result[key] = row[key];
    rows.copy('lines', row, result);
    return result;
  }
  function append(items: Line[], batch?: { id?: Id; label?: string }) {
    if (!picking.value) return;
    picking.value = false;
    if (!mayAppend.value || locked.value || !items.length || !draft.value.sourceId || lines.value.length + items.length > 500) return;
    if (independentSource.value && (!draft.value.warehouseId ||
      (draft.value.sourceType === 'stock' && draft.value.warehouseId !== draft.value.sourceId))) return;
    // 制单与明细一并带回，取消选择不改变已填写的来源。已有行时只接受原制单。
    if (batch) {
      if (draft.value.sourceType !== 'plan' || sourceLocked.value || !write('mpsId') || (batch.id && !batch.label)) return;
      setOption('mpsId', batch.id, batch.label);
      if (draft.value.mpsId !== batch.id) return;
    }
    reveal(lines.value.length);
    (draft.value.lines ??= []).push(...items);
    checked.value = [];
    extra.design.queue('详情·选择来源明细');
  }
  function remove() {
    if (!write('lines') || busy.value || !selected.value.length) return;
    const targets = new Set(selected.value);
    if (selected.value.some((row) => row.id) && !lineKeys.every(write)) return message.warning('移除已保存明细需要所有明细列的修改权限');
    ask(
      '确认移除选中的 ' + targets.size + ' 行明细？',
      () => {
        if (!write('lines')) return;
        draft.value.lines = lines.value.filter((row) => !targets.has(row));
        checked.value = [];
        extra.design.queue('详情·移除明细');
      },
      true
    );
  }
  function reset() {
    savedIssue.value = '';
    detailTable.value?.reset?.();
    epoch++;
    confirm?.destroy();
    confirm = undefined;
    picking.value = false;
    visible.value = false;
    busy.value = false;
    original.value = undefined;
    draft.value = {};
    plan.value = {};
    residues.value = {};
    uploading.value = false;
    checked.value = [];
    collapsed.value = false;
    tab.value = 'lines';
    page.value = 1;
  }
  async function requestClose() {
    if (locked.value || confirm) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function showModal(id?: Id, copy = false, allocate = false, from?: { sourceId: Id; mpsId?: Id; warehouseId?: Id; active: () => boolean }) {
    if (locked.value || !can('query') || (visible.value && !(await requestClose()))) return;
    if (visible.value || busy.value || !can('query')) return;
    const creating = !id || copy;
    if (creating) {
      if (!can('add')) return;
      const denied = missing();
      if (denied.length) {
        message.warning('新建缺少字段或来源权限：' + denied.map((key) => titles[key]).join('、'));
        return;
      }
    }
    const token = ++epoch;
    session = captureSession();
    busy.value = true;
    const valid = () =>
      token === epoch && isCurrentSession(session) && can('query') && (!creating || (can('add') && !missing().length)) && (!from || from.active());
    try {
      const record = id ? (await api.detail(id)).data : undefined;
      if (!valid() || (id && (!record || record.id !== id || record.version == null))) return;
      if (record && copy && (!hasSources(record) || !mayUseDemand(record.sourceType))) {
        message.warning('来源或仓库不可见，无法复制');
        return;
      }
      await extra.load(record?.id, record?.version, copy);
      if (!valid()) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请稍后重新打开');
        return;
      }
      original.value = creating ? undefined : record;
      if (record && !creating) draft.value = JSON.parse(JSON.stringify(record));
      else {
        draft.value = { date: dayjs().format('YYYY-MM-DD'), sourceType: availableSources().find(mayUseDemand), lines: [] };
        if (from) {
          // 只接收路由里的主键。来源关系、可见标签和最新可选状态从服务端重新取得。
          const { sourceId, mpsId, warehouseId } = from;
          const mayOpen = () => valid() && mayUseDemand('plan') && (!mpsId || write('mpsId')) && (!warehouseId || write('warehouseId'));
          if (!mayOpen()) return message.warning('请核对生产来源、发料仓及制单填写权限');
          const [orders, batches, warehouses] = await Promise.all([
            api.options({ field: 'sourceId', sourceType: 'plan', sourceId }),
            mpsId ? api.options({ field: 'mpsId', sourceType: 'plan', sourceId }) : undefined,
            warehouseId ? api.options({ field: 'warehouseId', warehouseId }) : undefined,
          ]);
          if (!mayOpen()) return;
          const order = orders.data.find((option) => option.value === sourceId);
          const batch = batches?.data.find((option) => option.value === mpsId);
          const warehouse = warehouses?.data.find((option) => option.value === warehouseId);
          if (!order?.label || (mpsId && !batch?.label) || (warehouseId && !warehouse?.label)) return message.warning('生产订单、制单或仓库已不可选');
          Object.assign(draft.value, { sourceType: 'plan', sourceId, sourceIdLabel: order.label, mpsId, mpsIdLabel: batch?.label,
            warehouseId, warehouseIdLabel: warehouse?.label });
        }
        if (record) {
          for (const key of headers.filter(write)) {
            if (key !== 'date' && record[key] != null) Reflect.set(draft.value, key, record[key]);
          }
          for (const key of ['sourceId', 'mpsId', 'warehouseId'] as const)
            if (write(key) && record[key]) draft.value[`${key}Label`] = record[`${key}Label`];
          draft.value.lines = (record.lines ?? []).map(copyLine);
          message.info('请核对复制的通知数量，保存时会重新核验剩余需求。');
        }
      }
      tab.value = allocate && showAllocation.value ? 'allocations' : tabs.value[0]?.key ?? '';
      initial.value = draftValue(draft.value);
      visible.value = true;
    } catch {
      if (token === epoch) reset();
    } finally {
      if (token === epoch) busy.value = false;
    }
  }

  function warn(key: string, issue: string, index?: number) {
    if (index != null) {
      tab.value = 'lines';
      reveal(index);
    } else if (key === 'remark') tab.value = 'remark';
    else collapsed.value = false;
    message.warning((index != null ? '第 ' + (index + 1) + ' 行 ' : '') + (titles[key] ?? key) + '，' + issue);
    return undefined;
  }
  function payload() {
    const old = original.value;
    if (independentSource.value && (!mayUseDemand(draft.value.sourceType) || draft.value.mpsId ||
      (draft.value.sourceType === 'stock' && draft.value.sourceId !== draft.value.warehouseId))) {
      return warn('sourceId', '请检查来源、发料仓和库存权限');
    }
    for (const key of headers.filter(write)) {
      if (key === 'mpsId' && draft.value.sourceType !== 'plan') continue;
      const text = Reflect.get(draft.value, key)?.trim();
      if (required(key) && (!old || mandatory(key) || Reflect.get(old, key)) && !text) return warn(key, '请填写此项');
      if (key === 'remark' && text && text.length > 500) return warn(key, '最多 500 字');
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) return warn(issue.key, issue.message);
    const patch: Record<string, unknown> = changed(draft.value, old, headers.filter(write));
    if (write('issueImages')) Object.assign(patch, changed(draft.value, old, ['issueImages']));
    if (draft.value.date && draft.value.dueDate && draft.value.date > draft.value.dueDate) return warn('dueDate', '需料日期不能早于开单日期');
    if (write('lines') && (!old || draftValue(lines.value) !== draftValue(old.lines))) {
      if (!lines.value.length || lines.value.length > 500) return warn('lines', '请填写 1 至 500 行明细', 0);
      if (totalQuantity.value && quantityIssue(totalQuantity.value)) return warn('totalQuantity', '通知数量合计超限，请拆单', 0);
      const submitted: Record<string, unknown>[] = [];
      for (const [i, row] of lines.value.entries()) {
        const before = row.id ? prior.value.get(row.id) : undefined;
        for (const key of lineKeys) {
          if (!write(key)) {
            if (!before && required(key)) return warn(key, '缺少填写权限', i);
            continue;
          }
          const value = row[key]?.trim();
          if (required(key) && (!before || mandatory(key) || before[key]) && !value) return warn(key, '请填写此项', i);
          if (key === 'quantity') {
            const problem = quantityIssue(value, row.remaining);
            if (problem) return warn(key, problem, i);
          }
          if (key === 'lineRemark' && value && value.length > 500) return warn(key, '最多 500 字', i);
        }
        submitted.push(changed(row, before, lineKeys.filter(write)));
      }
      const invalid = rows.missing(draft.value, old, () => write('lines'));
      if (invalid) {
        tab.value = 'lines';
        reveal(invalid.index);
        message.warning(invalid.message);
        return;
      }
      rows.prepare('lines', draft.value, old, submitted);
      if (
        !old ||
        submitted.length !== old.lines?.length ||
        submitted.some((row, i) => row.id !== old.lines?.[i].id || Object.keys(row).some((k) => k !== 'id'))
      )
        patch.lines = submitted;
    }
    if (old) {
      if (!Object.keys(patch).length && !extra.dirty.value) {
        message.info('没有需要保存的修改');
        return;
      }
      patch.id = old.id;
      patch.version = old.version;
    }
    return extra.attach(patch);
  }
  function writeFailed(error: unknown, retain = false) {
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    const code = e?.data?.code;
    if (code === 30004 || code === 30038 || (code == null && e?.response?.status !== 403)) {
      if (code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
      if (retain) savedIssue.value = '保存结果或版本待核对。请关闭后从列表重新打开，确认后再操作。';
      else reset();
      emit('reloadList');
    }
  }
  async function save() {
    if (savedIssue.value || !editable.value || locked.value || planDirty.value || !visible.value || !isCurrentSession(session) || (original.value && !dirty.value)) return;
    const token = epoch;
    const restore = panel.value?.captureScroll?.();
    busy.value = true;
    try {
      if (!extra.validate()) {
        collapsed.value = false;
        return;
      }
      const body = payload();
      if (!body || !editable.value || !isCurrentSession(session)) return;
      let id = original.value?.id;
      try {
        const result = await api.save(body, extra.design.actionConfig());
        id ??= result.data;
      } catch (error) {
        if (token === epoch && isCurrentSession(session)) writeFailed(error, true);
        return false;
      }
      if (token !== epoch || !isCurrentSession(session)) return false;
      message.success('已保存草稿');
      const current = () => token === epoch && visible.value && isCurrentSession(session) && can('query');
      try {
        if (!id || !current()) throw new Error('无法回读已保存草稿');
        const record = (await api.detail(id)).data;
        if (!current()) return false;
        if (!record || record.id !== id || record.version == null) throw new Error('草稿版本不可用');
        await extra.load(record.id, record.version, false, undefined, undefined, true);
        if (!current()) return false;
        if (!extra.ready.value || extra.problem.value) throw new Error('扩展资料不可用');
        const previous = selected.value;
        original.value = record;
        draft.value = JSON.parse(JSON.stringify(record));
        checked.value = write('lines') ? previous.flatMap((before) => {
          const matches = lines.value.filter((item) => before.id ? item.id === before.id : before.demand && item.demand === before.demand);
          return matches.length === 1 ? [rowKey(matches[0])] : [];
        }) : [];
        initial.value = draftValue(draft.value);
        await nextTick();
        if (!current()) return false;
        panel.value?.resetChanges?.();
        await restore?.();
        return current();
      } catch {
        if (token === epoch && isCurrentSession(session)) savedIssue.value = '已保存，暂时无法读取最新记录。请关闭后从列表重新打开。';
        return false;
      } finally {
        if (token === epoch && isCurrentSession(session)) emit('reloadList', id);
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function openParent() {
    const id = original.value?.applicationId;
    if (id && !locked.value && view('applicationId') && view('number')) await showModal(id);
  }
  function transition(op: Action) {
    const row = original.value;
    if (!row || !allowed(row, op) || blocked(op) || locked.value) return;
    if (planOps.includes(op) && tab.value !== 'plan') {
      tab.value = 'plan';
      return;
    }
    const details: IssuePlan = {};
    if (op === 'split') {
      const { splitLineId, splitQuantity, planDate } = plan.value;
      const line = row.lines?.find(item => item.id === splitLineId);
      if (!line?.quantity || !splitLineId || !planDate) return message.warning('请选择申请行和计划出库日期');
      const problem = quantityIssue(splitQuantity, line.quantity);
      if (problem || displayDecimal(splitQuantity) === displayDecimal(line.quantity)) return message.warning(problem || '最后一批请直接审核原申请');
      Object.assign(details, { splitLineId, splitQuantity, planDate });
    } else if (op === 'forceOut') {
      details.forceReason = plan.value.forceReason?.trim();
      if (!details.forceReason) return message.warning('请填写强制出库原因');
    } else if (op === 'countResidue') {
      details.residues = residueLots.value.flatMap(({ id }) => {
        const quantity = residues.value[id];
        return quantity != null && quantity !== '' ? [{ lotId: id, quantity }] : [];
      });
      if (!details.residues.length || details.residues.some(item => !/^\d{1,16}(?:\.\d{1,8})?$/.test(item.quantity))) {
        return message.warning('请至少录入一批有效的实盘余量');
      }
    }
    if (op === 'allocate' && tab.value !== 'allocations') {
      tab.value = 'allocations';
      return;
    }
    if (op === 'allocate' && !allocation.value) return;
    const inputs = op === 'allocate' ? allocation.value!.submit() : undefined;
    if (inputs === false) return;
    const token = epoch;
    const name = op === 'allocate' ? (inputs ? '手工配库' : '自动配库')
      : op === 'transfer' && independentSource.value ? '转其他出库' : actions[op];
    ask(
      '确认' + name + '「' + title.value + '」？' + actionHint(op),
      async () => {
        if (!allowed(row, op) || blocked(op) || token !== epoch || !isCurrentSession(session)) return;
        busy.value = true;
        try {
          const result = await api.transition(op, row, inputs, details);
          if (token !== epoch || !isCurrentSession(session)) return;
          if (op === 'autoAllot') message.success('已生成调拨单，请核对调拨过账状态后再审核领料通知');
          else if (op === 'countResidue') message.success('已生成余料盘点草稿，请在库存盘点单核对');
          else message.success(['transfer','forceReview','autoIssue'].includes(op) ? '已生成领料草稿，请在对应领料单中审核、过账' : '已' + name);
          reset();
          emit('reloadList');
          if (op === 'split' || op === 'undoSplit') await showModal(result.data);
          else if (['allocate','transfer','autoAllot','forceOut','undoForce','forceReview','autoIssue','countResidue'].includes(op)) {
            await showModal(row.id, false, true);
          }
        } catch (error) {
          if (token === epoch && isCurrentSession(session)) writeFailed(error);
        } finally {
          if (token === epoch) busy.value = false;
        }
      },
      ['void', 'delete', 'release'].includes(op)
    );
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset);
  onBeforeUnmount(reset);
  defineExpose({ visible, busy: locked, showModal, requestClose });

  const materialSource = () => kind === 'fabric' ? 'materialItem' as const : 'materialAccessory' as const;
  const showSplitMaterial = computed(() => visible.value && tab.value === 'plan' && available.value.includes('split')
    && shown('materialId') && view('lines') && view('demand'));
  const splitMaterials = computed(() => new Map((original.value?.lines ?? []).map(line => [line.id, line.materialId])));
  const describeSplit = useReferenceOptions({
    source: materialSource, label: '物料',
    rows: () => planLines.value.map(line => ({ value: splitMaterials.value.get(line.value) })),
    enabled: () => showSplitMaterial.value,
  });
  const rowAnchors = useReferenceAnchors();
  const sourceReferences = useProductionReferences(() => lines.value, [
    {
      source: materialSource, label: '物料', slot: 'materialId',
      enabled: () => visible.value && tab.value === 'lines' && shown('materialId') && rowAnchors.visible('materialId'),
      id: row => row.materialId,
    },
  ], 'detail');
  const sourceDisplayColumns = computed(() => [...(columns.value), ...sourceReferences.value]);
</script>
<style scoped lang="less">
  :global(.record-panel.notice-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.notice-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .notice-sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
    align-content: start;
    color: var(--di-text);
  }
  .sheet-card {
    min-width: 0;
    background: var(--di-surface);
    padding: 12px;
    border: 1px solid var(--di-line);
    border-radius: var(--ant-border-radius-lg, 8px);
  }
  .sheet-card :deep(.inline-fields) {
    margin-bottom: 0;
  }
  .sheet-card :deep(.record-section-heading:only-child) {
    margin-bottom: 0;
  }
  .collapse {
    margin-left: auto;
  }
  .summary,
  .hint {
    font-size: 13px;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  .header-grid :deep(.ant-picker),
  .notice-sheet :deep(.ant-input-number) {
    width: 100%;
    min-width: 0;
  }
  .readonly {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .lock-hint {
    margin-top: 8px;
    color: var(--di-secondary);
    font-size: 13px;
  }
  .hint {
    margin: 0 0 12px;
  }
  .header-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(196px, 100%), 1fr));
    gap: 12px 16px;
    .ant-form-item {
      margin: 0;
      min-width: 0;
    }
  }
  .blocked {
    display: block;
    font-size: 12px;
    color: var(--ant-color-error, #d4380d);
  }
  .work {
    container-type: inline-size;
  }
  .work :deep(.ant-tabs-nav) {
    margin: 0 0 14px;
  }
  .table-btn-block,
  .table-operate-block,
  .table-setting-block,
  .notice-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .table-btn-block,
  .notice-actions {
    justify-content: space-between;
  }
  .table-btn-block {
    margin-bottom: 15px;
  }
  .notice-actions {
    width: 100%;
    min-height: 36px;
    padding-block: 2px;
    .ant-space {
      min-width: 0;
    }
  }
  .summary strong,
  .table-setting-block strong {
    color: var(--di-text);
  }
  .notice-sheet :deep(.archive-summary) {
    background: var(--di-surface);
  }
  @container (max-width:540px) {
    .header-grid {
      grid-template-columns: repeat(auto-fit, minmax(min(168px, 100%), 1fr));
    }
    .table-btn-block .table-setting-block {
      margin-left: 0;
    }
  }
</style>
