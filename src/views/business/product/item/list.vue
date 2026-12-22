<template>
  <div class="product-catalog">
    <a-form v-if="can('query')" class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="关键词">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 180px" placeholder="款号 / 款名" />
        </a-form-item>
        <a-form-item class="query-form-item" label="条码"
          ><a-input v-model:value.trim="query.barcode" allow-clear style="width: 170px" placeholder="规格条码"
        /></a-form-item>
        <a-form-item v-if="view('categoryId') && user.hasPermission('product:category:query')" class="query-form-item" label="款号分类">
          <CategoryTreeSelect v-model:value="query.categoryId" width="216px" />
        </a-form-item>
        <a-form-item class="query-form-item" label="状态"
          ><BooleanSelect v-model:value="query.disabledFlag" true-label="停用" false-label="启用" placeholder="全部"
        /></a-form-item>
        <a-form-item v-if="expanded" class="query-form-item" label="类型"
          ><BooleanSelect v-model:value="query.setFlag" true-label="套装" false-label="普通款" placeholder="全部"
        /></a-form-item>
        <template v-for="filter in filters" :key="filter.field">
          <a-form-item
            v-if="expanded && view(filter.field === 'brandId' ? 'brands' : filter.field) && user.hasPermission(filter.permission)"
            :label="filter.name"
            class="query-form-item"
          >
            <CommonSelect v-model:value="query[filter.field]" :type="filter.type" width="170px" />
          </a-form-item>
        </template>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button type="link" @click="expanded = !expanded">{{ expanded ? '收起' : '展开' }}</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" @click="form?.showModal()"><PlusOutlined />新建</a-button>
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
        <a-table
          :columns="columns"
          :data-source="rows"
          row-key="id"
          :custom-row="productRow"
          size="small"
          bordered
          :pagination="false"
          :loading="loading"
          :scroll="{ x: 'max-content' }"
        >
          <template #bodyCell="{ record, column, text }">
            <template v-if="column.dataIndex === 'code'"
              ><a @click="show(record)">{{ text }}</a></template
            >
            <template v-else-if="column.dataIndex === 'setFlag' && typeof text === 'boolean'"
              ><a-tag :color="text ? 'blue' : undefined">{{ text ? '套装' : '普通款' }}</a-tag></template
            >
            <template v-else-if="column.dataIndex === 'splitBrandFlag' && typeof text === 'boolean'">{{ text ? '分品牌' : '不分品牌' }}</template>
            <template v-else-if="column.dataIndex === 'disabledFlag' && typeof text === 'boolean'">
              <EnableSwitch
                v-if="canStatus()"
                :value="text ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value"
                :loading="busy === record.id"
                :disabled="!!busy"
                @change="change(record, 'status')"
              />
              <a-tag v-else :color="text ? 'default' : 'green'">{{ text ? '停用' : '启用' }}</a-tag>
            </template>
            <template v-else-if="column.dataIndex === 'operation'">
              <a-space>
                <a @click="show(record)">详情</a>
                <a v-if="view('skus')" @click="show(record, true)">规格</a>
                <a v-if="can('update')" @click="form?.showModal(record)">编辑</a>
                <a-popconfirm v-if="can('delete')" title="确定删除该款号？已生成规格或被引用的款号不能删除。" @confirm="change(record, 'delete')">
                  <a-button type="link" danger size="small" :disabled="!!busy">删除</a-button>
                </a-popconfirm>
              </a-space>
            </template>
          </template>
        </a-table>
        <div class="query-table-page">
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
      <ItemForm ref="form" @reload-list="load" />
      <ItemDetail ref="detail" @reload-list="load" />
    </a-card>
  </div>
</template>

<script setup lang="ts">
  import { useProductRow } from '/@/components/business/product/table-row';
  import { computed, onMounted, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { PlusOutlined, SearchOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { identity, type Item, type ItemQuery } from '/@/api/business/product/item/item-model';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal, ENABLE_STATUS_ENUM } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import ItemForm from './form.vue';
  import ItemDetail from './detail.vue';

  const user = useUserStore();
  const can = (key: 'query' | 'add' | 'update' | 'delete' | 'status') =>
    ({
      query: user.hasPermission('product:item:query'),
      add: user.hasPermission('product:item:add'),
      update: user.hasPermission('product:item:update'),
      delete: user.hasPermission('product:item:delete'),
      status: user.hasPermission('product:item:status'),
    })[key];
  const view = (key: string) => user.canViewField('productItem', key);
  const canStatus = () => can('status') && user.canEditField('productItem', 'disabledFlag');
  const form = ref<InstanceType<typeof ItemForm>>();
  const detail = ref<InstanceType<typeof ItemDetail>>();
  const query = ref<ItemQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = ref<Item[]>([]);
  const expanded = ref(false);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const busy = ref('');
  const filters = [
    { field: 'styleId', name: '款式风格', type: 'productStyle', permission: 'product:style:query' },
    { field: 'brandId', name: '品牌', type: 'productBrand', permission: 'product:brand:query' },
    { field: 'sizeGroupId', name: '尺码组', type: 'productSizeGroup', permission: 'product:sizeGroup:query' },
  ] as const;
  const visible = computed(() =>
    [
      { title: '款号', dataIndex: 'code', width: 130 },
      { title: '款名', dataIndex: 'name', width: 240 },
      { title: '类型', dataIndex: 'setFlag', width: 82 },
      { title: '规格规则', dataIndex: 'splitBrandFlag', width: 92 },
      { title: '设计款号', dataIndex: 'designNo', width: 108 },
      { title: '年份', dataIndex: 'productYear', width: 64 },
      { title: '吊牌价（元）', dataIndex: 'tagPrice', width: 112 },
      { title: '出货价（元）', dataIndex: 'outPrice', width: 112 },
      { title: '状态', dataIndex: 'disabledFlag', width: 84 },
      { title: '创建时间', dataIndex: 'createTime', width: 159 },
      { title: '操作', dataIndex: 'operation', width: 170, fixed: 'right' as const },
    ].filter((col) => col.dataIndex === 'operation' || view(col.dataIndex))
  );
  const columnKey = computed(() => visible.value.map((c) => c.dataIndex).join(','));
  const saved = ref(visible.value);
  const columns = computed({
    get: () => saved.value.filter((col) => visible.value.some((c) => c.dataIndex === col.dataIndex)),
    set: (value) => {
      saved.value = value;
    },
  });
  let seq = 0;
  watch(columnKey, () => {
    saved.value = visible.value;
    rows.value = [];
  });
  function show(row: Item, sku = false) {
    if (!can('query')) return;
    if (sku) detail.value?.showModal(row);
    else form.value?.showModal(row, true);
  }
  function search() {
    query.value.pageNum = 1;
    void load();
  }
  function reset() {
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
      const { data } = await itemApi.page({ ...query.value });
      if (current !== seq || !isCurrentSession(session)) return;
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
  async function change(row: Item, action: 'delete' | 'status') {
    if (busy.value || !can(action) || !can('query') || !rows.value.includes(row)) return;
    if (action === 'status' && (!canStatus() || typeof row.disabledFlag !== 'boolean')) return;
    const session = captureSession();
    busy.value = row.id;
    try {
      if (action === 'delete') await itemApi.remove(identity(row));
      else await itemApi.status(identity(row), !row.disabledFlag);
      if (isCurrentSession(session)) message.success(action === 'delete' ? '款号已删除' : '款号状态已更新');
    } catch (e) {
      if (isCurrentSession(session) && !isStaleSessionError(e)) errorReporter.captureError(e);
    } finally {
      busy.value = '';
      if (isCurrentSession(session)) await load();
    }
  }
  onMounted(load);
  const productRow = useProductRow(() => rows.value);
</script>
