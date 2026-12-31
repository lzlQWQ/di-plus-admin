<template>
  <a-modal :open="open" title="选择已审核条码" width="min(920px, 96vw)" :mask-closable="false" @cancel="close">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('itemCode')" class="query-form-item" label="款号">
          <a-input v-model:value.trim="query.itemCode" allow-clear :maxlength="160" />
        </a-form-item>
        <a-form-item class="query-form-item" label="条码">
          <a-input v-model:value.trim="query.barcode" allow-clear :maxlength="barcodeMaxLength.barcode" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-button html-type="submit" type="primary">查询</a-button>
          <a-button @click="reset">重置</a-button>
        </a-form-item>
      </a-row>
    </a-form>
    <RecordTable
      @column-visibility="rowAnchors.changed"
      row-key="id" :columns="[...columns, ...sourceFields, ...standardFields]" :data-source="rows" :loading="busy" :pagination="false" :query="query" @query-change="search"
      :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_LABEL_PICKER" size="small" :scroll="{x:'max-content',y:'42vh'}" bordered>
      <template #action><span>只显示已启用且条码已审核的规格。已选规格会自动跳过。</span></template>
      <template #emptyText>
        <span v-if="failed">条码读取失败，请重新查询</span>
        <span v-else-if="!busy">{{ filtered ? '未找到匹配的已审核条码，请调整查询条件' : '暂无可选条码，请在条码管理中启用规格并审核条码' }}</span>
      </template>
      <template #bodyCell="{column,record}">
        <a-button v-if="column.dataIndex==='choose'" size="small" :disabled="busy || chosen(record)" @click="choose([record])">
          {{ chosen(record)?'已选':'选入' }}
        </a-button>
      </template>
    </RecordTable>
    <div class="query-table-page">
      <span class="record-count">已选 {{ lines.length }} / 100</span>
      <a-pagination size="small" :current="query.pageNum" :page-size="query.pageSize" :total="total" :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal" show-size-changer show-less-items show-quick-jumper @change="page" />
    </div>
    <template #footer>
      <a-space style="display: flex; flex-wrap: wrap">
        <a-button @click="close">关闭</a-button>
        <a-button type="primary" :disabled="busy || !hasAvailable" @click="choose(rows)">选入本页未选条码</a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useStandardSources } from '/@/components/business/product/sku/standard-sources';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, ref, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import { productBarcodeApi } from '/@/api/business/product/barcode/barcode-api';
  import { barcodeMaxLength, type SkuQuery, type SkuRecord, labels } from '/@/api/business/product/sku-model';
  import type { Line, SourceLine } from '/@/api/business/product/label/label-model';
  import { skuAccess } from '/@/components/business/product/sku/access';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';

  const props=defineProps<{lines:Line[]}>();
  const emit=defineEmits<{choose:[lines:SourceLine[]]}>();
  const user=useUserStore(), source=skuAccess('productBarcode',user);
  const keys=['itemCode','colorName','sizeName','barcode'] as const;
  const view=(key:typeof keys[number])=>source.view(key)&&user.canViewField('productLabelLine',key);
  const columns=computed(()=>[
    ...keys.filter(view).map(dataIndex=>({title:labels[dataIndex],dataIndex,width:dataIndex==='barcode'?205:125,headerQuery:true})),
    {title:'操作',dataIndex:'choose',width:86,headerQuery:false,fixed:'right' as const},
  ]);
  const open=ref(false), busy=ref(false), total=ref(0), failed=ref(false), filtered=ref(false);
  const query=ref<SkuQuery>({pageNum:1,pageSize:PAGE_SIZE});
  const rows=shallowRef<SkuRecord[]>([]);
  let epoch=0;
  const chosen=(row:SkuRecord)=>props.lines.some(line=>line.skuId===row.id);
  const hasAvailable=computed(()=>rows.value.some(row=>!chosen(row)));
  function choose(selected:SkuRecord[]) {
    if (!readable()) return;
    const added=selected.filter(row=>!chosen(row)&&row.barcode);
    if (added.length+props.lines.length>100) return message.warning('每单最多 100 个规格，请逐行选入');
    emit('choose',added.map(row=>({
      skuId:row.id,skuVersion:row.version,barcode:row.barcode??undefined,quantity:1,
      ...(row.colorId && view('colorName') ? { colorId: row.colorId } : {}),
      ...(row.sizeId && view('sizeName') ? { sizeId: row.sizeId } : {}),
      itemCode:view('itemCode')?row.itemCode:undefined,colorName:view('colorName')?row.colorName:undefined,sizeName:view('sizeName')?row.sizeName:undefined,
    })));
  }
  async function page(n:number,size:number) {
    query.value.pageNum=n;query.value.pageSize=size;
    const session=captureSession(),token=++epoch;
    busy.value=true;rows.value=[];total.value=0;failed.value=false;
    filtered.value=!!(query.value.itemCode || query.value.barcode || query.value.headerFilters?.length);
    try {
      const {data}=await productBarcodeApi.page({...query.value,disabledFlag:false,barcodeApprovedFlag:true});
      if(token!==epoch||!isCurrentSession(session))return;
      rows.value=data.list;total.value=data.total;
    }catch(e){if(token===epoch&&isCurrentSession(session)){failed.value=true;errorReporter.captureError(e);}}
    finally{if(token===epoch)busy.value=false;}
  }
  function search(){void page(1,query.value.pageSize);}
  function reset(){query.value={pageNum:1,pageSize:PAGE_SIZE};search();}
  function close(){epoch++;open.value=false;busy.value=false;rows.value=[];}
  function showModal(){open.value=true;reset();}
  defineExpose({showModal});

  const rowAnchors = useReferenceAnchors();
  const { columns: sourceFields } = useReferenceFields({
    source: 'productBarcode', label: '条码规格', slot: 'id',
    rows: () => rows.value, id: (row) => row.id,
    enabled: () => readable() && source.view('itemId') && rowAnchors.visible('barcode', 'itemCode'),
  });

  function readable() {
    return open.value && !busy.value && !failed.value && user.hasPermission('product:label:query') &&
      user.canViewField('productLabel', 'lines') && user.canViewField('productLabelLine', 'skuId') && view('barcode');
  }
  const { columns: standardFields } = useStandardSources<SkuRecord>({
    rows: () => rows.value, ids: (row) => row, brand: false,
    read: (key) => key !== 'brandName' && view(key) && rowAnchors.visible(key),
    enabled: () => readable() && source.view('itemId'),
  });
</script>
