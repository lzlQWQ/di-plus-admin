<template>
  <a-button v-if="allowed" :loading="busy && !cards.length" :disabled="blocked || !ids.length || busy" :title="hint" @click="load(false)">
    打印{{ scope }}（{{ ids.length }}）
  </a-button>
  <a-modal v-if="allowed && cards.length" :open="true" title="工票打印预览" width="min(880px, 96vw)" :mask-closable="false" @cancel="close">
    <p>{{ scope }}共 {{ cards.length }} 张。{{ skipped ? '已排除 ' + skipped + ' 张无效或异常工票。' : '' }}二维码使用原工票号，补打不改变扫码状态。</p>
    <div ref="paper" class="ticket-grid">
      <article v-for="{ id, label } in cards" :key="id">
        <QRCode :value="label.code" type="svg" :bordered="false" :size="116" color="#000" bg-color="#fff" />
        <div class="label-content">
          <strong>{{ label.code }}</strong>
          <div>{{ label.order }}</div>
          <div v-if="label.item">{{ label.item }}</div>
          <div>{{ label.quantity }}</div>
        </div>
      </article>
    </div>
    <template #footer>
      <a-button @click="close">取消</a-button>
      <a-button type="primary" :loading="busy" :disabled="blocked || busy" @click="load(true)">打印工票</a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
  import { message, QRCode } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import type { CuttingPlan } from '/@/api/business/cutting/plan/plan-model';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { printQrLabels } from '/@/components/business/print/qr-labels';
  import { canPrintTickets, ticketPreview, viewTicketLabel, type Preview } from './ticket-labels';

  const props = defineProps<{ plan: CuttingPlan; blocked: boolean; ids: Id[]; selected: boolean; filtered: boolean; skipped: number }>();
  const user = useUserStore();
  const view = (key: string) => viewTicketLabel(user, key);
  const allowed = computed(() => !user.permissionRefreshing && props.plan.status === 'APPROVED' && canPrintTickets(user));
  const scope = computed(() => props.selected ? '勾选工票' : props.filtered ? '筛选结果' : '全部有效工票');
  const hint = computed(() => props.ids.length ? '先预览，再核对并打印' : '当前没有可打印的有效工票');
  const paper = ref<HTMLElement>();
  const cards = ref<Preview[]>([]);
  const busy = ref(false);
  let request = 0;

  function close() {
    request++;
    cards.value = [];
    busy.value = false;
  }

  watch([
    allowed, () => props.blocked, () => props.plan, () => props.plan.version, () => props.ids.join(','), scope,
    () => user.permissionVersion, () => user.loginStamp,
    () => ['seq', 'number', 'itemCode', 'color', 'sizeName'].map(view).join(','),
  ], close, { flush: 'sync' });
  onBeforeUnmount(close);
  onDeactivated(close);

  async function load(print: boolean) {
    if (!allowed.value || props.blocked || busy.value || !props.ids.length || (print && !cards.value.length)) return;
    const epoch = ++request;
    const session = captureSession();
    const current = () => request === epoch && isCurrentSession(session) && allowed.value && !props.blocked;
    busy.value = true;
    try {
      const next = await ticketPreview(user, props.plan, [...props.ids], current);
      if (!current()) return;
      if (!next.length || (print && JSON.stringify(next) !== JSON.stringify(cards.value))) {
        close();
        message.warning('工票或查看权限有变动，请重新打开裁剪计划核对。');
        return;
      }
      if (!print) {
        cards.value = next;
        return;
      }
      await nextTick();
      if (!current() || !paper.value) return;
      printQrLabels(next.map((card) => card.label), paper.value, {
        frame: '裁剪工票打印窗口',
        title: '裁剪工票',
        missing: '工票二维码尚未生成，请重新预览。',
      });
    } catch {
      if (!current()) return;
      close();
      message.warning('工票未能通过核对或打印窗口不可用，请刷新裁剪计划后重试。');
    } finally {
      if (epoch === request) {
        busy.value = false;
        if (!isCurrentSession(session)) close();
      }
    }
  }
</script>

<style scoped>
  .ticket-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    max-height: 60vh;
    overflow: auto;
    gap: 12px;
  }
  article {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    border: 1px dashed currentColor;
    padding: 10px;
  }
  .label-content {
    flex: 1 1 136px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
