<template>
  <a-button :disabled="!available || busy || !!pending" :loading="busy && !pending" @click="prepare">按样单建生产单</a-button>
  <a-modal v-if="pending" open :title="plan ? '确认转为正式款？' : '按样单建生产单'" :width="580"
    :mask-closable="false" :keyboard="!busy" :closable="!busy" @cancel="close">
    <div class="sample-transfer">
      <a-alert v-if="warning" type="warning" :message="warning" show-icon />
      <template v-if="!stop">
        <template v-if="plan">
          <p>样单关联的款号 <strong>{{ pending.item?.code }}</strong> 是设计款。</p>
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
        </template>
        <fieldset class="source-options">
          <legend>带入生产单的资料</legend>
          <a-checkbox v-model:checked="carryQuantity" :disabled="busy" aria-label="带入样单数量">
            带入样单数量（{{ pending.source.lines.length }} 行配码）
          </a-checkbox>
          <p v-if="!carryQuantity">每行件数留空，请在生产单中补齐正整数件数。</p>
          <div v-for="choice in choices" :key="choice.key" class="sample-group">
            <a-checkbox :checked="selected.includes(choice.key)" :disabled="busy" :aria-label="sampleGroupTitle(choice.key)"
              @update:checked="toggle(choice.key, $event)">
              {{ sampleGroupTitle(choice.key) }}（{{ choice.rows.length }} 行）
            </a-checkbox>
            <template v-if="selected.includes(choice.key)">
              <p v-if="choice.key === 'productionBom'">按全单单耗带入，不乘生产件数。样单损耗率是初值，保存时命中生产订单阶梯损耗则以阶梯为准。请核对单位、单价和保存结果。</p>
              <template v-else>
                <label>尺寸单位（必填）
                  <a-auto-complete v-model:value="sizeUnit" :options="units" :disabled="busy" aria-label="样单转产尺寸单位"
                    :status="!validSampleUnit(sizeUnit) ? 'warning' : undefined" style="width: min(235px, 100%)">
                    <a-input placeholder="核对样单后选择或填写" :maxlength="50" allow-clear />
                  </a-auto-complete>
                </label>
                <p>只带标准尺寸，不换算单位。请核对原样单尺寸单位后填写。</p>
              </template>
              <details>
                <summary>核对将要带入的 {{ choice.rows.length }} 行</summary>
                <ol><li v-for="(row, index) in choice.rows" :key="index">{{ summary(choice.key, row) }}</li></ol>
              </details>
            </template>
          </div>
          <p v-if="!choices.length">当前没有可带入的技术资料，可继续填写生产单。</p>
          <p>仅带入勾选的资料。工艺、包装、图片、实测尺寸和样单动态字段不带入。</p>
        </fieldset>
        <p>生产单保存后才会占用样单。<template v-if="plan">选择不转正时，仍按当前下单条件核对。</template></p>
      </template>
    </div>
    <template #footer>
      <a-space wrap class="sample-footer">
        <a-button :disabled="busy" @click="close">{{ stop ? '关闭' : '取消' }}</a-button>
        <template v-if="!stop">
          <a-button :type="plan ? 'default' : 'primary'" :disabled="busy || generate || !optionsValid" :loading="busy && !turning"
            @click="proceed(false)">{{ plan ? '不转正，继续建单' : '继续建生产单' }}</a-button>
          <a-button v-if="plan" type="primary" :loading="busy && turning" :disabled="busy || !canTurn || !optionsValid"
            @click="proceed(true)">先转正再建单</a-button>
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
  import { useDictStore } from '/@/store/modules/system/dict';
  import { canTransferSample, type Order, type SheetRow } from '/@/api/business/order/order-api';
  import { canBringSample, sameSampleSection, sampleGroups, sampleGroupTitle, sampleProjection, validSampleUnit,
    type SampleGroup, type SampleSections } from '/@/api/business/order/sample-transfer';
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
  const pending = shallowRef<{ source: Source; item?: Item }>();
  const dict = useDictStore();
  const carryQuantity = ref(true);
  const selected = ref<SampleGroup[]>([]);
  const sizeUnit = ref('');
  const units = computed(() => dict.getDictData('order_unit_size')
    .filter((row: { disabledFlag?: boolean; dictDisabledFlag?: boolean }) => !row.disabledFlag && !row.dictDisabledFlag)
    .map((row: { dataLabel: string }) => ({ value: row.dataLabel })));
  const choices = computed(() => {
    const source = pending.value?.source;
    if (!source) return [];
    return sampleGroups.flatMap(key => {
      const rows = sampleProjection(key, source.sampleTechnical, source.styleId, user);
      return rows ? [{ key, rows }] : [];
    });
  });
  const optionsValid = computed(() => selected.value.every(key => choices.value.some(available => available.key === key)) &&
    (!selected.value.includes('measurements') || validSampleUnit(sizeUnit.value)));
  function toggle(key: SampleGroup, checked: boolean) {
    if (busy.value || stop.value || !choices.value.some(choice => choice.key === key)) return;
    selected.value = sampleGroups.filter(group => group === key ? checked : selected.value.includes(group));
    if (!selected.value.includes('measurements')) sizeUnit.value = '';
  }
  function summary(key: SampleGroup, row: SheetRow) {
    const columns = key === 'productionBom'
      ? [row.materialLabel, row.specName, row.usageName, '单耗 ' + row.quantity, row.lossRate && '损耗 ' + row.lossRate + '%']
      : [row.position, '款码 ' + row.sizeCode, '标准尺寸 ' + row.value, row.tolerance && '允差 ' + row.tolerance];
    return [...columns, row.remark].filter(Boolean).join(' · ');
  }
  function sameGroups(data: Source) {
    return optionsValid.value && selected.value.every(key => {
      const before = choices.value.find(choice => choice.key === key);
      return !!before && sameSampleSection(key, before.rows, sampleProjection(key, data.sampleTechnical, data.styleId, user));
    });
  }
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
    selected.value = [];
    carryQuantity.value = true;
    sizeUnit.value = '';
    busy.value = turning.value = generate.value = stop.value = false;
    warning.value = '';
  }
  function close() {
    if (!busy.value) reset();
  }
  watch([available, () => props.row?.id, () => props.row?.version, () => props.row?.styleId,
    () => user.id, () => user.permissionVersion, () => user.sessionGeneration, () => user.fieldPermissionMap,
    () => sampleGroups.map(key => canBringSample(key, user)).join(','), () => canOfferFormalization(user)], reset, { flush: 'sync' });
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
    const source: Order = { partyId: data.customerId, partyName: data.customerName, deliveryDate: data.dueDate as string | undefined };
    for (const key of selected.value) {
      const rows = sampleProjection(key, data.sampleTechnical, data.styleId, user);
      if (!rows) return halt('技术资料已变化，请重新查询样单。');
      source[key] = rows;
    }
    if (selected.value.includes('measurements')) source.sizeUnit = sizeUnit.value.trim();
    const sampleSections = selected.value.join(',') as SampleSections;
    await props.start?.(undefined, false, {
      sample: { sampleOrderId: data.id, sampleOrderVersion: data.version, ...(sampleSections ? { sampleSections } : {}) },
      source,
      lines: data.lines.map(line => ({
        itemId: data.styleId, itemCode: line.itemCode as string | undefined, itemName: line.itemName as string | undefined,
        color: String(line.color), sizeName: String(line.size), ...(carryQuantity.value ? { quantity: String(line.quantity) } : {}),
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
      pending.value = { source: data };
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
    if (!choice || busy.value || stop.value || !current(request) || !optionsValid.value || (turn ? !canTurn.value : generate.value)) return;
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
      if (!sameGroups(data)) return halt('样单技术资料或授权已变化，请重新查询。');
      let latest = data;
      if (turn) {
        if (!item || !canTurn.value || withSkus !== generate.value) return halt('权限或选项已变化，请重新核对。');
        submitted = true;
        await itemApi.formalize({ rows: [{ id: item.id, version: item.version }], ...(withSkus ? { generateSkus: true } : {}) });
        committed = true;
        if (!current(request)) return;
        const [{ data: after }, { data: fresh }] = await Promise.all([
          itemApi.detail(item.id), sampleApi('order').detail(source.id, true),
        ]);
        if (!current(request)) return;
        if (!fresh || !valid(fresh, source) || source.customerId !== fresh.customerId ||
            !sameGroups(fresh) || !verifiedLinkedFormalization(item, after, withSkus, user)) return halt(retry);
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
  .sample-transfer { display: grid; gap: 10px; overflow-wrap: anywhere; max-height: 58dvh; overflow: auto; padding-inline-end: 6px; }
  .source-options { display: grid; gap: 8px; border: 1px solid var(--ant-color-border, #d0d5dd); padding: 10px 12px; }
  .source-options legend { float: none; width: auto; padding: 0 5px; margin: 0; font-size: 14px; font-weight: 600; }
  .source-options p { color: var(--ant-color-text-secondary, #616872); }
  .sample-group { display: grid; gap: 6px; min-width: 0; }
  .sample-group summary { cursor: pointer; }
  .sample-group ol { margin: 4px 0; padding-left: 26px; max-height: 138px; overflow: auto; }
  .sample-group label { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
  .sample-transfer p { margin: 0; }
  .sample-footer { width: 100%; justify-content: flex-start; text-align: left; }
</style>
