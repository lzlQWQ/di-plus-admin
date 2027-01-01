<template>
  <section class="sample-list" :class="{ embedded: item, 'panel-only': embedded }">
    <a-form v-if="!embedded" :model="query" class="query-form filters" :disabled="busy" @finish="search"
      ><a-row class="query-form-row">
        <a-form-item v-if="view('number')" class="query-form-item" label="单号"
          ><a-input v-model:value="keyword" placeholder="搜索单据编号" allow-clear
        /></a-form-item>
        <a-form-item v-if="kind === 'schedule' && view('taskCode')" class="query-form-item" label="任务条码">
          <a-input v-model:value="taskCode" allow-clear placeholder="扫码后回车定位任务" :maxlength="64" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态"
          ><a-select v-model:value="status" allow-clear placeholder="全部状态" :options="statuses" @change="search"
        /></a-form-item>
        <a-form-item v-if="!item && reference && view(reference) && canSelectSource(reference)" class="query-form-item" :label="names[reference]"
          ><SampleField
            :kind="kind"
            :row="criteria"
            :field="reference"
            :label="names[reference]"
            :placeholder="'搜索' + names[reference]"
            class="reference"
            @change="
              (value?: string, label?: string) => {
                change(criteria, reference, value, label);
                search();
              }
            "
          /> </a-form-item
        ><a-form-item v-if="filterEmployee" class="query-form-item" :label="names.employeeId"
          ><SampleField
            :kind="kind"
            :row="criteria"
            field="employeeId"
            :label="names.employeeId"
            :placeholder="'搜索' + names.employeeId"
            class="reference"
            @change="
              (value?: string, label?: string) => {
                change(criteria, 'employeeId', value, label);
                search();
              }
            "
          /> </a-form-item
        ><a-form-item class="query-form-item"
          ><a-space wrap
            ><QuickFilter
              :module="resource"
              :value="query.extensionFilter"
              @apply="
                (v?: string) => {
                  query.extensionFilter = v;
                  search();
                }
              "
            />
            <a-button type="primary" html-type="submit">查询</a-button>
            <a-button @click="reset">重置</a-button>
          </a-space></a-form-item
        ></a-row
      ></a-form
    >
    <main v-if="!embedded">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button
            v-if="can('add')"
            type="primary"
            :loading="creating"
            :disabled="busy || !canCreate"
            :title="canCreate ? undefined : '请核对单据状态、必填项及来源权限'"
            @click="start()"
            ><PlusOutlined />新建</a-button
          >
          <a-button :disabled="busy || !selected" @click="selected && list.open(selected)">详情</a-button>
          <a-button v-if="canHistory" :disabled="busy || loading || !selected || dirty" @click="showHistory">变更记录</a-button>
          <ProgressTrack
            v-if="kind === 'order' || kind === 'schedule' || kind === 'progress'"
            :kind="kind"
            :selected="selected"
            :disabled="busy || loading || dirty || open"
          />
          <slot v-if="view('status')" name="followup" :selected="selected" :disabled="busy || loading || selected?.status !== 'APPROVED'" />
          <slot v-if="kind === 'order' && view('materials') && view('status')" name="order" :selected="selected" :busy="busy" />
          <a-dropdown v-if="canExportReview" :trigger="['click']" :disabled="busy || loading || !selected || dirty">
            <a-button v-privilege="'sample:review:exportEvidence'" :disabled="busy || loading || !selected || dirty">导出带图评审 <DownOutlined /></a-button>
            <template #overlay>
              <a-menu>
                <a-menu-item key="current" @click="downloadEvidence(selected)">仅导出选中的评审单</a-menu-item>
                <a-menu-item v-if="canExportReviews" key="all" :disabled="selected?.status === 'VOID'" @click="downloadEvidence(selected, true)">
                  汇总同一样品订单的评审（含草稿，不含作废）
                </a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
          <slot v-if="kind === 'quote' && view('amount') && view('status')" name="quote" :selected="selected" :busy="busy" />
          <QuoteProduction
            v-if="kind === 'quote'"
            :quote="selected"
            :disabled="busy || loading || dirty || open || list.selected.length > 1"
            :view="view"
            @saved="load()"
          />
          <QuotePricing
            v-if="kind === 'quote'"
            :quote="selected"
            :disabled="busy || loading || dirty || open || list.selected.length > 1"
            :view="view"
            @saved="load()"
          />
          <QuoteTransfer v-if="kind === 'quote'" :quote="selected" :disabled="busy || loading || list.selected.length > 1" />
          <a-button
            v-for="op in operations"
            :key="op"
            :danger="op === 'void'"
            :disabled="busy || !allowed(selected, op)"
            @click="transition(selected, op)"
            >{{ actions[op] }}</a-button
          >
          <CompanyTools
            v-show="!item"
            :embedded="!!item"
            ref="company"
            inline-values
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="dirty"
            @changed="reset"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnEpoch"
            :table-id="tableIds[kind]"
            :model-value="columns"
            :refresh="refresh"
            @columns-state="referenceSettingsChanged"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <RecordTable
        :empty-hint="props.item || props.embedded ? undefined : emptyHints[kind]"
        v-bind="list.table"
        row-key="id"
        bordered
        :query="query"
        @query-change="search"
        :columns="personalListColumns"
        :data-source="rows"
        :pagination="false"
        size="small"
        :loading="loading"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <a-button v-if="column.key === 'number'" type="link" @click.stop="list.open(record)" @dblclick.stop>{{ record.number }}</a-button>
          <a-tag v-else-if="column.key === 'status'" :color="tint(record.status)">{{ states[record.status] }}</a-tag>
          <template v-else-if="names[column.key]">{{ display(record, column.key) }}</template>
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
    <RecordPanel
      ref="panel"
      :navigation="original && !embedded ? list.navigation : undefined"
      :open="open"
      :title="title + ' · ' + (blocked ? '办理结果' : original?.number ?? (original ? '详情' : '新建'))"
      :initial-dock-width="1100"
      :draft="draft"
      :dirty="dirty"
      :change-labels="names"
      :busy="busy"
      :tracking-ready="open"
      :save-changes="editable ? save : undefined"
      @close="close"
    >
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <div v-else class="sample-sheet">
        <div class="sheet-summary">
          <a-tag v-if="original?.status" :color="tint(original.status)">{{ states[original.status] }}</a-tag>
          <span v-if="kind === 'wage'">仅登记内部计件工资，不发起付款</span>
          <span v-if="kind === 'loan'">按颜色尺码或逐件码借出，逐件借出的样衣在「分次归还」扫码还样。</span>
          <span v-if="kind === 'schedule' && write('orderLineId')">
            选择样单配码行后按节点派工。保存时核对同一节点已排的件数，返修按评审单单独计算。
          </span>
          <span v-if="kind === 'schedule' && repairParent">返修派工按评审意见关联。核对逐件码与配码行后再审核。</span>
          <span v-if="(kind === 'progress' || kind === 'capacity') && write('workCode')">同一份工作的进度和产能请填相同工作号。分批计薪请分别加批次后缀。</span>
          <span v-if="kind === 'wage' && write('workCode')">手工计件可选样品订单并填写工作号防重。带入行沿用生产记录的工作号。</span>
          <span v-if="kind === 'quote'">报价按物料、工费与其他费用合计后加计利润</span>
          <SourcePicker v-if="kind === 'quote' && canBring && !view('lines')" quote :draft="draft" :disabled="busy" :write="write" :view="view" @apply="applySource" />
          <span v-if="original?.returnDate">归还日期 {{ original.returnDate }}</span>
          <span v-for="key in auditKeys.filter((key: string) => view(key) && original?.[key] != null)" :key="key">{{ names[key] }} {{ display(draft, key) }}</span>
          <strong v-if="view('amount') && original?.amount != null">已保存金额 ¥ {{ displayDecimal(original.amount) }}</strong>
          <strong v-if="estimate != null">当前试算 ¥ {{ estimate }}</strong>
        </div>
        <a-form layout="vertical" class="sample-grid">
          <a-form-item v-for="key in headFields" :key="key" :label="names[key]" :required="required(key)" :data-design-field="key">
            <SampleField
              browse
              :kind="kind"
              :row="draft"
              :field="key"
              :parent="['color', 'size', 'repairReviewId'].includes(key) ? parent : undefined"
              :label="names[key]"
              :readonly="headReadonly(key)"
              @change="(v?: string, label?: string) => change(draft, key, v, label)"
            />
            <ReferenceValues v-if="sampleSource(key) && (key !== 'repairReviewId' || headReadonly(key))"
              :source="sampleSource(key) ?? ''" :label="names[key]" :id="referenceId(draft[key])"
              :enabled="open && can('query') && view(key)" />
          </a-form-item>
        </a-form>
        <InlineFields :disabled="busy || !editable" :unsaved="dirty" />
        <a-tabs v-model:activeKey="tab" size="small">
          <a-tab-pane v-if="view('lines')" key="lines" :tab="lineTitle + '（' + lines.length + '）'">
            <RecordTable
              @column-visibility="lineAnchors.changed"
              :table-id="TABLE_ID_CONST.SAMPLE_LINES[kind]"
              ref="lineTable"
              class="sample-scroller"
              :columns="[...lineColumns, ...lineReferences]"
              :data-source="lines"
              :local-value="display"
              :row-key="rowKey"
              :pagination="false"
              size="small"
              bordered
              :scroll="{ x: 'max-content', y: 'max(240px, calc(100dvh - 480px))' }"
            >
              <template #action>
                <a-button v-if="canExportReview && original" v-privilege="'sample:review:exportEvidence'" :disabled="busy || dirty" @click="downloadEvidence(original)">
                  导出本次带图评审
                </a-button>
                <a-button
                  v-if="write('lines')"
                  type="primary"
                  data-design-button="添加明细"
                  data-design-trigger="saved"
                  :disabled="busy"
                  @click="changeLines()"
                  ><PlusOutlined />添加明细</a-button
                >
                <QuoteMaterials
                  v-if="kind === 'quote' && parent && view('styleId') && ['lines', 'materialId', 'quantity', 'price'].every(write)"
                  :id="parent"
                  :color-name="String(draft.color || '')"
                  :size-name="String(draft.size || '')"
                  :loss="write('lossRate')"
                  :disabled="busy"
                  :spec="write('spec')"
                  :note="write('lineRemark')"
                  :lines="lines"
                  @append="appendMaterials"
                  @refresh="refreshMaterials"
                />
                <SourcePicker v-if="canBring" :quote="kind === 'quote'" :draft="draft" :disabled="busy" :write="write" :view="view" @apply="applySource" />
                <LoanPieces
                  v-if="kind === 'loan' && parent && can('scan') && ['lines', 'pieceCode', 'color', 'size', 'quantity'].every(write)"
                  :source-id="parent"
                  :lines="lines"
                  :disabled="busy"
                  @append="applyPieces"
                />
                <slot
                  v-if="kind === 'review' && original?.status === 'APPROVED' && original.result === '返修' && can('dispatch')"
                  name="dispatch"
                  :review="original"
                  :disabled="busy || dirty"
                />
                <SchedulePlan
                  v-if="
                    kind === 'schedule' &&
                    can('plan') &&
                    ['lines', 'startDate', 'endDate'].every(write) &&
                    ['sourceId', 'nodeId', 'employeeId'].every(view)
                  "
                  :draft="draft"
                  :disabled="busy"
                  @apply="applyPlan"
                />
                <GroupDispatch
                  v-if="groupReady()"
                  :rows="lines"
                  :disabled="busy"
                  :repair="write('repairLineId')"
                  @apply="applyGroup"
                />
                <LoanReturns
                  v-if="original && loanDetails"
                  :record="original"
                  :partial="canPartialReturn"
                  :history="canReturnHistory"
                  :show-returned="view('returnedQuantity')"
                  :disabled="busy || dirty"
                  @saved="refreshLoan"
                />
                <RowSettings group="lines" :disabled="busy || dirty" />
                <a-button v-if="lineTable?.hasQuery" @click="lineTable.reset()">清除明细筛选和排序</a-button>
              </template>
              <template #bodyCell="{ column, record }">
                <span v-if="column.dataIndex === 'idx'">{{ lines.indexOf(record) + 1 }}</span>
                <RowCell v-else-if="column.dynamic" :rows="[record]" :item="column.dynamic" group="lines" :editable="write('lines') && !busy" />
                <ReviewEvidence
                  v-else-if="column.dataIndex === 'evidence'"
                  :row="record"
                  :view="view"
                  :write="write"
                  :disabled="busy || !write('lines')"
                  @apply="Object.assign(record, $event)"
                />
                <a-button
                  v-else-if="column.dataIndex === 'actions'"
                  danger
                  type="link"
                  :disabled="busy || !canRemove(record)"
                  data-design-button="移除明细"
                  data-design-trigger="saved"
                  @click="changeLines(record)"
                  >移除</a-button
                >
                <SampleField
                  v-else
                  browse
                  :kind="kind"
                  :field="column.dataIndex"
                  :parent="column.dataIndex === 'repairLineId' ? repairParent : parent"
                  :row="record"
                  :label="names[column.dataIndex]"
                  :readonly="
                    !write('lines') ||
                    !write(column.dataIndex) ||
                    busy ||
                    lockedTask(record, column.dataIndex) ||
                    column.dataIndex === 'workLineId' ||
                    (kind === 'loan' && column.dataIndex === 'pieceCode') ||
                    column.dataIndex === 'taskCode' ||
                    (!!record.pieceCode && ['color', 'size', 'quantity'].includes(column.dataIndex)) ||
                    (!!record.workLineId && ['sourceId', 'workName', 'quantity', 'workCode'].includes(column.dataIndex))
                  "
                  @change="(v?: string, label?: string) => change(record, column.dataIndex, v, label)"
                />
                <small v-if="column.dataIndex === 'quantity' && nodeQuantity(record)" class="node-total">
                  本单同配码同节点 {{ nodeQuantity(record) }} 件
                </small>
              </template>
            </RecordTable>
          </a-tab-pane>
          <a-tab-pane v-for="section in visibleSections" :key="section.key" :tab="section.title + '（' + sectionRows(draft, section.key).length + '）'">
            <DetailSection
              :kind="kind"
              :section="section"
              :active="open && tab === section.key && !blocked && can('query')"
              :rows="sectionRows(draft, section.key)"
              :view="view"
              :write="write"
              :busy="busy"
              :dirty="dirty"
              @replace="(rows: Line[]) => replaceSection(section.key, rows)"
              @upload="trackUpload"
            />
          </a-tab-pane>
          <a-tab-pane key="notes" tab="备注与记录">
            <a-textarea
              v-if="view('remark') && extra.design.shown('remark')"
              v-model:value="draft.remark"
              :disabled="!write('remark') || busy"
              :rows="3"
              placeholder="备注"
              aria-label="备注"
            />
            <div class="sheet-summary">
              <span v-for="key in ['createTime', 'updateTime'].filter(view)" :key="key">{{ names[key] }} {{ display(draft, key) }}</span>
            </div>
          </a-tab-pane>
        </a-tabs>
      </div>
      <template #footer="{ close: leave }">
        <div class="toolbar">
          <a-button :disabled="busy" @click="leave">{{ editable && (!original || dirty) ? '取消' : '关闭' }}</a-button>
          <a-button v-if="editable" data-design-button="保存" type="primary" :disabled="uploads.size > 0 || (!!original && !dirty)" :loading="busy" @click="save"
            >保存草稿</a-button
          >
          <a-button
            v-for="op in operations"
            :key="op"
            :data-design-button="actions[op]"
            :data-design-key="actions[op]"
            :disabled="busy || !!blocked || dirty || !allowed(original, op)"
            :danger="op === 'void'"
            @click="transition(original, op)"
            >{{ actions[op] }}</a-button
          >
        </div>
      </template>
    </RecordPanel>
    <ScheduleTasks
      v-if="scheduleSource && (kind === 'progress' || kind === 'capacity')"
      :source="scheduleSource"
      :target="kind"
      :enabled="scheduleReady"
      :write="write"
      @cancel="scheduleSource = undefined"
      @apply="applyTasks"
    />
    <a-modal v-if="canHistory && historyOpen" open title="变更记录 · 最近 100 次操作" :footer="null" @cancel="historyOpen = false">
      <a-list :data-source="events" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }" size="small">
        <template #renderItem="{ item }">
          <a-list-item>
            <strong>{{ item.operation }}</strong>
            <span>{{ String(item.occurTime).replace('T', ' ') }}</span>
          </a-list-item>
        </template>
      </a-list>
    </a-modal>
  </section>
</template>

<script setup lang="ts">
  import { canQueryItem, canReadItem, itemStageAccess } from '/@/api/business/product/item/item-stage';
  import { useReferenceAnchors, useReferenceTable } from '/@/components/business/design/reference-table';
  import { referenceId, useSourceColumns } from '/@/components/business/workforce/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { ref, computed, watch, reactive, onBeforeUnmount, nextTick } from 'vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { message, Modal } from 'ant-design-vue';
  import { DownOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import dayjs from 'dayjs';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import InlineFields from '../design/inline-fields.vue';
  import QuickFilter from '../design/quick-filter.vue';
  import CompanyTools from '../design/company-tools.vue';
  import RowSettings from '../design/row-settings.vue';
  import RowCell from '../design/row-cell.vue';
  import { compareNumber, useRowColumns, provideRowSheet } from '../design/row-columns';
  import { useInlineFields } from '../design/inline';
  import type { Module } from '../design/modules';
  import {
    sampleApi,
    exportReview,
    captions,
    changes,
    configs,
    isOption,
    labelKey,
    numeric,
    states,
    type Kind,
    type DocumentRow,
    type Line,
  } from '/@/api/business/sample/sample-api';
  import SampleField from './field.vue';
  import { documentLinks, materialLinks, sampleSource } from './references';
  import DetailSection from './detail-section.vue';
  import { sectionRows, sections, sectionLabels } from '/@/api/business/sample/sample-sections';
  import LoanReturns from './loan-returns.vue';
  import LoanPieces from './loan-pieces.vue';
  import { hasPendingPieces, visibleLoanLines } from './return-batch';
  import ReviewEvidence from './review-evidence.vue';
  import SchedulePlan from './schedule-plan.vue';
  import ProgressTrack from './progress-track.vue';
  import GroupDispatch from './group-dispatch.vue';
  import { evidenceKeys, repairSeed, type PlanDates } from '/@/api/business/sample/repair';
  import {
    canReadOrderLine, canReadScheduleLine, completeTask, hasOrderLine, hasTaskReference, needsOrderLine, nodeTotals, taskId,
  } from '/@/api/business/sample/task-source';

  import QuoteMaterials from './quote-materials.vue';
  import { previewAmount, quoteLineOrder, quoteLineWidths } from './quote-actions';
  import QuoteTransfer from './quote-transfer.vue';
  import QuoteProduction from './quote-production.vue';
  import QuotePricing from './quote-pricing.vue';
  import SourcePicker from './source-picker.vue';
  import ScheduleTasks from './schedule-tasks.vue';
  import { sampleVariants, type ProductionSeed } from '/@/api/business/sample/sample-drafts';
  import type { Item } from '/@/api/business/product/item/item-model';
  const props = defineProps<{ kind: Kind; item?: Item; embedded?: boolean }>();
  const emit = defineEmits<{ close: [] }>();
  const kind = props.kind;
  const emptyHints: Partial<Record<Kind, string>> = {
    capacity: '样衣产能按样品订单登记员工工时和产量。',
    loan: '借还记录关联样品订单，按颜色尺码或逐件码登记。',
    wage: '样衣工计件工资可手工登记，也可从生产记录带入。',
  };
  const criteria = ref<Line>({});
  const reference = kind === 'quote' || kind === 'order' ? 'styleId' : 'sourceId';
  const resource = ('sample' + kind[0].toUpperCase() + kind.slice(1)) as Module;
  const [title, header, detail, mandatory, lineTitle] = configs[kind];
  const api = sampleApi(kind),
    user = useUserStore();
  const names: Record<string, string> = {
    ...captions,
    ...(kind === 'wage' ? { workCode: '手工工作号' } : {}),
    ...(kind === 'loan' ? { dueDate: '应还日期', employeeId: '借用人', returnedQuantity: '累计归还', remainingQuantity: '尚未归还' } : {}),
    ...(kind === 'quote' ? { amount: '报价（元）' } : {}),
  };
  const statuses = Object.entries(states)
    .filter(([key]) => kind === 'loan' || key !== 'RETURNED')
    .map(([value, label]) => ({ value, label }));
  const auditKeys = kind === 'order' ? ['financeTime', 'sentTime'] : kind === 'quote' ? ['financeTime'] : kind === 'progress' ? ['closedTime'] : kind === 'review' ? ['revisionCount'] : [];
  if (kind === 'quote') auditKeys.push('profitAmount', 'signedName', 'signedAt');
  const actions: Record<string, string> = { approve: '审核', revoke: '撤审', return: '归还', void: '作废' };
  if (kind === 'order' || kind === 'quote') Object.assign(actions, { finance: '财审', unfinance: '撤销财审' });
  if (kind === 'quote') Object.assign(actions, { sign: '报价签名', unsign: '撤销签名' });
  if (kind === 'progress') Object.assign(actions, { close: '关闭', reopen: '重开' });
  if (kind === 'order') Object.assign(actions, { sendFactory: '登记送厂', cancelFactory: '撤销送厂' });
  if (kind === 'review') actions.reconsider = '复议';
  const can = (key: string) => user.permissionsReady && user.hasPermission('sample:' + kind + ':' + key);
  const canSelectSource = (key: string) => !['styleId', 'color', 'size'].includes(key) || canQueryItem(user);
  function linked(key: string): boolean {
    const field = (name: string, code: string) => user.canViewField(name, code);
    switch (key) {
      case 'factoryId':
        return user.hasPermission('partner:factory:query') && field('partnerFactory', 'name') && field('partnerFactory', 'code');
      case 'employeeId':
        return user.hasPermission('system:user:query') && field('systemUser', 'realName');
      case 'customerId':
        return user.hasPermission('customer:archive:query') && field('customer', 'name');
      case 'styleId':
        // 已保存的单据保留原字段及查询权限，重新选款另查当前阶段。
        return user.hasPermission('product:item:query') && field('productItem', 'code') && field('productItem', 'name');
      case 'sourceId':
        return user.hasPermission('sample:order:query') && field('sampleOrder', 'number') && field('sampleOrder', 'status');
      case 'pointX':
      case 'pointY':
      case 'annotation':
        return view('reviewImageId');
      case 'taskCode':
        return view('number') && view('lines');
      case 'measureSize':
        return view('size');
      case 'testColor':
        return view('sourceId') && linked('styleId') && ['styleId', 'color', 'lines'].every((key) => field('sampleOrder', key)) && field('productItem', 'colors');
      case 'pieceCode':
        if (kind === 'review') return view('sourceId') && linked('styleId') &&
          ['styleId', 'pieceCode', 'lines', 'quantity', 'color', 'size'].every((k) => field('sampleOrder', k)) &&
          ['colors', 'sizes'].every((k) => field('productItem', k));
        return (
          view('sourceId') &&
          view('color') &&
          view('size') &&
          view('quantity') &&
          field('sampleOrder', 'pieceCode') &&
          field('sampleOrder', 'quantity')
        );
      case 'orderLineId':
        return view('sourceId') && canReadOrderLine(user);
      case 'scheduleLineId':
        return view('orderLineId') && canReadScheduleLine(user, kind === 'progress');
      case 'repairReviewId':
        return (
          view('sourceId') &&
          user.hasPermission('sample:review:query') &&
          ['number', 'status', 'sourceId', 'result'].every((key) => field('sampleReview', key))
        );
      case 'repairLineId':
        return view('repairReviewId') && ['lines', 'part', 'issue'].every((key) => field('sampleReview', key));
      case 'materialId':
        return [
          ['material:item:query', 'materialItem'],
          ['material:accessory:query', 'materialAccessory'],
        ].some(([perm, mod]) => user.hasPermission(perm) && field(mod, 'code') && field(mod, 'name'));
      case 'nodeId':
        return user.hasPermission('support:dict:query');
      case 'color':
      case 'size':
        return kind === 'loan'
          ? view('sourceId') &&
              field('sampleOrder', 'lines') &&
              field('sampleOrder', key) &&
              field('sampleOrder', 'styleId') &&
              linked('styleId') &&
              field('productItem', key + 's')
          : view('styleId') && field('productItem', key + 's');
      default:
        return true;
    }
  }
  function view(key: string): boolean {
    return (
      user.canViewField(resource, key) &&
      linked(key) &&
      (!detail.split(' ').includes(key) || user.canViewField(resource, 'lines')) &&
      (kind !== 'wage' || !['amount', 'price', 'lineAmount'].includes(key) || can('amount'))
    );
  }
  const keyword = ref(''),
    taskCode = ref(''),
    status = ref<string>(),
    rows = ref<DocumentRow[]>([]);
  const query = reactive<HeaderQuery & { pageNum: number; pageSize: number; extensionFilter?: string }>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    extensionFilter: undefined,
  });
  const total = ref(0),
    loading = ref(false),
    busy = ref(false),
    creating = ref(false),
    tab = ref('lines'),
    open = ref(false);
  const scheduleSource = ref<DocumentRow>();
  defineExpose({
    refresh: load,
    locked: computed(() => open.value || busy.value || !!scheduleSource.value),
    openFromProduction,
    openFromReview,
    openFromSample,
    openOrder,
    canReference: computed(() => props.embedded && can('query') && canCreate.value),
    canDispatch: computed(() => dispatchReady()),
  });
  const company = ref<InstanceType<typeof CompanyTools>>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  let refreshing: Promise<void> | undefined;
  async function leave() {
    if (open.value && !(await panel.value?.requestClose())) return false;
    await refreshing;
    return true;
  }
  const list = useRecordList<DocumentRow>(() => rows.value, {
    disabled: () => loading.value || busy.value,
    beforeLeave: leave,
    isOpen: () => open.value,
    open: openRecord,
  });
  const selected = computed(() => list.single);
  const canHistory = computed(() => can('query') && user.hasPermission('support:dataChangeLog:query') && view('status'));
  const historyOpen = ref(false),
    events = ref<{ occurTime: string; operation: string }[]>([]);
  watch([canHistory, selected], () => {
    historyOpen.value = false;
    events.value = [];
  });
  const canExportReview = computed(
    () =>
      kind === 'review' &&
      can('exportEvidence') &&
      can('query') &&
      view('sourceId') &&
      view('issue') &&
      linked('styleId') &&
      ['styleId', 'lines', 'pieceCode', 'color', 'size', 'quantity'].every((key) => user.canViewField('sampleOrder', key)) &&
      ['colors', 'sizes'].every((key) => user.canViewField('productItem', key))
  );
  const canExportReviews = computed(() => canExportReview.value && view('number') && view('status'));
  const original = ref<DocumentRow>(),
    draft = ref<DocumentRow & { remark?: string }>({});
  const blocked = ref('');
  const initial = ref(''),
    extra = useInlineFields(resource),
    cols = useRowColumns(extra.design);
  const dirty = computed(() => open.value && !blocked.value && (extra.dirty.value || initial.value !== JSON.stringify(draft.value)));
  const canSaveSource = computed(() => kind !== 'loan' || (view('color') && view('size') && user.canViewField('sampleOrder', 'quantity')));
  const canCreate = computed(
    () =>
      can('add') &&
      !props.item?.disabledFlag &&
      (!props.item || canReadItem(user, props.item)) &&
      canSelectSource(reference) &&
      view('status') &&
      canSaveSource.value &&
      ['lines', ...mandatory.split(' ')].every((key) => view(key) && user.canEditField(resource + 'Create', key))
  );
  const editable = computed(() =>
    !blocked.value && can('query') && canSelectSource(reference) &&
    (original.value ? view('status') && canSaveSource.value && original.value.status === 'DRAFT' && can('update') : canCreate.value)
  );
  const required = (key: string) => mandatory.split(' ').includes(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const write = (k: string) =>
    editable.value &&
    canSelectSource(k) && view(k) &&
    user.canEditField(resource + (original.value ? '' : 'Create'), k) &&
    (!['repairReviewId', 'repairLineId'].includes(k) || user.hasPermission('sample:review:dispatch'));
  const lines = computed(() => draft.value.lines ?? []);
  const visibleSections = computed(() => sections(kind).filter((section) => view(section.key)));
  const uploads = ref(new Set<Line>());
  function trackUpload(row: Line, pending: boolean) {
    if (pending) uploads.value.add(row);
    else uploads.value.delete(row);
  }
  function replaceSection(key: string, rows: Line[]) {
    if (!busy.value && write(key) && visibleSections.value.some((section) => section.key === key)) draft.value[key] = rows;
  }
  provideRowSheet(
    () => draft.value,
    (group) => write(group),
    () => original.value
  );
  const parent = computed(() => draft.value[kind === 'loan' || kind === 'schedule' ? 'sourceId' : 'styleId'] as string | undefined);
  const repairParent = computed(() => draft.value.repairReviewId as string | undefined);
  const countsByNode = computed(() => kind === 'schedule' && ['orderLineId', 'quantity', 'nodeId'].every(view)
    ? nodeTotals(lines.value) : new Map<string, bigint>());
  function nodeQuantity(row: Line) {
    const amount = countsByNode.value.get(String(row.orderLineId) + '/' + String(row.nodeId));
    return amount?.toString();
  }
  function groupReady() {
    return kind === 'schedule' && ['lines', 'orderLineId', 'employeeId', 'nodeId', 'teamName', 'quantity', 'startDate', 'endDate'].every(write);
  }
  function applyGroup(next: Line[]) {
    if (busy.value || !open.value || !isCurrentSession(session) || !groupReady() || next.length > 500) return;
    draft.value.lines = next;
  }
  const reporting = kind === 'progress' || kind === 'capacity';
  const taskKeys = ['scheduleLineId', 'orderLineId'];
  function lockedTask(row: Line, key: string) {
    if (kind === 'schedule') {
      // 无键历史行允许补备注，修改来源或核心派工内容必须能重新选择配码。
      return ['employeeId', 'nodeId', 'quantity', 'repairLineId'].includes(key) &&
        (!view('orderLineId') || (!hasOrderLine(row) && !write('orderLineId')));
    }
    if (!reporting) return false;
    if (taskKeys.includes(key)) return true;
    const unknownSource = !!row.id && !taskKeys.every(view);
    if (unknownSource && ['quantity', 'employeeId', 'nodeId'].includes(key)) return true;
    return hasTaskReference(row) && ['employeeId', 'nodeId'].includes(key);
  }
  function lockedOrigin(key: string) {
    if (key === 'sourceId') {
      if (reporting && lines.value.some((row) => hasTaskReference(row) || (!!row.id && !taskKeys.every(view)))) return true;
      if (kind === 'schedule' && lines.value.length && !write('orderLineId')) return true;
      return !!repairParent.value || lines.value.some((row) => !!row.pieceCode);
    }
    return key === 'repairReviewId' && lines.value.some((row) => !!row.repairLineId);
  }
  function applyPlan(dates: PlanDates[]) {
    if (
      busy.value ||
      !isCurrentSession(session) ||
      !can('plan') ||
      dates.length !== lines.value.length ||
      !['lines', 'startDate', 'endDate'].every(write)
    )
      return;
    dates.forEach(({ startDate, endDate }, index) => Object.assign(lines.value[index], { startDate, endDate }));
    extra.design.queue('详情·自动排程');
  }
  function applyPieces(items: Line[]) {
    if (busy.value || !isCurrentSession(session) || !can('scan') || !['lines', 'pieceCode', 'color', 'size', 'quantity'].every(write)) return;
    draft.value.lines = items;
    extra.design.queue('详情·逐件借样');
  }
  const money = kind === 'quote' || kind === 'wage';
  const estimate = computed(() =>
    kind === 'quote' && editable.value && dirty.value && ['amount', 'quantity', 'price', 'laborCost', 'otherCost', 'profitRate', 'lossRate'].every(view)
      ? previewAmount(draft.value)
      : undefined
  );
  const fields = header.split(' '),
    details = detail.split(' ');
  const filterEmployee = computed(() => (fields.includes('employeeId') || details.includes('employeeId')) && view('employeeId'));
  const hasWork = computed(() => kind === 'wage' && lines.value.some((row) => !!row.workLineId || (!!row.id && !!row.workCode)));
  const canBring = computed(
    () =>
      open.value &&
      editable.value &&
      (kind === 'quote'
        ? !!parent.value && view('styleId') && ['lines', 'laborCost', 'otherCost', 'profitRate'].some(write)
        : kind === 'wage' &&
          can('transfer') &&
          ['lines', 'workLineId', 'sourceId', 'workName', 'quantity', 'price'].every(write) &&
          (write('employeeId') || (!!draft.value.employeeId && view('employeeId'))))
  );
  function applySource(patch: DocumentRow, label: string) {
    if (!canBring.value || busy.value || !isCurrentSession(session)) return;
    Object.assign(draft.value, patch);
    extra.design.queue('详情·' + label);
    message.success(kind === 'quote' ? '已补齐空值，请核对后保存' : '已带入计件行，请逐行核准单价');
  }
  const headFields = computed(() => fields.filter((k) => view(k) && extra.design.shown(k)));
  // 有已关联返修行时控件切为只读，不再有 CommonSelect 的已选值入口。
  const headReadonly = (key: string) => !write(key) || busy.value || lockedOrigin(key) ||
    ((!!props.item || !!props.embedded) && key === 'styleId') || (key === 'employeeId' && hasWork.value);
  const returnSource = computed(
    () => kind === 'loan' && canSaveSource.value && ['status', 'sourceId', 'lines', 'quantity', 'color', 'size'].every(view)
  );
  const loanDetails = computed(
    () => returnSource.value && ['APPROVED', 'RETURNED'].includes(original.value?.status ?? '') && visibleLoanLines(original.value)
  );
  const canPartialReturn = computed(
    () =>
      loanDetails.value &&
      original.value?.status === 'APPROVED' &&
      can('partialReturn') &&
      view('remainingQuantity') &&
      view('returnQuantity') &&
      user.canEditField('sampleLoanCreate', 'returnQuantity')
  );
  const canReturnHistory = computed(() => loanDetails.value && can('returnHistory') && view('returnDate') && view('returnQuantity'));
  const lineFields = computed(() =>
    [
      ...(kind === 'quote' ? quoteLineOrder(details) : details),
      ...(kind === 'schedule' ? ['taskCode'] : []),
      ...(money ? ['lineAmount'] : []),
      ...(loanDetails.value ? ['returnedQuantity', 'remainingQuantity'] : []),
      'lineRemark',
    ].filter(view)
  );
  const lineTable = ref<{ hasQuery: boolean; reset(): void }>();
  const lineColumns = computed(() => [
    { title: '行', dataIndex: 'idx', width: 52, headerQuery: false },
    ...lineFields.value
      .filter((k) => !evidenceKeys.includes(k) && (k !== 'repairLineId' || repairParent.value))
      .filter((k) => !reporting || !taskKeys.includes(k) || lines.value.some((row) => !!row[k]))
      .map((k) => ({
        dataIndex: k,
        title: names[k] + (required(k) ? ' *' : ''),
        width: kind === 'quote'
          ? quoteLineWidths[k] ?? 148
          : ['pieceCode', 'repairLineId', 'workCode', 'orderLineId', 'scheduleLineId'].includes(k) ? 244 : isOption(k) || ['issue', 'suggestion', 'lineRemark'].includes(k) ? 205 : 148,
        headerQuery: true,
        headerCompare: numeric.has(k) ? compareNumber : undefined,
      })),
    ...(kind === 'review' && evidenceKeys.some(view) ? [{ title: '图片与批注', dataIndex: 'evidence', width: 205, headerQuery: false }] : []),
    ...cols.columns('lines'),
    ...(write('lines') ? [{ title: '操作', dataIndex: 'actions', width: 82, headerQuery: false }] : []),
  ]);
  const keys = [
    'number',
    'status',
    ...fields,
    ...(money ? ['amount'] : []),
    ...(kind === 'loan' ? ['returnDate'] : []),
    ...auditKeys,
    'remark',
    'createTime',
    'updateTime',
  ];
  const tableIds = {
    quote: TABLE_ID_CONST.BUSINESS.SAMPLE_QUOTE,
    order: TABLE_ID_CONST.BUSINESS.SAMPLE_ORDER,
    schedule: TABLE_ID_CONST.BUSINESS.SAMPLE_SCHEDULE,
    review: TABLE_ID_CONST.BUSINESS.SAMPLE_REVIEW,
    loan: TABLE_ID_CONST.BUSINESS.SAMPLE_LOAN,
    progress: TABLE_ID_CONST.BUSINESS.SAMPLE_PROGRESS,
    capacity: TABLE_ID_CONST.BUSINESS.SAMPLE_CAPACITY,
    wage: TABLE_ID_CONST.BUSINESS.SAMPLE_WAGE,
  } satisfies Record<Kind, number>;
  const columns = ref<TableColumn[]>([]);
  const visibleColumns = computed(() => company.value?.arranged ?? columns.value);
  const columnEpoch = ref(0);
  function setColumns(next: TableColumn[]) {
    // 保留个人列数组绑定的动态列偏好，权限变动时重新按入口裁剪。
    const allowed = (col: TableColumn) => keys.includes(col.dataIndex) && view(col.dataIndex);
    columns.value = permittedColumns(next, allowed);
  }
  watch(visibleColumns, (next) => {
    // 公司布局或个人偏好隐藏固定列后，同时撤下用户已看不到的条件和排序。
    const active = new Set(next.map((column: { dataIndex?: string }) => column.dataIndex));
    const filters = query.headerFilters?.filter((entry) => active.has(entry.field));
    const dropSort = query.headerSort && !active.has(query.headerSort.field);
    if (filters?.length === query.headerFilters?.length && !dropSort) return;
    query.headerFilters = filters;
    if (dropSort) query.headerSort = undefined;
    search();
  });
  const availableColumns = computed(() =>
    keys.filter(view).map((key) => ({
      key,
      dataIndex: key,
      title: names[key],
      headerQuery: !auditKeys.includes(key) && key !== 'factoryId',
      ellipsis: true,
      width: key === 'number' || key.endsWith('Id') ? 212 : key.endsWith('Time') ? 186 : 144,
    }))
  );
  const operations = computed(() =>
    Object.keys(actions).filter(
      (k) =>
        (k !== 'return' || returnSource.value) &&
        (!['sendFactory', 'cancelFactory'].includes(k) || (view('factoryId') && view('sentTime'))) &&
        (!['finance', 'unfinance'].includes(k) || (view('financeTime') && (kind !== 'quote' || view('amount')))) &&
        (!['sign', 'unsign'].includes(k) || ['financeTime', 'signedAt', 'signedName', 'amount'].every(view)) &&
        (!['close', 'reopen'].includes(k) || (view('closedTime') && view('progress'))) &&
        (k !== 'reconsider' || (can('update') && view('revisionCount') && view('result'))) &&
        (!['approve', 'revoke'].includes(k) || (canSaveSource.value && (kind !== 'wage' || view('amount')))) &&
        can(k) &&
        view('status')
    )
  );
  function allowed(r: DocumentRow | undefined, k: string) {
    if (!r || !canSelectSource(reference) || !operations.value.includes(k)) return false;
    if (k === 'approve') return r.status === 'DRAFT';
    if (k === 'void' && r.status === 'DRAFT') return true;
    if (r.status !== 'APPROVED') return false;
    if (k === 'sendFactory' || k === 'cancelFactory') return !!r.factoryId && (k === 'sendFactory') === !r.sentTime;
    if (r.sentTime) return false;
    if (k === 'return') return returnSource.value && !!r.sourceId && !hasPendingPieces(r.lines ?? []) && (!open.value || visibleLoanLines(r));
    if (k === 'sign' || k === 'unsign') return !!r.financeTime && (k === 'sign') === !r.signedAt;
    if (k === 'finance' || k === 'unfinance') return !r.signedAt && (k === 'finance') === !r.financeTime;
    if (k === 'close' || k === 'reopen') return (k === 'close') === !r.closedTime;
    if (r.financeTime || r.closedTime) return false;
    if (k === 'reconsider') return true;
    if (k === 'revoke') return !(kind === 'loan' && r.lines?.some((row) => Number(row.returnedQuantity) > 0));
    return k === 'void' && kind !== 'loan';
  }
  const tint = (v: string) => (({ APPROVED: 'green', RETURNED: 'blue', DRAFT: 'gold' }) as Record<string, string>)[v];
  const display = (r: Line, key: string) =>
    numeric.has(key) ? displayDecimal(r[key]) : String(r[labelKey(key)] ?? '—').replace(/^(\d{4}-\d{2}-\d{2})T/, '$1 ');
  const localKeys = new WeakMap<Line, number>();
  let serial = 0,
    seq = 0,
    epoch = 0,
    session = captureSession();
  function canRemove(row: Line) {
    if (kind === 'schedule' && row.id && !write('orderLineId')) return false;
    if (reporting && (row.id || hasTaskReference(row)) && !taskKeys.every(write)) return false;
    if (row.workCode && !write('workCode')) return false;
    if (row.pieceCode && kind === 'loan') return can('scan') && write('pieceCode');
    if (row.repairLineId) return write('repairLineId');
    if (kind === 'quote' && row.lossRate != null && !write('lossRate')) return false;
    return kind !== 'review' || evidenceKeys.every((key) => row[key] == null || write(key));
  }
  function changeLines(row?: Line) {
    if (!write('lines') || busy.value) return;
    if (!row) lines.value.push({});
    else {
      const index = lines.value.indexOf(row);
      if (index < 0 || !canRemove(row)) return;
      lines.value.splice(index, 1);
    }
    extra.design.queue(row ? '详情·移除明细' : '详情·添加明细');
  }
  function appendMaterials(items: Line[]) {
    if (busy.value || kind !== 'quote' || !write('lines') || !open.value) return;
    const existing = lines.value.filter((row) => Object.values(row).some((v) => v != null && v !== ''));
    if (existing.length + items.length > 500) return message.warning('用料明细最多 500 行');
    draft.value.lines = [...existing, ...items];
    extra.design.queue('详情·带入款号用料');
  }
  function refreshMaterials(items: Line[]) {
    if (busy.value || kind !== 'quote' || !open.value || !isCurrentSession(session) || !['lines', 'materialId', 'quantity', 'price', 'spec'].every(write))
      return;
    draft.value.lines = items;
    extra.design.queue('详情·带入款号用料');
    message.success('已更新草稿用量，请核对试算金额后保存');
  }
  function rowKey(r: Line) {
    if (!localKeys.has(r)) localKeys.set(r, ++serial);
    return localKeys.get(r);
  }
  function change(row: Line, key: string, value?: string, label?: string) {
    if (!canSelectSource(key) || row[key] === value) return;
    if (row === draft.value && lockedOrigin(key)) return;
    if (row === draft.value && kind === 'schedule' && key === 'sourceId') {
      if (busy.value || !write(key)) return;
      // 同名同色也不能把原样单的行键带到新样单，其他独立录入内容保留。
      for (const line of lines.value) line.orderLineId = line.orderLineName = undefined;
    }
    if ((kind === 'schedule' || reporting) && lines.value.includes(row)) {
      if (busy.value || !write('lines') || !write(key) || lockedTask(row, key)) return;
      if (key === 'orderLineId' && value && (!taskId(parent.value) || !taskId(value) || !label?.trim())) return;
      if (kind === 'schedule' && key === 'repairLineId') {
        if (row.orderLineId && !write('orderLineId')) return;
        row.orderLineId = row.orderLineName = undefined;
      }
    }
    if (row === draft.value && kind === 'quote' && key === 'styleId') {
      if (['color', 'size'].some((k) => row[k] && !write(k))) return message.warning('当前款色或款码不可修改，无法更换款号');
      row.color = row.size = undefined;
    }
    row[key] = value;
    if (key.endsWith('Id')) row[labelKey(key)] = label;
    if (row === draft.value && (key === 'styleId' || key === 'sourceId') && (kind === 'order' || kind === 'loan')) {
      for (const line of lines.value) {
        line.color = undefined;
        line.size = undefined;
      }
    }
  }
  function close() {
    const notify = props.embedded && open.value;
    lineTable.value?.reset();
    uploads.value.clear();
    ++epoch;
    scheduleSource.value = undefined;
    open.value = false;
    blocked.value = '';
    original.value = undefined;
    draft.value = {};
    creating.value = false;
    busy.value = false;
    if (notify) emit('close');
  }
  async function load(retain = false) {
    const token = ++seq,
      s = captureSession();
    loading.value = false;
    if (!retain || !can('query')) {
      list.clear();
      list.locate(undefined);
      rows.value = [];
      total.value = 0;
    }
    if (props.embedded || !can('query') || (props.item && !view('styleId'))) return;
    loading.value = true;
    try {
      const { data } = await api.page({
        ...query,
        keyword: view('number') ? keyword.value : undefined,
        taskCode: kind === 'schedule' && view('taskCode') ? taskCode.value.trim() || undefined : undefined,
        status: view('status') ? status.value : undefined,
        ...(props.item ? { styleId: props.item.id } : reference && canSelectSource(reference) && view(reference) ? { [reference]: criteria.value[reference] } : {}),
        employeeId: filterEmployee.value ? criteria.value.employeeId : undefined,
      });
      if (token !== seq || !isCurrentSession(s)) return;
      rows.value = data.list;
      total.value = Number(data.total);
    } finally {
      if (seq === token) loading.value = false;
    }
  }
  async function paginate(pageNum: number, pageSize: number) {
    if (busy.value || (open.value && !(await leave()))) return;
    query.pageNum = pageSize === query.pageSize ? pageNum : 1;
    query.pageSize = pageSize;
    await load();
  }
  const refresh = () => paginate(query.pageNum, query.pageSize);
  function search() {
    void paginate(1, query.pageSize);
  }
  function reset() {
    criteria.value = {};
    keyword.value = '';
    taskCode.value = '';
    status.value = undefined;
    query.extensionFilter = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    search();
  }
  function openRecord(r: DocumentRow) {
    if (busy.value || open.value || !can('query')) return;
    return company.value ? company.value.detail(r.id, () => start(r)) : start(r);
  }
  async function openOrder(id: string) {
    if (kind !== 'order' || props.embedded || props.item || !can('query') || busy.value || original.value?.id === id) return;
    if (open.value && !(await leave())) return;
    await openRecord({ id });
  }
  function dispatchReady() {
    return (
      props.embedded && kind === 'schedule' && canCreate.value && can('query') && ['sourceId', 'repairReviewId', 'lines', 'repairLineId', 'orderLineId'].every(write)
    );
  }
  async function showHistory() {
    const id = selected.value?.id;
    if (!id || busy.value || loading.value || dirty.value || !canHistory.value) return;
    const token = epoch,
      s = captureSession();
    busy.value = true;
    try {
      const { data } = await api.history(id);
      if (token !== epoch || !isCurrentSession(s) || !canHistory.value || selected.value?.id !== id) return;
      events.value = data;
      historyOpen.value = true;
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function downloadEvidence(row?: DocumentRow, allReviews = false) {
    if (busy.value || loading.value || dirty.value || !canExportReview.value || !row?.id || row.version == null) return;
    if (allReviews && (!canExportReviews.value || row.status === 'VOID')) return;
    const token = epoch;
    busy.value = true;
    try {
      await exportReview(row.id, row.version, allReviews);
    } finally {
      if (epoch === token) busy.value = false;
    }
  }
  const scheduleReady = computed(() =>
    props.embedded && (kind === 'progress' || kind === 'capacity') && can('query') && canCreate.value &&
    ['sourceId', 'lines', 'employeeId', 'quantity', ...(kind === 'progress' ? ['nodeId'] : [])].every(write)
  );
  async function applyTasks(seed: DocumentRow) {
    if (!scheduleSource.value || !scheduleReady.value || open.value || busy.value) return;
    if (!seed.lines?.length || seed.lines.some((row) => hasTaskReference(row) && (!completeTask(row) || !taskKeys.every(write)))) {
      message.warning('排期任务或配码权限已变化，请重新选择');
      return;
    }
    scheduleSource.value = undefined;
    const hide = message.loading('正在准备填报草稿…', 0);
    try {
      await start(undefined, seed);
    } finally {
      hide();
    }
    if (open.value) message.info('已预填计划件数，请核对实际件数并填写' + (kind === 'progress' ? '进度' : '工时'));
  }
  async function openFromSample(source: 'order' | 'schedule', selected: DocumentRow) {
    if (!props.embedded || !canCreate.value || !can('query') || !selected.id || selected.status !== 'APPROVED' || busy.value || open.value || scheduleSource.value) return;
    if (source === 'schedule') {
      if (scheduleReady.value && selected.version != null) scheduleSource.value = selected;
      return;
    }
    const token = ++epoch,
      s = captureSession();
    busy.value = true;
    try {
      const { data } = await sampleApi(source).detail(selected.id, true);
      if (token !== epoch || !isCurrentSession(s) || !canCreate.value) return;
      if (data.id !== selected.id || data.status !== 'APPROVED' || data.version == null || data.version !== selected.version)
        return message.warning('来源已变化，请刷新后重新选择');
      busy.value = false;
      if (kind === 'quote') {
        if (!data.styleId || !(await openFromProduction({ styleId: String(data.styleId), customerId: data.customerId as string | undefined })))
          return message.warning('款号不可用，请核对款号及客户授权');
        return;
      }
      if (!write('sourceId')) return;
      if (['review', 'schedule', 'loan'].includes(kind) && data.number) {
        await start(undefined, { sourceId: data.id, sourceName: data.number });
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function openFromReview(review: DocumentRow) {
    if (!dispatchReady() || !review.id || busy.value || open.value) return;
    const token = ++epoch,
      s = captureSession();
    busy.value = true;
    try {
      const { data } = await sampleApi('review').detail(review.id, true);
      if (token !== epoch || !isCurrentSession(s) || !dispatchReady()) return;
      const defaults = repairSeed(data, review, write('orderLineId') && user.canViewField('sampleReview', 'pieceCode'));
      if (!defaults) return message.warning('评审已变更或意见不完整，请刷新后再派工');
      busy.value = false;
      await start(undefined, defaults);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function openFromProduction(seed: ProductionSeed): Promise<boolean> {
    if (
      !props.embedded ||
      !['quote', 'order'].includes(kind) ||
      !seed.styleId ||
      !canCreate.value ||
      !can('query') ||
      !write('styleId') ||
      busy.value ||
      open.value
    )
      return false;
    const token = ++epoch,
      s = captureSession();
    busy.value = true;
    try {
      const [styles, customers, colors, sizes] = await Promise.all([
        api.options('styleId', undefined, seed.styleId),
        seed.customerId && write('customerId') ? api.options('customerId', undefined, seed.customerId) : undefined,
        kind === 'order' && seed.lines?.length ? api.options('color', undefined, seed.styleId) : undefined,
        kind === 'order' && seed.lines?.length ? api.options('size', undefined, seed.styleId) : undefined,
      ]);
      if (token !== epoch || !isCurrentSession(s) || !canCreate.value) return false;
      const style = styles.data[0],
        customer = customers?.data[0];
      if (!style || style.id !== seed.styleId || !canSelectSource('styleId')) return false;
      const defaults: DocumentRow = { styleId: style.id, styleName: style.label };
      if (['quote', 'order'].includes(kind) && seed.productionOrderId && seed.productionOrderVersion != null) {
        defaults.productionOrderId = seed.productionOrderId;
        defaults.productionOrderVersion = seed.productionOrderVersion;
      }
      if (customer && write('customerId')) Object.assign(defaults, { customerId: customer.id, customerName: customer.label });
      if (kind === 'order') {
        if (seed.dueDate && seed.dueDate >= dayjs().format('YYYY-MM-DD') && write('dueDate')) defaults.dueDate = seed.dueDate;
        const variants = sampleVariants(seed.lines, colors?.data ?? [], sizes?.data ?? []);
        if (variants.length > 500) {
          message.warning('款色尺码超过 500 行，请分批选取');
          return false;
        }
        if (variants.length) defaults.lines = variants;
        if (seed.lines?.length) message.info('仅带入当前款号有效的颜色尺码，重复组合合并，每组默认打样 1 件，请核对。');
      }
      busy.value = false;
      await start(undefined, defaults);
      return open.value;
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function start(r?: DocumentRow, defaults?: DocumentRow) {
    if (busy.value || open.value || !can('query') || (!r && !canCreate.value)) return;
    const token = ++epoch,
      s = captureSession();
    busy.value = true;
    creating.value = !r;
    try {
      const record = r?.id ? (await api.detail(r.id)).data : undefined;
      if (token !== epoch || !isCurrentSession(s)) return;
      if (r && (!record || record.id !== r.id || !Number.isSafeInteger(record.version))) {
        message.warning('单据或版本不可用，请刷新后重新打开');
        return;
      }
      if (record && props.item && record.styleId !== props.item.id) {
        message.warning('单据关联的款号已变更，请刷新列表');
        return;
      }
      await extra.load(record?.id, record?.version);
      if (token !== epoch || !isCurrentSession(s)) return;
      session = s;
      original.value = record;
      // 详情的深拷贝与初始基线使用同一份序列化结果，新建的来源默认值仍计为待保存修改。
      const snapshot = record && JSON.stringify(record);
      draft.value = snapshot
        ? JSON.parse(snapshot)
        : { date: write('date') ? dayjs().format('YYYY-MM-DD') : undefined, lines: write('lines') ? [{}] : [] };
      if (!record && props.item && write('styleId')) {
        draft.value.styleId = props.item.id;
        draft.value.styleName = [props.item.code, props.item.name].join(' · ');
      }
      initial.value = snapshot ?? JSON.stringify(draft.value);
      if (!record && defaults) Object.assign(draft.value, defaults);
      tab.value = view('lines') ? 'lines' : 'notes';
      open.value = true;
    } finally {
      if (token === epoch) creating.value = busy.value = false;
    }
  }
  function missing(r: Line, old: Line | undefined, keys: string[]) {
    return keys.find((k) => required(k) && write(k) && (!old || old[k]) && !String(r[k] ?? '').trim());
  }
  function taskProblem(old?: DocumentRow) {
    if (kind !== 'schedule' && !reporting) return;
    const changedSource = !!old && old.sourceId !== draft.value.sourceId;
    for (const [index, row] of lines.value.entries()) {
      const before = row.id ? old?.lines?.find((r) => r.id === row.id) : undefined;
      const prefix = '第 ' + (index + 1) + ' 行';
      if (kind === 'schedule') {
        if (!needsOrderLine(row, before, draft.value, old) && !row.orderLineId) continue;
        if (!hasOrderLine(row)) return prefix + '请先选择样单配码行';
        if (!view('orderLineId') || (before?.orderLineId !== row.orderLineId && !write('orderLineId')))
          return prefix + '样单配码行权限已变化，请重新核对';
        if (changedSource && row.orderLineId === before?.orderLineId) return prefix + '请重新选择新样单的配码行';
        continue;
      }
      if (!hasTaskReference(row) && !before?.orderLineId && !before?.scheduleLineId) continue;
      // 旧报工可能只回显部分授权字段，保留未变更的实际关联，不把缺失键当作新手工行提交。
      if (before && !changedSource && [...taskKeys, 'employeeId', 'nodeId', 'quantity'].every((key) => row[key] === before[key])) continue;
      if (!completeTask(row) || !taskKeys.every(view) || (!before && !taskKeys.every(write)))
        return prefix + '排期任务或配码行不可用，请重新选择任务';
      if (before && (changedSource || [...taskKeys, 'employeeId', 'nodeId'].some((key) => row[key] !== before[key])))
        return prefix + '已关联排期任务，请删除原行再另行登记';
    }
  }
  async function save() {
    if (!open.value || !editable.value || busy.value || (original.value && !dirty.value) || !isCurrentSession(session) || !extra.validate()) return false;
    if (uploads.value.size) return message.warning('请等待样衣图片上传完成');
    const old = original.value;
    const absent = missing(draft.value, old, [...fields, 'remark']);
    if (absent) {
      if (absent === 'remark') tab.value = 'notes';
      message.warning('请填写' + names[absent]);
      return;
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) {
      if (issue.key === 'remark') tab.value = 'notes';
      return message.warning((names[issue.key] ?? issue.key) + '，' + issue.message);
    }
    const taskWarning = taskProblem(old);
    if (taskWarning) {
      tab.value = 'lines';
      return message.warning(taskWarning);
    }
    const body: DocumentRow = changes(draft.value, old, [...fields, 'remark'].filter(write));
    if (['quote', 'order'].includes(kind) && !old?.id && draft.value.productionOrderId && draft.value.productionOrderVersion != null) {
      body.productionOrderId = draft.value.productionOrderId;
      body.productionOrderVersion = draft.value.productionOrderVersion;
    }
    if (old) {
      body.id = old.id;
      body.version = old.version;
    }
    if (write('lines') && (!old || JSON.stringify(old.lines) !== JSON.stringify(lines.value))) {
      if (!lines.value.length) {
        tab.value = 'lines';
        message.warning('请至少填写一行明细');
        return;
      }
      const result: Line[] = [];
      for (const [index, row] of lines.value.entries()) {
        const before = row.id ? old?.lines?.find((v) => v.id === row.id) : undefined;
        if (kind === 'wage' && row.workCode && !row.sourceId && !before?.workCode) {
          tab.value = 'lines';
          message.warning('请为第 ' + (index + 1) + ' 行的手工工作号选择样品订单');
          return;
        }
        const empty = missing(row, before, details);
        if (empty) {
          tab.value = 'lines';
          message.warning('请填写第 ' + (index + 1) + ' 行的' + names[empty]);
          return;
        }
        result.push(changes(row, before, [...details, 'lineRemark'].filter(write)));
      }
      cols.prepare('lines', draft.value, old, result);
      body.lines = result;
    }
    for (const group of visibleSections.value) {
      const rows = sectionRows(draft.value, group.key);
      const previous = sectionRows(old, group.key);
      if (!write(group.key) || JSON.stringify(rows) === JSON.stringify(previous)) continue;
      const result: Line[] = [];
      for (const [index, row] of rows.entries()) {
        const before = row.id ? previous.find((v) => v.id === row.id) : undefined;
        const empty = group.required.find((key) => write(key) && !String(row[key] ?? '').trim());
        if (empty) {
          tab.value = group.key;
          return message.warning('请填写' + group.title + '第 ' + (index + 1) + ' 行的' + sectionLabels[empty]);
        }
        result.push(changes(row, before, group.keys.filter(write)));
      }
      cols.prepare(group.key, draft.value, old, result);
      body[group.key] = result;
    }
    const error = cols.missing(draft.value, old, write);
    if (error) {
      tab.value = error.group;
      return message.warning(error.message);
    }
    const token = epoch;
    const restore = panel.value?.captureScroll?.();
    busy.value = true;
    try {
      let id: string | undefined;
      try {
        const saved = await api.save(extra.attach(body), extra.design.actionConfig());
        id = saved?.data ?? old?.id;
      } catch (error) {
        if (!currentRecord(token)) return false;
        const { code } = readSaveFailure(error);
        if (!code || [30004, 30005, 30038].includes(code)) {
          blocked.value = code === 30038 || code === 30005 ? '资料或权限已变化，请重新打开核对' : '提交结果未知，请刷新列表核对';
          message.warning(blocked.value);
          refreshRows(old?.id, token);
        }
        return false;
      }
      if (!currentRecord(token)) return false;
      message.success('已保存草稿');
      return await refreshDetail(id, token, restore);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function currentRecord(token: number) {
    return token === epoch && open.value && isCurrentSession(session) && can('query');
  }
  function refreshRows(id: string | undefined, token: number) {
    if (props.embedded) return;
    refreshing = list.refreshAfterSave(() => load(true), id).catch(() => {
      if (currentRecord(token)) message.warning('列表刷新失败，请手动刷新核对');
    });
  }
  async function refreshDetail(id: string | undefined, token: number, restore?: () => Promise<void>, loan = false) {
    const previous = original.value;
    const matches = typeof id === 'string' && !!id && (!previous || previous.id === id);
    refreshRows(matches ? id : previous?.id, token);
    try {
      if (matches && id) {
        const { data } = await api.detail(id);
        if (!currentRecord(token)) return false;
        if (data && data.id === id && data.version != null && Number.isSafeInteger(data.version) &&
            data.version >= (previous?.version ?? 0) && (!props.item || data.styleId === props.item.id)) {
          await extra.load(id, data.version, false, undefined, undefined, true);
          if (!currentRecord(token)) return false;
          if (extra.ready.value && !extra.problem.value) {
            original.value = data;
            initial.value = JSON.stringify(data);
            draft.value = JSON.parse(initial.value);
            await nextTick();
            if (!currentRecord(token)) return false;
            panel.value?.resetChanges?.();
            await restore?.();
            return true;
          }
        }
      }
    } catch {
      if (!currentRecord(token)) return false;
    }
    blocked.value = loan ? '未能读取最新借单，请重新打开核对归还结果' : '草稿已保存，未能读取最新资料，请刷新列表核对';
    message.warning(blocked.value);
    return false;
  }
  async function refreshLoan() {
    if (!original.value?.id || !currentRecord(epoch) || busy.value || dirty.value) return;
    const token = epoch;
    busy.value = true;
    try {
      await refreshDetail(original.value.id, token, panel.value?.captureScroll?.(), true);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function transition(r: DocumentRow | undefined, op: string) {
    if (!r || blocked.value || !allowed(r, op) || busy.value || dirty.value) return;
    const s = captureSession(),
      token = epoch;
    if (op === 'return' && !open.value) {
      if (!r.id) return;
      busy.value = true;
      try {
        const { data } = await api.detail(r.id);
        if (token !== epoch || !isCurrentSession(s)) return;
        if (hasPendingPieces(data.lines ?? [])) {
          message.warning('有逐件借出的样衣，请进入详情，通过「分次归还」扫码还样');
          return;
        }
        if (!visibleLoanLines(data) || !allowed(data, op) || data.version !== r.version) {
          message.warning('借单已变更或来源不可见，请刷新并核对权限');
          return;
        }
      } finally {
        if (token === epoch) busy.value = false;
      }
    }
    Modal.confirm({
      title: '确认' + actions[op] + '「' + (r.number ?? title) + '」？',
      content: op === 'return' ? '本次会一次还清所有剩余件数。只归还一部分时，请进入借用明细选择「分次归还」。'
          : op === 'sign' ? `报价 ${displayDecimal(r.amount)} 元。确认后将记录当前账号姓名和签名时间，撤销财审前须先撤签。`
          : op === 'unsign' ? `本单由${r.signedName ?? '—'}签名。撤签后保留财审结果，变更记录可追溯。`
        : op === 'sendFactory' ? '仅登记模拟送厂时间，不向加工厂发送资料。'
        : op === 'reconsider' ? '将评审恢复为草稿并增加复议次数。修改意见后需重新审核。' : undefined,
      okText: actions[op],
      cancelText: '取消',
      okType: op === 'void' ? 'danger' : 'primary',
      onOk: async () => {
        if (!can(op) || !allowed(r, op) || busy.value || dirty.value || !isCurrentSession(s) || token !== epoch) return;
        busy.value = true;
        try {
          await api.transition(op, r);
          if (token !== epoch || !isCurrentSession(s)) return;
          message.success('已' + actions[op]);
          close();
          await load();
        } finally {
          if (epoch === token) busy.value = false;
        }
      },
    });
  }
  watch(
    () => [user.permissionsReady, user.permissionVersion, user.loginStamp, user.fieldPermissionMap, JSON.stringify(itemStageAccess(user)), props.item?.id, can('query'), can('amount'), ...keys.map(view), ...details.map(view)],
    () => {
      close();
      ++columnEpoch.value;
      setColumns(availableColumns.value);
      reset();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    ++seq;
    ++epoch;
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...visibleColumns.value, ...headerReferences.value],
  );
  const headerReferences = useSourceColumns<DocumentRow>(() => rows.value, () => !props.embedded && can('query'),
    documentLinks((key) => view(key) && referenceVisible(key)));
  const lineAnchors = useReferenceAnchors();
  const lineReferences = useSourceColumns<Line>(() => lines.value, () =>
    open.value && tab.value === 'lines' && !blocked.value && can('query') && view('lines'), [
    ...materialLinks<Line>((row) => row.materialId, () => kind === 'quote' && view('materialId') && lineAnchors.visible('materialId')),
    { source: 'sampleOrder', slot: 'sampleOrder', label: '样品订单', id: (row) => row.sourceId,
      enabled: () => kind === 'wage' && view('sourceId') && lineAnchors.visible('sourceId') },
  ], 'detail');
</script>
<style scoped>
  .node-total {
    display: block;
    white-space: normal;
    overflow-wrap: anywhere;
    color: var(--di-text-secondary);
  }
  .sample-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    height: 100%;
  }
  .toolbar,
  .sheet-summary {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .filters,
  main {
    background: var(--di-surface, var(--ant-color-bg-container));
    min-width: 0;
  }
  .filters {
    margin-bottom: 0;
  }
  .sample-list.embedded {
    height: auto;
  }
  .sample-list.panel-only {
    display: contents;
  }
  .filters .ant-select.reference {
    width: min(265px, 100%);
  }
  .filters .ant-input-affix-wrapper {
    width: 220px;
  }
  .filters .ant-select {
    width: 134px;
  }
  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    padding: 12px;
    min-height: 0;
    overflow: auto;
  }
  /* 窄屏工具栏换行时保留完整表体和分页高度，剩余内容由 main 纵向滚动。 */
  main > .table-btn-block,
  main > :deep(.record-table),
  main > .query-table-page {
    flex-shrink: 0;
  }
  main > .query-table-page {
    margin-top: auto;
  }
  .sample-sheet {
    display: grid;
    gap: 14px;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  .sheet-summary:empty {
    display: none;
  }
  .sheet-summary strong {
    margin-left: auto;
  }
  .sample-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(208px, 100%), 1fr));
    gap: 12px 16px;
  }
  .sample-grid .ant-form-item {
    margin: 0;
    min-width: 0;
  }
  .sample-scroller {
    margin-top: 12px;
  }
  .sheet-summary {
    color: var(--di-text-secondary);
    line-height: 28px;
  }
</style>
