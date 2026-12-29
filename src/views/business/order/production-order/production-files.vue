<template>
  <a-button v-if="columns.length" v-privilege="'order:productionorder:import'" :disabled="blocked" @click="openImport">导入订单 BOM</a-button>
  <ExcelImport
    v-if="columns.length"
    ref="editor"
    title="追加生产订单 BOM"
    :guidance="guidance"
    :columns="columns"
    :api="bomImport"
    @success="emit('reload')"
  />
  <a-button v-if="canPrint" v-privilege="'order:productionorder:export'" :disabled="!ready" :loading="loading && !sheets.length" @click="load(false)">
    <PrinterOutlined />二维码 / 打印{{ targets.length > 1 ? ' · ' + targets.length : '' }}
  </a-button>
  <a-modal v-if="sheets.length" open title="生产订单打印预览" :width="890" :closable="!loading" :mask-closable="false" @cancel="close">
    <div ref="paper" class="preview">
      <article v-for="sheet in sheets" :key="sheet.number">
        <header>
          <div>
            <h2>生产订单 · {{ sheet.number }}</h2>
            <p v-for="[name, value] in sheet.facts" :key="String(name)">{{ name }} · {{ value }}</p>
          </div>
          <QRCode :value="sheet.number" type="svg" :bordered="false" color="#000" bg-color="#fff" :size="105" />
        </header>
        <div v-if="sheet.rows.length" class="lines" role="table" aria-label="生产订单配码">
          <div class="heading" role="rowgroup">
            <div class="line" role="row">
              <strong v-for="title in sheet.titles" :key="title" role="columnheader">{{ title }}</strong>
            </div>
          </div>
          <div v-for="(row, index) in sheet.rows" :key="index" class="line" role="row">
            <span v-for="(cell, i) in row" :key="i" role="cell">{{ cell }}</span>
          </div>
        </div>
      </article>
    </div>
    <template #footer>
      <a-space wrap>
        扫码可读取生产单号。保存 PDF 时在打印窗口选择“另存为 PDF”。
        <a-button :disabled="loading" @click="close">关闭</a-button>
        <a-button type="primary" :loading="loading" :disabled="!ready" @click="load(true)">打印 / 保存 PDF</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, onBeforeUnmount, watch } from 'vue';
  import { message, QRCode } from 'ant-design-vue';
  import { PrinterOutlined } from '@ant-design/icons-vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import { bomColumns, bomImport, productionPrint, printContent } from '/@/api/business/order/production-files';
  import type { Order } from '/@/api/business/order/order-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ target?: Order; targets: Order[]; blocked: boolean }>();
  const emit = defineEmits<{ reload: [] }>();
  const user = useUserStore();
  const columns = computed(() => bomColumns(user));
  const editor = ref<{ open: () => void }>();
  const guidance = ref('');
  function openImport() {
    if (!columns.value.length || props.blocked) return;
    const row = props.target;
    const hint =
      row?.status === 'DRAFT' && row.orderNo && row.version != null
        ? '当前草稿为 ' + row.orderNo + '，版本 ' + row.version + '。'
        : '请先在列表选中草稿查看版本。';
    guidance.value = hint + '文件中每行填写同一生产单号和版本。以文件中的单据为准，整批追加且不覆盖已有用料。';
    if (columns.value.some((c) => c.field === 'newMaterialName'))
      guidance.value += '已启用补建缺料时，新料须填齐末四列。需自动发号时物料编码填 [自动编码]。';
    editor.value?.open();
  }

  const canPrint = computed(
    () =>
      ['query', 'export'].every((k) => user.hasPermission('order:productionorder:' + k)) &&
      ['orderNo', 'status'].every((k) => user.canViewField('productionOrder', k))
  );
  const ready = computed(
    () => !props.blocked && canPrint.value && props.targets.length > 0 && props.targets.every((row) => !!row.id && !!row.orderNo)
  );
  const paper = ref<HTMLElement>();
  type Sheet = NonNullable<ReturnType<typeof printContent>>;
  const sheets = ref<Sheet[]>([]);
  const loading = ref(false);
  let generation = 0;
  function close() {
    generation++;
    sheets.value = [];
  }
  watch([ready, () => props.targets, () => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], close);
  onBeforeUnmount(close);

  async function load(print: boolean) {
    if (!ready.value || loading.value || (print && !sheets.value.length)) return;
    const token = ++generation,
      session = captureSession();
    loading.value = true;
    try {
      const batch: Sheet[] = [];
      for (const row of props.targets) {
        const { data } = await productionPrint(row.id!);
        if (generation !== token || !isCurrentSession(session) || !ready.value) return;
        const latest = printContent(data, (r, k) => user.canViewField(r, k));
        if (
          !latest ||
          data.id !== row.id ||
          latest.version !== row.version ||
          (print && JSON.stringify(sheets.value[batch.length]) !== JSON.stringify(latest))
        ) {
          close();
          return message.warning('单据或可见字段已变化，请刷新列表后重新预览');
        }
        batch.push(latest);
      }
      if (!print) sheets.value = batch;
      else if (paper.value) printPage(paper.value, batch[0].number);
    } catch {
      if (generation === token) {
        close();
        message.warning('无法打印，请核对单据状态与权限后重试');
      }
    } finally {
      loading.value = false;
    }
  }

  // 只复制经过授权的打印预览，用户文本不参与 HTML 拼接。
  function printPage(source: HTMLElement, title: string) {
    if (source.querySelectorAll('svg').length !== sheets.value.length) throw new Error('二维码尚未生成');
    const frame = document.createElement('iframe');
    frame.title = '生产订单打印';
    frame.style.cssText = 'position:fixed;left:-200vw;top:0;width:1px;height:1px;border:0';
    document.body.append(frame);
    const remove = () => frame.remove();
    try {
      const page = frame.contentDocument,
        target = frame.contentWindow;
      if (!page || !target) throw new Error('打印窗口不可用');
      page.title = title;
      const style = page.createElement('style');
      style.textContent =
        '@page{margin:12mm}article+article{break-before:page}body{font:10pt/1.4 sans-serif}header{display:flex;justify-content:space-between}p{margin:2pt 0}svg{width:26mm;height:26mm}.lines{display:table;width:100%;border-collapse:collapse;margin-top:6mm}.heading{display:table-header-group}.line>*{display:table-cell;border:1px solid;padding:3pt;overflow-wrap:anywhere}.line{display:table-row;break-inside:avoid}';
      page.head.append(style);
      page.body.append(page.importNode(source, true));
      target.addEventListener('afterprint', remove, { once: true });
      target.print();
      if (frame.isConnected) window.setTimeout(remove, 60000);
    } catch (error) {
      remove();
      throw error;
    }
  }
</script>
<style scoped>
  .preview {
    max-height: 62dvh;
    overflow: auto;
  }
  article + article {
    margin-top: 26px;
    padding-top: 12px;
    border-top: 1px dashed var(--di-border, #ddd);
  }
  header {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  header > div:first-child {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  header > :last-child {
    flex-shrink: 0;
  }
  p {
    margin-bottom: 4px;
    white-space: pre-wrap;
  }
  .lines {
    display: table;
    width: 100%;
    border-collapse: collapse;
    margin-top: 16px;
  }
  .heading {
    display: table-header-group;
  }
  .line {
    display: table-row;
  }
  .line > * {
    display: table-cell;
    padding: 6px;
    border: 1px solid var(--di-border, #ddd);
    overflow-wrap: anywhere;
  }
</style>
