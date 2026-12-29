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
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" @click="edit()" :disabled="locked"><PlusOutlined />新建</a-button>
          <a-button v-if="can('add')" :disabled="locked || !list.single" @click="copy">复制新增</a-button>
          <ItemFlow :targets="list.targets" :disabled="locked || failed" @changed="load" />
          <QuoteBatch v-if="user.hasPermission('sample:quote:batchCreate')" :targets="list.targets" :disabled="locked" />
          <a-button
            v-if="
              can('update') &&
              user.hasPermission('product:item:move') &&
              user.hasPermission('product:category:query') &&
              user.canEditField('productItem', 'categoryId')
            "
            :disabled="locked || !list.targets.length"
            @click="batch(false)"
            >批量移动分类</a-button
          >
          <a-button
            v-if="
              can('update') && user.hasPermission('support:file:upload') && imageOptions.length
            "
            :disabled="locked || !list.targets.length"
            @click="batch(true)"
            >批量导入图档</a-button
          >
          <a-button v-if="canWriteVolume" :disabled="locked || !list.targets.length" @click="openVolumes">批量填写体积</a-button>
          <a-button v-if="user.hasPermission('product:item:export')" :disabled="locked || failed" @click="download">导出</a-button>
          <a-button v-if="user.hasPermission('support:dataChangeLog:query')" :disabled="locked || !list.single" @click="logs">变更记录</a-button>
          <ArchiveImport v-if="user.hasPermission('product:item:import')" target="productItem" :disabled="locked" @success="load" />
          <a-button v-if="can('query')" :disabled="locked || !list.single" @click="openFromButton">详情</a-button>
          <template v-if="canStatus() && view('disabledFlag')">
            <a-button :disabled="!canChange(false)" @click="change(false)">启用</a-button>
            <a-button :disabled="!canChange(true)" @click="change(true)">停用</a-button>
          </template>
          <a-button v-if="can('delete')" danger :disabled="locked || !list.targets.length" @click="change('delete')">删除</a-button>

          <DispatchPreview action="itemSend" resource="productItem" :record="list.single" :disabled="locked || failed" />
          <CompanyTools :targets="list.targets" @changed="load" ref="companyTools" module="productItem" :columns="columns" :rows="rows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="can('query') && user.permissionsReady"
            :key="columnKey"
            v-model="columns"
            :refresh="load"
            :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_ITEM"
          />
        </div>
      </div>
      <a-alert v-if="!can('query')" type="info" message="没有款号查询权限" show-icon />
      <a-alert v-else-if="failed" type="error" message="款号加载失败，请重新查询" show-icon />
      <template v-else>
        <RecordTable
          :query="query"
          @query-change="search"
          :columns="companyTools?.arranged ?? columns"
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
            <template v-else-if="column.dataIndex === 'designFlag'">{{ text ? '设计款' : '正式款' }}</template>
            <template v-else-if="column.dataIndex === 'approvedFlag'">{{ text ? '已审核' : '未审核' }}</template>
            <template v-else-if="column.dataIndex === 'quoteSubmittedFlag'">{{ text ? '已送审' : '未送审' }}</template>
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
      <a-modal v-if="canWriteVolume" :open="!!volumeRows.length" title="批量填写款号体积" ok-text="保存变更"
        :mask-closable="false" :confirm-loading="busy" :ok-button-props="{ disabled: !volumeChanges.length }"
        @cancel="closeVolumes" @ok="saveVolumes">
        <p>最多四位小数，零表示已填写。只保存有变化的值，留空不修改。</p>
        <a-form layout="vertical" style="max-height: 54vh; overflow-y: auto">
          <a-form-item v-for="row in volumeRows" :key="row.id" :label="row.label">
            <a-input v-model:value.trim="row.value" inputmode="decimal" :maxlength="19" :disabled="busy" allow-clear
              :status="row.value && !validVolume(row.value) ? 'error' : undefined" placeholder="请输入非负体积" />
          </a-form-item>
        </a-form>
      </a-modal>
      <a-modal
        v-model:open="batchOpen"
        :title="pictures ? '批量导入款式图、款色图和技术附件' : '批量移动分类'"
        :width="pictures ? 780 : 500"
        :mask-closable="false"
        :closable="!busy && !pending"
        :keyboard="!busy && !pending"
        destroy-on-close
      >
        <template v-if="pictures">
          <p>逐项核对目标款号和用途。正面、背面和同一款色图替换原图，技术附件追加到该款，每款最多 20 个。</p>
          <FileUpload
            multiple
            :accept="canAttachments ? '' : '.jpg,.jpeg,.png,.webp'"
            :disabled="busy"
            :max-upload-size="100"
            list-type="text"
            button-text="选择文件"
            @pending="pending += $event ? 1 : -1"
            @change="pictureList"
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
        <template v-else
          ><p>将选中的 {{ targets.length }} 个款号移入以下分类，保留原款号。</p>
          <CategoryTreeSelect v-model:value="destination"
        /></template>
        <template #footer
          ><div style="text-align: left">
            <a-space
              ><a-button :disabled="busy || !!pending" @click="batchOpen = false">取消</a-button>
              <a-button type="primary" :loading="busy" :disabled="!!pending || (pictures ? !files.length : !destination)" @click="submitBatch">{{
                pictures ? '确认导入' : '确认移动'
              }}</a-button></a-space
            >
          </div></template
        >
      </a-modal>
      <ItemForm ref="form" :navigation="list.navigation" @reload-list="load" />
    </a-card>
  </div>
</template>

<script setup lang="ts">
  import DispatchPreview from '/@/components/business/product/dispatch-preview.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  async function openFromButton(){
    const row=list.single;
    if(!row||locked.value||!can('query')||!(await leave()))return;
    await form.value?.showModal(row,false,true);
  }
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { UpOutlined, DownOutlined } from '@ant-design/icons-vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { displayDecimal } from '/@/lib/decimal';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { canReference } from '/@/components/business/partner/reference';
  import ArchiveImport from '/@/components/business/product/archive-import.vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import '/@/components/business/product/catalog.less';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import { computed, onMounted, ref, watch } from 'vue';
  import { PlusOutlined, SearchOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { identity, type Item, type ItemQuery } from '/@/api/business/product/item/item-model';
  import { useCategorySidebar } from '/@/components/business/product/category-tree-select/sidebar';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import ItemForm from './form.vue';
  import ItemFlow from '/@/views/business/product/item/components/item-flow.vue';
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
  const pictures = ref(false),
    batchOpen = ref(false),
    destination = ref<Id>(),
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
    if (!locked.value && list.single && (await leave())) await form.value?.showModal(list.single, true);
  }
  function logs() {
    if (list.single) void router.push({ path: '/support/data-change-log/list', query: { businessType: '101', targetDataId: list.single.id } });
  }
  async function download() {
    if (!applied.value || locked.value || (applied.value.barcode && !barcodeVisible.value)) return;
    busy.value = true;
    try {
      await itemApi.exportExcel(applied.value);
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      busy.value = false;
    }
  }
  async function batch(images: boolean) {
    if (locked.value || !(await leave())) return;
    targets.value = [...list.targets];
    if (targets.value.length > 500) return message.warning('一次最多选择 500 个款号');
    destination.value = undefined;
    pictures.value = images;
    files.value = [];
    batchOpen.value = true;
  }
  async function submitBatch() {
    if (busy.value || pending.value) return;
    busy.value = true;
    try {
      if (pictures.value) {
        if (files.value.some((f) => !f.id || (f.type === 4 && !f.color))) return message.warning('请选择目标款号，款色图须填写款色编码');
        await itemApi.pictures(
          files.value.map((f) => ({
            ...identity(targets.value.find((t) => t.id === f.id)!),
            fileId: f.fileId,
            imageType: f.type === 4 ? 3 : f.type,
            colorCode: f.type === 4 ? f.color : undefined,
          }))
        );
      } else if (destination.value)
        await itemApi.move(
          destination.value,
          targets.value.map((t) => identity(t))
        );
      else return;
      batchOpen.value = false;
      message.success(pictures.value ? '图档已导入' : '分类已更新');
      await load();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      busy.value = false;
    }
  }
  const can = (key: 'query' | 'add' | 'update' | 'delete' | 'status') =>
    ({
      query: user.hasPermission('product:item:query'),
      add: user.hasPermission('product:item:add'),
      update: user.hasPermission('product:item:update'),
      delete: user.hasPermission('product:item:delete'),
      status: user.hasPermission('product:item:status'),
    })[key];
  const view = (key: string) => user.canViewField('productItem', key);
  const canWriteVolume = computed(() => can('query') && can('update') && view('volume') &&
    (view('code') || view('name')) && user.canEditField('productItem', 'volume'));
  const volumeRows = ref<{ id: Id; version: number; label: string; old: string; value: string }[]>([]);
  const volumeChanges = computed(() => volumeRows.value.filter((row) => row.value && row.value !== row.old));
  const validVolume = (value: string) => /^\d{1,14}(?:\.\d{1,4})?$/.test(value);
  function closeVolumes() {
    if (!busy.value) volumeRows.value = [];
  }
  watch(() => [canWriteVolume.value, view('code'), view('name')], () => { volumeRows.value = []; });
  watch(() => view('volume'), (visible) => {
    if (visible) return;
    delete query.value.hasVolume;
    if (applied.value?.hasVolume != null) search();
  });
  async function openVolumes() {
    if (locked.value || !(await leave()) || !canWriteVolume.value) return;
    if (list.targets.length > 500) return message.warning('一次最多选择 500 个款号');
    volumeRows.value = list.targets.map((row) => {
      const value = row.volume == null ? '' : String(row.volume);
      const label = [view('code') && row.code, view('name') && row.name].filter(Boolean).join(' · ');
      return { id: row.id, version: row.version, label, value, old: value };
    });
  }
  async function saveVolumes() {
    if (!canWriteVolume.value || busy.value || !volumeChanges.value.length) return;
    if (volumeChanges.value.some((row) => !validVolume(row.value))) return message.warning('请输入非负体积，最多 14 位整数和 4 位小数');
    const session = captureSession();
    busy.value = true;
    try {
      await itemApi.volumes(volumeChanges.value.map(({ id, version, value }) => ({ id, version, volume: value })));
      if (!isCurrentSession(session)) return;
      volumeRows.value = [];
      message.success('款号体积已保存');
      await load();
    } catch (error) {
      if (isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      busy.value = false;
    }
  }
  const canStatus = () => can('status') && user.canEditField('productItem', 'disabledFlag');
  const form = ref<InstanceType<typeof ItemForm>>();
  const query = ref<ItemQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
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
      { title: '款名', dataIndex: 'name', width: 240 },
      ...design.columns.value,
      { title: '类型', dataIndex: 'setFlag', width: 82 },
      { title: '规格规则', dataIndex: 'splitBrandFlag', width: 92 },
      ...(canReference('factory') ? [{ title: '指定加工厂 / 工厂款号', dataIndex: 'factories', width: 230, headerQuery: false }] : []),
      { title: '款号阶段', dataIndex: 'designFlag', width: 105, headerQuery: false },
      { title: '款号审核', dataIndex: 'approvedFlag', width: 105, headerQuery: false },
      { title: '报价送审', dataIndex: 'quoteSubmittedFlag', width: 105, headerQuery: false },
      { title: '设计款号', dataIndex: 'designNo', width: 108 },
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
  let seq = 0;
  watch(columnKey, () => {
    saved.value = visible.value;
    if (!design.schema.value) rows.value = [];
  });
  const locked = computed(() => !!volumeRows.value.length || batchOpen.value || loading.value || busy.value || !!form.value?.locked);
  const leave = () => form.value?.beforeLeave() ?? true;
  import { useUsageLink } from '/@/components/business/product/usage-link';
  useUsageLink('productItem', () => loading.value, async (id) => {
    if (locked.value || form.value?.open || !form.value || !can('query')) return false;
    list.clear();
    list.locate(id);
    await form.value.showModal({ id });
  });
  const list = useRecordList(() => rows.value, {
    disabled: () => locked.value,
    beforeLeave: leave,
    isOpen: () => !!form.value?.open,
    open(row) {
      if (can('query')) return form.value?.showModal(row);
    },
  });
  async function edit() {
    if (locked.value || !(await leave())) return;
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
  async function load() {
    if (!can('query') || !user.permissionsReady) return;
    const current = ++seq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const request = JSON.parse(JSON.stringify(query.value));
      if (!barcodeVisible.value) delete request.barcode;
      if (!view('volume')) delete request.hasVolume;
      const { data } = await itemApi.page(request);
      if (current !== seq || !isCurrentSession(session)) return;
      applied.value = request;
      rows.value = data.list;
      total.value = data.total;
      if (!rows.value.length && query.value.pageNum > 1 && data.total <= (query.value.pageNum - 1) * query.value.pageSize) {
        query.value.pageNum = Math.max(1, Math.ceil(data.total / query.value.pageSize));
        await load();
      }
    } catch (e) {
      if (current === seq && isCurrentSession(session) && !isStaleSessionError(e)) {
        failed.value = true;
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
        if (!can('query') || !rows.value.includes(row)) throw new Error('记录已变化');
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
