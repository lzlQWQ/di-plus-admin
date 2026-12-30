<template>
  <a-card size="small" v-if="user.hasPermission('support:bizNo:query')" :bordered="false">
    <a-form class="query-form" @submit="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="term" allow-clear placeholder="业务名称 / 前缀 / 枚举键" style="width: 248px" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button html-type="submit" type="primary">查询</a-button>
            <a-button @click="reset">重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-alert
      class="rule-hint"
      type="info"
      show-icon
      message="自动单号由两位业务前缀、十二位上海时间（yyMMddHHmmss）和四位随机数组成。下方示例尾数固定为 0000，查看不会发号。"
    />
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button :disabled="loading || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-model="columns" :table-id="TABLE_ID_CONST.SUPPORT.BIZ_NO" :refresh="load" />
      </div>
    </a-row>
    <RecordTable
      v-bind="list.table"
      :data-source="filtered"
      @rows-change="shown = $event"
      :loading="loading"
      :columns="columns"
      :row-key="$idRowKey"
      :pagination="false"
      size="small"
      bordered
    />
    <RecordPreview :list="list" :columns="columns" title="通用单号详情" />
    <div class="query-table-page">
      <span class="record-count">共 {{ shown.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>
  </a-card>
</template>
<script setup lang="ts">
  import { computed, onMounted, ref, watch } from 'vue';
  import { bizNoApi, type BizNoDefinition } from '/@/api/support/biz-no-api';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  const user = useUserStore();
  const rows = ref<BizNoDefinition[]>([]);
  const shown = ref<BizNoDefinition[]>([]);
  const loading = ref(false);
  const term = ref('');
  const keyword = ref('');
  const view = (key: string) => user.canViewField('bizNo', key);
  const specs = computed(() => [
    ...(view('name') ? [{ title: '业务名称', dataIndex: 'name' }] : []),
    ...(view('prefix')
      ? [
          { title: '前缀', dataIndex: 'prefix' },
          { title: '单号示例', dataIndex: 'example' },
        ]
      : []),
    { title: '枚举键', dataIndex: 'id' },
  ]);
  const columns = ref(specs.value);
  watch(specs, (value) => {
    columns.value = value;
  });
  const list = useRecordList(() => shown.value, { disabled: () => loading.value });
  const filtered = computed(() =>
    rows.value.filter((row) =>
      [row.id, view('name') && row.name, view('prefix') && row.prefix].some((v) => typeof v === 'string' && v.toLowerCase().includes(keyword.value))
    )
  );
  function search() {
    keyword.value = term.value.toLowerCase();
  }
  function reset() {
    term.value = '';
    search();
  }
  async function load() {
    if (!user.hasPermission('support:bizNo:query') || loading.value) return;
    loading.value = true;
    try {
      rows.value = (await bizNoApi.queryList()).data;
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      loading.value = false;
    }
  }
  onMounted(load);
</script>
<style scoped>
  .rule-hint {
    margin-bottom: 12px;
    overflow-wrap: anywhere;
  }
</style>
