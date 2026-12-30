<template>
  <RecordPanel ref="panel" :open="open" :title="title" :busy="saving" :navigation="loading || original ? navigation : undefined"
    :initial-dock-width="760" :draft="tracked" :change-labels="labels" :dirty="dirty" :tracking-ready="!loading && !savedWithoutDetail"
    :save-changes="editable && !blocked ? save : undefined" @close="close">
    <a-spin :spinning="loading">
      <a-alert v-if="savedWithoutDetail" type="warning" show-icon message="已保存，暂时无法核对最新定价。请关闭后刷新列表查看，无需重复提交。" />
      <div v-else-if="open && !loading" class="basic-form">
        <a-alert v-if="blocked || lockReason" :message="blocked || lockReason" :type="blocked ? 'warning' : 'info'" show-icon />
        <a-space v-if="canPick" wrap data-change-field="skuId">
          <a-button :type="draft.skuId ? 'default' : 'primary'" :disabled="saving || !!blocked" @click="picker?.showModal()">
            {{ draft.skuId ? '重新选择规格' : '选择货品规格' }}
          </a-button>
          <span class="period-hint">保存后，规格和{{ labels[target] }}不可修改。</span>
        </a-space>
        <ArchiveSummary v-if="context.length" :fields="context" />
        <StandardValues :sources="sources" :read="view" :enabled="can('query') && view('skuId') && view('itemCode')" />
        <ReferenceValues v-if="draft.skuId && view('skuId') && view('itemCode')" source="productPrice"
          label="价格规格" :id="draft.skuId" :enabled="can('query')" />
        <ReferenceValues v-if="original && kind === 'customer' && draft.customerId && view('customerId')" source="customer"
          label="客户" :id="draft.customerId" :enabled="can('query')" />
        <a-form class="basic-grid" layout="vertical" :model="draft" :disabled="saving || !!blocked">
          <a-form-item v-if="view(target)" :label="labels[target]" :name="target" :required="!original">
            <template v-if="original">
              <span v-if="kind === 'customer'">{{ draft.customerName || '—' }}</span>
              <DictLabel v-else :dict-code="CUSTOMER_DICT_CODES.PRICE_TYPE" :data-value="draft.priceType" />
            </template>
            <CommonSelect v-else-if="kind === 'customer'" v-model:value="draft.customerId" type="customer" placeholder="选择客户"
              :disabled="saving || !!blocked || !write('customerId')" />
            <DictSelect v-else v-model:value="draft.priceType" :dict-code="CUSTOMER_DICT_CODES.PRICE_TYPE" width="100%"
              placeholder="选择客户档案中的价格类型" :disabled="saving || !!blocked || !write('priceType')" />
          </a-form-item>
          <a-form-item v-if="view('po')" :label="labels.po" name="po">
            <a-input v-model:value="draft.po" :disabled="saving || !!blocked || !write('po')" :maxlength="100" allow-clear placeholder="留空作客户通用价，填写后仅匹配该 PO" />
            <div v-if="!right('po')" class="denied">{{ denied }}</div>
          </a-form-item>
          <a-form-item v-if="view('price')" :label="labels.price" name="price" :required="write('price')">
            <DecimalNumber v-model:value="draft.price" :disabled="saving || !!blocked || !write('price')" :controls="false" placeholder="非负数，最多 4 位小数" />
            <div v-if="!right('price')" class="denied">{{ denied }}</div>
          </a-form-item>
          <a-form-item v-for="key in dates" :key="key" :label="labels[key]" :name="key">
            <a-date-picker v-model:value="draft[key]" :disabled="saving || !!blocked || !write(key)" value-format="YYYY-MM-DD"
              :placeholder="key === 'effectiveFrom' ? '不限起始日期' : '不限结束日期'" />
            <div v-if="!right(key)" class="denied">{{ denied }}</div>
          </a-form-item>
          <div v-if="dates.length && editable" class="period-hint wide">生效和失效日期均包含当日。日期留空表示该端不限。</div>
          <a-form-item v-if="view('remark')" class="wide" label="备注" name="remark">
            <a-textarea v-model:value="draft.remark" :disabled="saving || !!blocked || !write('remark')" :maxlength="500" :auto-size="{ minRows: 2, maxRows: 5 }" />
            <div v-if="!right('remark')" class="denied">{{ denied }}</div>
          </a-form-item>
        </a-form>
        <!-- 独立定价的规格可能没有常规价格。条码投影涵盖全部规格，仅读取有权查看的来源动态字段。 -->
        <SourceFields v-if="original?.skuId && view('skuId') && user.hasPermission('product:barcode:query')" module="productBarcode" :key="'source-' + original.version" :id="original.skuId" />
        <details v-if="original?.previousPrices?.length && view('price') && view('approvedFlag') && view('updateTime')">
          <summary>改价前原值（最近 {{ original.previousPrices.length }} 条）</summary>
          <div v-for="(entry, index) in original.previousPrices" :key="index">
            <a-space wrap>
              <span>{{ entry.changeTime }}</span>
              <span v-if="view('po')">{{ entry.po ? 'PO ' + entry.po : '通用价' }}</span>
              <span>{{ displayDecimal(entry.price) }} 元</span>
              <span v-for="key in dates" :key="key">{{ labels[key] }} {{ entry[key] || '不限' }}</span>
            </a-space>
          </div>
        </details>
        <details v-if="original?.history?.length && view('price') && view('approvedFlag') && view('updateTime')">
          <summary>价格变更记录（最近 {{ original.history.length }} 条）</summary>
          <div v-for="(entry, index) in original.history" :key="index">{{ entry.time }} · {{ entry.operation }}</div>
        </details>
        <ArchiveSummary v-if="summary.length" :fields="summary" />
        <CustomerPricePicker v-if="canPick" ref="picker" :kind="kind" @choose="choose" />
      </div>
    </a-spin>
    <template #footer="{ close: requestClose }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving" @click="requestClose()">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="saving" :disabled="loading || !!blocked || !dirty" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import StandardValues from '/@/components/business/product/sku/standard-values.vue';
  import { useSelectedSources } from '/@/components/business/product/sku/standard-sources';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { customerPriceApi as api, type CustomerPrice, type PriceDraft, type PriceKind, type PriceSku } from '/@/api/business/product/price/customer-price-api';
  import { periods } from '/@/api/business/product/sku-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { archiveSummaryFields } from '/@/components/business/archive-summary';
  import SourceFields from '/@/components/business/design/source-fields.vue';
  import {
    customerPriceAccess, editableFields, kindNames, labels, priceChanges, priceIssue, skuFields, validSkuVersion, type PriceField,
  } from '/@/components/business/product/sku/customer-price-access';
  import CustomerPricePicker from '/@/components/business/product/sku/components/customer-price-picker.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import { CUSTOMER_DICT_CODES } from '/@/constants/business/customer/customer-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ kind: PriceKind; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const { can, view, write: writable, missing, locked, target } = customerPriceAccess(props.kind, user);
  const open = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  const savedWithoutDetail = ref(false);
  const blocked = ref('');
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const picker = shallowRef<InstanceType<typeof CustomerPricePicker>>();
  const original = shallowRef<CustomerPrice>();
  const draft = ref<PriceDraft>({});
  const { sources, select: selectSources, reset: resetSources } = useSelectedSources();
  const dates = computed(() => periods.filter(view));
  const title = computed(() => {
    const name = kindNames[props.kind];
    if (savedWithoutDetail.value) return name + '已保存';
    if (!loading.value && !original.value) return '新建' + name;
    const item = view('itemCode') && original.value?.itemCode;
    return name + '详情' + (item ? ' · ' + item : '');
  });
  const lockReason = computed(() => original.value && can('update') ? locked(original.value) : '');
  const denied = computed(() => original.value ? '【无修改权限】' : '【无新增填写权限】');
  const right = (key: PriceField) => writable(key, !original.value);
  const write = (key: PriceField) => !lockReason.value && right(key);
  const canPick = computed(() => !original.value && !missing().length);
  const editable = computed(() => open.value && !loading.value && !savedWithoutDetail.value && can('query') && (original.value ? editableFields.some(write) : canPick.value));
  const patch = computed(() => priceChanges(draft.value, original.value, write));
  const dirty = computed(() => editable.value && (Object.keys(patch.value).length > 0 || (!original.value && !!(draft.value.skuId || draft.value[target]))));
  const tracked = computed(() => Object.fromEntries(([...editableFields, 'skuId', target] as const).filter(write).map((key) => [key, draft.value[key]])));
  const context = computed(() => !draft.value.skuId && !original.value ? [] :
    skuFields.filter(view).map((key) => ({ key, title: labels[key], text: draft.value[key] || '—' })));
  const summary = computed(() => {
    if (!original.value) return [];
    const { approvedFlag, approveTime, createTime, updateTime } = original.value;
    return archiveSummaryFields({ approvedFlag, approvedTime: approveTime, createTime, updateTime },
      (key) => key === 'approvedTime' ? view('approveTime') : (key === 'approvedFlag' || key === 'createTime' || key === 'updateTime') && view(key), false);
  });

  let session = captureSession();
  let epoch = 0;
  const current = (token: number) => token === epoch && open.value && isCurrentSession(session) && can('query');
  function close() {
    epoch++;
    open.value = false;
    savedWithoutDetail.value = false;
    original.value = undefined;
    resetSources();
    draft.value = {};
    blocked.value = '';
    loading.value = false;
    saving.value = false;
  }
  function requestClose() {
    return panel.value?.requestClose() ?? Promise.resolve(!open.value);
  }
  async function loadRecord(token: number, id: Id, source: PriceDraft, previous?: number) {
    const { data } = await api.detail(id);
    if (!current(token)) return;
    if (!data || data.id !== id || !validSkuVersion(data.version) || (previous != null && data.version <= previous) ||
      (source.skuId && view('skuId') && data.skuId !== source.skuId) ||
      (source[target] && view(target) && data[target] !== source[target])) throw new Error('定价记录已变化，请刷新后重试');
    original.value = data;
    draft.value = selectSources(data);
  }
  async function showModal(row?: CustomerPrice) {
    if (!can('query') || open.value || (!row && missing().length)) return;
    session = captureSession();
    const token = ++epoch;
    open.value = true;
    if (!row) return;
    loading.value = true;
    try {
      await loadRecord(token, row.id, row);
    } catch (error) {
      if (!current(token) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      close();
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function choose(row: PriceSku) {
    if (!current(epoch) || savedWithoutDetail.value || !canPick.value || saving.value || blocked.value || !row.skuId || !validSkuVersion(row.skuVersion)) return;
    selectSources(row);
    draft.value.skuId = row.skuId;
    draft.value.skuVersion = row.skuVersion;
    for (const key of skuFields) draft.value[key] = view(key) ? row[key] : undefined;
  }
  async function save() {
    const token = epoch;
    if (!current(token) || !editable.value || !dirty.value || saving.value || blocked.value) return;
    saving.value = true;
    try {
      const old = original.value;
      const row = draft.value;
      const changes = patch.value;
      if (!old && missing().length) return message.warning('新增权限已变化，请重新打开');
      if (!old && !row.skuId) return message.warning('请选择货品规格');
      if (!old && !row[target]) return message.warning('请选择' + labels[target]);
      const issue = priceIssue(changes, row, !old);
      if (issue) return message.warning(issue);
      const restore = panel.value?.captureScroll?.();
      let savedId: Id | undefined;
      if (old) {
        await api.update({ ...changes, id: old.id, version: old.version });
        savedId = old.id;
      } else {
        if (!row.skuId || !changes.price) return;
        if (!validSkuVersion(row.skuVersion)) return message.warning('无法核对规格版本，请重新选择规格');
        const common = { ...changes, skuId: row.skuId, skuVersion: row.skuVersion, price: changes.price };
        if (props.kind === 'customer' && row.customerId) savedId = (await api.create({ ...common, customerId: row.customerId }))?.data;
        else if (props.kind === 'tier' && row.priceType) savedId = (await api.create({ ...common, priceType: row.priceType }))?.data;
        else return;
      }
      if (!current(token)) return;
      try {
        if (typeof savedId !== 'string' || !savedId.trim()) throw new Error('无法核对已保存的定价主键');
        await loadRecord(token, savedId, row, old?.version);
      } catch (error) {
        if (!current(token)) return false;
        savedWithoutDetail.value = true;
        original.value = undefined;
        resetSources();
        draft.value = {};
        emit('reloadList');
        if (!isStaleSessionError(error)) errorReporter.captureError(error);
        return false;
      }
      await nextTick();
      if (!current(token)) return false;
      panel.value?.resetChanges?.();
      message.success('保存成功');
      emit('reloadList', savedId);
      await restore?.();
    } catch (error) {
      if (!current(token) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) blocked.value = '请求结果未知，请关闭窗口并刷新核对后再操作';
      else if ([30038, 30002, 30005].includes(code)) blocked.value = '数据或权限已变化，请关闭窗口后重新查询';
    } finally {
      if (token === epoch) saving.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], close);
  onBeforeUnmount(close);
  defineExpose({ open, saving, showModal, requestClose });
</script>
<style scoped>
  .wide { grid-column: 1 / -1; }
  .denied { color: var(--ant-color-error, #d4380d); font-size: 13px; }
</style>
