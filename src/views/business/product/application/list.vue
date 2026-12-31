<template>
  <div class="product-catalog" v-if="user.hasPermission('product:application:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('name')" label="货品名称" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="请输入货品名称" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit">
              <template #icon><SearchOutlined /></template>
              查询
            </a-button>
            <a-button @click="reset()">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </a-form-item>
      <a-form-item class="query-form-item"><QuickFilter module="productApplication" :value="query.extensionFilter" @apply="value => { query.extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="user.hasPermission('product:application:add')" type="primary" :disabled="locked" @click="create()">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button :disabled="locked || !list.single" @click="list.open()">详情</a-button>
          <a-button v-if="can('withdraw') && canFlow" :disabled="locked || !pending(list.single)" @click="begin('withdraw')">撤回</a-button>
          <a-button v-if="canGenerate" :disabled="locked || !list.targets.length || !list.targets.every(pending)" @click="begin('generate')">生成款号</a-button>
          <a-button v-if="view('itemId') && canQueryItem(user)" :disabled="locked || !list.single?.itemId" @click="openItem">查看款号</a-button>
          <a-button v-if="can('delete') && canFlow" danger :disabled="locked || !list.single?.withdrawnFlag || list.single.generatedFlag !== false" @click="begin('delete')">删除</a-button>
          <CompanyTools :targets="list.targets" ref="companyTools" module="productApplication" :columns="columns" :rows="displayRows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="requestRefresh"
            @update:model-value="changeColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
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
        <template #bodyCell="{ column, text }">
          <DictLabel v-if="column.dataIndex === 'unitId' && text" :dict-code="PRODUCT_DICT.unitId" :data-value="text" use-id />
          <template v-if="column.dataIndex === 'withdrawnFlag'">{{ text ? '已撤回' : '未撤回' }}</template>
          <template v-if="column.dataIndex === 'generatedFlag'"><a-tag :color="text ? 'green' : 'default'">{{ text ? '已转款' : '未转款' }}</a-tag></template>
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
    <a-modal :open="!!action" :title="title" :closable="!sending" :keyboard="!sending" :mask-closable="false" @cancel="cancel">
      <template v-if="action === 'generate'">
        <p>将按所选 {{ selected.length }} 份申请分别创建款号，货品名称、单位和款式说明会带入新款。生成后申请不可撤回。</p>
        <template v-if="canCategorize">
          <p>款号分类（已启用末级分类必选时请指定末级）</p>
          <CategoryTreeSelect v-model:value="categoryId" :disabled="sending" width="100%" />
        </template>
      </template>
      <p v-else>{{ action === 'delete' ? '删除已撤回的申请？' : '撤回所选申请？修改后可重新提交。' }}</p>
      <template #footer>
        <div style="text-align:left"><a-space>
          <a-button :disabled="sending" @click="cancel">取消</a-button>
          <a-button type="primary" :loading="sending" @click="confirm">确定</a-button>
        </a-space></div>
      </template>
    </a-modal>
    <ItemForm v-if="canQueryItem(user) && view('itemId')" ref="itemForm" @reload-list="saved()" />
    <CatalogForm ref="form" :navigation="list.navigation" @reload-list="saved" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import { PRODUCT_DICT } from '/@/constants/business/product/item/item-const';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import { applicationIdentity, type ApplicationIdentity, type ProductApplicationVO } from '/@/api/business/product/application/application-model';
  import { productApplicationApi } from '/@/api/business/product/application/application-api';
  import ItemForm from '/@/views/business/product/item/form.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { onMounted } from 'vue';
  import { type CatalogRow, useCatalogTable } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_APPLICATION;
  const {
    query,
    search,
    reset,
    displayRows,
    loading,
    failed,
    columns,
    changeColumns,
    signature,
    list,
    form,
    locked: tableLocked,
    saved,
    create,
    user,
    total,
    requestRefresh,
    pageChange,
    view,
    refresh,
  } = useCatalogTable('productApplication', [
    { title: '申请单号', dataIndex: 'number', width: 186 },
    { title: '货品名称', dataIndex: 'name', width: 180 },
    { title: '单位', dataIndex: 'unitId', width: 100 },
    { title: '预计数量', dataIndex: 'estimateQty', width: 110 },
    { title: '款式说明', dataIndex: 'designDescription', width: 260, ellipsis: true },
    { title: '撤回状态', dataIndex: 'withdrawnFlag', width: 110 },
    { title: '生成状态', dataIndex: 'generatedFlag', width: 110 },
    { title: '送审报价单号', dataIndex: 'quoteNumber', width: 190 },
  ]);
  // 回查款号表单及其明细从父页注入款号设计。申请表单仍由 useCatalogEditor 独立提供申请设计。
  provideDesign('productItem');
  const itemForm = ref<InstanceType<typeof ItemForm>>();
  const sending = ref(false);
  const action = ref<'generate' | 'withdraw' | 'delete'>();
  const selected = ref<ApplicationIdentity[]>([]);
  const categoryId = ref<Id>();
  const title = computed(() => action.value === 'generate' ? '生成款号' : action.value === 'withdraw' ? '撤回申请' : '删除申请');
  const locked = computed(() => tableLocked.value || sending.value || !!action.value || !!itemForm.value?.open);
  const can = (key: string) => user.hasPermission('product:application:' + key);
  const canFlow = computed(() => view('generatedFlag') && view('withdrawnFlag'));
  const canGenerate = computed(() => canFlow.value && can('generate') && view('itemId')
    && canQueryItem(user) && user.hasPermission('product:item:add')
    && (['name', 'unitId', 'designDescription'] as const).every(key =>
      view(key) && user.canViewField('productItem', key) && user.canEditField('productItem', key)));
  const canCategorize = computed(() => user.hasPermission('product:category:query') && user.canViewField('productCategory', 'name')
    && user.canViewField('productItem', 'categoryId') && user.canEditField('productItem', 'categoryId'));
  const pending = (row?: ProductApplicationVO | null) => row?.generatedFlag === false && row.withdrawnFlag === false;
  let session = captureSession();
  function openItem() {
    if (!locked.value && list.single?.itemId) void itemForm.value?.showModal({ id: list.single.itemId });
  }
  function begin(kind: NonNullable<typeof action.value>) {
    if (locked.value || !can(kind)) return;
    session = captureSession();
    action.value = kind;
    categoryId.value = undefined;
    selected.value = list.targets.map(applicationIdentity);
  }
  function cancel() {
    if (!sending.value) action.value = undefined;
  }
  async function confirm() {
    const kind = action.value;
    if (!kind || sending.value || !isCurrentSession(session) || !can(kind) || !selected.value.length) return;
    sending.value = true;
    try {
      if (kind === 'generate') {
        if (!canGenerate.value) return;
        await productApplicationApi.generate(selected.value, canCategorize.value ? categoryId.value : undefined);
      } else {
        await productApplicationApi[kind](selected.value[0]);
      }
      if (isCurrentSession(session)) message.success(title.value + '成功');
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      sending.value = false;
      action.value = undefined;
      if (isCurrentSession(session)) await refresh();
    }
  }
  onMounted(refresh);

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => [...(companyTools.value?.arranged ?? columns.value), ...referenceColumns.value],
  );
  const { columns: referenceColumns } = useReferenceFields<Pick<CatalogRow, 'id' | 'itemId'>>({
    source: 'productItem', label: '生成款号', slot: 'itemId',
    rows: () => displayRows.value, id: (row) => row.itemId,
    enabled: () => user.permissionsReady && user.hasPermission('product:application:query') && view('itemId') && referenceVisible('generatedFlag') && !loading.value && !failed.value,
  });
</script>
