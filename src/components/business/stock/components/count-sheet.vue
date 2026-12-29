<template>
  <a-button v-if="canPrint" :disabled="disabled || !documentRow?.id" :loading="printing" @click="print">打印盘点表</a-button>
  <a-button v-if="canExport" v-privilege="'stock:count:export'" :disabled="disabled || !draft" :loading="downloading" @click="download">
    下载实盘表
  </a-button>
  <a-button v-if="canImport" v-privilege="'stock:count:workbook'" :disabled="disabled || !draft" @click="importer?.open()">回写实盘表</a-button>
  <ExcelImport
    v-if="canImport && draft && workbook"
    :key="[user.permissionVersion, documentRow?.id, documentRow?.version].join('-')"
    ref="importer"
    title="回写实盘数量 · 保留原单号、版本、明细标识和批次，填写全部行"
    :api="workbook"
    :columns="columns"
    @success="emit('saved')"
  />
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { countApi, type CountEntry } from '/@/api/business/stock/count-api';
  import { can, canView, canWrite, type DocumentRow } from '/@/api/business/stock/stock-api';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';

  const props = defineProps<{ documentRow?: DocumentRow; disabled: boolean }>();
  const emit = defineEmits<{ saved: [] }>();
  const user = useUserStore();
  const importer = ref<{ open(): void }>();
  const printing = ref(false),
    downloading = ref(false);
  const accessible = computed(
    () => can('count', 'query') && ['lines', 'status', 'number', 'quantity', 'warehouseId', 'lotId'].every((key) => canView('count', key))
  );
  const canPrint = computed(() => accessible.value && can('count', 'print'));
  const canExport = computed(() => accessible.value && can('count', 'export'));
  const canImport = computed(() => accessible.value && can('count', 'import') && can('count', 'workbook') && canWrite('count', 'quantity', false));
  const draft = computed(() => props.documentRow?.id && props.documentRow.status === 'DRAFT' && !props.documentRow.manualEditLocked);
  const workbook = computed(() => (props.documentRow?.id ? countApi.workbook(props.documentRow.id) : undefined));
  const columns: ExcelImportColumn<CountEntry>[] = [
    { field: 'number', title: '盘点单号' },
    { field: 'version', title: '版本' },
    { field: 'rowKey', title: '明细标识', width: 215 },
    { field: 'lot', title: '库存批次', width: 210 },
    { field: 'quantity', title: '实盘数量' },
  ];
  async function download() {
    if (props.disabled || downloading.value || !canExport.value || !draft.value || !workbook.value) return;
    downloading.value = true;
    try {
      await workbook.value.downloadTemplate();
    } catch {
      errorReporter.captureError(new Error('实盘工作簿下载失败'));
    } finally {
      downloading.value = false;
    }
  }

  let active = true;
  onBeforeUnmount(() => {
    active = false;
  });
  async function print() {
    const row = props.documentRow;
    if (!canPrint.value || !row?.id || props.disabled || printing.value) return;
    const session = captureSession();
    const permissions = user.permissionVersion;
    printing.value = true;
    try {
      const doc = await countApi.print(row.id);
      if (!active || !isCurrentSession(session) || permissions !== user.permissionVersion || !canPrint.value || props.disabled) return;
      if (doc.id !== props.documentRow?.id || doc.version !== props.documentRow?.version || !doc.lines?.length) {
        message.warning('盘点单已变化或没有可打印明细，请刷新');
        return;
      }
      printSheet(doc);
    } catch {
      errorReporter.captureError(new Error('盘点表打印失败'));
    } finally {
      printing.value = false;
    }
  }

  // 独立页面只写入本次授权内容，避免打印后台页面、遮罩及未保存输入。
  function printSheet(doc: DocumentRow) {
    const frame = document.createElement('iframe');
    frame.title = '盘点表打印';
    frame.style.cssText = 'position:fixed;left:-200vw;width:1px;height:1px;border:0';
    document.body.append(frame);
    const remove = () => frame.remove();
    try {
      const page = frame.contentDocument;
      const target = frame.contentWindow;
      if (!page || !target) throw new Error('无法打开打印窗口');
      page.title = '库存盘点表';
      const style = page.createElement('style');
      style.textContent =
        '@page {size:A4 landscape; margin:12mm} body{font:10pt/1.5 sans-serif} table{width:100%;border-collapse:collapse} td,th{padding:5px;border:1px solid;overflow-wrap:anywhere} tr{break-inside:avoid} td:last-child{width:30mm}';
      page.head.append(style);
      const header = page.createElement('h2');
      header.textContent = ['库存盘点表', doc.number, doc.warehouseName, canView('count', 'date') && doc.date].filter(Boolean).join('　');
      const table = page.createElement('table');
      const titles = table.createTHead().insertRow();
      const body = table.createTBody();
      const displayed = [
        ['lotId', '库存批次', 'lotName'],
        ['materialId', '物料', 'materialName'],
        ['styleId', '款号', 'styleName'],
        ['color', '颜色'],
        ['spec', '规格'],
        ['size', '尺码'],
        ['binId', '货位', 'binName'],
        ['unit', '单位'],
        ['bookQuantity', '账面数'],
        ['quantity', '实盘数'],
        ['difference', '差异'],
      ].filter(([key]) => canView('count', key) && doc.lines?.some((line) => canView('count', key, line)));
      for (const title of ['序号', ...displayed.map(([, title]) => title), '复盘记录']) {
        const cell = page.createElement('th');
        cell.textContent = title;
        titles.append(cell);
      }
      doc.lines?.forEach((line, index) => {
        const row = body.insertRow();
        row.insertCell().textContent = String(index + 1);
        for (const [key, , label] of displayed) {
          const value = canView('count', key, line) ? line[label ?? key] : undefined;
          row.insertCell().textContent =
            typeof value === 'string' ? (['bookQuantity', 'quantity', 'difference'].includes(key) ? displayDecimal(value) : value) : '';
        }
        row.insertCell();
      });
      const sign = page.createElement('p');
      sign.textContent = '盘点人 __________________　　复核人 __________________　　日期 __________________';
      page.body.append(header, table, sign);
      target.addEventListener('afterprint', remove, { once: true });
      target.print();
      if (frame.isConnected) window.setTimeout(remove, 60000);
    } catch (error) {
      remove();
      throw error;
    }
  }
</script>
