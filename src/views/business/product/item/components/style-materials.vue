<template>
  <div class="style-materials">
    <a-space wrap>
      <RowSettings group="materials" />
      <a-button data-design-button="引用面料" v-if="canUse(false) && !readonly" type="primary" :disabled="pending || model.length >= 200" @click="choose(false)">引用面料</a-button>
      <a-button data-design-button="引用辅料" v-if="canUse(true) && !readonly" :disabled="pending || model.length >= 200" @click="choose(true)">引用辅料</a-button>
      <span class="muted">保存时复制规格、色号、单位和年份季节。仅在确认同步后更新。</span>
    </a-space>
    <a-space wrap v-if="model.length">
      <a-segmented v-model:value="kind" :options="['全部', '面料', '辅料']" />
      <a-button data-design-button="用料清单试算" @click="preview = true">用料清单试算</a-button>
    </a-space>
    <div v-if="canConfirm || canUnconfirm || canApprove || canRevoke" class="material-switcher">
      <a-select v-model:value="selectedLines" mode="multiple" :options="confirmationOptions" :disabled="confirmationBlocked"
        placeholder="选择已保存的用料行" :max-tag-count="2" class="confirmation-lines" option-filter-prop="label" allow-clear />
      <a-button v-if="canConfirm" data-design-button="用料确认" :disabled="confirmationBlocked || !canChange(true)" @click="emit('confirmMaterial', selectedLines, true)">用料确认</a-button>
      <a-button v-if="canUnconfirm" data-design-button="用料反确认" :disabled="confirmationBlocked || !canChange(false)" @click="emit('confirmMaterial', selectedLines, false)">用料反确认</a-button>
      <a-button v-if="canApprove" data-design-button="用料审核" :disabled="confirmationBlocked || !canChange(true, true)" @click="emit('confirmMaterial', selectedLines, true, true)">用料审核</a-button>
      <a-button v-if="canRevoke" data-design-button="用料撤审" :disabled="confirmationBlocked || !canChange(false, true)" @click="emit('confirmMaterial', selectedLines, false, true)">用料撤审</a-button>
      <span v-if="confirmationBlocked" class="muted">请先保存修改并打开有效款号</span>
    </div>
    <a-modal v-model:open="preview" title="用料清单试算" :width="860" :footer="null">
      <a-space wrap>
        <a-select
          v-if="colors.length"
          v-model:value="pickedColor"
          :options="colors.filter((c) => c.code).map((c) => ({ label: c.name + ' · ' + c.code, value: c.code }))"
          style="width: 180px"
          placeholder="选择款色"
        />
        <a-select
          v-if="sizes.length"
          v-model:value="pickedSize"
          :options="sizes.filter((s) => s.code).map((s) => ({ label: s.name + ' · ' + s.code, value: s.code }))"
          style="width: 160px"
          placeholder="选择款码"
        />
        <a-input-number v-model:value="pieces" :min="1" :max="9999999" :precision="0" addon-after="件" style="width: 155px" />
      </a-space>
      <p class="muted">按当前款色、款码包含通用用料。相同物料、版本、规格、色号和工艺单位合并。试算不写入采购或库存。</p>
      <a-alert v-if="!ready" type="info" message="请先选择款色、款码并填写件数" />
      <template v-else>
        <a-alert v-if="missing" class="margin-bottom10" type="warning" :message="missing + ' 行没有填写用量，未计入试算'" />
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button v-if="detailTable?.hasQuery" @click="resetView">清除查排</a-button>
          </div>
          <div class="table-setting-block">
            <TableOperator
              :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_MATERIAL_PREVIEW"
              :model-value="previewSource"
              :show-fullscreen="false"
              :refresh="resetView"
              @update:model-value="setColumns"
            />
          </div>
        </div>
        <a-empty v-if="!previewColumns.length" description="请在列设置中恢复已隐藏的列" />
        <RecordTable v-else ref="detailTable" :columns="previewColumns" :data-source="totals" row-key="key" size="small"
          bordered :pagination="false" :scroll="{ x: 'max-content', y: 380 }" :local-page="localPage"
          @query-change="queryChanged" @local-rows="syncRows" />
        <div v-if="hasPages" class="query-table-page">
          <a-pagination
            :total="matched.length"
            :current="previewPage"
            :page-size="size"
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            show-size-changer
            show-less-items
            show-quick-jumper
            @change="switchPage"
          />
        </div>
      </template>
    </a-modal>
    <div class="material-switcher" v-if="options.length">
      <a-select aria-label="选择用料行" show-search option-filter-prop="label" :options="options" :value="currentIndex" @change="selectRow" />
      <a-space>
        <a-button :disabled="position <= 0" @click="selectRow(options[position - 1].value)">上一行</a-button>
        <span>{{ position + 1 }} / {{ options.length }}</span>
        <a-button :disabled="position + 1 >= options.length" @click="selectRow(options[position + 1].value)">下一行</a-button>
      </a-space>
    </div>
    <a-empty v-else :description="kind === '全部' ? '尚未引用面辅料' : '没有匹配的' + kind" />
    <a-card
      v-for="{ row, index } in currentRows"
      :key="row.id || index"
      size="small"
      :title="[row.snapshot?.code, row.snapshot?.name].filter(Boolean).join(' · ') || '面辅料 ' + (index + 1)"
    >
      <template #extra
        ><a-space
          ><a-tag v-if="row.snapshot" :color="row.snapshot.accessory ? 'gold' : 'blue'">{{ row.snapshot.accessory ? '辅料' : '面料' }}</a-tag>
          <a-tag v-else>来源不可访问</a-tag>
          <a-checkbox v-if="row.snapshot && !row.snapshot.accessory" :disabled="rowLocked(row) || primaryLocked" :checked="row.primaryFlag" @update:checked="setPrimary(index, $event)"
            >主面料</a-checkbox
          >
          <a-tag>来源版本 {{ row.sourceVersion }}</a-tag
          ><a-button data-design-button="移除" v-if="!rowLocked(row)" danger size="small" @click="remove(index)">移除</a-button></a-space
        ></template
      >
      <a-descriptions size="small" :column="{ xs: 1, sm: 1, md: 2 }">
        <a-descriptions-item v-if="row.confirmation?.confirmed != null && showResult('confirmed')" label="确认状态">
          <a-tag :color="row.confirmation.confirmed ? 'green' : 'default'">{{ row.confirmation.confirmed ? '已确认' : '待确认' }}</a-tag>
        </a-descriptions-item>
        <a-descriptions-item v-if="row.confirmation?.confirmedByName && showResult('confirmedByName')" label="确认人">{{ row.confirmation.confirmedByName }}</a-descriptions-item>
        <a-descriptions-item v-if="row.confirmation?.confirmedAt && showResult('confirmedAt')" label="确认时间">{{ row.confirmation.confirmedAt }}</a-descriptions-item>
        <a-descriptions-item v-if="row.confirmation?.approved != null && showResult('approved')" label="审核状态">
          <a-tag :color="row.confirmation.approved ? 'green' : 'default'">{{ row.confirmation.approved ? '已审核' : '待审核' }}</a-tag>
        </a-descriptions-item>
        <a-descriptions-item v-if="row.confirmation?.approvedByName && showResult('approvedByName')" label="审核人">{{ row.confirmation.approvedByName }}</a-descriptions-item>
        <a-descriptions-item v-if="row.confirmation?.approvedAt && showResult('approvedAt')" label="审核时间">{{ row.confirmation.approvedAt }}</a-descriptions-item>
        <a-descriptions-item v-if="row.snapshot?.specs?.length" label="规格">
          <a-space wrap
            ><a-tag v-for="s in row.snapshot.specs" :key="s.name" class="spec-label">{{ describeSpec(s) }}</a-tag></a-space
          >
        </a-descriptions-item>
        <a-descriptions-item v-if="row.snapshot?.colors?.length" label="颜色色号">{{ row.snapshot.colors.join('、') }}</a-descriptions-item>
        <a-descriptions-item v-if="row.snapshot?.composition" label="成分">{{ row.snapshot.composition }}</a-descriptions-item>
        <a-descriptions-item v-if="row.snapshot?.gramWeight" label="克重">{{ displayDecimal(row.snapshot.gramWeight) }} g/㎡</a-descriptions-item>
        <a-descriptions-item v-if="row.snapshot?.fabricWidth" label="幅宽">{{ displayDecimal(row.snapshot.fabricWidth) }} cm</a-descriptions-item>
        <a-descriptions-item v-if="row.snapshot?.purchaseUnit" label="采购单位">{{ row.snapshot.purchaseUnit }}</a-descriptions-item>
        <a-descriptions-item
          v-if="
            row.snapshot?.purchasePrice != null && user.canViewField(row.snapshot?.accessory ? 'materialAccessory' : 'materialItem', 'purchasePrice')
          "
          label="含税采购价"
          >{{ displayDecimal(row.snapshot.purchasePrice) }}</a-descriptions-item
        >
        <a-descriptions-item v-if="row.snapshot?.processUnit" label="工艺单位">{{ row.snapshot.processUnit }}</a-descriptions-item>
        <a-descriptions-item v-if="row.snapshot?.units?.length" label="辅助单位">{{ row.snapshot.units.join('、') }}</a-descriptions-item>
        <a-descriptions-item v-if="row.snapshot?.seasons?.length" label="年份季节">{{ row.snapshot.seasons.join('、') }}</a-descriptions-item>
      </a-descriptions>
      <div class="usage">
        <label v-if="colors.length"
          >适用款色<a-select
            v-model:value="row.styleColor"
            placeholder="所有款色"
            allow-clear
            :disabled="rowLocked(row)"
            :options="colors.filter((c) => c.code).map((c) => ({ label: c.code + ' · ' + c.name, value: c.code }))"
        /></label>
        <label v-if="row.snapshot?.colors?.length"
          >选用色号<a-select
            :disabled="rowLocked(row)"
            v-model:value="row.colorNumber"
            @change="resetAlternate(row)"
            placeholder="未指定"
            allow-clear
            :options="row.snapshot.colors.map((value) => ({ value }))"
        /></label>
        <label v-if="row.snapshot?.colors?.length && showResult('alternateColor')">替代色号
          <a-select v-model:value="row.alternateColor" :disabled="rowLocked(row) || !canAlternate || !row.colorNumber"
            placeholder="先选主色，再选替代色" allow-clear :options="row.snapshot.colors.filter((value) => value !== row.colorNumber).map((value) => ({ value }))" />
        </label>
        <label v-if="sizes.length"
          >适用款码<a-select
            :disabled="rowLocked(row)"
            v-model:value="row.styleSize"
            placeholder="所有款码"
            allow-clear
            :options="sizes.filter((s) => s.code).map((s) => ({ label: s.code + ' · ' + s.name, value: s.code }))"
        /></label>
        <label v-if="row.snapshot?.specs?.length"
          >选用规格<a-select
            :disabled="rowLocked(row)"
            v-model:value="row.specName"
            allow-clear
            placeholder="未指定"
            :options="row.snapshot.specs.map((v) => ({ value: v.name, label: [v.code, v.name].filter(Boolean).join(' · ') }))"
        /></label>
        <label>损耗率（%）<DecimalNumber v-model:value="row.lossRate" :disabled="rowLocked(row)" :min="0" :precision="8" style="width: 100%" /></label>
        <label>使用部位<ArchiveText kind="part" :context="row" :disabled="rowLocked(row)" v-model:value="row.usageName" :maxlength="120" placeholder="使用部位" /></label>
        <label
          >用量（{{ row.snapshot?.processUnit || '工艺单位' }}）<DecimalNumber
            :precision="8"
            style="width: 100%"
            v-model:value="row.quantity"
            :disabled="rowLocked(row)"
        /></label>
        <label>款号用料说明<a-input v-model:value="row.remark" :disabled="rowLocked(row)" :maxlength="300" /></label>
      </div>
      <a-space wrap style="margin-top: 10px">
        <a-button data-design-button="复制用料行" v-if="!readonly && row.snapshot && canUse(!!row.snapshot.accessory)" size="small" :disabled="model.length >= 200" @click="duplicate(index)">复制用料行</a-button>
        <span v-if="row.quantity">含损耗用量 {{ gross(row) }} {{ row.snapshot?.processUnit }}</span>
      </a-space>
      <RowFields group="materials" :row="row" :editable="!rowLocked(row)" />
    </a-card>
  </div>
  <a-modal v-model:open="open" :title="accessory ? '选择辅料' : '选择面料'" :width="720"
    :body-style="{ display: 'flex', flexDirection: 'column', gap: '8px' }" @cancel="close">
    <a-input-search v-model:value="keyword" style="flex: none" placeholder="按编码或名称搜索" allow-clear enter-button="查询" @search="search(1, pickerSize, keyword.trim())" />
    <a-list :data-source="rows" :loading="pending" size="small" style="min-height: 72px; overflow: auto; overflow-wrap: anywhere">
      <template #renderItem="{ item }">
        <a-list-item>
          <a-list-item-meta :title="[item.code, item.name].filter(Boolean).join(' · ')" :description="item.specifications?.join('、')" />
          <a-button size="small" type="link" :disabled="pending || readonly" @click="add(item)">选用</a-button>
        </a-list-item>
      </template>
    </a-list>
    <template #footer>
      <a-pagination :total="total" :page-size="pickerSize" :current="page" :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal" show-size-changer show-less-items show-quick-jumper @change="search" />
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';

  import ArchiveText from '/@/components/business/archive-text.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import type { MaterialSpec } from '/@/api/business/material/item/item-model';
  function describeSpec(spec: MaterialSpec) {
    return [
      spec.defaultSpec ? '默认' : undefined,
      spec.code,
      spec.name,
      spec.remark,
      spec.specPrice != null ? '规格单价 ' + displayDecimal(spec.specPrice) : undefined,
      spec.specWeight != null ? '规格克重 ' + displayDecimal(spec.specWeight) : undefined,
      spec.specLength != null ? '长 ' + spec.specLength : undefined,
      spec.specWidth != null ? '宽 ' + spec.specWidth : undefined,
      spec.specHeight != null ? '高 ' + spec.specHeight : undefined,
      spec.specDiameter != null ? '直径 ' + spec.specDiameter : undefined,
      spec.specThickness != null ? '厚度 ' + spec.specThickness : undefined,
      spec.innerDiameter != null ? '内径 ' + spec.innerDiameter : undefined,
      spec.holeDiameter != null ? '孔径 ' + spec.holeDiameter : undefined,
      spec.webbingHole != null ? '织带孔 ' + spec.webbingHole : undefined,
      spec.specNameJa != null ? '规格日文名 ' + spec.specNameJa : undefined,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  import { displayDecimal } from '/@/lib/decimal';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import { compareNumber, useRowColumns } from '/@/components/business/design/row-columns';
  import { computed, ref, onBeforeUnmount, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { MATERIAL_YEAR, MATERIAL_SEASON, MATERIAL_UNIT, MATERIAL_COLOR } from '/@/constants/support/dict-const';
  import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
  import type { MaterialItemVO } from '/@/api/business/material/item/item-model';
  import { usageTotals, gross, type StyleMaterial } from '/@/api/business/product/item/item-model';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import {useDesign} from '/@/components/business/design/page-design';
  const design=useDesign();
  const props = defineProps<{ readonly: boolean; confirmationBlocked?: boolean; colors: { code: string; name: string }[]; sizes: { code: string; name: string }[] }>();
  const emit = defineEmits<{ confirmMaterial: [lineIds: string[], confirm: boolean, reviewing?: boolean] }>();
  const model = defineModel<StyleMaterial[]>({ required: true });
  const user = useUserStore();
  const accessory = ref(false);
  const canUse = (a: boolean) =>
    user.hasPermission(a ? 'material:accessory:query' : 'material:item:query') && user.canViewField(a ? 'materialAccessory' : 'materialItem', 'name');
  const canPick = computed(() => canUse(accessory.value));
  const rowLocked = (row: StyleMaterial) => props.readonly || !!row.confirmation?.confirmed || !!row.confirmation?.approved || !row.snapshot;
  const primaryLocked = computed(() => model.value.some((row) => row.primaryFlag && rowLocked(row)));
  const selectedLines = ref<string[]>([]);
  const showResult = (field: string) => user.canViewField('productMaterialConfirmation', field);
  const canAlternate = computed(() => user.canEditField('productMaterialConfirmation', 'alternateColor'));
  function resetAlternate(row: StyleMaterial) {
    if (canAlternate.value && (!row.colorNumber || row.colorNumber === row.alternateColor)) row.alternateColor = undefined;
  }
  const canReview = computed(() => user.hasPermission('product:item:query') &&
    user.canViewField('productItem', 'materials') && user.canEditField('productItem', 'materials'));
  const canConfirm = computed(() => canReview.value && showResult('confirmed') && user.hasPermission('product:item:confirmMaterial'));
  const canUnconfirm = computed(() => canReview.value && showResult('confirmed') && user.hasPermission('product:item:unconfirmMaterial'));
  const canApprove = computed(() => canReview.value && showResult('approved') && user.hasPermission('product:item:materialApprove'));
  const canRevoke = computed(() => canReview.value && showResult('approved') && user.hasPermission('product:item:materialRevoke'));
  const confirmationOptions = computed(() => model.value.flatMap((row, index) => {
    if (!row.id || !row.confirmation || !row.snapshot || !canUse(!!row.snapshot.accessory)) return [];
    const { confirmed, approved } = row.confirmation;
    return [{ value: row.id, label: [index + 1, row.snapshot.name, row.usageName, confirmed != null && (confirmed ? '已确认' : '待确认'),
      approved != null && (approved ? '已审核' : '待审核')].filter(Boolean).join(' · '), confirmed, approved }];
  }));
  const canChange = (confirm: boolean, reviewing = false) => !!selectedLines.value.length && selectedLines.value.every((id) =>
    confirmationOptions.value.some((line) => line.value === id && (reviewing ? line.approved === !confirm : !line.approved && line.confirmed === !confirm)));
  const api = computed(() => (accessory.value ? materialAccessoryApi : materialItemApi));
  const rowColumns = useRowColumns();
  function duplicate(index: number) {
    if (props.readonly || model.value.length >= 200 || !model.value[index]) return;
    const row = { ...model.value[index], id: undefined, primaryFlag: false, confirmation: undefined };
    rowColumns.copy('materials', model.value[index], row);
    model.value.splice(index + 1, 0, row);
    selectRow(index + 1);
  }
  const kind = ref('全部'),
    preview = ref(false),
    pickedColor = ref<string>(),
    pickedSize = ref<string>(),
    pieces = ref(1);
  // 选择值始终指向原草稿行，筛选和翻行不改变整单的顺序或试算范围。
  const selected = ref(0);
  const options = computed(() =>
    model.value.flatMap((row, index) => {
      if (kind.value !== '全部' && (!row.snapshot || (kind.value === '辅料') !== !!row.snapshot.accessory)) return [];
      const parts = [row.snapshot?.code, row.snapshot?.name, row.specName, row.usageName].filter(Boolean);
      return [{ value: index, label: index + 1 + ' · ' + (parts.join(' / ') || '面辅料') }];
    })
  );
  const position = computed(() =>
    Math.max(
      0,
      options.value.findIndex((option) => option.value === selected.value)
    )
  );
  const currentIndex = computed(() => options.value[position.value]?.value);
  const currentRows = computed(() => {
    const index = currentIndex.value;
    return index == null ? [] : [{ row: model.value[index], index }];
  });
  function selectRow(index: number) {
    selected.value = index;
  }
  function remove(index: number) {
    if (!model.value[index] || rowLocked(model.value[index])) return;
    const oldPosition = position.value;
    // 通过后续的原始行号保持“下一行优先，末行回退”的行为。
    const remaining = options.value.filter((o) => o.value !== index);
    const next = remaining[Math.min(oldPosition, remaining.length - 1)]?.value ?? 0;
    model.value = model.value.filter((_, i) => i !== index);
    selectRow(next > index ? next - 1 : next);
  }
  const ready = computed(
    () =>
      !!pieces.value &&
      (!props.colors.length || props.colors.some((c) => c.code === pickedColor.value)) &&
      (!props.sizes.length || props.sizes.some((s) => s.code === pickedSize.value))
  );
  const relevant = computed(() =>
    model.value.filter((row) => (!row.styleColor || row.styleColor === pickedColor.value) && (!row.styleSize || row.styleSize === pickedSize.value))
  );
  const missing = computed(() => relevant.value.filter((row) => !row.quantity).length);
  const previewSource = ['物料', '规格', '色号', '含损耗用量', '工艺单位'].map((title, i) => ({
    title,
    width: [220, 136, 136, 155, 132][i],
    headerCompare: i === 3 ? compareNumber : undefined,
    dataIndex: ['name', 'spec', 'color', 'gross', 'unit'][i],
  }));
  const previewColumns = ref(previewSource);
  function setColumns(next: typeof previewSource) {
    previewColumns.value = permittedColumns(next, (item) => previewSource.some((col) => col.dataIndex === item.dataIndex));
  }
  const totals = computed(() => usageTotals(relevant.value, pieces.value));
  const { detailTable, localPage, matched, page: previewPage, size, hasPages, switchPage, queryChanged, syncRows, reveal } = useDetailPage(totals);
  const resetView = () => reveal(0);
  watch([pickedColor, pickedSize, pieces], resetView);
  const dict = useDictStore();
  const session = captureSession();
  const open = ref(false),
    pending = ref(false),
    keyword = ref(''),
    pickerSize = ref(PAGE_SIZE),
    page = ref(1),
    total = ref(0),
    rows = ref<MaterialItemVO[]>([]);
  let seq = 0;
  function setPrimary(index: number, checked: boolean) {
    if (!primaryLocked.value && !rowLocked(model.value[index])) model.value = model.value.map((row, i) => ({ ...row, primaryFlag: checked && index === i }));
  }
  function choose(isAccessory: boolean) {
    if (props.readonly || !canUse(isAccessory) || model.value.length >= 200) return;
    kind.value = '全部';
    accessory.value = isAccessory;
    open.value = true;
    keyword.value = '';
    void search(1, pickerSize.value, '');
  }
  function close() {
    open.value = false;
    seq++;
    pending.value = false;
    rows.value = [];
    total.value = 0;
    page.value = 1;
  }
  onBeforeUnmount(close);
  watch([canPick, () => props.readonly], () => {
    if (open.value && (!canPick.value || props.readonly)) close();
  });
  let appliedKeyword = '';
  async function search(at: number, limit = pickerSize.value, term = appliedKeyword) {
    if (!open.value || props.readonly || !canPick.value) return;
    const n = limit === pickerSize.value ? at : 1;
    const key = ++seq;
    pending.value = true;
    try {
      const { data } = await api.value.queryPage({
        pageNum: n,
        pageSize: limit,
        keyword: term,
        disabledFlag: user.canViewField(accessory.value ? 'materialAccessory' : 'materialItem', 'disabledFlag') ? false : undefined,
      });
      if (key === seq && isCurrentSession(session) && canPick.value) {
        rows.value = data.list;
        total.value = data.total;
        page.value = n;
        pickerSize.value = limit;
        appliedKeyword = term;
      }
    } catch (e) {
      if (key === seq && isCurrentSession(session)) {
        rows.value = [];
        total.value = 0;
        errorReporter.captureError(e);
      }
    } finally {
      if (key === seq) pending.value = false;
    }
  }
  type Option = { id: string; dataValue: string; dataLabel: string };
  function label(code: string, id?: string | null) {
    return (dict.getDictData(code) as Option[]).find((v) => v.id === id)?.dataLabel;
  }
  async function add(item: MaterialItemVO) {
    if (!open.value || props.readonly || pending.value || !canPick.value || model.value.length >= 200) return;
    const key = ++seq;
    pending.value = true;
    try {
      const { data: r } = await api.value.queryDetail(item.id);
      if (key !== seq || props.readonly || !canPick.value || !isCurrentSession(session) || model.value.length >= 200) return;
      const purchaseUnit = label(MATERIAL_UNIT, r.purchaseUnitId);
      const newIndex = model.value.length;
      model.value = [
        ...model.value,
        {
          materialId: r.id,
          sourceVersion: r.version,
          specName: r.specs?.find((spec) => spec.defaultSpec)?.name,
          snapshot: {
            accessory: accessory.value,
            code: r.code ?? undefined,
            name: r.name ?? undefined,
            specs: r.specs,
            composition: r.composition ?? undefined,
            gramWeight: r.gramWeight ?? undefined,
            fabricWidth: r.fabricWidth ?? undefined,
            colors: r.colors?.map((v) => {
              const name = (dict.getDictData(MATERIAL_COLOR) as Option[]).find((o) => o.dataValue === v)?.dataLabel;
              return name && name !== v ? name + ' (' + v + ')' : v;
            }),
            purchaseUnit,
            purchasePrice: r.purchasePrice ?? undefined,
            processUnit: label(MATERIAL_UNIT, r.processUnitId),
            units: purchaseUnit
              ? r.units?.map((u) => displayDecimal(u.purchaseQty) + purchaseUnit + ' = ' + displayDecimal(u.unitQty) + label(MATERIAL_UNIT, u.unitId))
              : undefined,
            seasons: r.seasons?.map((s) => label(MATERIAL_YEAR, s.yearId) + ' ' + label(MATERIAL_SEASON, s.seasonId)),
          },
        },
      ];
      kind.value = '全部';
      design.queue(accessory.value?'详情·引用辅料':'详情·引用面料');
      selectRow(newIndex);
      close();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      if (key === seq) pending.value = false;
    }
  }
</script>
<style scoped>
  .style-materials {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .material-switcher {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .material-switcher > .ant-select {
    flex: 1 1 320px;
    min-width: 0;
    max-width: 100%;
  }
  .material-switcher > .confirmation-lines {
    flex: 0 1 310px;
  }
  .spec-label {
    max-width: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .muted {
    color: var(--ant-color-text-secondary, var(--di-secondary));
  }
  .usage {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
    gap: 12px;
  }
</style>
