<template>
  <a-button :disabled="!available || busy || !!pending" :loading="busy && !pending" @click="prepare">按样单建生产单</a-button>
  <a-modal v-if="pending && plan" open title="确认转为正式款？" :mask-closable="false" :keyboard="!busy" :closable="!busy" @cancel="close">
    <div class="sample-transfer">
      <a-alert v-if="warning" type="warning" :message="warning" show-icon />
      <template v-if="!stop">
        <p>样单关联的款号 <strong>{{ pending.item.code }}</strong> 是设计款。</p>
        <a-alert v-if="plan.blocked" type="warning" :message="plan.blocked" show-icon />
        <template v-else>
          <p>转正将沿用原款号，需要改号请先进入款号档案。</p>
          <a-alert type="info" show-icon message="转正将先独立生效。之后即使取消生产单草稿，款号仍是正式款。" />
          <a-checkbox v-if="plan.generate" v-model:checked="generate" :disabled="busy" aria-label="转产时补齐货品规格">
            转正时补齐货品规格
          </a-checkbox>
          <div v-if="generate && plan.issues.length" role="alert">
            <div v-for="issue of plan.issues" :key="issue.field">{{ issue.message }}</div>
            可取消补规格，或先在款号档案补充资料。
          </div>
        </template>
        <p>选择不转正时，仍按当前下单条件核对。生产单保存后才会占用样单。</p>
      </template>
    </div>
    <template #footer>
      <a-space wrap class="sample-footer">
        <a-button :disabled="busy" @click="close">{{ stop ? '关闭' : '取消' }}</a-button>
        <template v-if="!stop">
          <a-button :disabled="busy || generate" @click="proceed(false)">不转正，继续建单</a-button>
          <a-button type="primary" :loading="busy && turning" :disabled="busy || !canTurn" @click="proceed(true)">先转正再建单</a-button>
        </template>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { canReadItem, type Item } from '/@/api/business/product/item/item-model';
  import { canTransferSample } from '/@/api/business/order/order-api';
  import { sampleApi, type DocumentRow } from '/@/api/business/sample/sample-api';
  import { canOfferFormalization, linkedFormalization, verifiedLinkedFormalization } from '/@/views/business/product/item/components/formalization';
  import type OrderForm from '/@/components/business/order/form.vue';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  type Source = DocumentRow & {
    id: string; version: number; styleId: string; customerId: string; customerName: string; lines: NonNullable<DocumentRow['lines']>;
  };
  const props = defineProps<{ row?: DocumentRow; disabled: boolean; start?: InstanceType<typeof OrderForm>['start'] }>();
  const user = useUserStore();
  const pending = shallowRef<{ source: Source; item: Item }>();
  const busy = ref(false);
  const turning = ref(false);
  const generate = ref(false);
  const stop = ref(false);
  const warning = ref('');
  const plan = computed(() => linkedFormalization(pending.value?.item, user));
  const available = computed(() => !props.disabled && !!props.start && props.row?.status === 'APPROVED' && !!props.row.id &&
    Number.isSafeInteger(props.row.version) && canTransferSample(user));
  const canTurn = computed(() => !!plan.value && !plan.value.blocked && (!generate.value || (plan.value.generate && !plan.value.issues.length)));
  let epoch = 0;
  let session = captureSession();
  const current = (request: number) => epoch === request && available.value && isCurrentSession(session);
  function reset() {
    ++epoch;
    pending.value = undefined;
    busy.value = turning.value = generate.value = stop.value = false;
    warning.value = '';
  }
  function close() {
    if (!busy.value) reset();
  }
  watch([available, () => props.row?.id, () => props.row?.version, () => props.row?.styleId,
    () => user.id, () => user.permissionVersion, () => user.sessionGeneration, () => user.fieldPermissionMap,
    () => canOfferFormalization(user)], reset, { flush: 'sync' });
  onBeforeUnmount(reset);
  onDeactivated(reset);

  // 只用已审核样单自己的主档 ID，禁止按同码、旧标签或首条配码反推主款。
  function valid(data: DocumentRow, row: DocumentRow): data is Source {
    return data.id === row.id && data.status === 'APPROVED' && data.version === row.version && !data.productionBlocked &&
      typeof data.styleId === 'string' && !!data.styleId && (row.styleId == null || data.styleId === row.styleId) &&
      typeof data.customerId === 'string' && !!data.customerId && typeof data.customerName === 'string' && !!data.customerName &&
      !!data.lines?.length && data.lines.every(line => line.color != null && line.size != null && line.quantity != null);
  }
  function reason(data: DocumentRow) {
    return data.productionBlocked ? '该样单已转产或由生产订单转入，请核对原生产订单。' : '请核对已审核的样品订单、客户、款号、配码及生产单新增权限。';
  }
  async function openDraft(data: Source) {
    await props.start?.(undefined, false, {
      sample: { sampleOrderId: data.id, sampleOrderVersion: data.version },
      source: { partyId: data.customerId, partyName: data.customerName, deliveryDate: data.dueDate as string | undefined },
      lines: data.lines.map(line => ({
        itemId: data.styleId, itemCode: line.itemCode as string | undefined, itemName: line.itemName as string | undefined,
        color: String(line.color), sizeName: String(line.size), quantity: String(line.quantity),
      })),
    });
  }
  async function prepare() {
    if (!available.value || pending.value || busy.value || !props.row?.id) return;
    const row = props.row;
    const request = ++epoch;
    session = captureSession();
    busy.value = true;
    try {
      const { data } = await sampleApi('order').detail(props.row.id, true);
      if (!current(request)) return;
      if (!data || !valid(data, row)) return message.warning(data ? reason(data) : '未读取到样单，请重新查询。');
      if (canOfferFormalization(user)) {
        const { data: item } = await itemApi.detail(data.styleId);
        if (!current(request)) return;
        if (!item || item.id !== data.styleId || !canReadItem(user, item) || typeof item.designFlag !== 'boolean') {
          return message.warning('款号已变化，请重新查询样单和款号。');
        }
        if (item.designFlag) {
          pending.value = { source: data, item };
          return;
        }
      }
      await openDraft(data);
    } catch (error) {
      if (current(request) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (epoch === request) busy.value = false;
    }
  }
  function halt(text: string) {
    stop.value = true;
    warning.value = text;
  }
  async function proceed(turn: boolean) {
    const choice = pending.value;
    const request = epoch;
    if (!choice || busy.value || stop.value || !current(request) || !plan.value || (turn ? !canTurn.value : generate.value)) return;
    const { source, item } = choice;
    const withSkus = generate.value;
    let submitted = false;
    let committed = false;
    turning.value = turn;
    busy.value = true;
    warning.value = '';
    const retry = '款号已转正，未能核对生产单来源。请重新查询样单和款号，勿重复转正。';
    try {
      // 弹窗可能长时间停留。先确认样单仍是原版本且未占用，再发出独立转正请求。
      const { data } = await sampleApi('order').detail(source.id, true);
      if (!current(request)) return;
      if (!data || !valid(data, source) || data.customerId !== source.customerId) return halt('样单已变化或已转产，请重新查询。');
      let latest = data;
      if (turn) {
        if (!canTurn.value || withSkus !== generate.value) return halt('权限或选项已变化，请重新核对。');
        submitted = true;
        await itemApi.formalize({ rows: [{ id: item.id, version: item.version }], ...(withSkus ? { generateSkus: true } : {}) });
        committed = true;
        if (!current(request)) return;
        const [{ data: after }, { data: fresh }] = await Promise.all([
          itemApi.detail(item.id), sampleApi('order').detail(source.id, true),
        ]);
        if (!current(request)) return;
        if (!fresh || !valid(fresh, source) || source.customerId !== fresh.customerId ||
            !verifiedLinkedFormalization(item, after, withSkus, user)) return halt(retry);
        latest = fresh;
        message.success('款号已转正式款，请核对并保存生产单。');
      }
      await openDraft(latest);
      if (current(request)) reset();
    } catch (error) {
      if (!current(request) || isStaleSessionError(error)) return;
      const { code, msg } = readSaveFailure(error);
      if (committed) halt(retry);
      else if (submitted && (!code || [30004, 30005, 30038].includes(code))) halt('款号可能已变化或提交结果未知，请关闭后重新查询。');
      else warning.value = msg || '未能完成操作，请核对样单和款号。';
      errorReporter.captureError(error);
    } finally {
      if (epoch === request) busy.value = turning.value = false;
    }
  }
</script>

<style scoped>
  .sample-transfer { display: grid; gap: 10px; overflow-wrap: anywhere; }
  .sample-transfer p { margin: 0; }
  .sample-footer { width: 100%; justify-content: flex-start; text-align: left; }
</style>
