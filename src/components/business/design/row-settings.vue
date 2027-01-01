<template>
  <span v-if="(design && (design.rights.value.rows || design.rights.value.required && fields.length > 0)) || excel" class="detail-column-actions">
  <template v-if="excel">
    <a-dropdown :trigger="['click']">
      <a-button :loading="busy" :disabled="disabled">明细 Excel</a-button>
      <template #overlay>
        <a-menu>
          <a-menu-item v-if="canDownload" @click="download">导出已保存的动态列</a-menu-item>
          <a-menu-item v-if="canUpload" @click="file?.click()">导入到当前草稿</a-menu-item>
        </a-menu>
      </template>
    </a-dropdown>
    <input hidden ref="file" type="file" accept=".xlsx" @change="upload" />
  </template>
  <template v-if="design && (design.rights.value.rows || design.rights.value.required && fields.length > 0)">
    <a-button type="dashed" :disabled="disabled" @click="editor?.openEditor(fields.length ? undefined : anchor)">
      <template #icon><TableOutlined /></template>{{ fields.length ? '列设置' : '新增列' }}
    </a-button>
    <DesignTools embedded :key="group" ref="editor" :disabled="!!disabled" :section="group"
      :anchors="[{ value:anchor, label: rowLabel(design.resource, group) }]" />
  </template>
  </span>
</template>
<script setup lang="ts">
  import { ref, computed, inject, onBeforeUnmount } from 'vue';
  import isEqual from 'lodash/isEqual';
  import { TableOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { designKey, rowLabel } from './page-design';
  import DesignTools from './design-tools.vue';
  const props=defineProps<{group:string;disabled?:boolean;poGroups?: DetailRow[][]}>();
  const design=inject(designKey,undefined);
  const anchor=computed(()=> 'rows.' + props.group);
  const fields=computed(()=>design?.schema.value?.fields.filter(f => f.field.anchor===anchor.value) ?? []);
  const user=useUserStore();
  const editor=ref<InstanceType<typeof DesignTools>>();
  import { Modal, message } from 'ant-design-vue';
  import { getDownload,postRequest } from '/@/lib/axios';
  import { captureSession,isCurrentSession } from '/@/lib/session-response';
  import { modules } from './modules';
  import { sheetImportKey } from './row-import';
  import { mayEditCell, sheetKey, type DetailRow } from './row-columns';
  import type { Values } from './page-design';
  const propsGroup=computed(()=>props.group==='poRows'?'lines':props.group);
  const context=inject(sheetKey,undefined);
  const rememberImport = inject(sheetImportKey, undefined);
  const id=computed(()=>context && Reflect.get(context.current(),'id'));
  const meta=design && modules[design.resource];
  const canDownload=computed(()=>meta && user.hasPermission(meta.permission+':export'));
  const active = computed(() => fields.value.filter(v => v.field.active));
  const canUpload=computed(()=>meta && context?.writable(propsGroup.value) && user.hasPermission(meta.permission+':import') && active.value.some(v=>v.edit));
  // 发布后回读期间会暂存旧 schema。与明细列一同停用下载、导入和已经打开的确认框。
  const excel = computed(() => context && !design?.layoutStale?.value && active.value.length && id.value && (canDownload.value || canUpload.value));
  const file=ref<HTMLInputElement>(), busy=ref(false);
  const base=()=>{
    // 供应链接口以枚举名区分单据，页面路由使用短横线。
    const path = design?.resource === 'supplyFabricQuality' ? '/admin/supply/FabricQuality'
      : design?.resource === 'supplyAccessoryQuality' ? '/admin/supply/AccessoryQuality'
      : design?.resource === 'financeVoucher' ? '/admin/accounting/voucher'
      : design?.resource === 'personnelEmployee' ? '/admin/business/personnel/employees'
      : meta!.path.replace('/business/', '/admin/').replace(/\/list$/, '');
    return path + '/' + id.value + '/row-fields/';
  };
  function sheetParams() {
    const query: Record<string, string> = { section: props.group };
    const current = context?.current();
    if (design?.resource === 'productItem' && current) {
      const owner = Reflect.get(current, 'ownerSetId');
      if (owner) query.ownerSetId = owner;
      if (props.group === 'mappings') query.skuId = Reflect.get(current, 'skuId');
    }
    return query;
  }
  function download() {
    if (!excel.value || props.disabled || !canDownload.value) return;
    return getDownload(base()+'export',sheetParams());
  }
  let sequence = 0;
  onBeforeUnmount(() => { sequence++; });
  async function upload() {
    const saved=context?.current(),session=captureSession(),section=props.group, group=propsGroup.value;
    const selected=file.value?.files?.[0];
    if (file.value) file.value.value='';
    if(!selected || !saved || busy.value || !excel.value || props.disabled || !canUpload.value) return;
    const revision = design?.schema.value?.revision;
    const generation = design?.accessGeneration?.value;
    if (revision == null || !Number.isSafeInteger(revision) || revision < 0) return message.warning('请先刷新页面设置');
    const ticket = ++sequence;
    const rows: DetailRow[] = [...(Reflect.get(saved, group) ?? [])];
    // 仅已保存且能唯一定位的行可接收预览，新增空行不参与匹配。
    const byKey = new Map<string, DetailRow>();
    for (const row of rows) {
      const key = group === 'factories' ? row.factoryId : row.id;
      if (!key) continue;
      if (byKey.has(String(key))) return message.warning('明细主键重复，请重新打开后再导入');
      byKey.set(String(key), row);
    }
    const snapshot = () => JSON.stringify([
      id.value, Reflect.get(saved, 'version'), design?.schema.value?.revision, sheetParams(), Reflect.get(saved, group),
      props.poGroups?.map(lines => lines.map(line => rows.indexOf(line))),
    ]);
    const before = snapshot();
    const valid = () => {
      if (ticket !== sequence || !isCurrentSession(session) || generation !== design?.accessGeneration?.value ||
          saved !== context?.current() || section !== props.group ||
          props.disabled || !excel.value || !canUpload.value || before !== snapshot()) return false;
      const current = Reflect.get(saved, group) ?? [];
      return rows.every((row, index) => current[index] === row);
    };
    const endpoint = base() + 'import?' + new URLSearchParams(sheetParams());
    // 同一文件交由原单的只读预览接口复核。每次重建请求体，保留真实文件名和原始字节。
    const preview = () => {
      const form = new FormData();
      form.append('file', selected);
      return postRequest(endpoint, form);
    };
    busy.value=true;
    try {
      const {data}=await preview();
      if (!valid()) {
        if (ticket === sequence && isCurrentSession(session)) message.warning('草稿或权限已变化，请重新导入');
        return;
      }
      const reviewed = structuredClone(data) as Record<string, Values>;
      const patches=Object.entries(reviewed).filter(([,v])=>Object.keys(v).length);
      if (!patches.length) return message.info('没有可导入的值');
      let entries=patches.map(([key,patch])=>({row:byKey.get(key),patch}));
      if(entries.some(x=>!x.row)) return message.warning('明细已变化，请重新打开后再导入');
      if (section==='poRows') {
        const groups = props.poGroups;
        const members = groups?.flat() ?? [];
        const unique = new Set(members);
        if (!groups || unique.size !== members.length || entries.some(({row}) => !row || !unique.has(row)))
          return message.warning('PO 配码已变化，请重新导入');
        const next:typeof entries=[];
        for (const lines of groups) {
          const changes:Values={};
          for (const {row,patch} of entries) {
            if (!row || !lines.includes(row)) continue;
            for (const [code,value] of Object.entries(patch)) {
              if (JSON.stringify(value)===JSON.stringify(row.rowExtensions?.[code] ?? [])) continue;
              if (changes[code] && JSON.stringify(changes[code])!==JSON.stringify(value))
                return message.warning('同一 PO 配码行的多个尺码填写了不同值，请统一后重试');
              changes[code]=value;
            }
          }
          if (Object.keys(changes).length) lines.forEach(row=>next.push({row,patch:changes}));
        }
        if (!next.length) return message.info('没有变化');
        entries=next;
      }
      const permitted = () => {
        const fieldsByCode = new Map(active.value.map(item => [item.field.code, item]));
        return entries.every(({ row, patch }) => row && rows.includes(row) && Object.keys(patch).every(code => {
          const field = fieldsByCode.get(code);
          return field && mayEditCell(row, field, group, context?.original?.());
        }));
      };
      if (!permitted()) return message.warning('明细列权限已变化，请重新导入');
      Modal.confirm({title:'将 '+entries.length+' 条明细填入草稿？',content:'空白保留，#清空 会移除原值。请核对后保存单据。',okText:'填入草稿',
        onOk: async () => {
          if (busy.value) return;
          if (!valid() || !permitted()) {
            if (isCurrentSession(session)) message.warning('草稿或权限已变化，请重新导入');
            return;
          }
          busy.value = true;
          try {
            // 其他身份发布或撤权不会可靠地通知当前标签页，确认时重新核原单、明细、版本与权限。
            const verified = await preview();
            if (!valid() || !permitted() || !isEqual(verified.data, reviewed)) {
              if (isCurrentSession(session)) message.warning('草稿、预览结果或权限已变化，请重新导入');
              return;
            }
            // 先完整准备每行的独立副本，再一次性回填，避免 PO 配码共享数组或中途失败只填前几行。
            const ready = entries.map(({ row, patch }) => ({
              row: row!, values: { ...row!.rowExtensions, ...structuredClone(patch) },
            }));
            if ((design?.resource === 'annualPlan' || design?.resource === 'annualAllocation') &&
                !rememberImport?.(saved, revision, reviewed)) {
              message.warning('已有其他版本的导入，请重新打开单据');
              return;
            }
            ready.forEach(({ row, values }) => { row.rowExtensions = values; });
            message.success('已填入草稿，保存后生效');
          } catch {
            if (ticket === sequence && isCurrentSession(session)) message.warning('明细复核失败，请核对原单后重新导入');
          } finally {
            if (ticket === sequence) sequence++;
            busy.value = false;
          }
        },
      });
    } finally { busy.value=false; }
  }
</script>

<style scoped>
  .detail-column-actions { display:inline-flex; flex-wrap:wrap; align-items:center; gap:8px; vertical-align:middle; }
</style>
