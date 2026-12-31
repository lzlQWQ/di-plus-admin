<template>
  <a-button
    v-if="allowed"
    data-design-button="回写规格价"
    :disabled="disabled || quote?.status !== 'APPROVED' || saving"
    :loading="checking"
    @click="start"
    >回写规格价</a-button
  >
  <RecordPanel :open="open" title="回写规格出货价" :initial-dock-width="1040" :busy="saving" :dirty="!!selected.length && !blocked" @close="close">
    <section v-if="source && allowed" class="sheet">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <div class="summary">
        <strong>{{ source.styleName }}</strong>
        <span v-if="source.number && user.canViewField('sampleQuote', 'number')">{{ source.number }}</span>
        <span v-if="source.customerName && customerVisible">{{ source.customerName }}</span>
        <span>{{ source.color || '不限颜色' }} · {{ source.size || '不限尺码' }}</span>
        <strong class="amount">报价 ¥ {{ displayDecimal(source.amount) }}</strong>
        <ReferenceValues v-if="user.canViewField('sampleQuote', 'number')" source="sampleQuote" label="报价单" :id="source.id" :enabled="open && allowed" />
        <ReferenceValues source="productItem" label="款号" :id="referenceId(source.styleId)" :enabled="open && allowed" />
        <ReferenceValues v-if="source.customerId && customerVisible" source="customer" label="客户" :id="referenceId(source.customerId)" :enabled="open && allowed" />
      </div>
      <div>只更新勾选规格的通用出货价，吊牌价、成本价和客户专属价格保持不变。已审核的规格价格不可更改。</div>
      <a-tabs :active-key="tab" size="small" @change="(k: string | number) => switchTab(String(k))">
        <a-tab-pane v-if="access.write('outPrice', true)" key="new" tab="未定价" :disabled="locked" />
        <a-tab-pane v-if="access.write('outPrice', false)" key="existing" tab="已定价" :disabled="locked" />
        <a-tab-pane key="preview" :tab="'核对所选（' + selected.length + '）'" :disabled="locked" />
      </a-tabs>
      <a-form v-if="!preview" class="query-form" :model="filters" :disabled="locked" @finish="load(1)">
        <a-row class="query-form-row">
          <a-form-item v-if="!source.color" label="款色" class="query-form-item">
            <a-input v-model:value.trim="filters.colorName" placeholder="颜色名称" allow-clear />
          </a-form-item>
          <a-form-item v-if="!source.size" label="款码" class="query-form-item">
            <a-input v-model:value.trim="filters.sizeName" placeholder="尺码名称" allow-clear />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-space wrap>
              <a-button html-type="submit" type="primary" :loading="loading">查询</a-button>
              <a-button :disabled="loading" @click="reset">重置</a-button>
            </a-space>
          </a-form-item>
        </a-row>
      </a-form>
      <div v-if="!preview" class="table-btn-block">
        <div class="table-operate-block">
          <a-button :disabled="locked || loading || !usable.length" @click="selectPage">勾选本页可用规格</a-button>
        </div>
      </div>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        :table-id="TABLE_ID_CONST.EMBEDDED.SAMPLE_TRANSFER"
        :loading="loading"
        row-key="id"
        :columns="[...columns, ...skuFields, ...standardFields]"
        :query="preview ? undefined : headers"
        @query-change="load(1)"
        :data-source="preview ? selected : rows"
        :pagination="false"
        bordered
        size="small"
        :scroll="{ x: 'max-content', y: 'max(220px, calc(100dvh - 450px))' }"
      >
        <template #bodyCell="{ column, record }">
          <a-checkbox
            v-if="column.dataIndex === 'choice'"
            :checked="selected.some((s: SkuOption) => s.id === record.id)"
            :aria-label="'选择 ' + access.label(record)"
            :disabled="locked || (!preview && !!reason(record))"
            @change="change(record, $event.target.checked)"
          />
          <span v-else-if="column.dataIndex === 'outPrice'">{{ displayDecimal(record.outPrice) }}</span>
          <span v-else-if="column.dataIndex === 'target'" class="amount">{{ reason(record) ? '—' : displayDecimal(source.amount) }}</span>
          <span v-else-if="column.dataIndex === 'status'">
            <span v-if="reason(record)">{{ reason(record) }}</span>
            <a-tag v-else-if="record.outPrice != null" color="warning">替换原价</a-tag>
            <a-tag v-else color="processing">填入出货价</a-tag>
          </span>
          <span v-else>{{ record[column.dataIndex] || '—' }}</span>
        </template>
      </RecordTable>
      <div v-if="!preview" class="query-table-page">
        <span class="record-count">已选 {{ selected.length }} 个规格</span>
        <a-pagination
          :current="page"
          :page-size="size"
          :page-size-options="PAGE_SIZE_OPTIONS"
          show-size-changer
          show-quick-jumper
          show-less-items
          :show-total="showTableTotal"
          :disabled="loading || locked"
          :total="total"
          @change="load"
        />
      </div>
      <a-checkbox v-if="preview && replacements" :checked="confirmed" :disabled="locked" @change="confirmReplacement">
        我已核对所选规格，确认替换其中 {{ replacements }} 个已有出货价
      </a-checkbox>
    </section>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="saving" @click="leave">关闭</a-button>
        <a-button v-if="!preview" type="primary" :disabled="locked || !selected.length || loading" @click="switchTab('preview')"
          >核对 {{ selected.length }} 个规格</a-button
        >
        <a-button v-else type="primary" :disabled="locked || !selected.length || (!!replacements && !confirmed)" :loading="saving" @click="submit">
          确认回写 {{ selected.length }} 个规格
        </a-button>
        <a-button v-if="selected.length" :disabled="locked" @click="clear">取消全部勾选</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { referenceId, useSourceColumns } from '/@/components/business/workforce/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, ref, onBeforeUnmount, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { labels, type SkuOption } from '/@/api/business/product/sku-model';
  import { productPriceApi } from '/@/api/business/product/price/price-api';
  import { skuAccess } from '../product/sku/access';
  import { useStandardSources } from '../product/sku/standard-sources';
  import { sampleApi, type DocumentRow } from '/@/api/business/sample/sample-api';
  import { itemStageAccess } from '/@/api/business/product/item/item-stage';
  import { quoteBatchApi } from '/@/api/business/sample/quote-batch-api';
  import { skuProblem, quoteProblem, transferRows } from './quote-actions';

  const props = defineProps<{ quote?: DocumentRow; disabled: boolean }>();
  const user = useUserStore(),
    access = skuAccess('productPrice', user);
  const customerVisible = computed(
    () => user.canViewField('sampleQuote', 'customerId') && user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name')
  );
  const allowed = computed(
    () =>
      user.permissionsReady &&
      ['sample:quote:query', 'sample:quote:transferPrice'].every((k) => user.hasPermission(k)) &&
      ['amount', 'styleId', 'status'].every((k) => user.canViewField('sampleQuote', k)) &&
      (!props.quote?.customerId || customerVisible.value) &&
      ['color', 'size'].every((k) => !props.quote?.[k] || user.canViewField('sampleQuote', k)) &&
      user.canViewField('productItem', 'name') &&
      (['itemId', 'itemColorId', 'itemSizeId', 'outPrice', 'priceApprovedFlag'] as const).every(access.view) &&
      (access.write('outPrice', true) || access.write('outPrice', false))
  );
  const open = ref(false),
    checking = ref(false),
    loading = ref(false),
    saving = ref(false),
    source = ref<DocumentRow>(),
    confirmed = ref(false),
    blocked = ref('');
  const tab = ref('new'),
    preview = computed(() => tab.value === 'preview'),
    locked = computed(() => !!blocked.value || saving.value || !allowed.value);
  const headers = ref<HeaderQuery>({});
  const page = ref(1),
    size = ref(PAGE_SIZE),
    total = ref(0),
    filters = ref({ colorName: '', sizeName: '' });
  // 已定价与否由服务端分页区分。已有吊牌价但没有出货价，依然按修改权限办理。
  type Choice = SkuOption & { creating: boolean };
  const rows = ref<Choice[]>([]),
    selected = ref<Choice[]>([]);
  const usable = computed(() => rows.value.filter((row) => !reason(row)));
  const replacements = computed(() => selected.value.filter((row) => row.outPrice != null).length);
  const columns = computed(() => [
    { title: '选择', dataIndex: 'choice', width: 60, headerQuery: false },
    ...(['colorName', 'sizeName', 'brandName', 'subItemCode', 'barcode'] as const)
      .filter(access.view)
      .map((k) => ({ title: labels[k], dataIndex: k, width: 130, headerQuery: true })),
    { title: '原出货价（元）', dataIndex: 'outPrice', width: 140, headerQuery: tab.value === 'existing' ? true : ('resize' as const),
      headerValue: (row: SkuOption) => displayDecimal(row.outPrice), headerCompare: compareNumber },
    { title: '新出货价（元）', dataIndex: 'target', width: 140, headerQuery: 'resize' as const,
      headerValue: (row: SkuOption) => reason(row) ? '—' : displayDecimal(source.value?.amount), headerCompare: compareNumber },
    { title: '处理', dataIndex: 'status', width: 185, headerQuery: 'resize' as const,
      headerValue: (row: SkuOption) => reason(row) || (row.outPrice != null ? '替换原价' : '填入出货价') },
  ]);
  const epoch = ref(0);
  let session = captureSession();
  const validVersion = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  function matchesSource(row: DocumentRow) {
    const quote = props.quote;
    if (!quote || !referenceId(row?.id) || row.id !== quote.id || !validVersion(row.version) || row.version !== quote.version ||
      quote.status !== 'APPROVED' || row.status !== 'APPROVED' || !referenceId(row.styleId)) return false;
    if (row.customerId != null && (!referenceId(row.customerId) || !customerVisible.value)) return false;
    for (const field of ['color', 'size']) {
      const value = row[field];
      if (value != null && (!user.canViewField('sampleQuote', field) || typeof value !== 'string' || !value.trim())) return false;
    }
    return ['styleId', 'customerId', 'color', 'size'].every((key) => quote[key] == null || quote[key] === row[key]) &&
      (quote.amount == null || compareNumber(row.amount, quote.amount) === 0);
  }
  const current = () => open.value && !props.disabled && allowed.value && isCurrentSession(session) &&
    !!source.value && matchesSource(source.value);
  function reason(row: SkuOption & { creating?: boolean }) {
    if (!source.value) return '无来源';
    if (!referenceId(row.id) || !validVersion(row.version) || typeof row.creating !== 'boolean' ||
      !access.write('outPrice', row.creating)) return '规格或出货价权限已变化';
    if (row.outPrice != null && !/^\d{1,14}(?:\.\d{1,4})?$/.test(displayDecimal(row.outPrice))) return '原出货价异常';
    return skuProblem(source.value, row) || access.locked(row);
  }
  function clear() {
    selected.value = [];
    confirmed.value = false;
  }
  function close() {
    ++epoch.value;
    clear();
    open.value = loading.value = checking.value = false;
    source.value = undefined;
    rows.value = [];
    total.value = 0;
    blocked.value = '';
    filters.value = { colorName: '', sizeName: '' };
    headers.value = {};
  }
  const scope = () => {
    const stage = itemStageAccess(user);
    return [allowed.value, stage.formal, stage.design, customerVisible.value,
      access.write('outPrice', true), access.write('outPrice', false),
      ...['number', 'color', 'size'].map((key) => user.canViewField('sampleQuote', key)),
      ...(['brandName', 'subItemCode', 'barcode'] as const).map(access.view)].join(',');
  };
  // 换单再切回同一主键也必须重新复核。同步失效，避免旧报价或在途规格页回填。
  watch([() => user.loginStamp, () => user.permissionVersion, scope, () => props.disabled,
    ...['id', 'version', 'status', 'styleId', 'customerId', 'amount', 'color', 'size'].map((key) => () => props.quote?.[key])],
    close, { flush: 'sync' });
  onBeforeUnmount(close);
  async function start() {
    if (!props.quote?.id || !referenceId(props.quote.id) || !validVersion(props.quote.version) || props.quote.status !== 'APPROVED' ||
      !allowed.value || props.disabled || open.value || checking.value || saving.value) return;
    const { id } = props.quote;
    close();
    session = captureSession();
    const token = epoch.value;
    checking.value = true;
    try {
      // 列表可能已剔除无权的客户、款色或尺码。只使用按真实转单权限复核的单头。
      const { data } = await sampleApi('quote').detail(id, 'price');
      if (token !== epoch.value || !allowed.value || !isCurrentSession(session) || props.disabled || props.quote?.id !== id) return;
      if (!matchesSource(data)) return message.warning('报价已变化，请刷新后重新选择');
      const error = quoteProblem(data);
      if (error) return message.warning(error);
      source.value = { ...data };
    } catch {
      // 请求层已显示授权或连接异常，不能退回可能被裁剪的列表行。
      return;
    } finally {
      if (token === epoch.value) checking.value = false;
    }
    blocked.value = '';
    filters.value = { colorName: '', sizeName: '' };
    open.value = true;
    switchTab(access.write('outPrice', true) ? 'new' : 'existing');
  }
  function switchTab(key: string) {
    if (!current() || locked.value || !['new', 'existing', 'preview'].includes(key)) return;
    if (key !== 'preview' && !access.write('outPrice', key === 'new')) return;
    ++epoch.value;
    tab.value = key;
    // 候选没有旧价，核对页必须展示实际将提交的所有规格，禁止残留其他页签的筛选。
    headers.value = {};
    confirmed.value = loading.value = false;
    if (!preview.value) void load(1);
  }
  function reset() {
    headers.value = {};
    filters.value = { colorName: '', sizeName: '' };
    void load(1);
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (PAGE_SIZE_OPTIONS.includes(String(size.value))) return;
      size.value = PAGE_SIZE;
      if (open.value && !preview.value) void load(1);
    }
  );
  async function load(num: number, pageSize = size.value) {
    const creating = tab.value === 'new';
    if (locked.value || !source.value || preview.value || !current() || !access.write('outPrice', creating)) return;
    const token = ++epoch.value;
    page.value = size.value === pageSize ? num : 1;
    size.value = pageSize;
    rows.value = [];
    loading.value = true;
    const query = {
      ...headers.value,
      pageNum: page.value,
      pageSize: size.value,
      itemId: String(source.value.styleId),
      colorName: String(source.value.color || filters.value.colorName || '') || undefined,
      sizeName: String(source.value.size || filters.value.sizeName || '') || undefined,
    };
    try {
      const result = await (creating ? productPriceApi.candidates(query) : productPriceApi.page(query));
      if (token !== epoch.value || !current() || !access.write('outPrice', creating)) return;
      const list = result.data.list.filter((row) => row?.itemId === query.itemId && referenceId(row.id));
      const next = list.filter((row) => validVersion(row.version) &&
        (!creating || (row.outPrice == null && row.tagPrice == null && row.costPrice == null))).map((row) => ({ ...row, creating }));
      const seen = new Set(list.map((row) => row.id));
      const duplicate = seen.size !== list.length;
      if (selected.value.some((old) => seen.has(old.id) && (duplicate || !next.some((row) => old.id === row.id &&
        old.version === row.version && old.creating === creating && old.outPrice === row.outPrice && !reason(row))))) {
        clear();
        message.warning('已选规格或原价有变化，请重新勾选');
      }
      if (duplicate) throw new Error('重复规格');
      rows.value = next;
      total.value = result.data.total;
    } catch {
      if (token === epoch.value) total.value = 0;
    } finally {
      if (token === epoch.value) loading.value = false;
    }
  }
  function change(row: Choice, on: boolean) {
    if (!current() || locked.value || loading.value || !(preview.value ? selected.value : rows.value).includes(row)) return;
    confirmed.value = false;
    if (!on) {
      selected.value = selected.value.filter((s) => s.id !== row.id);
      return;
    }
    if (reason(row) || selected.value.some((s) => s.id === row.id)) return;
    if (selected.value.length >= 100) return message.warning('每次最多选择 100 个规格');
    selected.value.push(row);
  }
  function selectPage() {
    if (!current() || locked.value || loading.value || preview.value) return;
    const next = usable.value.filter((row) => !selected.value.some((s) => s.id === row.id));
    if (next.length + selected.value.length > 100) return message.warning('每次最多选择 100 个规格，请逐项勾选');
    confirmed.value = false;
    selected.value.push(...next);
  }
  const confirmReplacement = computed(() => {
    const token = epoch.value;
    const checked = selected.value;
    return (event: { target: { checked: boolean } }) => {
      if (token !== epoch.value || checked !== selected.value || !current() || !preview.value || locked.value || !replacements.value) return;
      confirmed.value = event.target.checked === true;
    };
  });
  const submit = computed(() => {
    const token = epoch.value;
    const checked = selected.value;
    return () => token === epoch.value && checked === selected.value ? commit() : undefined;
  });
  async function commit() {
    if (!preview.value || locked.value || !source.value || !current()) return;
    const body = transferRows(source.value, selected.value, confirmed.value);
    if (!body.length || selected.value.some((s) => reason(s))) return message.warning('请重新核对报价和规格');
    saving.value = true;
    const token = ++epoch.value;
    try {
      const result = await quoteBatchApi.transfer(body);
      if (token !== epoch.value || !isCurrentSession(session)) return;
      const ids = new Set(body.map((entry) => entry.skuId));
      if (!Array.isArray(result.data) || result.data.length !== ids.size || result.data.some((id) => !ids.delete(id))) {
        blocked.value = '回写结果与勾选规格不一致，请关闭窗口并刷新核对价格';
        return;
      }
      message.success('已更新 ' + result.data.length + ' 个规格的出货价，请到「规格价格」核对');
      close();
    } catch (error) {
      if (token !== epoch.value || !isCurrentSession(session)) return;
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) blocked.value = '请求结果未知，请关闭窗口并刷新核对价格';
      else if ([30038, 30002, 30005].includes(code)) blocked.value = '数据或权限已变化，请关闭窗口后重新查询';
    } finally {
      saving.value = false;
    }
  }

  // 价格引用以规格主键读取，款色款码行的主键不等于颜色、尺码档案主键。
  const skuRows = () => preview.value ? selected.value : rows.value;
  const canReadSku = () => open.value && allowed.value && !!source.value && !loading.value && !blocked.value &&
    user.canViewField('productItem', 'skus');
  const matchesQuote = (row: SkuOption) => !!row.itemId && row.itemId === source.value?.styleId;
  const rowAnchors = useReferenceAnchors();
  const skuFields = useSourceColumns<SkuOption>(skuRows,
    () => canReadSku() && rowAnchors.visible('colorName', 'sizeName', 'brandName', 'subItemCode', 'barcode', 'outPrice'), [
    { source: 'productPrice', slot: 'sku', label: '规格', id: (row) => matchesQuote(row) ? row.id : undefined },
  ]);
  const { columns: standardFields } = useStandardSources<SkuOption>({
    rows: skuRows,
    read: key => access.view(key) && rowAnchors.visible(key),
    ids: (row) => matchesQuote(row) ? row : undefined,
    enabled: canReadSku,
  });
</script>
<style scoped>
  .sheet {
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
  }
  .sheet > .table-btn-block {
    margin-bottom: 0;
  }
  .summary {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  .sheet :deep(.ant-tabs-nav) {
    margin-bottom: 0;
  }
  .amount {
    color: var(--ant-color-primary);
    font-weight: 600;
  }
</style>
