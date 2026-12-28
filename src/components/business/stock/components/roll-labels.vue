<template>
  <a-button
    v-if="canPrintRoll()"
    v-privilege="'stock:roll:export'"
    :disabled="!ready"
    :loading="busy && !open"
    :title="ready ? undefined : '请选择一张已过账的卷匹登记单'"
    @click="load(false)"
  >
    <PrinterOutlined />打印卷标
  </a-button>
  <a-modal v-if="open" :open="open" :width="820" title="打印卷标" :mask-closable="!busy" :closable="!busy" :keyboard="!busy" @cancel="close">
    <div class="roll-summary">共 {{ labels.length }} 卷 · 扫描二维码可读取卷号</div>
    <div ref="preview" class="roll-labels">
      <article v-for="label in labels" :key="label.code">
        <QRCode :value="label.code" type="svg" :bordered="false" color="#000" bg-color="#fff" :size="126" />
        <div>
          <strong>{{ label.code }}</strong>
          <div v-if="label.material">{{ label.material }}</div>
          <div v-if="label.description">{{ label.description }}</div>
          <div v-if="label.quantity">{{ label.quantity }}</div>
        </div>
      </article>
    </div>
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="close">关闭</a-button>
        <a-button type="primary" :disabled="!ready" :loading="busy" @click="load(true)"><PrinterOutlined />打印</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { QRCode, message } from 'ant-design-vue';
  import { PrinterOutlined } from '@ant-design/icons-vue';
  import { stockApi, type DocumentRow } from '/@/api/business/stock/stock-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { canPrintRoll } from '../document-permissions';
  import { rollLabels, printLabels, type RollLabel } from '../roll-label';

  const props = defineProps<{ documentRow?: DocumentRow; disabled: boolean }>();
  const user = useUserStore();
  const preview = ref<HTMLElement>();
  const open = ref(false),
    busy = ref(false);
  const labels = ref<RollLabel[]>([]);
  const ready = computed(() => !props.disabled && !!props.documentRow?.id && props.documentRow.status === 'POSTED' && canPrintRoll());
  let generation = 0;
  function close() {
    generation++;
    labels.value = [];
    open.value = false;
  }
  watch([ready, () => props.documentRow, () => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], close);
  onBeforeUnmount(close);
  async function load(print: boolean) {
    const current = props.documentRow;
    if (!ready.value || !current?.id || busy.value || (print && !open.value)) return;
    const session = captureSession(),
      token = ++generation;
    busy.value = true;
    try {
      const { data } = await stockApi('roll').detail(current.id, true);
      if (!isCurrentSession(session) || generation !== token || !ready.value) return;
      const next = rollLabels(data, current);
      if (!next.length || (print && JSON.stringify(next) !== JSON.stringify(labels.value))) {
        close();
        message.warning('单据或可见字段已变化，请刷新列表后重新预览');
        return;
      }
      if (print) {
        if (preview.value) {
          try {
            printLabels(next, preview.value);
          } catch {
            message.error('无法打开打印窗口，请重试');
          }
        }
      } else {
        labels.value = next;
        open.value = true;
      }
    } catch {
      // 请求层提示无权、已冲销等原因。失败后清除旧预览。
      if (generation === token) close();
    } finally {
      busy.value = false;
    }
  }
</script>
<style scoped>
  .roll-summary {
    color: var(--di-secondary);
    margin-bottom: 12px;
  }
  .roll-labels {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr));
    gap: 12px;
    max-height: 60vh;
    overflow: auto;
  }
  article {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 8px;
    padding: 8px;
    border: 1px dashed var(--di-line);
    border-radius: 6px;
    overflow-wrap: anywhere;
  }
  strong {
    font-size: 16px;
    font-variant-numeric: tabular-nums;
  }
</style>
