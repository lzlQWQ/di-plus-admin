<!--  * 数据脱敏  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-card size="small" :bordered="false" :hoverable="true">
    <a-alert>
      <template v-slot:message> <h4>数据脱敏 Data Masking介绍：</h4> </template>
      <template v-slot:description>
        <pre>
简介：《信息安全技术 网络安全等级保护基本要求》明确规定，二级以上保护则需要对敏感数据进行脱敏处理。原理：数据脱敏是指对某些敏感信息通过脱敏规则进行数据的变形，实现敏感隐私数据的可靠保护。举例：在不违反系统规则条件下，身份证号、手机号、卡号、客户号等个人信息都需要进行数据脱敏。使用方式：1）脱敏注解 @DataMasking ，支持数据类型如：用户ID、手机号、密码、地址、银行卡、车牌号等；2）脱敏工具类： DataMaskingUtil ；</pre
        >
      </template>
    </a-alert>
    <a-form v-privilege="'support:dataMasking:query'" class="query-form">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item margin-left10">
          <a-button-group>
            <a-button type="primary" @click="onSearch">
              <template #icon> <SearchOutlined /> </template> 查询
            </a-button>
          </a-button-group>
        </a-form-item>
      </a-row>
    </a-form>
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:dataMasking:query'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-model="columns" :refresh="ajaxQuery" :table-id="TABLE_ID_CONST.SUPPORT.DATA_MASKING" />
      </div>
    </a-row>
    <RecordTable
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      :row-key="rowKey"
      size="small"
      bordered
      :scroll="{ x: 1100 }"
      :loading="tableLoading"
      class="margin-top10"
      :data-source="tableData"
      :columns="columns"
      :pagination="false"
    />
    <RecordPreview :list="list" :columns="allColumns" title="脱敏样例详情" />
    <div class="query-table-page">
      <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>
  </a-card>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, ref } from 'vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { dataMaskingApi } from '/@/api/support/data-masking-api'; //------------------------ 表格渲染 ---------------------
  const allColumns = [
    { title: '默认', dataIndex: 'other', width: 100 },
    { title: '手机号', dataIndex: 'phone', width: 100 },
    { title: '身份证', dataIndex: 'idCard', width: 150 },
    { title: '密码', dataIndex: 'password', width: 100 },
    { title: '邮箱', dataIndex: 'email', width: 120 },
    { title: '车牌号', dataIndex: 'carLicense', width: 120 },
    { title: '银行卡', dataIndex: 'bankCard', width: 170 },
    { title: '地址', dataIndex: 'address', width: 210 },
  ];
  const columns = ref(allColumns);
  const tableLoading = ref(false);
  const tableData = ref<Record<string, any>[]>([]);
  function onSearch() {
    ajaxQuery();
  }
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:dataMasking:query')) return;
    try {
      tableLoading.value = true;
      let responseModel = await dataMaskingApi.query();
      tableData.value = responseModel.data;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  }
  onMounted(ajaxQuery);
  const displayedRows = ref<typeof tableData.value>([]);
  // 返回结果没有可依赖的唯一标识，按本次对象分配键；筛选或排序时不改变键。
  const rowKeys = new WeakMap<object, number>();
  let rowSequence = 0;
  function rowKey(row: object) {
    if (!rowKeys.has(row)) rowKeys.set(row, ++rowSequence);
    return rowKeys.get(row)!;
  }
  const list = useRecordList(() => displayedRows.value, { key: rowKey, disabled: () => tableLoading.value });
</script>
