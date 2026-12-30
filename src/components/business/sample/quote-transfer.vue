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
      <a-checkbox v-if="preview && replacements" :checked="confirmed" :disabled="locked" @change="confirmed = $event.target.checked">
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
  const rows = ref<SkuOption[]>([]),
    selected = ref<SkuOption[]>([]);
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
  let epoch = 0,
    session = captureSession();
  function reason(row: SkuOption) {
    return source.value ? skuProblem(source.value, row) || access.locked(row) : '无来源';
  }
  function clear() {
    selected.value = [];
    confirmed.value = false;
  }
  function close() {
    ++epoch;
    clear();
    open.value = loading.value = checking.value = false;
    source.value = undefined;
    rows.value = [];
  }
  watch(() => user.permissionVersion, close);
  onBeforeUnmount(close);
  async function start() {
    if (!props.quote?.id || !allowed.value || props.disabled || checking.value || saving.value) return;
    const { id, version } = props.quote;
    close();
    session = captureSession();
    const token = epoch;
    checking.value = true;
    try {
      // 列表可能已剔除无权的客户、款色或尺码。只使用按真实转单权限复核的单头。
      const { data } = await sampleApi('quote').detail(id, 'price');
      if (token !== epoch || !allowed.value || !isCurrentSession(session) || props.disabled || props.quote?.id !== id) return;
      if (data.id !== id || data.version !== version) return message.warning('报价已变化，请刷新后重新选择');
      const error = quoteProblem(data);
      if (error) return message.warning(error);
      source.value = data;
    } catch {
      // 请求层已显示授权或连接异常，不能退回可能被裁剪的列表行。
      return;
    } finally {
      if (token === epoch) checking.value = false;
    }
    blocked.value = '';
    filters.value = { colorName: '', sizeName: '' };
    open.value = true;
    switchTab(access.write('outPrice', true) ? 'new' : 'existing');
  }
  function switchTab(key: string) {
    if (locked.value) return;
    if (key !== 'preview' && !access.write('outPrice', key === 'new')) return;
    ++epoch;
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
    if (locked.value || !source.value || preview.value || !isCurrentSession(session)) return;
    const token = ++epoch;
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
      const result = await (tab.value === 'new' ? productPriceApi.candidates(query) : productPriceApi.page(query));
      if (token !== epoch || !isCurrentSession(session) || !allowed.value) return;
      rows.value = result.data.list.filter((row) => row.itemId === query.itemId);
      total.value = result.data.total;
    } catch {
      if (token === epoch) total.value = 0;
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function change(row: SkuOption, on: boolean) {
    if (locked.value || loading.value) return;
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
    if (locked.value || loading.value || preview.value) return;
    const next = usable.value.filter((row) => !selected.value.some((s) => s.id === row.id));
    if (next.length + selected.value.length > 100) return message.warning('每次最多选择 100 个规格，请逐项勾选');
    confirmed.value = false;
    selected.value.push(...next);
  }
  async function submit() {
    if (!preview.value || locked.value || !source.value || !isCurrentSession(session)) return;
    const body = transferRows(source.value, selected.value, confirmed.value);
    if (!body.length || selected.value.some((s) => reason(s))) return message.warning('请重新核对报价和规格');
    saving.value = true;
    const token = ++epoch;
    try {
      const result = await quoteBatchApi.transfer(body);
      if (token !== epoch || !isCurrentSession(session)) return;
      message.success('已更新 ' + result.data.length + ' 个规格的出货价，请到「规格价格」核对');
      close();
    } catch (error) {
      if (token !== epoch || !isCurrentSession(session)) return;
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
