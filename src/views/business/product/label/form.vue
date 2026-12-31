<template>
  <RecordPanel ref="panel" :open="open" :title="readError ? '条码打印单已保存' : original?.number || (original?'条码打印单':'新建条码打印单')" :busy="busy"
    :navigation="original ? navigation : undefined" :tracking-ready="!loading" :draft="draft" :dirty="dirty" :change-labels="changeLabels"
    :save-changes="editable && !blocked ? save : undefined" @close="close">
    <a-spin :spinning="busy">
      <a-alert v-if="readError" type="warning" :message="readError" show-icon />
      <section v-else-if="open && !loading" class="label-form" :inert="busy || undefined">
        <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
        <a-alert v-if="preview" type="success" message="模拟完成，仅预览正数行的标签与张数，未向打印机发送任务。" show-icon />
        <a-space v-if="original" wrap>
          <a-tag v-if="view('approved')" :color="original.approved?'success':'default'">{{ original.approved?'已审核':'未审核' }}</a-tag>
          <span v-if="view('printCount')">累计模拟 {{ original.printCount }} 次</span>
          <span v-if="view('printed') && original.approved">{{ original.printed?'本次审核后已模拟':'待首次模拟' }}</span>
        </a-space>
        <a-form layout="vertical" :model="draft" :disabled="busy" class="master">
          <a-form-item v-if="view('date')" label="制单日期" :required="write('date')">
            <a-date-picker v-model:value="draft.date" value-format="YYYY-MM-DD" :allow-clear="false" :disabled="!write('date')" />
          </a-form-item>
          <a-form-item v-if="view('remark')" label="备注">
            <a-input v-model:value="draft.remark" :maxlength="255" allow-clear :disabled="!write('remark')" />
          </a-form-item>
        </a-form>
        <InlineFields :disabled="busy || !editable" :unsaved="dirty" />
        <details v-if="original?.history?.length && user.hasPermission('support:dataChangeLog:query') && view('updateTime') && view('approved') && view('printCount')">
          <summary>近期操作（最多 50 条）</summary>
          <div v-for="(entry,index) in original.history" :key="index">{{ entry.time }} · {{ entry.operation }}</div>
        </details>
        <template v-if="view('lines')">
          <RecordTable
            @column-visibility="rowAnchors.changed"
            :key="preview?'preview':'lines'" :table-id="preview?TABLE_ID_CONST.BUSINESS.PRODUCT_LABEL_PREVIEW:TABLE_ID_CONST.BUSINESS.PRODUCT_LABEL_LINES"
            :columns="[...columns, ...sourceFields, ...standardFields]" :data-source="visibleLines" :row-key="rowKey" size="small" bordered :scroll="{x:'max-content',y:'42vh'}" :pagination="false">
            <template #action>
              <strong>{{ preview?'标签预览':'打印明细' }}</strong>
              <span v-if="lineView('quantity')">{{ visibleLines.length }} 行，共 {{ total }} 张</span>
              <a-button v-if="canPick" :disabled="busy || draft.lines.length>=100" type="primary" @click="picker?.showModal()">选择条码</a-button>
              <template v-if="write('lines') && draft.lines.some(quantityEditable)">
                <a-input-number v-model:value="batch" :min="0" :max="99999" :precision="0" aria-label="统一张数" />
                <a-button :disabled="busy || batch == null" @click="fill">统一设量</a-button>
              </template>
              <RowSettings v-if="!preview" group="lines" :disabled="busy || dirty" />
              <a-input v-if="translate" v-model:value="notes" placeholder="服饰备注（可选）" :maxlength="100" allow-clear @change="translations={}" />
            </template>
            <template #bodyCell="{column,record,text}">
              <RowCell v-if="column.dynamic" :item="column.dynamic" group="lines" :rows="[record]" :editable="!busy && write('lines')" />
              <a-input-number v-else-if="column.dataIndex==='quantity' && quantityEditable(record)" v-model:value="record.quantity"
                :min="0" :max="99999" :precision="0" :disabled="busy" aria-label="打印数量" />
              <a-button v-else-if="column.dataIndex==='remove' && removable(record)" type="link" danger :disabled="busy" @click="remove(record)">移除</a-button>
              <template v-else-if="column.dataIndex==='translation' && record.skuId">
                <span v-if="translations[record.skuId]">{{ translations[record.skuId] }}</span>
                <a-button v-else type="link" :disabled="busy" @click="resolveSize(record)">查看译文</a-button>
              </template>
              <a-qrcode v-else-if="column.dataIndex==='code' && record.barcode" :value="record.barcode" :size="88" :bordered="false" />
              <template v-else>{{ text }}</template>
            </template>
          </RecordTable>
          <BarcodePicker v-if="canPick" ref="picker" :lines="draft.lines" @choose="chooseLines" />
        </template>
      </section>
    </a-spin>
    <template #footer="{close:request}">
      <a-space wrap>
        <a-button :disabled="busy" @click="request()">{{ editable?'取消':'关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="busy" :disabled="!dirty || !!blocked" @click="save">保存</a-button>
        <template v-for="key in available" :key="key">
          <a-popconfirm :title="confirmation(key)" :disabled="dirty || busy" @confirm="act(key)">
            <a-button :type="key==='print'?'primary':'default'" :danger="['clear','remove'].includes(key)" :disabled="dirty || busy">{{actions[key]}}</a-button>
          </a-popconfirm>
        </template>
        <span v-if="dirty && original">操作前请先保存</span>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { separateSources, useStandardSources } from '/@/components/business/product/sku/standard-sources';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import { labelApi } from '/@/api/business/product/label/label-api';
  import { sizeTranslateApi } from '/@/api/business/product/size-translate/size-translate-api';
  import { actions, headings, lineHeadings, eligible, linePatch, type Action, type Draft, type Line, type Sheet, type SourceLine } from '/@/api/business/product/label/label-model';
  import { skuAccess } from '/@/components/business/product/sku/access';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import BarcodePicker from '/@/views/business/product/label/components/barcode-picker.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { refreshSaved } from '../refresh-saved';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';

  defineProps<{navigation?:RecordNavigation}>();
  const emit=defineEmits<{reloadList:[id?:Id]}>();
  const user=useUserStore(), source=skuAccess('productBarcode',user);
  const inline=useInlineFields('productLabel'), dynamic=useRowColumns(inline.design);
  const open=ref(false),busy=ref(false),loading=ref(false),preview=ref(false);
  const panel=shallowRef<InstanceType<typeof RecordPanel>>(),picker=shallowRef<InstanceType<typeof BarcodePicker>>();
  const original=shallowRef<Sheet>();
  const draft=ref<Draft & Partial<Sheet> & {lines:Line[]}>({lines:[]});
  const batch=ref(1), notes=ref(''), translations=ref<Record<string,string>>({});
  const changeLabels={...headings,lines:'打印明细'};
  const view=(key:string)=>user.canViewField('productLabel',key);
  const lineView=(key:string)=>user.canViewField('productLabelLine',key);
  const can=(action:string)=>user.hasPermission('product:label:'+action);
  const readError=ref(''), blocked=ref('');
  const canQuery=()=>user.permissionsReady && can('query') && user.hasPermission('product:barcode:query') &&
    canQueryItem(user) && user.canViewField('productItem','skus');
  const editable=computed(()=>open.value && !loading.value && !readError.value && canQuery() && (original.value ? original.value.approved===false && can('update') : can('add')));
  const write=(key:string)=>editable.value && view(key) && user.canEditField(original.value?'productLabel':'productLabelCreate',key);
  provideRowSheet(()=>draft.value,write,()=>original.value);
  const lineWrite=(key:string,create:boolean)=>lineView(key)&&user.canEditField(create?'productLabelLineCreate':'productLabelLine',key);
  const sourceRead=computed(()=>lineView('skuId')&&lineView('barcode')&&source.view('barcode'));
  const activeRead=computed(()=>sourceRead.value&&source.view('disabledFlag')&&source.view('barcodeApprovedFlag'));
  const canPick=computed(()=>write('lines')&&activeRead.value&&lineWrite('skuId',true)&&lineWrite('quantity',true));
  const quantityEditable=(row:Line)=>write('lines')&&lineWrite('quantity',!row.id);
  const removable=(row:Line)=>write('lines')&&(!row.id || (lineWrite('skuId',false)&&lineWrite('quantity',false)));
  const rowKey=(row:Line)=>row.id??row.skuId;
  const visibleLines=computed(()=>preview.value?draft.value.lines.filter(r=>(r.quantity??0)>0):draft.value.lines);
  const total=computed(()=>visibleLines.value.reduce((n,r)=>n+(r.quantity??0),0));
  const translate=computed(()=>preview.value && lineView('sizeName') && source.view('sizeName') && ['resolve','query'].every(k=>user.hasPermission('product:sizeTranslate:'+k)));
  const columns=computed(()=>[
    ...(preview.value&&lineView('barcode')?[{dataIndex:'code',title:'扫码预览',width:110,headerQuery:false}]:[]),
    ...(Object.keys(lineHeadings) as (keyof typeof lineHeadings)[]).filter(key=>lineView(key)&&(key==='quantity'||source.view(key)))
      .map(dataIndex=>({dataIndex,title:lineHeadings[dataIndex],width:dataIndex==='barcode'?192:124})),
    ...(translate.value?[{dataIndex:'translation',title:'尺码译文',width:160,headerQuery:false}]:[]),
    ...dynamic.columns('lines'),
    ...(write('lines')?[{dataIndex:'remove',title:'操作',width:80,headerQuery:false}]:[]),
  ]);
  const available=computed(()=>(Object.keys(actions) as Action[]).filter(key=>{
    const row=original.value;
    if(!row || blocked.value || !canQuery() || !can(key)||!eligible(row,key)||!view('lines')||!sourceRead.value)return false;
    if(key==='remove'||key==='revoke')return true;
    if(key==='clear')return user.canEditField('productLabel','lines')&&lineWrite('quantity',false);
    return activeRead.value && lineView('quantity') && (key==='approve' || view('printCount'));
  }));
  function confirmation(key:Action){
    if(key==='clear')return '将本单所有打印数量清零，保留条码和明细扩展？';
    if(key==='print'||key==='reprint')return '模拟生成 '+total.value+' 张标签并记录次数，不发送到设备？';
    return '确认'+actions[key]+'当前打印单？';
  }
  function fill(){for(const row of draft.value.lines)if(quantityEditable(row))row.quantity=batch.value;}
  function remove(row:Line){draft.value.lines=draft.value.lines.filter(r=>rowKey(r)!==rowKey(row));}
  const patch=computed(()=>{
    const old=original.value, current=draft.value, body:Draft={};
    if(write('date')&&old?.date!==current.date)body.date=current.date;
    if(write('remark')&&(old?.remark??'')!==(current.remark??''))body.remark=current.remark??'';
    if(write('lines')){
      const rows=linePatch(current.lines,old?.lines??[],(r,b,o)=>dynamic.patch('lines',r,b,o));
      if(rows)body.lines=rows;
    }
    return body;
  });
  // 新建时默认日期要随单提交，判断修改则以初始化后的草稿为准。
  const initial=ref('');
  const dirty=computed(()=>open.value && editable.value && (inline.dirty.value ||
    (original.value ? Object.keys(patch.value).length>0 : draftValue(draft.value)!==initial.value)));
  let epoch=0;
  let changed=false;
  function close(){
    sourceIds.value = new Map();
    epoch++;open.value=false;busy.value=false;loading.value=false;
    if(changed){changed=false;emit('reloadList');}
  }
  onBeforeUnmount(()=>{epoch++;});
  function requestClose(){return open.value?(panel.value?.requestClose()??Promise.resolve(false)):Promise.resolve(true);}
  async function hydrateSheet(row?:Sheet, retain=false) {
    original.value=row;
    draft.value={
      id:row?.id,version:row?.version,date:row?row.date:dayjs().format('YYYY-MM-DD'),remark:row?.remark,
      lines: prepareLines(row?.lines ?? []),
    };
    initial.value=row?'':draftValue(draft.value);
    loading.value=false;
    await inline.load(row?.id,row?.version,false,row,editable.value,retain);
  }
  async function showModal(id?:Id) {
    if (busy.value || !canQuery())return;
    readError.value='';blocked.value='';
    const session=captureSession(),token=++epoch;
    busy.value=true;loading.value=true;preview.value=false;open.value=true;
    notes.value='';translations.value={};batch.value=1;original.value=undefined;
    try{
      const row=id?(await labelApi.detail(id)).data:undefined;
      if(token!==epoch||!isCurrentSession(session))return;
      if(!canQuery() || (id && row?.id!==id))throw new Error('未取得当前打印单，请刷新后重试');
      await hydrateSheet(row);
    }catch(e){if(token===epoch&&isCurrentSession(session)){errorReporter.captureError(e);close();}}
    finally{if(token===epoch){busy.value=false;loading.value=false;}}
  }
  function failure(e:unknown) {
    errorReporter.captureError(e);
    message.warning('操作未确认成功，请刷新列表核对单据和模拟次数后再操作。');
  }
  async function save(){
    if(busy.value||!dirty.value||blocked.value||!editable.value)return false;
    busy.value=true;
    const session=captureSession(),token=epoch;
    try{
      if(!inline.validate())return;
      if(write('date')&&!draft.value.date)return message.warning('请填写制单日期');
      if(write('lines')){
        if(!draft.value.lines.length)return message.warning('请选择条码');
        if(draft.value.lines.some(r=>quantityEditable(r)&&(!Number.isInteger(r.quantity)||r.quantity!<0||r.quantity!>99999)))return message.warning('每行数量应为 0 至 99999 的整数');
        const issue=dynamic.missing(draft.value,original.value,write);
        if(issue)return message.warning(issue.message);
      }
      const body=inline.attach(patch.value), old=original.value;
      const restore=panel.value?.captureScroll?.();
      let id=old?.id;
      if(old)await labelApi.update({...body,id:old.id,version:old.version});
      else id=(await labelApi.create(body))?.data;
      const current=()=>token===epoch&&open.value&&isCurrentSession(session);
      if(!current())return false;
      message.success('打印单已保存');
      return await reloadSheet(id,old?.version,current,restore);
    }catch(e){
      if(token===epoch&&isCurrentSession(session)){
        const {code}=readSaveFailure(e);
        if(!code||code===30004)blocked.value='保存结果未明，请关闭后刷新列表核对再操作。';
        else if([30038,30002,30005].includes(code))blocked.value='打印单或权限已变化，请关闭后刷新核对。';
        errorReporter.captureError(e);
      }
      return false;
    }
    finally{if(token===epoch)busy.value=false;}
  }
  async function reloadSheet(id: Id | undefined, previousVersion: number | undefined, current: () => boolean, restore?: () => Promise<void>) {
    changed = false;
    emit('reloadList',id);
    return refreshSaved<Sheet>({
      id, previousVersion, current, canQuery, restore, panel: panel.value, extra: inline,
      read: async (key) => (await labelApi.detail(key)).data,
      apply: (row) => hydrateSheet(row,true),
      unavailable: (reason) => {
        readError.value = reason;
        original.value = undefined;
        sourceIds.value = new Map();
        draft.value = {lines:[]};
        translations.value = {};
        notes.value = '';
      },
    });
  }
  async function act(action:Action){
    const row=original.value;
    if(!row||busy.value||dirty.value||!available.value.includes(action))return;
    busy.value=true;
    const session=captureSession(),token=epoch;
    try{
      const restore=action==='clear' ? panel.value?.captureScroll?.() : undefined;
      const {data}=await labelApi[action]({id:row.id,version:row.version});
      const current=()=>token===epoch&&open.value&&isCurrentSession(session);
      if(!current())return;
      message.success(actions[action]+'成功');
      if(action==='clear'){
        await reloadSheet(row.id,row.version,current,restore);
        return;
      }
      changed=true;
      if(!data){close();return;}
      original.value=data;
      draft.value={date:data.date,remark:data.remark,lines:prepareLines(data.lines ?? [])};
      preview.value=true;translations.value={};
      await inline.load(data.id,data.version,false,data,false);
    }catch(e){if(token===epoch&&isCurrentSession(session))failure(e);}
    finally{if(token===epoch)busy.value=false;}
  }
  async function resolveSize(row:Line) {
    if(!row.skuId||!translate.value||busy.value)return;
    const session=captureSession(),token=epoch,input=notes.value;
    busy.value=true;
    try {
      const {data}=await sizeTranslateApi.resolve({skuId:row.skuId,clothingNotes:input||undefined});
      if(token===epoch&&isCurrentSession(session)&&input===notes.value)translations.value[row.skuId]=data?.translation||'无匹配译文';
    }catch(e){if(token===epoch&&isCurrentSession(session))errorReporter.captureError(e);}
    finally{if(token===epoch)busy.value=false;}
  }
  defineExpose({open,busy,showModal,requestClose});

  // 标准档案标识单独索引，草稿、动态明细和打印内容仍按原条码与明细主键处理。
  const sourceIds = shallowRef(new Map<Id, Pick<SourceLine, 'colorId' | 'sizeId'>>());
  function prepareLines(lines: readonly SourceLine[], append = false) {
    const map = append ? new Map(sourceIds.value) : new Map<Id, Pick<SourceLine, 'colorId' | 'sizeId'>>();
    const output = lines.map((line) => {
      const { ids, draft: business } = separateSources(line);
      if (line.skuId) map.set(line.skuId, ids);
      return business;
    });
    sourceIds.value = map;
    return JSON.parse(JSON.stringify(output)) as Line[];
  }
  function chooseLines(lines: SourceLine[]) {
    if (!canPick.value || busy.value || !open.value || blocked.value) return;
    draft.value.lines.push(...prepareLines(lines, true));
  }
  const rowAnchors = useReferenceAnchors();
  const { columns: standardFields } = useStandardSources<Line>({
    rows: () => visibleLines.value, ids: (row) => row.skuId ? sourceIds.value.get(row.skuId) : undefined,
    brand: false, read: (key) => key !== 'brandName' && lineView(key) && source.view(key) && rowAnchors.visible(key),
    enabled: () => open.value && !loading.value && !readError.value && canQuery() && view('lines') && sourceRead.value && source.view('itemId'),
  });
  const { columns: sourceFields } = useReferenceFields({
    source: 'productBarcode', label: '条码规格', slot: 'skuId',
    rows: () => visibleLines.value, id: (row) => row.skuId,
    enabled: () => open.value && !loading.value && !readError.value && canQuery() && view('lines') && sourceRead.value &&
      source.view('itemId') && rowAnchors.visible('barcode', 'itemCode'),
  });
</script>

<style scoped>
  .label-form {display:grid;gap:12px;min-width:0;grid-template-columns:minmax(0,1fr)}
  .master {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(215px,100%),1fr));gap:12px}
  .master :deep(.ant-form-item) {margin-bottom:0}
  .master :deep(.ant-picker) {width:100%}
</style>
