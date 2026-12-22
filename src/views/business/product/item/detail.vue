<template>
  <RecordPanel :open="open" :title="title" :busy="busy" :navigation="navigation" :dirty="false" @close="close">
    <a-spin :spinning="loading || busy">
      <div v-if="item" class="workspace">
        <a-card v-if="view('parts') && item.parts?.length" size="small" title="套装组成" :bordered="false">
          <a-space wrap>
            <template v-for="part in item.parts" :key="part.id">
              <a-button v-if="part.ownerSetId === item.id && part.childItemId" @click="navigate(part.childItemId, item.id)">
                {{ childName(part) }} × {{ part.quantity }} · 维护内建子款
              </a-button>
              <a-tag v-else>{{ childName(part) }} × {{ part.quantity }} · 独立款</a-tag>
            </template>
          </a-space>
        </a-card>
        <a-card size="small" :bordered="false" title="货品规格">
          <template #extra>
            <a-space wrap>
              <a-button v-if="parent" @click="navigate(parent)">返回套装</a-button>
              <a-button @click="form?.showModal(item, true)">款号详情</a-button>
              <a-button v-if="user.hasPermission('product:item:update')" @click="form?.showModal(item)">编辑款号</a-button>
              <EnableSwitch
                v-if="parent && typeof item.disabledFlag === 'boolean' && statusAllowed('productItem')"
                :value="statusValue(item.disabledFlag)"
                confirm-message="确认变更内建子款启停状态？"
                :disabled="busy"
                @change="act('itemStatus')"
              />
            </a-space>
          </template>
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-space wrap>
                <a-button v-if="generateAllowed()" type="primary" :disabled="busy" @click="showGeneration">生成规格</a-button>
                <a-popconfirm v-if="canPrice()" title="按款号及款码的当前价格更新所有未审核规格？" @confirm="act('price')">
                  <a-button :loading="busy">更新未审核价格</a-button>
                </a-popconfirm>
                <a-button :disabled="!list.current || busy" @click="list.open()">详情</a-button>
                <template v-if="statusAllowed('productSku') && view('disabledFlag', 'productSku')">
                  <a-button :disabled="!eligible('disabledFlag', false).length" @click="batch('disabledFlag', false)">启用</a-button>
                  <a-button :disabled="!eligible('disabledFlag', true).length" @click="batch('disabledFlag', true)">停用</a-button>
                </template>
                <template v-if="canApprove() && view('priceApprovedFlag', 'productSku')">
                  <a-button :disabled="!eligible('priceApprovedFlag', true).length" @click="batch('priceApprovedFlag', true)">审核价格</a-button>
                  <a-button :disabled="!eligible('priceApprovedFlag', false).length" @click="batch('priceApprovedFlag', false)">撤审价格</a-button>
                </template>
                <a-button
                  v-if="item.setFlag && view('mappings') && view('parts')"
                  :disabled="!list.single"
                  @click="list.single && openMapping(list.single)"
                  >套装对照</a-button
                >
                <a-input-search v-model:value="keyword" allow-clear placeholder="条码、颜色、尺码或品牌" @change="page = 1" />
              </a-space>
            </div>
            <div class="table-setting-block"><TableOperator v-model="columns" :table-id="null" :refresh="refresh" /></div>
          </div>
          <RecordTable
            v-bind="list.table"
            :local-page="{ current: page, pageSize }"
            @rows-change="pageRows = $event"
            @local-total="total = $event"
            @query-change="page = 1"
            :local-value="skuValue"
            :columns="columns"
            :data-source="filtered"
            size="small"
            bordered
            :pagination="false"
            row-key="id"
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, text }">
              <template v-if="column.dataIndex === 'itemColorId'">{{ colorName(text) }}</template>
              <template v-else-if="column.dataIndex === 'itemSizeId'">{{ sizeName(text) }}</template>
              <template v-else-if="column.dataIndex === 'itemBrandId'">{{ brandName(text) }}</template>
              <template v-else-if="column.dataIndex === 'disabledFlag' && typeof text === 'boolean'">
                <a-tag>{{ text ? '停用' : '启用' }}</a-tag>
              </template>
              <template v-else-if="column.dataIndex === 'priceApprovedFlag' && typeof text === 'boolean'">
                <a-tag :color="text ? 'green' : 'default'">{{ text ? '已审核' : '未审核' }}</a-tag>
              </template>
            </template>
          </RecordTable>
          <RecordPreview :list="list" :columns="columns" title="货品规格">
            <template #value="{ record, column }">{{ skuValue(record as Sku, column.dataIndex!) ?? '—' }}</template>
          </RecordPreview>
          <div class="query-table-page">
            <span class="record-count">已选 {{ list.selected.length }} 条</span>
            <a-pagination
              v-model:current="page"
              v-model:page-size="pageSize"
              :total="total"
              :page-size-options="PAGE_SIZE_OPTIONS"
              :show-total="showTableTotal"
              show-size-changer
              show-quick-jumper
            />
          </div>
        </a-card>
      </div>
      <a-result v-else-if="!loading" status="warning" title="无法加载当前款号，请关闭后重新查询" />
    </a-spin>
    <template #footer
      ><a-space><a-button :disabled="busy" @click="close">关闭</a-button></a-space></template
    >
    <ItemForm ref="form" @reload-list="changed" />
    <RecordPanel v-model:open="generating" title="按组合补齐规格" :busy="busy">
      <a-alert type="info" show-icon message="只补齐启用款色、款码与可用品牌的新组合。新增规格默认停用，已有条码、价格和启停状态均保留。" />
      <p>未指定的条码由系统分配。如需使用外部条码，请选择相应组合并填写。</p>
      <a-button v-if="manualAllowed" @click="manual.push({ itemColorId: '', itemSizeId: '' })">指定外部条码</a-button>
      <a-button danger :disabled="!manualSelection.some(Boolean)" @click="removeManual">移除所选</a-button>
      <a-row v-for="(row, i) in manual" :key="i" class="barcode-line" :gutter="[10, 8]">
        <a-col :xs="12" :md="5"
          ><a-select v-model:value="row.itemColorId" placeholder="款色"
            ><a-select-option v-for="c in item?.colors?.filter((c) => c.disabledFlag === false)" :key="c.id" :value="c.id"
              >{{ c.code }} {{ c.name }}</a-select-option
            ></a-select
          ></a-col
        >
        <a-col :xs="12" :md="5"
          ><a-select v-model:value="row.itemSizeId" placeholder="款码"
            ><a-select-option v-for="s in item?.sizes?.filter((s) => s.disabledFlag === false)" :key="s.id" :value="s.id"
              >{{ s.code }} {{ s.name }}</a-select-option
            ></a-select
          ></a-col
        >
        <a-col v-if="item?.splitBrandFlag" :xs="12" :md="5"
          ><a-select v-model:value="row.itemBrandId" placeholder="品牌"
            ><a-select-option v-for="b in item.brands" :key="b.id" :value="b.id">{{ b.brandName || b.brandId }}</a-select-option></a-select
          ></a-col
        >
        <a-col :xs="12" :md="6"><a-input v-model:value.trim="row.barcode" placeholder="条码" /></a-col>
        <a-col><a-checkbox v-model:checked="manualSelection[i]" /></a-col>
      </a-row>
      <template #footer="{ close: requestClose }"
        ><a-space style="display: flex"
          ><a-button :disabled="busy" @click="requestClose()">取消</a-button
          ><a-button type="primary" :loading="busy" @click="act('generate')">确认生成</a-button></a-space
        ></template
      >
    </RecordPanel>
    <RecordPanel v-model:open="mapping" title="套装规格对照" :busy="busy">
      <a-alert v-if="mappedSku?.disabledFlag !== true" type="info" message="只允许为停用的套装规格调整对照。" show-icon />
      <a-form layout="vertical">
        <a-form-item v-for="part in item?.parts" :key="part.id" :label="childName(part) + ' × ' + part.quantity">
          <a-select
            v-if="part.id"
            v-model:value="picks[part.id]"
            :loading="loadingChildren"
            :disabled="!canMap() || mappedSku?.disabledFlag !== true || loadingChildren"
            :options="options[part.id]"
            show-search
            option-filter-prop="label"
            placeholder="选择已启用的子规格"
          />
        </a-form-item>
      </a-form>
      <template #footer="{ close: requestClose }"
        ><a-space style="display: flex">
          <a-button :disabled="busy" @click="requestClose()">取消</a-button>
          <a-button
            v-if="canMap() && mappedSku?.disabledFlag === true"
            type="primary"
            :loading="busy"
            :disabled="loadingChildren"
            @click="act('mapping', mappedSku)"
            >保存</a-button
          >
        </a-space></template
      >
    </RecordPanel>
  </RecordPanel>
</template>

<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import { computed, ref, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { identity, skuLabel, type Item, type Sku, type SetPart, type Combination } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { ENABLE_STATUS_ENUM, PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import ItemForm from './form.vue';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const form = ref<InstanceType<typeof ItemForm>>();
  const user = useUserStore();
  const view = (key: string, resource = 'productItem') => user.canViewField(resource, key);
  const edit = (key: string, resource = 'productItem') => user.canEditField(resource, key);
  const open = ref(false);
  const loading = ref(false);
  const busy = ref(false);
  const item = shallowRef<Item>();
  const parent = ref<string>();
  const title = computed(() => '规格管理 · ' + ([item.value?.code, item.value?.name].filter(Boolean).join(' · ') || item.value?.id || '款号档案'));
  const keyword = ref('');
  const pageSize = ref(PAGE_SIZE);
  const page = ref(1);
  const filtered = computed(() => {
    const current = item.value;
    if (!current || !view('skus')) return [];
    const term = keyword.value.trim().toLowerCase();
    return (current.skus || []).filter((row) => !term || skuLabel(current, row).toLowerCase().includes(term));
  });
  const total = ref(0);
  const pageRows = shallowRef<Sku[]>([]);
  const list = useRecordList(() => pageRows.value, { disabled: () => busy.value || loading.value });
  function skuValue(row: Sku, field: string) {
    const value = row[field as keyof Sku];
    if (field === 'itemColorId') return colorName(String(value));
    if (field === 'itemSizeId') return sizeName(String(value));
    if (field === 'itemBrandId') return brandName(String(value || ''));
    if (typeof value === 'boolean') return field === 'disabledFlag' ? (value ? '停用' : '启用') : value ? '已审核' : '未审核';
    return value;
  }
  const colorName = (id: string) => item.value?.colors?.find((c) => c.id === id)?.name || id;
  const sizeName = (id: string) => item.value?.sizes?.find((c) => c.id === id)?.name || id;
  const brandName = (id: string) => item.value?.brands?.find((c) => c.id === id)?.brandName || id || '—';
  const childName = (p: SetPart) => [p.childCode, p.childName].filter(Boolean).join(' · ') || p.childItemId || '子款';
  const statusValue = (off: boolean) => (off ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value);
  const money = ['tagPrice', 'outPrice', 'costPrice'];
  const canPrice = () =>
    user.hasPermission('product:item:price') &&
    view('sizes') &&
    view('outPrice', 'productItemSize') &&
    money.every((k) => view(k) && edit(k, 'productSku'));
  const canApprove = () =>
    user.hasPermission('product:item:approve') && edit('priceApprovedFlag', 'productSku') && money.every((k) => view(k, 'productSku'));
  const statusAllowed = (resource: string) => user.hasPermission('product:item:status') && edit('disabledFlag', resource);
  const generateAllowed = () =>
    user.hasPermission('product:item:generate') && edit('skus') && view('colors') && view('sizes') && (!item.value?.splitBrandFlag || view('brands'));
  const canMap = () => user.hasPermission('product:item:mapping') && edit('mappings') && view('parts');
  const allowedColumns = computed(() =>
    [
      { dataIndex: 'barcode', title: '条码', width: 185, visible: view('skus') },
      { dataIndex: 'itemColorId', title: '款色', width: 120, visible: view('colors') },
      { dataIndex: 'itemSizeId', title: '款码', width: 120, visible: view('sizes') },
      { dataIndex: 'itemBrandId', title: '品牌', width: 120, visible: view('brands') && !!item.value?.splitBrandFlag },
      { dataIndex: 'tagPrice', title: '吊牌价', width: 115, visible: view('tagPrice', 'productSku') },
      { dataIndex: 'outPrice', title: '出货价', width: 115, visible: view('outPrice', 'productSku') },
      { dataIndex: 'costPrice', title: '成本价', width: 115, visible: view('costPrice', 'productSku') },
      { dataIndex: 'priceApprovedFlag', title: '价格审核', width: 142, visible: view('priceApprovedFlag', 'productSku') },
      { dataIndex: 'disabledFlag', title: '状态', width: 100, visible: view('disabledFlag', 'productSku') },
    ].filter((c) => c.visible)
  );
  // 套装和普通款的列不同，列偏好只保留到本次打开结束。
  const saved = ref<typeof allowedColumns.value>();
  const columns = computed({
    get: () => (saved.value || allowedColumns.value).filter((c) => allowedColumns.value.some((a) => a.dataIndex === c.dataIndex)),
    set: (val) => {
      saved.value = val;
    },
  });
  const generating = ref(false);
  const manual = ref<Combination[]>([]);
  const manualSelection = ref<boolean[]>([]);
  function removeManual() {
    manual.value = manual.value.filter((_, i) => !manualSelection.value[i]);
    manualSelection.value = [];
  }
  const manualAllowed = computed(() => view('disabledFlag', 'productItemColor') && view('disabledFlag', 'productItemSize') && view('splitBrandFlag'));
  const mapping = ref(false);
  const mappedSku = shallowRef<Sku>();
  const loadingChildren = ref(false);
  const picks = ref<Record<string, string>>({});
  const options = ref<Record<string, { value: string; label: string }[]>>({});
  let seq = 0;
  let session = captureSession();
  function close() {
    if (busy.value) return;
    ++seq;
    list.closePreview();
    pageRows.value = [];
    open.value = false;
    mapping.value = generating.value = false;
    item.value = undefined;
  }
  function showModal(row: Item) {
    if (!user.hasPermission('product:item:query')) return;
    if (view('skus')) {
      session = captureSession();
      open.value = true;
      void navigate(row.id);
    }
  }
  async function navigate(id: string, owner?: string, reset = true) {
    if (!isCurrentSession(session) || !user.hasPermission('product:item:query') || !view('skus')) return;
    const request = ++seq;
    if (reset) {
      saved.value = undefined;
      keyword.value = '';
      page.value = 1;
      item.value = undefined;
    }
    loading.value = true;
    try {
      const { data } = await itemApi.detail(id, owner);
      if (request !== seq || !isCurrentSession(session)) return;
      parent.value = owner;
      item.value = data;
      page.value = Math.min(page.value, Math.max(1, Math.ceil(filtered.value.length / pageSize.value)));
    } catch (e) {
      if (request === seq && isCurrentSession(session) && !isStaleSessionError(e)) {
        item.value = undefined;
        errorReporter.captureError(e);
      }
    } finally {
      if (request === seq) loading.value = false;
    }
  }
  function refresh() {
    if (item.value) return navigate(item.value.id, parent.value, false);
  }
  function changed() {
    emit('reloadList');
    void refresh();
  }
  function showGeneration() {
    if (!generateAllowed()) return;
    manual.value = [];
    manualSelection.value = [];
    generating.value = true;
  }
  async function openMapping(sku: Sku) {
    const current = item.value;
    if (!current || !view('parts') || !view('mappings') || !view('skus')) return;
    mappedSku.value = sku;
    picks.value = Object.fromEntries((current.mappings || []).filter((m) => m.setSkuId === sku.id).map((m) => [m.partId, m.childSkuId]));
    options.value = {};
    mapping.value = true;
    loadingChildren.value = true;
    try {
      for (const part of current.parts || []) {
        if (!part.id || !part.childItemId) continue;
        const child = (await itemApi.detail(part.childItemId, part.ownerSetId)).data;
        if (current !== item.value || mappedSku.value !== sku || !mapping.value || !isCurrentSession(session)) return;
        options.value[part.id] = (child.skus || [])
          .filter((s) => s.disabledFlag === false || picks.value[part.id!] === s.id)
          .map((s) => ({ value: s.id, label: skuLabel(child, s) }));
      }
    } catch (e) {
      if (mappedSku.value === sku && isCurrentSession(session) && !isStaleSessionError(e)) {
        mapping.value = false;
        errorReporter.captureError(e);
      }
    } finally {
      if (mappedSku.value === sku) loadingChildren.value = false;
    }
  }
  async function act(action: 'price' | 'itemStatus' | 'generate' | 'mapping', sku?: Sku) {
    const current = item.value;
    if (
      busy.value ||
      !current ||
      loading.value ||
      !isCurrentSession(session) ||
      !user.hasPermission('product:item:query') ||
      !view('skus') ||
      (sku && !current.skus?.includes(sku))
    )
      return;
    busy.value = true;
    const id = identity(current);
    let notice = '已更新';
    try {
      if (action === 'generate' && generateAllowed()) {
        if (manual.value.some((m) => !m.itemColorId || !m.itemSizeId || !m.barcode || (current.splitBrandFlag && !m.itemBrandId)))
          return message.warning('请完整填写外部条码和组合');
        const { data } = await itemApi.generate(id, manual.value.length ? manual.value : undefined);
        notice = data ? '已新增 ' + data + ' 个规格' : '现有组合已齐全';
      } else if (action === 'price' && canPrice()) {
        const { data } = await itemApi.prices(id);
        notice = '已更新 ' + data + ' 个规格的价格';
      } else if (action === 'itemStatus' && statusAllowed('productItem') && typeof current.disabledFlag === 'boolean') {
        await itemApi.status(id, !current.disabledFlag);
      } else if (action === 'mapping' && canMap() && sku?.disabledFlag === true && !loadingChildren.value) {
        const mappings = (current.parts || []).map((part) => ({ partId: part.id!, childSkuId: picks.value[part.id!] }));
        if (!mappings.length || mappings.some((m) => !m.childSkuId)) return message.warning('每个组成均需指定子规格');
        await itemApi.map(id, sku.id, mappings);
      } else return;
      if (!isCurrentSession(session)) return;
      generating.value = mapping.value = false;
      message.success(notice);
      emit('reloadList');
      await refresh();
    } catch (e) {
      if (isCurrentSession(session) && !isStaleSessionError(e)) {
        errorReporter.captureError(e);
        generating.value = mapping.value = false;
        await refresh();
      }
    } finally {
      busy.value = false;
    }
  }
  type SkuFlag = 'disabledFlag' | 'priceApprovedFlag';
  const eligible = (key: SkuFlag, next: boolean) => list.targets.filter((row) => row[key] === !next);
  async function batch(key: SkuFlag, next: boolean) {
    const current = item.value;
    if (!current || busy.value || loading.value) return;
    const status = key === 'disabledFlag';
    let version = current.version;
    await runRecordBatch({
      rows: eligible(key, next),
      busy,
      action: status ? (next ? '停用' : '启用') : next ? '审核价格' : '撤审价格',
      label: (row) => skuLabel(current, row),
      async execute(row) {
        // 上一条写入会推进聚合版本。重读并校验下一行，遇到外部并发写立即停止。
        const latest = version === current.version ? current : (await itemApi.detail(current.id, current.ownerSetId)).data;
        const sku = latest.skus?.find((s) => s.id === row.id);
        if (
          !isCurrentSession(session) ||
          current !== item.value ||
          !user.hasPermission('product:item:query') ||
          !view('skus') ||
          !view(key, 'productSku') ||
          latest.version !== version ||
          !sku ||
          sku.version !== row.version ||
          sku[key] !== !next
        )
          throw new Error('规格已变化');
        if (status && statusAllowed('productSku')) await itemApi.skuStatus(identity(latest), row.id, next);
        else if (!status && canApprove()) await itemApi.approval(identity(latest), row.id, next);
        else throw new Error('操作权限已变化');
        version++;
      },
      refresh() {
        emit('reloadList');
        return refresh();
      },
    });
  }
  const locked = computed(() => busy.value || !!form.value?.open || generating.value || mapping.value || list.previewOpen);
  defineExpose({ showModal, close, open, locked });
</script>
<style scoped>
  .workspace {
    display: grid;
    gap: 16px;
    grid-template-columns: minmax(0, 1fr);
  }
  .workspace :deep(.ant-card-head-wrapper) {
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 0;
  }
  .barcode-line {
    margin-top: 12px;
  }
  .barcode-line .ant-select {
    width: 100%;
  }
</style>
