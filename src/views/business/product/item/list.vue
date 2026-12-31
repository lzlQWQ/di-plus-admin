<template>
  <div class="product-catalog">
    <CategoryTreeSelect
      v-if="wide && can('query') && view('categoryId') && user.hasPermission('product:category:query')"
      sidebar="款号分类"
      v-model:value="query.categoryId"
      :disabled="locked"
      @change="search"
    />
    <a-form v-if="can('query')" class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="stages.length" class="query-form-item item-stage-switch" label="款号阶段">
          <a-radio-group aria-label="款号阶段" button-style="solid" :value="stage" :disabled="locked || stages.length === 1"
            @update:value="selectStage">
            <a-radio-button v-for="option in stages" :key="option" :value="option">{{ stageLabel(option) }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item class="query-form-item" label="关键词">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 180px" placeholder="款号 / 款名" />
        </a-form-item>
        <a-form-item v-if="barcodeVisible" class="query-form-item" label="条码"
          ><a-input v-model:value.trim="query.barcode" allow-clear style="width: 170px" placeholder="规格条码"
        /></a-form-item>
        <a-form-item v-if="!wide && view('categoryId') && user.hasPermission('product:category:query')" class="query-form-item" label="款号分类">
          <CategoryTreeSelect v-model:value="query.categoryId" width="216px" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item" label="状态"
          ><BooleanSelect v-model:value="query.disabledFlag" true-label="停用" false-label="启用" placeholder="全部"
        /></a-form-item>
        <a-form-item v-if="view('orderAllowedFlag')" class="query-form-item" label="允许下单">
          <BooleanSelect v-model:value="query.orderAllowedFlag" true-label="是" false-label="否" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="expanded" class="query-form-item" label="类型"
          ><BooleanSelect v-model:value="query.setFlag" true-label="套装" false-label="普通款" placeholder="全部"
        /></a-form-item>
        <a-form-item v-if="expanded && view('volume')" class="query-form-item" label="款号体积">
          <BooleanSelect v-model:value="query.hasVolume" true-label="已填写" false-label="未填写" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="expanded && view('factories') && canReference('factory')" label="指定加工厂" class="query-form-item">
          <PartnerSelect
            kind="factory"
            placeholder="全部加工厂"
            style="width: 220px"
            include-disabled
            :value="query.factoryId"
            @pick="(row) => (query.factoryId = row?.id)"
          />
        </a-form-item>
        <template v-for="filter in filters" :key="filter.field">
          <a-form-item
            v-if="expanded && view(filter.viewField) && user.hasPermission(filter.permission)"
            :label="filter.name"
            class="query-form-item"
          >
            <CommonSelect
              v-model:value="query[filter.field]"
              :type="filter.type"
              :params="'params' in filter ? filter.params : undefined"
              width="170px"
            />
          </a-form-item>
        </template>
        <FilterPins />
        <a-form-item class="query-form-item">
          <div class="archive-query-actions">
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button type="link" @click="expanded = !expanded">{{ expanded ? '收起' : '展开' }}</a-button>
            <a-button v-if="design.searchable.value.length" type="link" style="padding-inline: 4px"
              :aria-expanded="extraOpen" @click="extraOpen = !extraOpen">
              扩展筛选{{ design.activeCount.value ? ' (' + design.activeCount.value + ')' : '' }}
              <UpOutlined v-if="extraOpen" /><DownOutlined v-else />
            </a-button>
            <FilterSettings @apply="search" />
          </div>
        </a-form-item>
      </a-row>
      <FieldFilters inline-pins v-show="extraOpen" @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div :key="'item-actions-' + scopeRevision" class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" data-design-button="新建" @click="edit()" :disabled="locked"><PlusOutlined />新建{{ newStageLabel }}</a-button>
          <a-button v-if="can('add') && can('query')" :disabled="locked || failed || !list.single" :title="'复制新增' + newStageLabel" @click="copy">复制新增{{ newStageLabel }}</a-button>
          <ItemStateFlow :targets="list.targets" :stage="stage" :blocked="flowBlocked" :refresh-targets="refreshFlow" @resolve="resolveRequirement" />
          <ItemFlow :targets="list.targets" :disabled="locked || failed" :refresh-targets="refreshFlow" @changed="load" />
          <QuoteBatch v-if="can('query') && user.hasPermission('sample:quote:batchCreate')" :targets="list.targets" :disabled="locked" />
          <a-button v-if="canMove" :disabled="locked || failed || stageLocked || !list.targets.length" @click="openMove">批量移动分类</a-button>
          <a-button
            v-if="canImportPictures"
            :disabled="locked || failed || stageLocked || !list.targets.length"
            @click="openPictures"
            >批量导入图档</a-button
          >
          <a-button v-if="canWriteVolume" :disabled="locked || failed || stageLocked || !list.targets.length" @click="openVolumes">批量填写体积</a-button>
          <a-button v-if="can('query') && user.hasPermission('product:item:export')" :disabled="locked || failed || !applied" @click="download">导出</a-button>
          <a-button v-if="user.hasPermission('support:dataChangeLog:query')" :disabled="locked || !list.single" @click="logs">变更记录</a-button>
          <ArchiveImport v-if="can('add') && user.hasPermission('product:item:import')" target="productItem" :disabled="locked" @success="load" />
          <a-button v-if="can('query')" :disabled="locked || !list.single" @click="openFromButton">详情</a-button>
          <template v-if="canStatus() && view('disabledFlag')">
            <a-button :disabled="!canChange(false)" @click="change(false)">启用</a-button>
            <a-button :disabled="!canChange(true)" @click="change(true)">停用</a-button>
          </template>
          <a-button v-if="can('delete')" danger :disabled="locked || !list.targets.length" @click="change('delete')">删除</a-button>

          <DispatchPreview v-if="can('query')" action="itemSend" resource="productItem" :record="list.single" :disabled="locked || failed" />
          <CompanyTools :targets="list.targets" @changed="load" ref="companyTools" module="productItem" :columns="columns" :rows="rows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="can('query') && user.permissionsReady"
            :key="columnKey"
            v-model="columns"
            :refresh="load"
            :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_ITEM"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="stageLocked && (canMove || canWriteVolume || canImportPictures)" type="info" message="选中记录中有无权编辑的款号，请调整选择后再批量修改" show-icon />
      <a-alert v-if="!can('query')" type="info" message="没有款号查询权限" show-icon />
      <a-alert v-else-if="failed" type="error" :message="loadError" show-icon />
      <template v-else>
        <RecordTable
          :key="'item-grid-' + scopeRevision"
          :query="query"
          @query-change="search"
          :columns="personalListColumns"
          :data-source="rows"
          row-key="id"
          v-bind="list.table"
          size="small"
          bordered
          :pagination="false"
          :loading="loading"
          :scroll="{ x: 'max-content' }"
        >
          <template #bodyCell="{ column, text, record }">
            <span v-if="column.dataIndex?.startsWith('ext_')">{{ design.display(column.dataIndex,record) }}</span>
            <ProductPhoto v-else-if="column.dataIndex === 'images'" :file="record.images?.[0]?.file" />
            <template v-else-if="column.dataIndex === 'factories'">
              <div v-for="factory in record.factories" :key="factory.factoryId">
                {{ factory.factoryCode }} · {{ factory.factoryName }}<span v-if="factory.factoryItemCode">（{{ factory.factoryItemCode }}）</span>
              </div>
            </template>
            <template v-else-if="column.dataIndex?.endsWith('Price') || column.dataIndex === 'volume'">{{ displayDecimal(text) }}</template>
            <template v-else-if="['createByName', 'updateByName'].includes(column.dataIndex)">{{ text || '—' }}</template>
            <template v-else-if="column.dataIndex === 'setFlag' && typeof text === 'boolean'"
              ><a-tag :color="text ? 'blue' : undefined">{{ text ? '套装' : '普通款' }}</a-tag></template
            >
            <template v-else-if="column.dataIndex === 'splitBrandFlag' && typeof text === 'boolean'">{{ text ? '分品牌' : '不分品牌' }}</template>
            <template v-else-if="column.dataIndex === 'designFlag'">
              <strong v-if="stages.length && typeof text === 'boolean'" class="item-stage">{{ stageLabel(text ? 'design' : 'formal') }}</strong>
              <template v-else>—</template>
            </template>
            <template v-else-if="column.dataIndex === 'approvedFlag'">{{ typeof text === 'boolean' ? (text ? '已审核' : '未审核') : '—' }}</template>
            <template v-else-if="column.dataIndex === 'orderAllowedFlag'">{{ view('orderAllowedFlag') && typeof text === 'boolean' ? (text ? '是' : '否') : '—' }}</template>
            <template v-else-if="column.dataIndex === 'formalTime'">{{ formalTimeVisible && text || '—' }}</template>
            <template v-else-if="column.dataIndex === 'orderAllowedTime'">{{ orderTimeVisible && record.orderAllowedFlag && text || '—' }}</template>
            <template v-else-if="column.dataIndex === 'quoteSubmittedFlag'">{{ typeof text === 'boolean' ? (text ? '已送审' : '未送审') : '—' }}</template>
            <template v-else-if="column.dataIndex === 'disabledFlag' && typeof text === 'boolean'">
              <a-tag :color="text ? 'default' : 'green'">{{ text ? '停用' : '启用' }}</a-tag>
            </template>
          </template>
        </RecordTable>
        <div class="query-table-page">
          <span class="record-count">已选 {{ list.selected.length }} 条</span>
          <a-pagination
            v-model:current="query.pageNum"
            v-model:page-size="query.pageSize"
            show-size-changer
            show-quick-jumper
            :total="total"
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            @change="load"
          />
        </div>
      </template>
      <RecordPanel
        v-if="canWriteVolume"
        ref="volumePanel"
        :open="!!volumeRows.length"
        title="批量填写款号体积"
        :dialog-width="540"
        :busy="savingVolumes"
        :draft="{ volume: volumeRows.map((row) => row.value) }"
        :change-labels="{ volume: '款号体积' }"
        :dirty="!volumeWarning && !!volumeChanges.length"
        :save-changes="volumeWarning ? undefined : saveVolumes"
        @close="closeVolumes"
      >
        <p>最多四位小数，零表示已填写。只保存有变化的值，留空不修改。</p>
        <a-alert v-if="volumeWarning" :message="volumeWarning" type="warning" show-icon />
        <a-form layout="vertical" data-change-field="volume" @submit.prevent>
          <a-form-item v-for="(row, index) in volumeRows" :key="row.id" :label="row.label || '第 ' + (index + 1) + ' 行'" :help="row.issue">
            <a-input v-model:value.trim="row.value" inputmode="decimal" :maxlength="19" :disabled="savingVolumes || !!row.issue || !!volumeWarning" allow-clear
              :status="row.value && !validVolume(row.value) ? 'error' : undefined" placeholder="请输入非负体积" />
          </a-form-item>
        </a-form>
        <template #footer="{ close }">
          <a-space wrap>
            <a-button :disabled="savingVolumes" @click="close()">关闭</a-button>
            <a-button type="primary" :loading="savingVolumes" :disabled="!!volumeWarning || savingVolumes || !volumeChanges.length" @click="saveVolumes">
              保存变更
            </a-button>
            <span v-if="checkingBatch" role="status">正在核对剩余 {{ checkingBatch }} 行</span>
          </a-space>
        </template>
      </RecordPanel>
      <RecordPanel
        v-if="canMove"
        ref="movePanel"
        :open="!!moveRows.length"
        title="批量移动分类"
        :dialog-width="500"
        :busy="moving"
        :draft="{ categoryId: destination }"
        :dirty="!moveWarning && !!moveChanges.length"
        :change-labels="{ categoryId: '款号分类' }"
        :save-changes="moveWarning ? undefined : moveItems"
        @close="clearMove"
      >
        <p>已选 {{ moveRows.length }} 个款号。仅移动分类不同的款号，保留原款号。</p>
        <a-alert v-if="moveWarning" :message="moveWarning" type="warning" show-icon />
        <a-alert v-else-if="moveLocked" type="warning" message="待移动款号中有已允许下单的款号，请先取消下单。" show-icon />
        <div data-change-field="categoryId">
          <CategoryTreeSelect v-model:value="destination" :disabled="moving || !!moveWarning" placeholder="请选择目标分类" />
        </div>
        <template #footer="{ close }">
          <a-space wrap>
            <a-button :disabled="moving" @click="close()">关闭</a-button>
            <a-button type="primary" :loading="moving" :disabled="moving || !!moveWarning || moveLocked || !moveChanges.length" @click="moveItems">
              确认移动
            </a-button>
            <span v-if="checkingBatch" role="status">正在核对剩余 {{ checkingBatch }} 行</span>
            <span v-else-if="destination && !moveWarning" role="status">
              {{ moveChanges.length ? '将移动 ' + moveChanges.length + ' 个款号' : '全部款号已在该分类' }}
            </span>
          </a-space>
        </template>
      </RecordPanel>
      <a-modal
        v-model:open="batchOpen"
        title="批量导入款式图、款色图和技术附件"
        :width="780"
        :mask-closable="false"
        :closable="!busy && !pending"
        :keyboard="!busy && !pending"
        destroy-on-close
      >
        <template v-if="batchOpen">
          <p>逐项核对目标款号和用途。正面、背面和同一款色图替换原图，技术附件追加到该款，每款最多 20 个。</p>
          <a-alert v-if="picturesLocked" type="warning" message="目标款号已允许下单，请先取消下单或更换目标款号。" show-icon />
          <FileUpload
            multiple
            :accept="canAttachments ? '' : '.jpg,.jpeg,.png,.webp'"
            :disabled="busy"
            :max-upload-size="100"
            list-type="text"
            button-text="选择文件"
            @pending="pictureEvents.pending"
            @change="pictureEvents.change"
          />
          <div v-for="r in files" :key="r.fileId" class="picture-target">
            <span>{{ r.name }}</span>
            <a-select
              v-model:value="r.id"
              placeholder="选择款号"
              :options="targets.map((t) => ({ value: t.id, label: [t.code, t.name].filter(Boolean).join(' · ') }))"
            />
            <a-select v-model:value="r.type" :options="imageOptions" />
            <a-input v-if="r.type === 4" placeholder="输入款色编码" v-model:value.trim="r.color" />
          </div>
        </template>
        <template #footer
          ><div style="text-align: left">
            <a-space
              ><a-button :disabled="busy || !!pending" @click="batchOpen = false">取消</a-button>
              <a-button type="primary" :loading="busy" :disabled="!!pending || picturesLocked || !files.length" @click="importPictures">确认导入</a-button></a-space
            >
          </div></template
        >
      </a-modal>
      <ItemForm ref="form" :navigation="list.navigation" :initial-design-flag="initialDesignFlag" @reload-list="reloadItem" />
    </a-card>
  </div>
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import DispatchPreview from '/@/components/business/product/dispatch-preview.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  async function openFromButton(){
    const row=list.single;
    const revision = scopeRevision.value;
    if (!row || locked.value || failed.value || !can('query') || !(await leave())) return;
    if (revision !== scopeRevision.value || locked.value || row !== list.single) return;
    await openExisting(row, true);
  }
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { UpOutlined, DownOutlined } from '@ant-design/icons-vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { useArchiveTable } from '/@/components/business/basic/archive-reference';
  import { canReference } from '/@/components/business/partner/reference';
  import ArchiveImport from '/@/components/business/product/archive-import.vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import '/@/components/business/product/catalog.less';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { PlusOutlined, SearchOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { canCreateItem, canEditItemStage, canReadItem, identity, itemStageAccess, itemStageOptions, stageLabel, type Item, type ItemQuery, type ItemStage } from '/@/api/business/product/item/item-model';
  import { useCategorySidebar } from '/@/components/business/product/category-tree-select/sidebar';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure, type SessionSnapshot } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import ItemForm from './form.vue';
  import ItemFlow from '/@/views/business/product/item/components/item-flow.vue';
  import ItemStateFlow from '/@/views/business/product/item/components/item-state-flow.vue';
  import type { Requirement } from './components/formalization';
  import QuoteBatch from '/@/components/business/sample/quote-batch.vue';

  import { message } from 'ant-design-vue';
  import { useRouter } from 'vue-router';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import type { Id } from '/@/types/id';
  const wide = useCategorySidebar();
  const user = useUserStore();
  const extraOpen = ref(false);
  const design = provideDesign('productItem');
  const router = useRouter();
  const applied = ref<ItemQuery>();
  const scopeRevision = ref(0);
  const batchOpen = ref(false),
    pending = ref(0),
    targets = ref<Item[]>([]);
  const files = ref<{ fileId: Id; id?: Id; type: number; color?: string; name: string }[]>([]);
  const canImages = computed(() => user.hasPermission('product:item:pictures') && user.canViewField('productItem', 'images') && user.canEditField('productItem', 'images'));
  const canColors = computed(() => user.hasPermission('product:item:pictures') && user.canViewField('productItem', 'colors') && user.canEditField('productItem', 'colors'));
  const canAttachments = computed(() => user.hasPermission('product:item:importAttachments') && user.canViewField('productItem', 'attachments') && user.canEditField('productItem', 'attachments'));
  const imageOptions = computed(() =>
    ['正面', '背面', '其他', '款色图', '技术附件'].map((label, i) => ({ label, value: i + 1 }))
      .filter((v) => v.value === 5 ? canAttachments.value : v.value === 4 ? canColors.value : canImages.value)
  );
  const canImportPictures = computed(() => user.permissionsReady && can('query') && can('update') &&
    user.hasPermission('support:file:upload') && !!imageOptions.value.length);
  const pictureEvents = computed(() => {
    const batch = targets.value;
    const active = () => batchOpen.value && batch === targets.value && canImportPictures.value;
    return {
      pending: (start: boolean) => { if (active()) pending.value = Math.max(0, pending.value + (start ? 1 : -1)); },
      change: (next: UploadPreviewFile[]) => { if (active()) pictureList(next); },
    };
  });
  function clearPictures() {
    batchOpen.value = false;
    targets.value = [];
    files.value = [];
    pending.value = 0;
  }
  function pictureList(rows: UploadPreviewFile[]) {
    files.value = rows.flatMap((file) => {
      if (!file.id) return [];
      const previous = files.value.find((r) => r.fileId === file.id);
      if (previous) return [previous];
      const name = file.fileName || file.name || file.id;
      const target = targets.value.length === 1 ? targets.value[0] : targets.value.find((t) => t.code === name.replace(/\.[^.]+$/, ''));
      const image = /\.(jpe?g|png|webp)$/i.test(name);
      return [{ fileId: file.id, id: target?.id, name, type: canAttachments.value && (!image || (!canColors.value && !canImages.value)) ? 5 : canImages.value ? 3 : 4 }];
    });
  }
  async function copy() {
    const row = list.single;
    const revision = scopeRevision.value;
    if (!row || locked.value || failed.value || !canReadItem(user, row) || !can('add') || !(await leave())) return;
    if (revision !== scopeRevision.value || locked.value || row !== list.single || !canReadItem(user, row) || !can('add')) return;
    await form.value?.showModal(row, true);
  }
  function logs() {
    if (list.single) void router.push({ path: '/support/data-change-log/list', query: { businessType: '101', targetDataId: list.single.id } });
  }
  async function download() {
    if (!can('query') || !user.permissionsReady || !user.hasPermission('product:item:export') ||
        !applied.value || locked.value || failed.value || applied.value.designFlag !== designFilter.value ||
        (applied.value.barcode && !barcodeVisible.value) || hasHiddenFlowFilter(applied.value)) return;
    const revision = scopeRevision.value;
    busy.value = true;
    try {
      await itemApi.exportExcel(applied.value);
    } catch (e) {
      if (revision === scopeRevision.value && !isStaleSessionError(e)) errorReporter.captureError(e);
    } finally {
      if (revision === scopeRevision.value) busy.value = false;
    }
  }
  async function openPictures() {
    const revision = scopeRevision.value;
    const batch = [...list.targets];
    if (stageLocked.value || !canImportPictures.value || failed.value || locked.value || !batch.length || !(await leave())) return;
    if (revision !== scopeRevision.value || stageLocked.value || !canImportPictures.value || locked.value ||
      batch.length !== list.targets.length || batch.some((row, index) => row !== list.targets[index])) return;
    if (batch.length > 500) return message.warning('一次最多选择 500 个款号');
    targets.value = batch;
    files.value = [];
    batchOpen.value = true;
  }
  const picturesLocked = computed(() => view('orderAllowedFlag') &&
    files.value.some((file) => targets.value.some((row) => row.id === file.id && row.orderAllowedFlag)));
  async function importPictures() {
    if (!canImportPictures.value || busy.value || pending.value || !batchOpen.value || picturesLocked.value || !files.value.length) return;
    const revision = scopeRevision.value;
    const batch = targets.value;
    if (batch.some(row => !canEditItemStage(user, row)) || files.value.some(file => !imageOptions.value.some(option => option.value === file.type))) return;
    busy.value = true;
    try {
      if (files.value.some((f) => !f.id || (f.type === 4 && !f.color))) return message.warning('请选择目标款号，款色图须填写款色编码');
      await itemApi.pictures(
        files.value.map((f) => ({
          ...identity(targets.value.find((t) => t.id === f.id)!),
          fileId: f.fileId,
          imageType: f.type === 4 ? 3 : f.type,
          colorCode: f.type === 4 ? f.color : undefined,
        }))
      );
      if (revision !== scopeRevision.value || !canImportPictures.value || batch !== targets.value) return;
      clearPictures();
      message.success('图档已导入');
      await load();
    } catch (e) {
      if (revision === scopeRevision.value && !isStaleSessionError(e)) errorReporter.captureError(e);
    } finally {
      if (revision === scopeRevision.value) busy.value = false;
    }
  }
  const can = (key: 'query' | 'add' | 'update' | 'delete' | 'status') =>
    key === 'add' ? canCreateItem(user) : canReadItem(user) && (key === 'query' || user.hasPermission('product:item:' + key));
  const view = (key: string) => user.canViewField('productItem', key);
  watch([canImportPictures, () => imageOptions.value.map(option => option.value).join(','), () => view('code'), () => view('name')],
    clearPictures, { flush: 'sync' });
  const formalTimeVisible = computed(() => view('designFlag') && view('formalTime'));
  const orderTimeVisible = computed(() => view('orderAllowedFlag') && view('orderAllowedTime'));
  const canMove = computed(() => user.permissionsReady && can('query') && can('update') && user.hasPermission('product:item:move') &&
    user.hasPermission('product:category:query') && view('categoryId') && user.canEditField('productItem', 'categoryId'));
  type MoveRow = Pick<Item, 'id' | 'version' | 'categoryId'> & { orderAllowedFlag?: boolean };
  const movePanel = ref<InstanceType<typeof RecordPanel>>();
  const moveRows = ref<MoveRow[]>([]);
  const destination = ref<Id>();
  const moving = ref(false);
  const moveWarning = ref('');
  const moveChanges = computed(() => destination.value ? moveRows.value.filter((row) => row.categoryId !== destination.value) : []);
  const moveLocked = computed(() => view('orderAllowedFlag') && moveChanges.value.some((row) => row.orderAllowedFlag));
  let moveSession: SessionSnapshot | undefined;
  function clearMove() {
    if (!moveSession) return;
    moveSession = undefined;
    moveRows.value = [];
    destination.value = undefined;
    moving.value = false;
    moveWarning.value = '';
    checkingBatch.value = 0;
  }
  watch([canMove, () => user.permissionVersion, () => user.sessionGeneration], clearMove, { flush: 'sync' });
  onBeforeUnmount(clearMove);
  async function openMove() {
    if (locked.value || failed.value || stageLocked.value || !canMove.value || !list.targets.length) return;
    const selected = [...list.targets];
    if (selected.length > 500) return message.warning('一次最多选择 500 个款号');
    const session = captureSession();
    if (!(await leave()) || locked.value || failed.value || stageLocked.value || !canMove.value || !isCurrentSession(session)) return;
    if (list.targets.length !== selected.length || selected.some((row, index) => list.targets[index] !== row)) return;
    moveSession = session;
    moveRows.value = selected.map(({ id, version, categoryId, orderAllowedFlag }) => ({ id, version, categoryId, orderAllowedFlag }));
  }
  async function moveItems() {
    const session = moveSession;
    const batch = moveRows.value;
    const category = destination.value;
    const current = () => moveRows.value === batch && !!session && isCurrentSession(session) && canMove.value;
    if (!current() || moving.value || busy.value || moveWarning.value || moveLocked.value || !category || !moveChanges.value.length) return false;
    const changes = moveChanges.value.map(identity);
    const restore = movePanel.value?.captureScroll?.();
    moving.value = true;
    let saved = false;
    try {
      await itemApi.move(category, changes);
      if (!current()) return false;
      saved = true;
      const result = await readBatch(batch, current);
      if (!current()) return false;
      // 服务端按整批事务处理，任何一行无法核对时都不得用旧版本再次移动整个批次。
      if (!result || batch.some((row) => {
        const item = result.latest.get(row.id);
        return !item || !canEditItemStage(user, item) || item.categoryId !== category || !Number.isSafeInteger(item.version) || item.version < row.version ||
          (row.categoryId !== category && item.version === row.version);
      })) {
        moveWarning.value = '分类已保存，未能核对全部款号的最新分类和版本。请关闭后重新查询，勿重复提交。';
        return false;
      }
      for (const row of batch) {
        const latest = result.latest.get(row.id)!;
        row.version = latest.version;
        row.categoryId = latest.categoryId;
        row.orderAllowedFlag = latest.orderAllowedFlag;
      }
      await nextTick();
      if (!current()) return false;
      movePanel.value?.resetChanges();
      await restore?.();
      if (!current()) return false;
      message.success('已移动 ' + changes.length + ' 个款号');
      return true;
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      const { code } = readSaveFailure(error);
      if (saved) moveWarning.value = '分类已保存，回读异常。请关闭后重新查询，勿重复提交。';
      else if (code === 30005) {
        destination.value = undefined;
        moveWarning.value = '操作权限已变化，请关闭后重新查询。';
      } else if (!code || code === 30038 || code === 30004) {
        moveWarning.value = (code ? '款号资料已变化' : '保存结果未知') + '，请关闭后重新查询，勿重复提交。';
      }
      errorReporter.captureError(error);
      return false;
    } finally {
      if (moveRows.value === batch) {
        if (!current()) clearMove();
        else moving.value = false;
      }
    }
  }
  const canWriteVolume = computed(() => user.permissionsReady && can('query') && can('update') && view('volume') &&
    (view('code') || view('name')) && user.canEditField('productItem', 'volume'));
  type VolumeRow = { id: Id; version: number; label: string; old: string; value: string; issue?: string; unavailable?: boolean };
  const volumePanel = ref<InstanceType<typeof RecordPanel>>();
  const volumeRows = ref<VolumeRow[]>([]);
  const savingVolumes = ref(false);
  const checkingBatch = ref(0);
  const volumeWarning = ref('');
  let volumeSession: SessionSnapshot | undefined;
  const validVolume = (value: string) => /^\d{1,14}(?:\.\d{1,4})?$/.test(value);
  const volumeChanges = computed(() => volumeRows.value.filter((row) =>
    !row.issue && row.value && (!validVolume(row.value) || compareNumber(row.value, row.old) !== 0)
  ));
  function volumeOf(row: Item): VolumeRow {
    const value = row.volume == null ? '' : displayDecimal(row.volume);
    const label = [view('code') && row.code, view('name') && row.name].filter(Boolean).join(' · ');
    const issue = view('quoteSubmittedFlag') && row.quoteSubmittedFlag ? '报价送审中，请先撤回送审'
      : view('orderAllowedFlag') && row.orderAllowedFlag ? '款号已允许下单，请先取消下单'
      : view('approvedFlag') && row.approvedFlag ? '款号已审核，批量修改前请先撤审' : undefined;
    return { id: row.id, version: row.version, label, value, old: value, issue };
  }
  function clearVolumes() {
    volumeRows.value = [];
    volumeSession = undefined;
    volumeWarning.value = '';
    savingVolumes.value = false;
    if (!moving.value) checkingBatch.value = 0;
  }
  function closeVolumes() {
    if (savingVolumes.value) return;
    clearVolumes();
  }
  watch([canWriteVolume, () => view('code'), () => view('name'), () => user.permissionVersion, () => user.sessionGeneration], clearVolumes, { flush: 'sync' });
  onBeforeUnmount(clearVolumes);
  watch(() => view('volume'), (visible) => {
    if (visible) return;
    delete query.value.hasVolume;
    if (applied.value?.hasVolume != null) search();
  });
  async function openVolumes() {
    if (locked.value || failed.value || stageLocked.value || !canWriteVolume.value || !list.targets.length) return;
    const selected = [...list.targets];
    if (selected.length > 500) return message.warning('一次最多选择 500 个款号');
    const session = captureSession();
    if (!(await leave()) || locked.value || failed.value || stageLocked.value || !canWriteVolume.value || !isCurrentSession(session)) return;
    if (list.targets.length !== selected.length || selected.some((row, index) => list.targets[index] !== row)) return;
    volumeSession = session;
    volumeRows.value = selected.map(volumeOf);
  }

  // 批量接口不返回新版本。先复用刷新后的列表，仅对因筛选、排序或翻页离开当前页的款号限流补读。
  async function readBatch(batch: { id: Id; unavailable?: boolean }[], current: () => boolean, source = applied.value ?? query.value) {
    const page = await list.refreshAfterSave(async (): Promise<Item[] | false> => (await loadPage(source)) ?? false);
    if (!current() || !page) return;
    const latest = new Map(page.map((item) => [item.id, item]));
    const missing = batch.filter((row) => !row.unavailable && !latest.has(row.id));
    const denied = new Set<Id>();
    checkingBatch.value = missing.length;
    async function readNext() {
      while (current() && missing.length) {
        const row = missing.pop()!;
        try {
          const { data } = await itemApi.detail(row.id);
          if (current() && data?.id === row.id && canReadItem(user, data)) latest.set(row.id, data);
        } catch (error) {
          if (!current() || isStaleSessionError(error)) return;
          if (readSaveFailure(error).code === 30005) denied.add(row.id);
          errorReporter.captureError(error);
        } finally {
          if (current()) checkingBatch.value--;
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(missing.length, 3) }, readNext));
    if (current()) return { latest, denied };
  }
  async function readVolumes(batch: VolumeRow[], changed: Set<Id>, current: () => boolean) {
    const result = await readBatch(batch, current);
    if (!current()) return false;
    if (!result) {
      volumeWarning.value = '体积已保存，未能读取最新版本。请关闭后重新查询，勿重复提交。';
      return false;
    }
    let unavailable = 0;
    for (const row of batch) {
      if (row.unavailable) continue;
      const latest = result.latest.get(row.id);
      const item = latest && canEditItemStage(user, latest) && volumeOf(latest);
      if (!item || !Number.isInteger(item.version) || item.version < row.version ||
          (changed.has(row.id) && (item.version === row.version || !item.value))) {
        unavailable++;
        const issue = result.denied.has(row.id) ? '已无查看权限' : '未能核对最新版本，请重新查询';
        Object.assign(row, { label: '', value: '', old: '', issue, unavailable: true });
      } else {
        Object.assign(row, item);
      }
    }
    if (unavailable) message.warning('体积已保存，' + unavailable + ' 行无法回读，已锁定这些行');
    return !unavailable;
  }
  async function refreshFlow(batch: Item[], current: () => boolean, nextDesignFlag?: boolean) {
    if (!current()) return;
    return (await readBatch(batch, current, afterChange(nextDesignFlag)))?.latest;
  }
  async function saveVolumes() {
    const session = volumeSession;
    const batch = volumeRows.value;
    const current = () => volumeRows.value === batch && !!session && isCurrentSession(session) && canWriteVolume.value;
    if (!current() || savingVolumes.value || busy.value || volumeWarning.value || !volumeChanges.value.length) return false;
    if (volumeChanges.value.some((row) => !validVolume(row.value))) return message.warning('请输入非负体积，最多 14 位整数和 4 位小数');
    const changes = volumeChanges.value.map(({ id, version, value }) => ({ id, version, volume: value }));
    const restore = volumePanel.value?.captureScroll?.();
    savingVolumes.value = true;
    let saved = false;
    try {
      await itemApi.volumes(changes);
      if (!current()) return false;
      saved = true;
      const complete = await readVolumes(batch, new Set(changes.map((row) => row.id)), current);
      if (!current() || volumeWarning.value) return false;
      await nextTick();
      if (!current()) return false;
      volumePanel.value?.resetChanges();
      await restore?.();
      if (!current() || !complete) return false;
      message.success('款号体积已保存');
      return true;
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      const { code } = readSaveFailure(error);
      if (saved) {
        volumeWarning.value = '体积已保存，回读异常。请关闭后重新查询，勿重复提交。';
      } else if (code === 30005) {
        volumeWarning.value = '操作权限已变更，请关闭后重新查询。';
        for (const row of batch) Object.assign(row, { label: '', old: '', value: '' });
      } else if (!code || code === 30038 || code === 30004) {
        volumeWarning.value = (code ? '款号资料已变化' : '保存结果未知') + '，请关闭后重新查询，勿重复提交。';
      }
      errorReporter.captureError(error);
      return false;
    } finally {
      if (volumeRows.value === batch) {
        if (!current()) clearVolumes();
        else savingVolumes.value = false;
      }
    }
  }
  const canStatus = () => can('status') && user.canEditField('productItem', 'disabledFlag');
  const form = ref<InstanceType<typeof ItemForm>>();
  const query = ref<ItemQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const stages = computed(() => itemStageOptions(user));
  const stageKey = () => 'di-plus:item-stage:' + import.meta.env.MODE + ':' + user.id;
  function preferredStage() {
    const options = stages.value;
    if (user.id && options.length) {
      try {
        const saved = localStorage.getItem(stageKey());
        return options.find((key) => key === saved) ?? options[0];
      } catch { /* 浏览器禁用本地存储时按授权范围打开 */ }
    }
    return options[0];
  }
  const stage = ref<ItemStage | undefined>(preferredStage());
  const designFilter = computed(() => stage.value && stages.value.includes(stage.value) && stage.value !== 'all'
    ? stage.value === 'design' : undefined);
  const initialDesignFlag = computed(() => stages.value.length ? designFilter.value ?? false : undefined);
  const newStageLabel = computed(() => initialDesignFlag.value === undefined ? '' : initialDesignFlag.value ? '设计款' : '正式款');
  function setStage(value: ItemStage) {
    if (!stages.value.includes(value)) return;
    stage.value = value;
    query.value.pageNum = 1;
    if (!user.id) return;
    try { localStorage.setItem(stageKey(), value); } catch { /* 本次切换仍然有效 */ }
  }
  async function selectStage(value: ItemStage) {
    if (value === stage.value || !stages.value.includes(value) || locked.value) return;
    const session = captureSession();
    const revision = scopeRevision.value;
    if (form.value?.open && !(await leave())) return;
    if (!isCurrentSession(session) || revision !== scopeRevision.value || locked.value || !stages.value.includes(value)) return;
    if (form.value?.open) form.value.close();
    setStage(value);
    clearScope();
    await load();
  }
  // 转款成功后沿用上次已执行的筛选，普通审核和保存留在原阶段、原页。
  function afterChange(nextDesignFlag?: boolean) {
    const source = applied.value ?? query.value;
    if (typeof nextDesignFlag !== 'boolean' || !stages.value.length) return source;
    const next = nextDesignFlag ? 'design' : 'formal';
    if (stage.value === next || !stages.value.includes(next)) return source;
    setStage(next);
    return { ...source, pageNum: 1 };
  }
  function hiddenFlowField(field: string) {
    return (field === 'formalTime' && !formalTimeVisible.value) || (field === 'orderAllowedFlag' && !view('orderAllowedFlag')) ||
      (field === 'orderAllowedTime' && !orderTimeVisible.value);
  }
  function hasHiddenFlowFilter(source: ItemQuery) {
    return (source.orderAllowedFlag != null && !view('orderAllowedFlag')) ||
      source.headerFilters?.some(({ field }) => hiddenFlowField(field)) ||
      (source.headerSort && hiddenFlowField(source.headerSort.field));
  }
  function removeHiddenFlowFilters(source: ItemQuery) {
    if (!view('orderAllowedFlag')) delete source.orderAllowedFlag;
    if (source.headerFilters) source.headerFilters = source.headerFilters.filter(({ field }) => !hiddenFlowField(field));
    if (source.headerSort && hiddenFlowField(source.headerSort.field)) delete source.headerSort;
  }
  watch([() => view('orderAllowedFlag'), orderTimeVisible, formalTimeVisible], () => {
    removeHiddenFlowFilters(query.value);
    if (applied.value && hasHiddenFlowFilter(applied.value)) search();
  });
  const barcodeVisible = computed(() => view('skus') && user.hasPermission('product:barcode:query') && user.canViewField('productBarcode', 'barcode'));
  watch(barcodeVisible, (visible) => {
    if (visible) return;
    query.value.barcode = undefined;
    if (applied.value?.barcode) search();
  });
  const rows = ref<Item[]>([]);
  const expanded = ref(false);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const loadError = ref('');
  const busy = ref(false);
  const filters = [
    { field: 'styleId', viewField: 'styleId', name: '款式风格', type: 'productStyle', permission: 'product:style:query' },
    { field: 'brandId', viewField: 'brands', name: '品牌', type: 'productBrand', permission: 'product:brand:query' },
    {
      field: 'customerId',
      viewField: 'customers',
      name: '客户',
      type: 'customer',
      permission: 'customer:archive:query',
      params: { includeDisabled: true },
    },
    { field: 'sizeGroupId', viewField: 'sizeGroupId', name: '尺码组', type: 'productSizeGroup', permission: 'product:sizeGroup:query' },
  ] as const;
  const visible = computed(() =>
    [
      { title: '款图', dataIndex: 'images', width: 86 },
      { title: '款号', dataIndex: 'code', width: 130 },
      ...(stages.value.length ? [{ title: '款号阶段', dataIndex: 'designFlag', width: 105, headerQuery: false }] : []),
      { title: '款名', dataIndex: 'name', width: 240 },
      ...design.columns.value,
      { title: '类型', dataIndex: 'setFlag', width: 82 },
      { title: '规格规则', dataIndex: 'splitBrandFlag', width: 92 },
      ...(canReference('factory') ? [{ title: '指定加工厂 / 工厂款号', dataIndex: 'factories', width: 230, headerQuery: false }] : []),
      { title: '款号审核', dataIndex: 'approvedFlag', width: 105, headerQuery: false },
      { title: '允许下单', dataIndex: 'orderAllowedFlag', width: 122 },
      ...(orderTimeVisible.value ? [{ title: '允许下单时间', dataIndex: 'orderAllowedTime', width: 176 }] : []),
      { title: '报价送审', dataIndex: 'quoteSubmittedFlag', width: 105, headerQuery: false },
      { title: '设计款号', dataIndex: 'designNo', width: 108 },
      ...(formalTimeVisible.value ? [{ title: '转正式款时间', dataIndex: 'formalTime', width: 176 }] : []),
      { title: '年份', dataIndex: 'productYear', width: 64 },
      { title: '吊牌价（元）', dataIndex: 'tagPrice', width: 112 },
      { title: '出货价（元）', dataIndex: 'outPrice', width: 112 },
      { title: '款号体积', dataIndex: 'volume', width: 112 },
      { title: '状态', dataIndex: 'disabledFlag', width: 84 },
      { title: '创建人', dataIndex: 'createByName', width: 128 },
      { title: '更新人', dataIndex: 'updateByName', width: 128 },
      { title: '创建时间', dataIndex: 'createTime', width: 159 },
    ].filter((col) => col.dataIndex.startsWith('ext_') || view(col.dataIndex === 'createByName' ? 'createBy' : col.dataIndex === 'updateByName' ? 'updateBy' : col.dataIndex))
  );
  const columnKey = computed(() => JSON.stringify(visible.value.map((c) => [c.dataIndex,c.title])));
  const saved = ref(visible.value);
  const columns = computed({
    get: () => permittedColumns(saved.value, (col) => visible.value.some((c) => c.dataIndex === col.dataIndex)),
    set: (value) => {
      saved.value = value;
    },
  });
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => archiveColumns.value,
  );
  const archiveColumns = useArchiveTable<Item>(
    () => companyTools.value?.arranged ?? columns.value,
    () => rows.value,
    [{
      source: 'partnerFactory', label: '指定加工厂', slot: 'factories',
      ids: row => row.factories?.map(factory => factory.factoryId),
      enabled: () => can('query') && !loading.value && !failed.value && view('factories') &&
        canReference('factory') && referenceVisible('factories'),
    }]
  );
  let seq = 0;
  watch(columnKey, () => {
    saved.value = visible.value;
    if (!design.schema.value) rows.value = [];
  });
  const locked = computed(() => !!volumeRows.value.length || !!moveRows.value.length || batchOpen.value || loading.value || busy.value || !!form.value?.locked);
  const flowBlocked = computed(() => failed.value ? '列表加载失败，请重新查询' : form.value?.open
    ? '请在款号详情中操作，或关闭详情后再批量操作' : locked.value ? '请等待当前操作完成' : '');
  const leave = () => form.value?.beforeLeave() ?? true;
  async function openExisting(row: Pick<Item, 'id' | 'ownerSetId'>, notify = false) {
    const revision = scopeRevision.value;
    if (!can('query') || !user.permissionsReady || !form.value) return;
    const flag = await form.value.showModal(row, false, notify);
    if (revision !== scopeRevision.value || !can('query') || !form.value?.open ||
      typeof flag !== 'boolean' || designFilter.value === undefined || designFilter.value === flag) return;
    await reloadItem(row.id, flag);
  }
  async function resolveRequirement(issue: Requirement) {
    if (flowBlocked.value || !can('query') || !view(issue.field) || !canReadItem(user, issue.row) ||
        !list.targets.some(row => row.id === issue.row.id && row.version === issue.row.version)) return;
    await openExisting(issue.row);
    await form.value?.resolveRequirement(issue);
  }
  import { useUsageLink } from '/@/components/business/product/usage-link';
  useUsageLink('productItem', () => loading.value, async (id) => {
    if (locked.value || form.value?.open || !form.value || !can('query')) return false;
    list.clear();
    list.locate(id);
    await openExisting({ id });
  });
  const list = useRecordList(() => rows.value, {
    disabled: () => locked.value,
    beforeLeave: leave,
    isOpen: () => !!form.value?.open,
    open(row) {
      if (can('query')) return openExisting(row);
    },
  });
  const stageLocked = computed(() => list.targets.some(row => !canEditItemStage(user, row)));
  function clearScope() {
    ++seq;
    loading.value = false;
    list.clear();
    list.locate(undefined);
    rows.value = [];
    total.value = 0;
    applied.value = undefined;
  }
  // 角色可能只改变可查资料范围，查询动作和阶段列仍相同。先同步撤掉旧资料，再按新身份重读。
  watch([() => user.id, () => user.sessionGeneration, () => user.permissionVersion, () => user.permissionsReady,
    () => can('query'), () => JSON.stringify(itemStageAccess(user)), () => stages.value.join(',')], () => {
    const revision = ++scopeRevision.value;
    clearScope();
    clearPictures();
    clearMove();
    clearVolumes();
    busy.value = false;
    failed.value = false;
    checkingBatch.value = 0;
    query.value = { pageNum: 1, pageSize: query.value.pageSize };
    design.filters.value = {};
    referenceSettingsChanged(undefined);
    stage.value = preferredStage();
    void nextTick(() => {
      if (revision === scopeRevision.value && can('query') && user.permissionsReady) void load();
    });
  }, { flush: 'sync' });
  // 列和权限的计算属性相互依赖。等本轮授权更新完成后再初始化列，避免递归读取正在失效的列。
  watch(scopeRevision, () => { saved.value = visible.value; });
  onBeforeUnmount(() => { ++seq; ++scopeRevision.value; });
  async function edit() {
    const revision = scopeRevision.value;
    if (!can('add') || locked.value || !(await leave())) return;
    if (revision !== scopeRevision.value || locked.value || !can('add')) return;
    list.locate(undefined);
    await form.value?.showModal();
  }
  function search() {
    query.value.pageNum = 1;
    void load();
  }
  function reset() {
    design.filters.value = {};
    query.value = { pageNum: 1, pageSize: query.value.pageSize };
    void load();
  }
  function load() {
    return loadPage(query.value);
  }
  function reloadItem(id?: Id, nextDesignFlag?: boolean) {
    const source = afterChange(nextDesignFlag);
    if (!id) return loadPage(source);
    const permission = user.permissionVersion;
    return list.refreshAfterSave(async () => {
      const page = await loadPage(source);
      return !!page && user.permissionVersion === permission;
    }, id);
  }
  async function loadPage(source: ItemQuery): Promise<Item[] | undefined> {
    if (!can('query') || !user.permissionsReady) return;
    const current = ++seq;
    const session = captureSession();
    const permissionVersion = user.permissionVersion;
    const active = () => current === seq && isCurrentSession(session) && permissionVersion === user.permissionVersion &&
      user.permissionsReady && can('query');
    loading.value = true;
    failed.value = false;
    // refreshAfterSave 已记住操作前的勾选。只恢复新入口实际返回的主键。
    if (applied.value && applied.value.designFlag !== designFilter.value) {
      rows.value = [];
      total.value = 0;
      applied.value = undefined;
    }
    try {
      const request: ItemQuery = JSON.parse(JSON.stringify(source));
      if (designFilter.value === undefined) delete request.designFlag;
      else request.designFlag = designFilter.value;
      // 历史列偏好只负责显示。阶段始终由入口决定，不叠加旧表头的筛排条件。
      if (request.headerFilters) request.headerFilters = request.headerFilters.filter(({ field }) => field !== 'designFlag');
      if (request.headerSort?.field === 'designFlag') delete request.headerSort;
      removeHiddenFlowFilters(request);
      if (!barcodeVisible.value) delete request.barcode;
      if (!view('volume')) delete request.hasVolume;
      const { data } = await itemApi.page(request);
      if (!active()) return;
      if (data.list.some(row => !canReadItem(user, row) || (request.designFlag !== undefined &&
        typeof row.designFlag === 'boolean' && row.designFlag !== request.designFlag))) {
        clearScope();
        failed.value = true;
        loadError.value = '返回资料与当前款号阶段不符，请重新查询';
        return;
      }
      applied.value = request;
      rows.value = data.list;
      total.value = data.total;
      if (!rows.value.length && query.value.pageNum > 1 && data.total <= (query.value.pageNum - 1) * query.value.pageSize) {
        query.value.pageNum = Math.max(1, Math.ceil(data.total / query.value.pageSize));
        return loadPage({ ...request, pageNum: query.value.pageNum });
      }
      return data.list;
    } catch (e) {
      if (active() && !isStaleSessionError(e)) {
        clearScope();
        failed.value = true;
        loadError.value = '款号加载失败，请重新查询';
        errorReporter.captureError(e);
      }
    } finally {
      if (current === seq) loading.value = false;
    }
  }
  function canChange(off: boolean) {
    return !locked.value && canStatus() && list.targets.some((row) => row.disabledFlag === !off);
  }
  async function change(action: 'delete' | boolean) {
    if (locked.value || !(await leave()) || locked.value) return;
    const targets = list.targets.filter((row) => action === 'delete' || row.disabledFlag === !action);
    await runRecordBatch({
      action: action === 'delete' ? '删除' : action ? '停用' : '启用',
      rows: targets,
      busy,
      label: (row) => row.code || row.name || row.id,
      async execute(row) {
        if (!canReadItem(user, row) || !rows.value.includes(row)) throw new Error('记录已变化');
        if (action === 'delete' && can('delete')) await itemApi.remove(identity(row));
        else if (action !== 'delete' && canStatus() && row.disabledFlag === !action) await itemApi.status(identity(row), action);
        else throw new Error('操作权限已变化');
      },
      refresh() {
        form.value?.close();
        return load();
      },
    });
  }
  onMounted(load);
</script>
<style scoped>
  .item-stage {
    color: var(--di-danger, #d32029);
    font-weight: 700;
    white-space: nowrap;
  }
  .item-stage-switch :deep(.ant-radio-group) {
    display: inline-flex;
    white-space: nowrap;
  }
  @media (max-width: 1024px) {
    .item-stage-switch :deep(.ant-radio-button-wrapper) { padding-inline: 10px; }
  }
  @media (max-width: 420px) {
    .item-stage-switch :deep(.ant-form-item-label) { display: none; }
    .item-stage-switch :deep(.ant-radio-button-wrapper) { padding-inline: 7px; }
  }
</style>
