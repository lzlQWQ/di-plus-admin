<template>
  <div class="product-catalog" v-if="user.hasPermission(color ? 'product:color:query' : 'product:category:query')">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="分类编码 / 名称" />
        </a-form-item>

        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit">
              <template #icon><SearchOutlined /></template>
              查询
            </a-button>
            <a-button @click="reset">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button
            v-if="user.hasPermission(color ? 'product:color:add' : 'product:category:add')"
            type="primary"
            :disabled="busy"
            @click="form?.showModal()"
          >
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button v-if="view('parentId')" @click="toggleTree">{{ expanded ? '全部收起' : '全部展开' }}</a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="refresh"
            @update:model-value="changeColumns"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
      <a-table
        v-else
        :columns="columns"
        :data-source="tree"
        :expanded-row-keys="manualKeys ?? expandedKeys"
        @expanded-rows-change="manualKeys = $event"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        :custom-row="productRow"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ record, column, text }">
          <template v-if="column.dataIndex === 'operate'">
            <div class="table-operate">
              <a-button
                v-if="user.hasPermission(color ? 'product:color:add' : 'product:category:add') && edit('parentId')"
                type="link"
                size="small"
                :disabled="busy"
                @click="form?.showModal(undefined, { parentId: record.id })"
              >
                新增下级
              </a-button>
              <template v-if="user.hasPermission(color ? 'product:color:update' : 'product:category:update') && edit('sortOrder')">
                <a-button type="link" size="small" :disabled="busy || !!query.keyword" @click="perform(record, 'up')">上移</a-button>
                <a-button type="link" size="small" :disabled="busy || !!query.keyword" @click="perform(record, 'down')">下移</a-button>
              </template>
              <a-button
                v-if="user.hasPermission(color ? 'product:color:update' : 'product:category:update')"
                type="link"
                size="small"
                :disabled="busy"
                @click="form?.showModal(record)"
              >
                编辑
              </a-button>
              <a-button
                v-if="user.hasPermission(color ? 'product:color:delete' : 'product:category:delete')"
                type="link"
                size="small"
                danger
                :disabled="busy"
                @click="confirm(record, 'delete')"
              >
                删除
              </a-button>
            </div>
          </template>
          <template v-else-if="column.dataIndex === 'threadFlag'">{{ text === true ? '是' : text === false ? '否' : '—' }}</template>
        </template>
      </a-table>
    </a-card>
    <CatalogForm ref="form" :color="color" @reload-list="refresh" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useProductRow } from '/@/components/business/product/table-row';
  import { ref, onMounted, computed } from 'vue';
  import { useCatalogTable, translationColumns } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { buildTree } from '/@/components/business/product/category-tree-select/tree';
  const form = ref<InstanceType<typeof CatalogForm>>();
  const props = defineProps<{ color?: boolean }>();
  const tableId = props.color ? TABLE_ID_CONST.BUSINESS.PRODUCT_COLOR_CATEGORY : TABLE_ID_CONST.BUSINESS.PRODUCT_CATEGORY;
  const { query, refresh, search, reset, rows, loading, failed, columns, changeColumns, signature, confirm, busy, user, edit, label, perform, view } =
    useCatalogTable(
      props.color ? 'productColorCategory' : 'productCategory',
      [
        { title: '分类名称', dataIndex: 'name', width: 230 },
        { title: '分类编码', dataIndex: 'code', width: 150 },
        { title: '排序号', dataIndex: 'sortOrder', width: 92 },
        props.color ? { title: '线色分类', dataIndex: 'threadFlag', width: 98 } : { title: '备注', dataIndex: 'remark', width: 250, ellipsis: true },
        ...translationColumns,
        { title: '操作', dataIndex: 'operate', width: 246, fixed: 'right' },
      ],
      true
    );
  const tree = computed(() => buildTree(rows.value, label, view('parentId')));
  const expanded = ref(true);
  const expandedKeys = computed(() => (expanded.value ? rows.value.map((r) => r.id) : []));
  const manualKeys = ref<string[]>();
  function toggleTree() {
    manualKeys.value = undefined;
    expanded.value = !expanded.value;
  }
  onMounted(refresh);
  const productRow = useProductRow(() => rows.value);
</script>
