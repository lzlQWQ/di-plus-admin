<template>
  <a-button v-if="searchable.length || base" type="link" @click="show"><SettingOutlined />筛选设置</a-button>
  <a-modal v-if="open" v-model:open="open" title="筛选设置" :width="660" :mask-closable="false" :closable="!busy" :keyboard="!busy" @cancel="open=false">
    <a-alert v-if="blocked" type="warning" show-icon message="已发布，未能读取最新设置。请关闭后重新打开。" />
    <div class="preset-body" :inert="busy || blocked">
      <div class="preset-bar">
        <a-radio-group v-if="companyAllowed" :value="company" button-style="solid" :disabled="busy" @change="changeScope($event.target.value)">
          <a-radio-button :value="false">个人默认</a-radio-button>
          <a-radio-button :value="true">全公司默认</a-radio-button>
        </a-radio-group>
        <strong v-else>个人默认</strong>
        <a-button type="link" @click="capture">使用当前条件</a-button>
      </div>
      <span class="hint">{{company ? '仅对未设置个人默认的同事生效。人员条件按各自账号匹配。' : '个人设置仅保存在本浏览器，优先于公司默认。重置查询仅临时清空。'}}</span>
      <div v-if="base && Object.keys(draft.base ?? {}).length" class="preset-bar">
        <span>单据条件 · {{baseLabels}}</span>
        <a-button size="small" @click="draft.base={}">移除单据条件</a-button>
      </div>
      <a-input v-if="searchable.length > 6" v-model:value="keyword" allow-clear placeholder="查找人员、主表或明细字段" />
      <div class="preset-table">
        <div v-if="searchable.length" class="preset-line heading"><span>固定到筛选栏</span><span>打开页面时的默认值</span></div>
        <div v-for="{item, selfAllowed} of matches" :key="item.field.code" class="preset-line">
          <a-checkbox :checked="draft.pins.includes(item.field.code)" @change="pin(item.field.code,$event.target.checked)">{{item.field.name}}</a-checkbox>
          <a-checkbox v-if="company && personField(item.field)" :checked="selfAllowed && !!draft.values[item.field.code]?.includes('@me')"
            :disabled="!selfAllowed" :title="selfAllowed ? undefined : '本人不在当前可选人员范围内'"
            @change="draft.values[item.field.code]=$event.target.checked ? ['@me'] : []">本人</a-checkbox>
          <FieldInput v-else :item="item" :aria-label="item.field.name+'默认值'" filter v-model:value="draft.values[item.field.code]" />
        </div>
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="open=false">取消</a-button>
        <a-button type="primary" :loading="busy" :disabled="blocked" @click="save">{{company ? '发布公司默认' : '保存个人默认'}}</a-button>
        <a-button v-if="personal && !company" :disabled="busy || blocked" @click="restore">恢复公司默认</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { SettingOutlined } from '@ant-design/icons-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import FieldInput from './field-input.vue';
  import { useDesign, filterValues, activePreset, canFilterSelf, personField, type FilterPreset } from './page-design';
  import { modules } from './modules';
  const props=defineProps<{base?: Record<string,string>}>();
  const emit=defineEmits<{apply:[base:Record<string,string>]}>();
  const {resource,schema,searchable,rights,personal,defaults,filters,configure,publish,savePersonal,designing}=useDesign();
  const companyAllowed=computed(()=> rights.value.layout && rights.value.publish && modules[resource].source===resource && !designing.value);
  const keyword=ref(''),open=ref(false),busy=ref(false),company=ref(false);
  const blocked=ref(false);
  const matches=computed(()=>searchable.value.filter(f=>f.field.name.includes(keyword.value.trim()))
    .map(item=>({item, selfAllowed:company.value && canFilterSelf(item)})));
  const draft=ref<FilterPreset>({pins:[],values:{}});
  const names: Record<string,string> = {
    status: '状态', requestType: '申购类型', sourceType: '来源类型', inspectionType: '检验方式',
    keyword: '单号关键词', shop: '店铺', po: 'PO', beginDate: '开单起始日', startDate: '开单起始日', endDate: '开单截止日',
    ...(resource === 'orderTask' ? { number: '任务单号', dueStart: '截止日期起', dueEnd: '截止日期止' } : {}),
    ...(resource === 'finishedInspection' ? { startDate: '送检起始日', endDate: '送检截止日' } : {}),
    ...(resource === 'financeImportBill' ? { number: '进口单号', voyage: '船名航次或航班' } : {}),
    ...(resource === 'mpsSample' ? { keyword: '样衣单号', kind: '借还类型', startDate: '业务起始日', endDate: '业务截止日' } : {}),
    ...(resource === 'qualityPlan' ? { keyword: '方案名称', kind: '方案类型', published: '发布状态' } : {}),
    ...(resource === 'supplySchedule' ? { scheduleLocked: '锁排', startDate: '排产起始日', endDate: '排产截止日' } : {}),
  };
  const baseLabels=computed(()=>Object.keys(draft.value.base??{}).map(k=>names[k]).join('、'));
  let revision: number | undefined;
  function capture() {
    draft.value.values=filterValues(searchable.value,filters.value);
    if(company.value) {
      for(const {field} of searchable.value) if(personField(field) && draft.value.values[field.code]?.length) {
        if(!draft.value.values[field.code].includes('@me')) message.info('指定人员不共享，请勾选本人或留空');
        draft.value.values[field.code]=draft.value.values[field.code].filter(v=>v==='@me');
      }
    }
    draft.value.base={...props.base};
  }
  function changeScope(value:boolean) {
    company.value=value;
    draft.value=activePreset(value ? schema.value?.appearance.preset : defaults.value,searchable.value);
    keyword.value='';
  }
  function show(){
    if (busy.value) return;
    blocked.value=false;
    revision=schema.value?.revision;
    changeScope(false);
    capture();
    open.value=true;
  }
  function pin(key:string,checked:boolean){
    draft.value.pins=checked ? [...draft.value.pins,key] : draft.value.pins.filter(k=>k!==key);
  }
  async function apply(){
    const session=captureSession();
    draft.value=activePreset(company.value ? schema.value?.appearance.preset : defaults.value,searchable.value);
    if (company.value && personal.value) {
      message.info('当前仍使用个人默认');
      return;
    }
    filters.value=activePreset(defaults.value,searchable.value).values;
    await nextTick();
    if (isCurrentSession(session) && open.value) emit('apply',{...defaults.value.base});
  }
  async function restore(){
    if (busy.value || blocked.value || !open.value || company.value) return;
    busy.value=true;
    try {savePersonal(); await apply(); message.success('已恢复公司默认');} catch { message.error('无法访问浏览器存储'); }
    finally {busy.value=false;}
  }
  watch(schema,(value,previous)=>{
    if (!value || (!busy.value && value.revision!==previous?.revision)) {
      open.value=false;
      draft.value={pins:[],values:{}};
    }
  });
  watch(()=>schema.value?.revision,async (value,prior)=>{
    if(value!==undefined && prior===undefined && (Object.keys(defaults.value.values).length || Object.keys(defaults.value.base??{}).length)){
      await nextTick();
      emit('apply',defaults.value.base??{});
    }
  },{immediate:true});
  async function save(){
    if (!open.value || blocked.value || busy.value) return;
    const session=captureSession();
    const preset={...draft.value,values:filterValues(searchable.value,draft.value.values)};
    if(preset.pins.length>20 || Object.keys(preset.values).length>20 || JSON.stringify(preset.values).length>6000){
      message.warning('固定项和默认条件各限 20 项，请精简筛选内容');
      return;
    }
    busy.value=true;
    try {
      if(company.value){
        if(!companyAllowed.value) return;
        const {data}=await configure();
        if (!isCurrentSession(session) || !open.value || !companyAllowed.value) return;
        if(data.page.revision!==revision){message.warning('页面已更新，请刷新后重新设置');return;}
        data.page.appearance.preset=preset;
        const latest=await publish(data.page);
        if (!isCurrentSession(session) || !open.value || !companyAllowed.value) return;
        if (!latest) {blocked.value=true; return;}
        revision=latest.page.revision;
      } else { savePersonal(preset); message.success('已保存个人默认'); }
      await apply();
    } catch { message.error('未能保存筛选设置，请检查权限或浏览器存储'); }
    finally {busy.value=false;}
  }
</script>
<style scoped>
  .preset-body {display:grid;gap:12px;min-width:0;}
  .preset-bar {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;}
  .hint {font-size:13px;opacity:.8;}
  .preset-table {max-height:48vh;overflow:auto;}
  .preset-line {display:grid;grid-template-columns:minmax(100px,2fr) minmax(120px,3fr);align-items:center;gap:12px;padding:9px 4px;border-bottom:1px solid var(--di-line);overflow-wrap:anywhere;}
  .preset-line > :last-child {width:100%;min-width:0;}
  .heading {font-weight:600;}
</style>
