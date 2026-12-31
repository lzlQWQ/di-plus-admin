<template>
  <div
    class="product-catalog material-catalog"
    v-if="allowed"
  >
    <CategoryTreeSelect
      v-if="!archiveId && wide && canReadCategory"
      sidebar="物料分类"
      :archive="resource" material v-model:value="query.categoryId"
      :disabled="locked"
      @change="search"
    />
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="!archiveId" label="关键词" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: clamp(152px, 16cqi, 200px)" placeholder="编码 / 名称 / 成分 / 供应商" />
        </a-form-item>
        <a-form-item v-if="(!wide || archiveId) && canReadCategory" class="query-form-item" label="物料分类">
          <CategoryTreeSelect :archive="resource" v-model:value="query.categoryId" material width="200px" @change="search" />
        </a-form-item>
        <a-form-item v-if="!archiveId && view('normalizeIssue')" label="供货分类" class="query-form-item">
          <BooleanSelect v-model:value="query.normalized" true-label="已匹配" false-label="待整理" placeholder="全部" @change="switchMatch" />
        </a-form-item>
        <a-form-item v-if="!archiveId && view('locationNames')" label="货位" class="query-form-item">
          <a-input v-model:value.trim="query.locationName" allow-clear style="width: clamp(120px, 13cqi, 180px)" placeholder="货位名称" />
        </a-form-item>
        <a-form-item v-if="view('imageIds')" label="图片" class="query-form-item">
          <BooleanSelect v-model:value="query.hasImage" true-label="有图" false-label="无图" placeholder="全部" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('disabledFlag')" label="状态" class="query-form-item">
          <BooleanSelect v-model:value="query.disabledFlag" true-label="停用" false-label="启用" placeholder="全部" @change="search" />
        </a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <div class="archive-query-actions">
            <a-button type="primary" html-type="submit">
              <template #icon><SearchOutlined /></template>
              查询
            </a-button>
            <a-button @click="reset()">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
            <a-button v-if="design.searchable.value.length || availableLinks.length || preciseFilters.length" type="link" style="padding-inline: 4px"
              :aria-expanded="extraOpen" @click="extraOpen = !extraOpen">
              扩展筛选{{ extraCount ? ' (' + extraCount + ')' : '' }}
              <UpOutlined v-if="extraOpen" /><DownOutlined v-else />
            </a-button>
            <FilterSettings @apply="search" />
          </div>
        </a-form-item>
      </a-row>
      <a-row v-if="archiveId || (extraOpen && preciseFilters.length)" class="query-form-row">
        <a-form-item v-if="view('code')" label="物料编码" class="query-form-item">
          <a-input v-model:value.trim="query.code" allow-clear style="width: 145px" />
        </a-form-item>
        <a-form-item v-if="view('name')" label="物料名称" class="query-form-item">
          <a-input v-model:value.trim="query.name" allow-clear style="width: 145px" />
        </a-form-item>
        <a-form-item v-if="!archiveId && view('supplierArchiveCode')" label="供应商编码" class="query-form-item">
          <a-input v-model:value.trim="query.supplierArchiveCode" allow-clear style="width: 145px" />
        </a-form-item>
        <a-form-item v-if="!archiveId && view('supplierArchiveName')" label="供应商名称" class="query-form-item">
          <a-input v-model:value.trim="query.supplierArchiveName" allow-clear style="width: 160px" />
        </a-form-item>
        <a-form-item v-if="view('firstName')" label="供货一级分类" class="query-form-item">
          <a-input v-model:value.trim="query.firstName" :disabled="query.normalized === false || locked" allow-clear placeholder="一级分类" style="width: 130px"
            @change="query.srmCategoryId = undefined" />
        </a-form-item>
        <a-form-item v-if="view('srmCategoryName')" label="供货二级分类" class="query-form-item">
          <CategorySelect :value="query.srmCategoryId" :disabled="query.normalized === false || locked"
            @update:value="query.srmCategoryId = typeof $event === 'string' ? $event : undefined" :main-name="accessory ? '辅料' : '面料'" :first-name="query.firstName"
            width="180px" include-disabled placeholder="全部分类" @change="search" />
        </a-form-item>
      </a-row>
      <a-row v-if="extraOpen && availableLinks.length" class="query-form-row">
        <a-form-item v-for="link in availableLinks" :key="link.key" :label="link.title" class="query-form-item">
          <div style="width: clamp(152px, 16cqi, 200px)">
            <ItemPicker v-if="link.key === 'bindItemId'" kind="productionOrder" show-code show-name allow-clear
              :value="query.bindItemId" :label="query.bindItemId ? filterItems.get(query.bindItemId) : undefined" :disabled="locked"
              @pick="filterItem" @clear="query.bindItemId = undefined" />
            <CategoryTreeSelect v-else-if="link.key === 'clothingCategoryId'" v-model:value="query.clothingCategoryId"
              historical-label="" :disabled="locked" placeholder="全部" />
            <CommonSelect v-else :type="link.key === 'customerIds' ? 'customer' : 'supplySubject'" :value="query[link.filter]"
              :disabled="locked" placeholder="全部" width="100%"
              @update:value="query[link.filter] = typeof $event === 'string' ? $event : undefined" />
          </div>
        </a-form-item>
      </a-row>
      <FieldFilters inline-pins v-show="extraOpen" @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button
            v-if="allowCreate"
            type="primary"
            :disabled="locked"
            @click="newItem"
          >
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <template v-if="!archiveId">
          <a-button
            v-if="allowCreate"
            :disabled="locked || !list.single"
            @click="copyItem"
            >复制新增</a-button
          >
          <a-button v-if="canMove" :disabled="locked || !list.selected.length" @click="startMove">批量移动分类</a-button>
          <a-button v-if="view('changeState')" :disabled="locked || !list.single" @click="openActions('change')">变更申请</a-button>
          <a-button v-if="view('barcodes') && view('colors') && view('specifications')" :disabled="locked || !list.single" @click="openActions('barcodes')">规格条码</a-button>
          <a-button
            v-if="canMerge"
            :disabled="locked || !!mergeIssue"
            :title="mergeIssue || '勾选 2 到 500 份同类档案后选择保留项'"
            @click="openActions('merge')"
          >合并物料</a-button>
          <span v-if="canMerge && list.selected.length >= 2 && mergeIssue" class="issue" role="status">{{ mergeIssue }}</span>
          <ArchiveImport
            v-if="props.accessory ? user.hasPermission('material:accessory:import') : user.hasPermission('material:item:import')"
            :target="resource"
            :disabled="locked"
            @success="reload"
          />
          </template>
          <a-button
            v-privilege="props.accessory ? 'material:accessory:export' : 'material:item:export'"
            :disabled="locked"
            :loading="exporting"
            @click="download"
            >导出</a-button
          >
          <a-button :disabled="locked || !list.single" @click="openFromButton">详情</a-button>
          <template v-if="!archiveId">
          <a-button v-if="canSync" :disabled="locked || !list.single" @click="list.single && promptTargets(list.single.id, true)"
            >同步款号</a-button
          >
          <a-button
            v-if="user.hasPermission('support:dataChangeLog:query')"
            :disabled="locked || !list.single"
            @click="
              list.single && router.push({ path: '/support/data-change-log/list', query: { businessType: '201', targetDataId: list.single.id } })
            "
            >变更记录</a-button
          >
          <template
            v-if="
              (props.accessory ? user.hasPermission('material:accessory:disabled') : user.hasPermission('material:item:disabled')) &&
              edit('disabledFlag')
            "
          >
            <a-button :disabled="locked || !batchRows('disabled', false).length" @click="batch('disabled', false)">启用</a-button>
            <a-button :disabled="locked || !batchRows('disabled', true).length" @click="batch('disabled', true)">停用</a-button>
          </template>
          <a-button
            v-if="props.accessory ? user.hasPermission('material:accessory:delete') : user.hasPermission('material:item:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          </template>
          <a-button v-if="view('imageIds')" :disabled="locked" @click="gallery = !gallery">
            {{ gallery ? '表格视图' : '图片视图' }}
          </a-button>
          <CompanyTools :targets="list.targets" @changed="requestRefresh" ref="companyTools" :module="resource" :columns="columns" :rows="displayRows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :show-fullscreen="!archiveId"
            :refresh="reload"
            @columns-state="referenceSettingsChanged"
            @update:model-value="changeColumns"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
      <a-spin v-else-if="gallery && view('imageIds')" :spinning="loading">
        <a-empty v-if="!displayRows.length && !loading" description="暂无物料" />
        <div class="material-gallery">
          <article v-for="(row,index) in rows" :key="row.id" v-bind="list.table.customRow(row,index)">
            <a-space wrap>
              <ProductPhoto label="正面" :width="100" :file="row.imageFiles?.[0]" />
              <ProductPhoto label="背面" :width="100" :file="row.imageFiles?.[1]" />
            </a-space>
            <div class="gallery-title">
              <a-checkbox :disabled="locked" :checked="list.selected.includes(row)" @change="toggleCard(row,$event.target.checked)" />
              <strong>{{ [view('code') && row.code, view('name') && row.name].filter(Boolean).join(' · ') || '物料详情' }}</strong>
            </div>
            <span v-if="view('supplierArchiveName') && row.supplierArchiveName">{{ row.supplierArchiveName }}</span>
            <template v-for="field in references" :key="field.dataIndex">
              <small v-if="field.companyDisplay(row) !== '—'">{{ field.title }} · {{ field.companyDisplay(row) }}</small>
            </template>
            <span v-if="view('costPrice') && row.costPrice != null">成本单价 {{ displayDecimal(row.costPrice) }}</span>
            <span v-if="view('normalizeIssue') && row.normalizeIssue" class="issue">{{ row.normalizeIssue }}</span>
          </article>
        </div>
      </a-spin>
      <RecordTable
        v-else
        :columns="personalListColumns"
        :data-source="displayRows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        v-bind="list.table"
        :query="query"
        @query-change="search"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, text, record }">
            <span v-if="column.dataIndex?.startsWith('ext_')">{{ design.display(column.dataIndex,record) }}</span>
            <span v-else-if="column.dataIndex === 'changeState'">{{ changeLabel(text) }}</span>
            <template v-else-if="column.dataIndex === 'disabledFlag'">
            <a-tag v-if="typeof text === 'boolean'" :color="text ? 'default' : 'success'">{{ text ? '停用' : '启用' }}</a-tag>
            <span v-else>—</span>
          </template>
          <DictLabel
            v-else-if="['purchaseUnitId', 'processUnitId'].includes(column.dataIndex)"
            use-id
            :dict-code="MATERIAL_UNIT"
            :data-value="text"
          /><span v-else-if="column.dataIndex === 'categoryId'">{{ text && canReadCategory ? names.get(text) || '—' : '—' }}</span
          >
          <a-space v-else-if="column.dataIndex === 'imageIds'">
            <ProductPhoto :file="record.imageFiles?.[0]" />
            <ProductPhoto :file="record.imageFiles?.[1]" />
          </a-space>
          <span v-else-if="column.dataIndex === 'normalizeIssue'" class="issue">{{ text }}</span>
          <span v-else-if="column.dataIndex === 'colors'">{{ (view('colors') && record.colors?.map(materialColorLabel).join('、')) || '—' }}</span>
          <span v-else-if="Array.isArray(text)">{{ text.join('、') || '—' }}</span
          ><span v-else-if="typeof text === 'boolean'">{{ text ? '是' : '否' }}</span>
        </template>
      </RecordTable>
      <div class="query-table-page" v-if="!failed">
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
          @change="pageChange"
        />
      </div>
    </a-card>
    <CatalogForm ref="form" :prefer-directory="query.normalized != null" :archive-id="archiveId" :block-create="blockCreate || former"
      :navigation="list.navigation" @reload-list="onSaved" />
    <MaterialActions ref="actions" :resource="resource" :names="names" :selected="list.selected" @reload-list="saved" />
    <a-modal
      v-if="canMove || moving"
      v-model:open="moving"
      title="批量移动分类"
      :mask-closable="false"
      :closable="!working"
      :keyboard="!working"
      destroy-on-close
    >
      <a-alert v-if="moveIssue" type="warning" show-icon :message="moveIssue" />
      <template v-else-if="canMove">
        <p>将已勾选的 {{ moveRows.length }} 条面辅料移至以下分类。原编码保持不变。</p>
        <CategoryTreeSelect :archive="resource" material v-model:value="destination" :disabled="working" />
      </template>
      <template #footer
        ><a-space style="display: flex"
          ><a-button :disabled="working" @click="moving = false">{{ moveIssue || movedTo === destination ? '关闭' : '取消' }}</a-button>
          <a-button v-if="!moveIssue && canMove" type="primary" :disabled="!destination || movedTo === destination" :loading="working" @click="move">确认移动</a-button></a-space
        ></template
      >
    </a-modal>
    <a-modal
      v-if="canSync"
      v-model:open="syncing"
      title="是否同步引用此面辅料的款号？"
      :mask-closable="false"
      :closable="!working"
      :keyboard="!working"
      destroy-on-close
    >
      <p>
        <strong>{{ (view('name') && source?.name) || (view('code') && source?.code) || '所选物料' }}</strong> · 来源版本 {{ source?.version }}
      </p>
      <p>仅更新勾选款号内该面辅料的快照。使用部位、用量数值和备注保留，若工艺单位变化请核对用量。未选款号继续使用原快照。</p>
      <a-checkbox
        :disabled="working || targets.length > 500"
        :checked="selected.length === targets.length"
        :indeterminate="!!selected.length && selected.length < targets.length"
        @change="selectAllTargets($event.target.checked)"
        >全部选择（{{ targets.length }}）</a-checkbox
      >
      <a-checkbox-group
        v-model:value="selected"
        :disabled="working"
        style="display: grid; gap: 10px; max-height: 320px; overflow: auto; margin: 14px 0"
      >
        <a-checkbox v-for="(row, index) in targets" :key="row.id" :value="row.id">{{
          [user.canViewField('productItem', 'code') && row.code, user.canViewField('productItem', 'name') && row.name].filter(Boolean).join(' · ') ||
          '款号 ' + (index + 1)
        }}<small v-for="field in targetFields.columns.value" :key="field.dataIndex" class="target-field">
          {{ field.title }} · {{ field.companyDisplay(row) }}
        </small></a-checkbox>
      </a-checkbox-group>
      <a-alert v-if="targets.length > 500" type="info" message="一次最多同步 500 个款号，可在列表再次选择同步款号。" />
      <template #footer
        ><a-space style="display: flex">
          <a-button :disabled="working" @click="syncing = false">暂不同步</a-button>
          <a-button type="primary" :loading="working" :disabled="!selected.length || selected.length > 500" @click="sync"
            >同步所选（{{ selected.length }}）</a-button
          >
        </a-space></template
      >
    </a-modal>
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { UpOutlined, DownOutlined } from '@ant-design/icons-vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { useRecordAction } from '/@/components/business/record-action';
  import ArchiveImport from '/@/components/business/product/archive-import.vue';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import '/@/components/business/product/catalog.less';
  import { useCategorySidebar } from '/@/components/business/product/category-tree-select/sidebar';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import { useCatalogNames } from '/@/components/business/product/catalog';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, onMounted, ref, onBeforeUnmount, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { materialItemApi as fabricApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
  import { materialColorLabel, type MaterialTarget, type MaterialItemVO } from '/@/api/business/material/item/item-model';
  import type { Id } from '/@/types/id';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { matchesMovedSelection } from './components/move-selection';
  import { materialMergeIssue } from './components/merge-selection';
  import { useMaterialReferences } from './components/reference-columns';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useCatalogTable, type CatalogRow } from '/@/components/business/product/catalog';
  import { useUsageLink } from '/@/components/business/product/usage-link';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from '/@/views/business/material/item/form.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import CategorySelect from '/@/views/business/srm/directory/components/category-select.vue';
  import { columns as baseColumns, libraryColumns, materialLinks, changeLabel } from '/@/constants/business/material/item/item-const';
  import MaterialActions from '/@/views/business/material/item/components/material-actions.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { useRouter } from 'vue-router';
  const wide = useCategorySidebar();
  const router = useRouter();
  import { provide } from 'vue';
  const props = defineProps<{ accessory?: boolean; library?: boolean; archiveId?: Id; archiveName?: string; former?: boolean;
    blockCreate?: boolean }>();
  const resource = props.accessory ? 'materialAccessory' : 'materialItem';
  const extraOpen = ref(false);
  const design = provideDesign(resource);
  const materialItemApi = props.accessory ? materialAccessoryApi : fabricApi;
  provide('accessoryArchive', !!props.accessory);
  const tableId = props.accessory ? TABLE_ID_CONST.BUSINESS.MATERIAL_ACCESSORY : TABLE_ID_CONST.BUSINESS.MATERIAL_ITEM;
  const {
    query,
    appliedQuery,
    busy,
    leave,
    search,
    reset,
    displayRows,
    rows,
    loading,
    failed,
    columns,
    changeColumns,
    signature,
    list,
    form,
    locked,
    saved,
    create,
    batch,
    batchRows,
    user,
    total,
    requestRefresh,
    pageChange,
    edit,
    view,
  } = useCatalogTable(resource, props.archiveId ? libraryColumns : baseColumns, false, design);
  const permission = props.accessory ? 'material:accessory:' : 'material:item:';
  const allowed = computed(() => user.hasPermission(permission + 'query')
    && (!props.archiveId || (view('supplierArchiveName') && (!props.former || user.hasPermission(permission + 'supplierHistory')))));
  const allowCreate = computed(() => allowed.value && !props.blockCreate && !props.former && user.hasPermission(permission + 'add')
    && (!props.archiveId || (edit('supplierName') && view('srmCategoryName') && user.canViewField('materialCategory', 'name'))));
  // 旧书签进入同一档案，按原范围打开，重置后可查全部。
  if (props.library && view('normalizeIssue')) query.normalized = true;
  if (props.archiveId) query[props.former ? 'formerSupplierId' : 'supplierId'] = props.archiveId;
  function switchMatch() {
    if (query.normalized === false) {
      query.firstName = undefined;
      query.srmCategoryId = undefined;
    }
    return search();
  }
  function newItem() {
    if (allowCreate.value) return create(props.archiveId ? { supplierId: props.archiveId, supplierName: props.archiveName } : {});
  }
  const gallery = ref(false);
  watch(signature, () => {
    list.clear();
    list.locate(undefined);
    if (!view('imageIds')) gallery.value = false;
  });
  function toggleCard(row: CatalogRow, checked: boolean) {
    const selection = list.table.rowSelection;
    selection.onChange(checked ? [...selection.selectedRowKeys, row.id] : selection.selectedRowKeys.filter(key => key !== row.id));
  }
  defineExpose({ leave });
  useUsageLink(resource, () => loading.value, async (id) => {
    if (locked.value || !form.value || form.value.open || !user.hasPermission(props.accessory ? 'material:accessory:query' : 'material:item:query')) return false;
    list.clear();
    list.locate(id);
    await form.value.showModal({ id } as CatalogRow, {}, true);
  });
  const availableLinks = computed(() => materialLinks.filter((link) => view(link.key)));
  const preciseFilters = computed(() => props.archiveId ? [] : (
    ['code', 'name', 'supplierArchiveCode', 'supplierArchiveName', 'firstName', 'srmCategoryId'] as const
  ).filter(key => view(key === 'srmCategoryId' ? 'srmCategoryName' : key)));
  const extraCount = computed(() => design.activeCount.value + availableLinks.value.filter((link) => query[link.filter]).length
    + preciseFilters.value.filter(key => query[key]).length);
  const filterItems = new Map<Id, string>();
  watch(() => view('bindItemId'), (visible) => {
    if (!visible) filterItems.clear();
  }, { flush: 'sync' });
  function filterItem(id: Id, code: string, name: string) {
    if (locked.value || !view('bindItemId')) return;
    for (const key of filterItems.keys()) if (key !== appliedQuery().bindItemId) filterItems.delete(key);
    filterItems.set(id, [code, name].filter(Boolean).join(' · '));
    query.bindItemId = id;
  }
  const canReadCategory = computed(
    () => view('categoryId') && user.hasPermission('material:category:query') &&
      (user.canViewField('materialCategory', 'code') || user.canViewField('materialCategory', 'name'))
  );
  const baseVisible = computed(() => {
    const arranged = companyTools.value?.arranged ?? columns.value;
    return canReadCategory.value ? arranged : arranged.filter((column: { dataIndex?: string }) => column.dataIndex !== 'categoryId');
  });
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => visibleColumns.value,
  );
  const references = useMaterialReferences(() => displayRows.value, (field) =>
    allowed.value && !(gallery.value && view('imageIds')) && view(field) && referenceVisible(field) &&
      baseVisible.value.some((column) => column.dataIndex === field)
  );
  const visibleColumns = computed(() => [
    ...baseVisible.value, ...references.value.map((column) => ({ ...column, headerQuery: 'resize' as const })),
  ]);
  const { names, reload } = useCatalogNames('materialCategory', () => canReadCategory.value, requestRefresh);
  function selectAllTargets(checked: boolean) {
    selected.value = checked ? targets.value.map((row) => row.id) : [];
  }
  onMounted(() => { if (allowed.value) reload(); });
  const canMove = computed(
    () =>
      (props.accessory ? user.hasPermission('material:accessory:move') : user.hasPermission('material:item:move')) &&
      (props.accessory ? user.hasPermission('material:accessory:update') : user.hasPermission('material:item:update')) &&
      user.hasPermission('material:category:query') &&
      edit('categoryId')
  );
  const canSync = computed(
    () =>
      canQueryItem(user) &&
      user.hasPermission('product:item:update') &&
      (props.accessory ? user.hasPermission('material:accessory:update') : user.hasPermission('material:item:update')) &&
      user.canEditField('productItem', 'materials')
  );
  const working = ref(false),
    exporting = ref(false),
    moving = ref(false),
    syncing = ref(false);
  const moveRows = ref<MaterialTarget[]>([]),
    targets = ref<MaterialTarget[]>([]),
    selected = ref<Id[]>([]);
  const source = ref<MaterialItemVO>(),
    destination = ref<Id>();
  const targetFields = useReferenceFields<MaterialTarget>({
    source: 'productItem', label: '当前款号档案', slot: 'materialSyncItem', view: 'list',
    rows: () => targets.value, id: (row) => row.id,
    enabled: () => syncing.value && allowed.value && canSync.value &&
      ['code', 'name'].some((field) => user.canViewField('productItem', field)),
  });
  const session = captureSession();
  const actions = ref<InstanceType<typeof MaterialActions>>();
  const mergeIssue = computed(() => materialMergeIssue(list.selected, view('disabledFlag')));
  const canMerge = computed(() => canSync.value && edit('disabledFlag') && view('name') && view('mergedIntoId')
    && (props.accessory
      ? user.hasPermission('material:accessory:merge') && user.hasPermission('material:accessory:disabled')
      : user.hasPermission('material:item:merge') && user.hasPermission('material:item:disabled')));
  const actionTargets = useRecordAction({ targets: () => list.targets, blocked: () => locked.value || !allowed.value, leave });
  async function openActions(type: 'change' | 'barcodes' | 'merge') {
    const action = actionTargets.capture(() => {
      if (type === 'merge') return canMerge.value && !materialMergeIssue(list.selected, view('disabledFlag'));
      if (!list.single) return false;
      return type === 'change' ? view('changeState') : view('barcodes') && view('colors') && view('specifications');
    });
    if (!action || !(await action.prepare())) return;
    const rows = type === 'merge' ? list.selected : list.single ? [list.single] : [];
    busy.value = true;
    try {
      if (active()) await actions.value?.showModal(type, rows);
    } catch (error) {
      if (active()) errorReporter.captureError(error);
    } finally {
      busy.value = false;
    }
  }
  let mounted = true;
  onBeforeUnmount(() => {
    mounted = false;
  });
  const active = () =>
    mounted &&
    isCurrentSession(session) &&
    (props.accessory ? user.hasPermission('material:accessory:query') : user.hasPermission('material:item:query'));
  const keys = ({ id, version }: { id: Id; version: number }) => ({ id, version });
  async function download() {
    if (!allowed.value || !user.hasPermission(permission + 'export') || locked.value || exporting.value) return;
    exporting.value = true;
    try {
      await materialItemApi.exportExcel(appliedQuery());
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      exporting.value = false;
    }
  }
  async function openFromButton() {
    const row = list.single;
    if (!row || locked.value || !(await leave()) || !active() || !allowed.value) return;
    const target = list.single;
    if (!target || target.id !== row.id) return;
    list.locate(target.id);
    await form.value?.showModal(target, {}, false, true);
  }
  async function copyItem() {
    const copy = actionTargets.capture(() => !!list.single && allowCreate.value);
    if (!copy || !(await copy.prepare())) return;
    const [current] = copy.items;
    busy.value = true;
    try {
      const { data } = await materialItemApi.queryDetail(current.id);
      busy.value = false;
      if (!copy.valid()) return;
      if (data.id !== current.id || data.version !== current.version) return message.warning('来源档案已变化，请刷新后重新选择');
      await create({ ...data, colors: view('colors') ? data.colors?.map(({ code, name }) => ({ code, name })) : undefined }, true);
    } catch (e) {
      if (active()) errorReporter.captureError(e);
    } finally {
      busy.value = false;
    }
  }
  let moveSelection: ReturnType<typeof actionTargets.capture>;
  const movedTo = ref<Id>();
  const moveIssue = ref('');
  function blockMove(reason: string) {
    moveIssue.value = reason;
    moveSelection = undefined;
    moveRows.value = [];
    destination.value = movedTo.value = undefined;
  }
  watch([canMove, allowed], ([permitted, visible]) => {
    if (moving.value && (!permitted || !visible)) blockMove('物料操作权限已变化，请关闭后重新查询');
  }, { flush: 'sync' });
  async function startMove() {
    if (moving.value || working.value) return;
    const selection = actionTargets.capture(() => canMove.value, () => list.selected);
    if (!selection || !(await selection.prepare())) return;
    moveSelection = selection;
    moveRows.value = selection.items;
    destination.value = movedTo.value = undefined;
    moveIssue.value = '';
    moving.value = true;
  }
  async function move() {
    const categoryId = destination.value;
    if (!moving.value || working.value || moveIssue.value || !categoryId || movedTo.value === categoryId || !active()) return;
    if (!moveSelection?.valid()) {
      blockMove('所选物料、版本或权限已变化，请关闭后重新选择');
      return;
    }
    const previous = moveSelection.items;
    let committed = false;
    working.value = true;
    try {
      await materialItemApi.move(categoryId, previous);
      committed = true;
      if (!active() || !moving.value) return;
      movedTo.value = categoryId;
      await saved();
      if (!active() || !moving.value) return;
      const refreshed = actionTargets.capture(() => canMove.value, () => list.selected);
      if (moveIssue.value || !refreshed || !matchesMovedSelection(previous, list.selected, categoryId)) {
        blockMove('分类已更新，但当前列表无法完整核对这批物料，请关闭后重新查询');
        return;
      }
      moveRows.value = refreshed.items;
      moveSelection = refreshed;
      message.success('分类已更新');
    } catch (e) {
      if (!active() || !moving.value) return;
      const { code } = readSaveFailure(e);
      if (committed) blockMove('分类已更新，未能读取最新物料，请关闭后重新查询');
      else if (!code || code === 30004) blockMove('移动结果未知，请关闭后刷新核对');
      else if ([30002, 30005, 30038].includes(code)) blockMove('所选物料、版本或权限已变化，请关闭后重新选择');
      errorReporter.captureError(e);
      if (!committed && moveIssue.value) await saved();
    } finally {
      working.value = false;
    }
  }
  let syncGeneration = 0;
  watch(() => form.value?.open, (opened) => {
    if (opened) syncGeneration++;
  }, { flush: 'sync' });
  async function onSaved(id?: Id, updated?: boolean, version?: number) {
    const token = ++syncGeneration;
    await saved(id);
    if (id && updated && active() && canSync.value && token === syncGeneration) await promptTargets(id, false, version);
  }
  let manualSource: ReturnType<typeof actionTargets.capture>;
  watch(canSync, (allowed) => {
    if (!allowed) {
      syncGeneration++;
      syncing.value = false;
      manualSource = undefined;
      source.value = undefined;
      selected.value = [];
      targets.value = [];
    }
  });
  async function promptTargets(id: Id, manual = false, version?: number) {
    if (!canSync.value || busy.value || !active() || !allowed.value || syncing.value) return;
    const token = syncGeneration;
    const request = manual ? actionTargets.capture(() => canSync.value && list.single?.id === id) : undefined;
    if (manual && (!request || !(await request.prepare()))) return;
    busy.value = true;
    try {
      const { data } = await materialItemApi.queryDetail(id);
      if (!active() || !canSync.value || !allowed.value || token !== syncGeneration) return;
      if (data.id !== id || (version != null && data.version !== version) || (request && data.version !== request.items[0].version)) {
        message.warning('来源档案已变化，请刷新后重新选择');
        return;
      }
      const response = await materialItemApi.references(id);
      if (!active() || !canSync.value || !allowed.value || token !== syncGeneration) return;
      if (!response.data.length) {
        if (manual) message.info('没有可同步的待更新款号');
        return;
      }
      source.value = data;
      manualSource = request;
      targets.value = response.data;
      selected.value = [];
      syncing.value = true;
    } catch (e) {
      if (active()) errorReporter.captureError(e);
    } finally {
      busy.value = false;
    }
  }
  async function sync() {
    if (!syncing.value || !active() || !canSync.value || !allowed.value || working.value || !source.value ||
        !selected.value.length || selected.value.length > 500) return;
    const rows = targets.value.filter((row) => selected.value.includes(row.id)).map(keys);
    if (rows.length !== selected.value.length || (manualSource && !manualSource.valid())) {
      syncing.value = false;
      message.warning('来源或款号已变化，请重新选择');
      return;
    }
    working.value = true;
    try {
      await materialItemApi.sync(source.value.id, source.value.version, rows);
      if (active()) {
        message.success('已同步 ' + rows.length + ' 个款号');
        syncing.value = false;
      }
    } catch (e) {
      if (active()) {
        errorReporter.captureError(e);
        syncing.value = false;
        message.warning('请重新查询款号快照状态后再操作');
      }
    } finally {
      working.value = false;
    }
  }
</script>

<style scoped lang="less">
  .target-field { display: block; overflow-wrap: anywhere; color: var(--di-secondary); }
  .issue { color: var(--di-secondary); overflow-wrap: anywhere; }
  .material-gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 246px), 1fr));
    gap: 12px;
    max-height: 58dvh;
    overflow: auto;
    article {
      display: flex;
      flex-direction: column;
      gap: 6px;
      border: 1px solid var(--di-line);
      border-radius: 8px;
      padding: 14px;
      cursor: pointer;
      overflow-wrap: anywhere;
      &[aria-current=true], &:focus-visible { border-color: var(--di-link); }
      &:hover { background: var(--di-canvas); }
    }
    .gallery-title { display: flex; align-items: start; gap: 8px; }
  }
</style>
