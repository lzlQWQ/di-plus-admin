<template>
  <section v-if="allowed" :key="generation" class="label-list">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('number')" class="query-form-item" label="打印单号">
          <a-input v-model:value.trim="query.number" allow-clear placeholder="输入单号" :maxlength="64" />
        </a-form-item>
        <a-form-item v-if="view('approved')" class="query-form-item" label="审核状态">
          <BooleanSelect v-model:value="query.approved" true-label="已审核" false-label="未审核" placeholder="全部" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <QuickFilter module="productLabel" :value="query.extensionFilter" @apply="filter" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="user.hasPermission('product:label:add')" type="primary" :disabled="locked || form?.open" @click="create"><PlusOutlined />新建</a-button>
          <a-button :disabled="locked || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <CompanyTools ref="tools" module="productLabel" :columns="columns" :rows="rows" :targets="list.targets" inline-values />
        </div>
        <div class="table-setting-block">
          <TableOperator :key="signature" :model-value="columns" :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_LABEL" :refresh="refresh" @update:model-value="applyColumns" />
        </div>
      </div>
      <a-alert v-if="failed" type="error" message="打印单加载失败，请重新查询" show-icon />
      <RecordTable v-else v-bind="list.table" row-key="id" :columns="tools?.arranged ?? columns" :data-source="rows" :loading="busy" :query="query"
        empty-hint="打印单的条码来自已启用且条码已审核的货品规格。"
        :pagination="false" :scroll="{x:'max-content'}" bordered size="small" @query-change="search">
        <template #bodyCell="{column,text,record}">
          <a v-if="column.dataIndex==='number'" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <a-tag v-else-if="column.dataIndex==='approved'" :color="text?'success':'default'">{{ text?'已审核':'未审核' }}</a-tag>
          <template v-else-if="column.dataIndex==='printed'">{{ text?'是':'否' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination :current="query.pageNum" :page-size="query.pageSize" :total="total" :page-size-options="PAGE_SIZE_OPTIONS" show-size-changer show-quick-jumper :show-total="showTableTotal" @change="page" />
      </div>
    </a-card>
    <LabelForm ref="form" :navigation="list.navigation" @reload-list="reloadSaved" />
  </section>
  <a-result v-else status="403" title="需要打印单、条码和款号查询权及货品规格查看权" />
</template>

<script setup lang="ts">
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { computed, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { labelApi } from '/@/api/business/product/label/label-api';
  import { headings, type Query, type Sheet } from '/@/api/business/product/label/label-model';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import LabelForm from '/@/views/business/product/label/form.vue';

  const user = useUserStore();
  const allowed = computed(() => user.permissionsReady && canQueryItem(user) && ['product:label:query','product:barcode:query'].every(key=>user.hasPermission(key)) && user.canViewField('productItem','skus'));
  const view = (key:string) => user.canViewField('productLabel',key);
  const query = ref<Query>({pageNum:1,pageSize:PAGE_SIZE});
  const form = shallowRef<InstanceType<typeof LabelForm>>();
  const tools = shallowRef<InstanceType<typeof CompanyTools>>();
  const rows = shallowRef<Sheet[]>([]);
  const busy = ref(false), failed = ref(false), total = ref(0), generation = ref(0);
  const locked = computed(()=>busy.value || !!form.value?.busy);
  const list = useRecordList(()=>rows.value,{
    disabled:()=>locked.value,
    isOpen:()=>!!form.value?.open,
    beforeLeave:()=>form.value?.requestClose() ?? true,
    open:row=>form.value?.showModal(row.id),
  });
  const base = computed<TableColumn[]>(()=>Object.entries(headings).filter(([key])=>view(key)).map(([dataIndex,title])=>({
    dataIndex,title,width:dataIndex==='number'||dataIndex.endsWith('Time')?184:148,headerQuery:true,
  })));
  const signature = computed(()=>base.value.map(c=>c.dataIndex).join('/'));
  const columns = ref<TableColumn[]>([]);
  function applyColumns(next:TableColumn[]) {
    columns.value = permittedColumns(next,c=>base.value.some(item=>item.dataIndex===c.dataIndex));
  }
  watch(base,()=>applyColumns(base.value),{immediate:true});
  function create() {
    if (!['date','lines'].every(key=>view(key)&&user.canEditField('productLabelCreate',key)) ||
      !['skuId','quantity'].every(key=>user.canViewField('productLabelLine',key)&&user.canEditField('productLabelLineCreate',key)) ||
      !user.canViewField('productLabelLine','barcode') || !['barcodeApprovedFlag','disabledFlag','barcode'].every(key=>user.canViewField('productBarcode',key))) {
      return message.warning('新建需要日期、明细、规格和数量的查看及新增权限，并能查看条码与启用、审核状态');
    }
    return form.value?.showModal();
  }
  let sequence=0;
  async function refresh() {
    if (!allowed.value || (form.value?.open && !(await form.value.requestClose()))) return;
    return loadList();
  }
  function reloadSaved(id?:Id) {
    return form.value?.open ? list.refreshAfterSave(() => loadList(true), id) : loadList();
  }
  async function loadList(retain=false) {
    if(!allowed.value)return;
    const session=captureSession(), token=++sequence;
    if(!retain){list.clear();list.locate(undefined);rows.value=[];total.value=0;}
    busy.value=true; failed.value=false;
    try {
      const {data}=await labelApi.page({...query.value});
      if (token!==sequence || !isCurrentSession(session)) return;
      rows.value=data.list; total.value=data.total;
      if (!retain && !rows.value.length && query.value.pageNum>1) page(query.value.pageNum-1,query.value.pageSize);
    } catch (e) {
      if (token===sequence && isCurrentSession(session)) {failed.value=true;rows.value=[];total.value=0;errorReporter.captureError(e);}
    } finally {if(token===sequence) busy.value=false;}
  }
  function page(n:number,size:number) {query.value.pageNum=n;query.value.pageSize=size;void refresh();}
  function search() {page(1,query.value.pageSize);}
  function filter(value?:string) {query.value.extensionFilter=value;search();}
  function reset() {query.value={pageNum:1,pageSize:query.value.pageSize};void refresh();}
  watch([()=>user.loginStamp,()=>user.permissionVersion,()=>user.fieldPermissionMap,allowed],()=>{
    sequence++;generation.value++;rows.value=[];busy.value=false;reset();
  },{immediate:true,flush:'post'});
</script>
<style scoped>
  .label-list {min-width:0}
</style>
