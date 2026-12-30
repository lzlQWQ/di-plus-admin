<template>
  <div ref="host" class="style-materials">
    <RecordTable
      @column-visibility="rowAnchors.changed"
      ref="grid"
      class="material-lines"
      :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_MATERIAL_LINES"
      :columns="columns"
      :row-key="rowKey"
      :row-selection="selection"
      :data-source="filtered"
      :pagination="false"
      :scroll="{ x: 'max-content', y: tableHeight }"
      :expand-column-width="38"
      :row-expandable="canExpand"
      :expanded-row-keys="expanded"
      :row-class-name="rowClass"
      size="small"
      bordered
      @expanded-rows-change="setExpanded"
      @local-rows="syncVisible"
    >
      <template #action>
        <a-button v-if="canUse(false) && !readonly" data-design-button="引用面料" type="primary" :disabled="full" @click="choose('面料')">引用面料</a-button>
        <a-button v-if="canUse(true) && !readonly" data-design-button="引用辅料" :disabled="full" @click="choose('辅料')">引用辅料</a-button>
        <a-button v-if="model.length" data-design-button="用料清单试算" @click="preview = true">用料清单试算</a-button>
        <a-button v-if="failedFields" :loading="loadingFields" @click="retryFields">重新读取档案字段</a-button>
        <RowSettings group="materials" />
        <a-segmented v-if="model.length" v-model:value="kind" aria-label="物料类型" :options="kinds" />
        <a-input v-if="model.length" v-model:value="keyword" aria-label="搜索用料" placeholder="编码、名称、规格或部位" allow-clear class="material-search" />
        <a-button v-if="restricted" type="link" @click="resetGrid">清除筛选与排序</a-button>
        <span v-if="model.length" role="status" class="muted">{{ visible.length === model.length ? '共 ' + model.length + ' 行' : '显示 ' + visible.length + ' / ' + model.length + ' 行' }}</span>
        <div v-if="checked.length" class="batch-tools">
          <span>已选 {{ checked.length }} 行</span>
          <a-button v-if="canConfirm" data-design-button="用料确认" :disabled="!canChange(true)" @click="changeStatus(true)">用料确认</a-button>
          <a-button v-if="canUnconfirm" data-design-button="用料反确认" :disabled="!canChange(false)" @click="changeStatus(false)">用料反确认</a-button>
          <a-button v-if="canApprove" data-design-button="用料审核" :disabled="!canChange(true, true)" @click="changeStatus(true, true)">用料审核</a-button>
          <a-button v-if="canRevoke" data-design-button="用料撤审" :disabled="!canChange(false, true)" @click="changeStatus(false, true)">用料撤审</a-button>
          <a-popconfirm v-if="!readonly" :title="'从当前草稿移除所选 ' + checked.length + ' 行？'" ok-text="移除" cancel-text="取消"
            :open="!!removing" :disabled="!canRemove" @update:open="setRemoving" @confirm="removeChecked">
            <a-button danger :disabled="!canRemove" data-design-button="移除">批量移除</a-button>
          </a-popconfirm>
          <a-button type="link" @click="checked = []">取消选择</a-button>
          <span v-if="reviewHint" role="status" class="muted">{{ reviewHint }}</span>
        </div>
      </template>
      <template #emptyText>
        <a-empty :description="model.length ? '未找到匹配的用料' : '尚未引用面辅料'">
          <a-button v-if="restricted" @click="resetGrid">查看全部用料</a-button>
        </a-empty>
      </template>
      <template #bodyCell="{ column, record: row }">
        <template v-if="column.dataIndex === 'seq'">{{ indexOf(row) + 1 }}</template>
        <div v-else-if="column.dataIndex === 'material'" class="material-label">
          <template v-if="canRead(row)">
            <strong>{{ row.snapshot?.name || snapshot(row)?.code || '未命名物料' }}</strong>
            <span class="muted" v-if="row.snapshot?.name && snapshot(row)?.code">{{ snapshot(row)?.code }}</span>
          </template>
          <span v-else class="muted">来源不可访问</span>
        </div>
        <template v-else-if="column.dataIndex === 'kind'">
          <template v-if="canRead(row)">
            <a-checkbox
              v-if="!row.snapshot?.accessory"
              :disabled="rowLocked(row) || primaryLocked"
              :checked="!!row.primaryFlag"
              :aria-label="'第 ' + (indexOf(row) + 1) + ' 行主面料'"
              title="勾选设为主面料"
              @update:checked="setPrimary(row, $event)"
            >{{ row.primaryFlag ? '主面料' : '面料' }}</a-checkbox>
            <span v-else>辅料</span>
          </template>
          <span v-else>—</span>
        </template>
        <template v-else-if="column.dataIndex === 'status'">
          <span v-if="!row.id" class="muted">未保存</span>
          <div v-else class="line-state">
            <a-tag v-if="row.confirmation?.confirmed != null && showResult('confirmed')" :color="row.confirmation.confirmed ? 'green' : 'default'">
              {{ row.confirmation.confirmed ? '已确认' : '待确认' }}
            </a-tag>
            <a-tag v-if="row.confirmation?.approved != null && showResult('approved')" :color="row.confirmation.approved ? 'green' : 'default'">
              {{ row.confirmation.approved ? '已审核' : '待审核' }}
            </a-tag>
          </div>
        </template>
        <template v-else-if="column.dataIndex === 'actions'">
          <div class="line-actions">
            <a-button v-if="canRead(row)" data-design-button="复制用料行" type="link" size="small" :disabled="full" @click="duplicate(row)">复制</a-button>
            <a-button v-if="!rowLocked(row)" data-design-button="移除" type="link" danger size="small" @click="remove([row])">移除</a-button>
            <span v-if="!canRead(row)" class="muted">只读</span>
          </div>
        </template>
        <template v-else-if="column.dataIndex === 'position'">
          <a-button type="text" size="small" :aria-label="'上移第 ' + (indexOf(row) + 1) + ' 行'" :disabled="!movable(row, -1)" :title="moveHint || '上移'" @click="move(row, -1)"><ArrowUpOutlined /></a-button>
          <a-button type="text" size="small" :aria-label="'下移第 ' + (indexOf(row) + 1) + ' 行'" :disabled="!movable(row, 1)" :title="moveHint || '下移'" @click="move(row, 1)"><ArrowDownOutlined /></a-button>
        </template>
        <template v-else-if="column.dataIndex === 'grossUsage'">{{ row.quantity ? gross(row) : '—' }}</template>
        <template v-else-if="column.dataIndex === 'unit'">{{ snapshot(row)?.processUnit || '—' }}</template>
        <div v-else-if="column.dynamic" :data-material-field="column.dataIndex"><RowCell :rows="[row]" :item="column.dynamic" group="materials" :editable="!rowLocked(row)" /></div>
        <div v-else :data-material-field="column.dataIndex" @focusin="beginEdit(row)" @focusout="endEdit(row, $event)"
          @keydown="stepCell($event, row, column.dataIndex)">
          <MaterialCell
            :row="row"
            :field="column.dataIndex"
            :label="'第 ' + (indexOf(row) + 1) + ' 行' + column.title"
            :colors="colorOptions"
            :sizes="sizeOptions"
            :readable="canSeeValue(row, column.dataIndex)"
            :disabled="rowLocked(row) || (column.dataIndex === 'alternateColor' && (!canAlternate || !row.colorNumber))"
            :compact="model.length > 20"
            @write="(field, value) => write(row, field, value)"
          />
        </div>
      </template>
      <template #expandedRowRender="{ record: row }">
        <div v-if="canRead(row)" class="line-details">
          <div class="snapshot-header">第 {{ indexOf(row) + 1 }} 行 · {{ row.snapshot?.name }} <span class="muted">来源版本 {{ row.sourceVersion }}</span></div>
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
            <a-descriptions-item v-if="snapshot(row)?.specs?.length" label="规格">
              <a-space wrap
                ><a-tag v-for="s in snapshot(row)?.specs" :key="s.name" class="spec-label">{{ describeSpec(s) }}</a-tag></a-space
              >
            </a-descriptions-item>
            <a-descriptions-item v-if="snapshot(row)?.colors?.length" label="颜色色号">{{ snapshot(row)?.colors?.join('、') }}</a-descriptions-item>
            <a-descriptions-item v-if="snapshot(row)?.composition" label="成分">{{ snapshot(row)?.composition }}</a-descriptions-item>
            <a-descriptions-item v-if="snapshot(row)?.gramWeight" label="克重">{{ displayDecimal(snapshot(row)?.gramWeight) }} g/㎡</a-descriptions-item>
            <a-descriptions-item v-if="snapshot(row)?.fabricWidth" label="幅宽">{{ displayDecimal(snapshot(row)?.fabricWidth) }} cm</a-descriptions-item>
            <a-descriptions-item v-if="snapshot(row)?.purchaseUnit" label="采购单位">{{ snapshot(row)?.purchaseUnit }}</a-descriptions-item>
            <a-descriptions-item v-if="snapshot(row)?.purchasePrice != null" label="含税采购价">{{ displayDecimal(snapshot(row)?.purchasePrice) }}</a-descriptions-item>
            <a-descriptions-item v-if="snapshot(row)?.processUnit" label="工艺单位">{{ snapshot(row)?.processUnit }}</a-descriptions-item>
            <a-descriptions-item v-if="snapshot(row)?.units?.length" label="辅助单位">{{ snapshot(row)?.units?.join('、') }}</a-descriptions-item>
            <a-descriptions-item v-if="snapshot(row)?.seasons?.length" label="年份季节">{{ snapshot(row)?.seasons?.join('、') }}</a-descriptions-item>
            <a-descriptions-item v-for="column in expandedFields(row)" :key="column.key" :label="column.title">
              {{ column.companyDisplay(row) }}
            </a-descriptions-item>
          </a-descriptions>
        </div>
      </template>
    </RecordTable>
    <div v-if="model.length" class="grid-foot">
      <span v-if="full">用料已达 200 行上限</span>
      <span v-if="moveHint">{{ moveHint }}</span>
      <span>展开行查看物料来源。保存时保留当时的规格、色号和单位，后续可按需同步。</span>
    </div>
    <a-alert v-if="issue" type="warning" show-icon :message="issue.message">
      <template #action><a-button size="small" @click="revealRow(issue.index, issue.field)">定位用料</a-button></template>
    </a-alert>
    <a-modal :open="!!primaryChange" title="更换主面料" ok-text="确认更换" cancel-text="保留原主面料"
      @ok="confirmPrimary" @cancel="primaryChange = undefined">
      <p v-if="primaryChange">第 {{ indexOf(primaryChange.before) + 1 }} 行主面料已被筛选隐藏。确认将第 {{ indexOf(primaryChange.after) + 1 }} 行设为主面料，并取消原标记？</p>
    </a-modal>
    <a-modal v-model:open="preview" title="用料清单试算" :width="860" :footer="null">
      <a-space wrap>
        <a-select
          v-for="choice in previewChoices"
          :key="choice.placeholder"
          v-model:value="choice.selected.value"
          :options="choice.options"
          :style="{ width: choice.width }"
          :placeholder="choice.placeholder"
          :dropdown-style="choice.hasReferences ? referenceWidth : undefined"
        >
          <template v-if="choice.hasReferences" #option="entry">
            <span class="reference-option" :title="entry.reference ? entry.label + '\u3000' + entry.reference : entry.label">
              <span class="option-label">{{ entry.label }}</span>
              <span v-if="entry.reference" class="option-fields">{{ entry.reference }}</span>
            </span>
          </template>
        </a-select>
        <a-input-number v-model:value="pieces" :min="1" :max="9999999" :precision="0" addon-after="件" style="width: 155px" />
      </a-space>
      <p class="muted">按当前款色、款码包含通用用料。相同物料、版本、规格、色号和工艺单位合并。试算不写入采购或库存。</p>
      <a-button v-if="failedFields" :loading="loadingFields" @click="retryFields">重新读取档案字段</a-button>
      <a-alert v-if="previewError" type="warning" :message="previewError" />
      <a-alert v-else-if="!ready" type="info" message="请先选择款色、款码并填写件数" />
      <template v-else>
        <a-alert v-if="missing" class="margin-bottom10" type="warning" :message="missing + ' 行没有填写用量，未计入试算'" />
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button v-if="detailTable?.hasQuery" @click="resetView">清除查排</a-button>
          </div>
          <div class="table-setting-block">
            <TableOperator
              :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_MATERIAL_PREVIEW"
              :model-value="previewBase"
              :show-fullscreen="false"
              :refresh="resetView"
              @update:model-value="setColumns"
              @columns-state="referenceSettingsChanged"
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
    <StyleMaterialPicker
      v-if="pickerKind"
      :accessory="pickerKind === '辅料'"
      :remaining="200 - model.length"
      :readonly="readonly || !active"
      @cancel="pickerKind = undefined"
      @add="appendRows"
    />
  </div>
</template>
<script setup lang="ts">
  import { useReferenceAnchors, useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, ref, nextTick, shallowRef, toRaw, watch } from 'vue';
  import { ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons-vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useDesign } from '/@/components/business/design/page-design';
  import MaterialCell from './style-material-cell.vue';
  import StyleMaterialPicker from './style-material-picker.vue';
  import type { MaterialSpec } from '/@/api/business/material/item/item-model';
  import { displayDecimal } from '/@/lib/decimal';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import { compareNumber, useRowColumns } from '/@/components/business/design/row-columns';
  import { useUserStore } from '/@/store/modules/system/user';
  import { savedRows } from '/@/views/business/product/item/components/saved-position';
  import { referenceText, useItemColors, useItemSizes } from '/@/views/business/product/item/components/variant-reference';
  import { usageTotals, gross, materialProblem, type ItemColor, type ItemSize, type StyleMaterial } from '/@/api/business/product/item/item-model';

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

  const design = useDesign();
  type ColorChoice = Pick<ItemColor, 'code' | 'name' | 'colorId' | 'disabledFlag'>;
  type SizeChoice = Pick<ItemSize, 'code' | 'name' | 'sizeId' | 'disabledFlag'>;
  const props = withDefaults(defineProps<{
    readonly: boolean;
    active?: boolean;
    retaining?: boolean;
    confirmationBlocked?: boolean;
    colors: ColorChoice[];
    sizes: SizeChoice[];
  }>(), { active: true });
  const emit = defineEmits<{ confirmMaterial: [lineIds: string[], confirm: boolean, reviewing?: boolean] }>();
  const model = defineModel<StyleMaterial[]>({ required: true });
  const user = useUserStore();
  const canUse = (a: boolean) =>
    user.hasPermission(a ? 'material:accessory:query' : 'material:item:query') && user.canViewField(a ? 'materialAccessory' : 'materialItem', 'name');
  const canRead = (row: StyleMaterial) => !!row.snapshot && user.canViewField('productItem', 'materials') && canUse(!!row.snapshot.accessory);
  const canViewColors = computed(() => user.canViewField('productItem', 'colors'));
  const canViewSizes = computed(() => user.canViewField('productItem', 'sizes'));
  const issue = computed(() => materialProblem(model.value, canViewColors.value ? props.colors : undefined, canViewSizes.value ? props.sizes : undefined));
  const sourceView = (row: StyleMaterial, key: string) =>
    canRead(row) && user.canViewField(row.snapshot?.accessory ? 'materialAccessory' : 'materialItem', key);
  // 打开详情后权限可能被收回。整表、展开、搜索和试算都只使用当前可见的来源资料，草稿原值留作保存核对。
  const snapshots = computed(() => {
    const result = new Map<StyleMaterial, NonNullable<StyleMaterial['snapshot']>>();
    for (const row of model.value) {
      if (!row.snapshot || !canRead(row)) continue;
      const data = row.snapshot;
      const readable = (key: string) => sourceView(row, key);
      result.set(toRaw(row), {
        name: data.name,
        code: readable('code') ? data.code : undefined,
        accessory: data.accessory,
        colors: readable('colors') ? data.colors : undefined,
        specs: readable('specifications') ? data.specs?.map((spec) => Object.fromEntries(
          Object.entries(spec).filter(([key]) => ['code', 'name', 'remark'].includes(key) || readable(key))
        ) as MaterialSpec) : undefined,
        composition: readable('composition') ? data.composition : undefined,
        gramWeight: readable('gramWeight') ? data.gramWeight : undefined,
        fabricWidth: readable('fabricWidth') ? data.fabricWidth : undefined,
        purchaseUnit: readable('purchaseUnitId') ? data.purchaseUnit : undefined,
        purchasePrice: readable('purchasePrice') ? data.purchasePrice : undefined,
        processUnit: readable('processUnitId') ? data.processUnit : undefined,
        units: readable('purchaseUnitId') && readable('units') ? data.units : undefined,
        seasons: readable('seasons') ? data.seasons : undefined,
      });
    }
    return result;
  });
  const snapshot = (row: StyleMaterial) => snapshots.value.get(toRaw(row));
  const rowLocked = (row: StyleMaterial) => props.readonly || !!row.confirmation?.confirmed || !!row.confirmation?.approved || !canRead(row);
  const primaryLocked = computed(() => model.value.some((row) => row.primaryFlag && rowLocked(row)));
  const showResult = (field: string) => user.canViewField('productMaterialConfirmation', field);
  const canAlternate = computed(() => user.canEditField('productMaterialConfirmation', 'alternateColor'));
  type Field = 'quantity' | 'lossRate' | 'usageName' | 'remark' | 'styleColor' | 'styleSize' | 'specName' | 'colorNumber' | 'alternateColor';
  function canSeeValue(row: StyleMaterial, field: Field) {
    if (field === 'specName') return sourceView(row, 'specifications');
    if (field === 'alternateColor') return sourceView(row, 'colors') && showResult('alternateColor');
    if (field === 'colorNumber') return sourceView(row, 'colors');
    if (field === 'styleColor') return canViewColors.value;
    if (field === 'styleSize') return canViewSizes.value;
    return canRead(row);
  }
  function write(row: StyleMaterial, field: Field, value?: string) {
    if (!isCurrent(row) || rowLocked(row) || !canSeeValue(row, field)) return;
    if (field === 'alternateColor' && (!canAlternate.value || !showResult(field) || !row.colorNumber || row.colorNumber === value)) return;
    row[field] = value;
    if (field === 'colorNumber' && canAlternate.value && (!row.colorNumber || row.colorNumber === row.alternateColor)) row.alternateColor = undefined;
  }
  const canReview = computed(() => user.hasPermission('product:item:query') &&
    user.canViewField('productItem', 'materials') && user.canEditField('productItem', 'materials'));
  const canConfirm = computed(() => canReview.value && showResult('confirmed') && user.hasPermission('product:item:confirmMaterial'));
  const canUnconfirm = computed(() => canReview.value && showResult('confirmed') && user.hasPermission('product:item:unconfirmMaterial'));
  const canApprove = computed(() => canReview.value && showResult('approved') && user.hasPermission('product:item:materialApprove'));
  const canRevoke = computed(() => canReview.value && showResult('approved') && user.hasPermission('product:item:materialRevoke'));
  const reviewEnabled = computed(() => canConfirm.value || canUnconfirm.value || canApprove.value || canRevoke.value);
  const rowColumns = useRowColumns();
  const full = computed(() => model.value.length >= 200);
  const kind = ref('全部'),
    preview = ref(false),
    pickedColor = ref<string>(),
    pickedSize = ref<string>(),
    pieces = ref(1);
  const keyword = ref('');
  const pickerKind = ref<'面料' | '辅料'>();
  const host = ref<HTMLElement>();
  const grid = ref<{ hasQuery: boolean; reset: () => void }>();
  const checked = ref<string[]>([]);
  const expanded = ref<string[]>([]);
  const visible = shallowRef<StyleMaterial[]>([]);
  const materialVisible = () => props.active && user.canViewField('productItem', 'materials');
  const colorChoices = computed(() => props.colors.filter((c) => c.code));
  const sizeChoices = computed(() => props.sizes.filter((s) => s.code));
  const choicesVisible = () => materialVisible() && !!model.value.length && (preview.value || (!props.readonly && model.value.some((row) => !rowLocked(row))));
  const colorSource = useItemColors<ColorChoice>({ rows: () => colorChoices.value, enabled: choicesVisible, id: (row) => row.colorId });
  const sizeSource = useItemSizes<SizeChoice>({ rows: () => sizeChoices.value, enabled: choicesVisible, id: (row) => row.sizeId });
  // 只在候选项上显示真实档案关联。历史用料只存款色、款码文字，不能靠同码反查。
  function variantOption({ code, name }: ColorChoice | SizeChoice, reference: string) {
    return { label: code + ' · ' + name, previewLabel: name + ' · ' + code, value: code, reference };
  }
  const colorOptions = computed(() => colorChoices.value.map((row) => variantOption(row, referenceText(colorSource.columns.value, row))));
  const sizeOptions = computed(() => sizeChoices.value.map((row) => variantOption(row, referenceText(sizeSource.columns.value, row))));
  const referenceWidth = { minWidth: 'min(440px, calc(100vw - 24px))', maxWidth: 'calc(100vw - 24px)' };
  const previewChoices = computed(() => [
    { visible: canViewColors.value && props.colors.length, placeholder: '选择款色', selected: pickedColor, width: '180px', options: colorOptions.value },
    { visible: canViewSizes.value && props.sizes.length, placeholder: '选择款码', selected: pickedSize, width: '160px', options: sizeOptions.value },
  ].filter((choice) => choice.visible).map((choice) => ({
    ...choice,
    hasReferences: choice.options.some((option) => !!option.reference),
    options: choice.options.map((option) => ({ ...option, label: option.previewLabel })),
  })));

  // 保存过的行按明细 ID 定位。草稿使用对象身份，筛选、复制和重排都不能把光标或勾选转到别行。
  let nextId = 0;
  const draftIds = new WeakMap<StyleMaterial, string>();
  function rowKey(row: StyleMaterial) {
    if (row.id) return row.id;
    const key = toRaw(row);
    if (!draftIds.has(key)) draftIds.set(key, 'draft-' + ++nextId);
    return draftIds.get(key)!;
  }
  const positions = computed(() => new Map(model.value.map((row, index) => [rowKey(row), index])));
  const indexOf = (row: StyleMaterial) => positions.value.get(rowKey(row)) ?? -1;
  const isCurrent = (row: StyleMaterial) => toRaw(model.value[indexOf(row)]) === toRaw(row);
  // 表头筛选和排序在单元格结束编辑时才使用新值，避免输入首字后整行消失或跳走。
  const editing = shallowRef<{ row: StyleMaterial; before: StyleMaterial }>();
  const queryRow = (row: StyleMaterial) => editing.value?.row === row ? editing.value.before : row;
  function beginEdit(row: StyleMaterial) {
    if (editing.value?.row !== row && !rowLocked(row)) editing.value = { row, before: { ...row } };
  }
  function endEdit(row: StyleMaterial, event: FocusEvent) {
    if (editing.value?.row !== row || (event.currentTarget as HTMLElement)?.contains?.(event.relatedTarget as Node)) return;
    editing.value = undefined;
  }
  function stepCell(event: KeyboardEvent, row: StyleMaterial, field: Field) {
    if (event.key !== 'Enter' || event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
        !['quantity', 'lossRate', 'remark'].includes(field) || !(event.target as HTMLElement)?.matches?.('input')) return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? -1 : 1;
    for (let i = visible.value.indexOf(row) + step; i >= 0 && i < visible.value.length; i += step) {
      const next = visible.value[i];
      if (rowLocked(next)) continue;
      const cell = (event.currentTarget as HTMLElement).closest('tr');
      const body = cell?.parentElement;
      const tr = Array.from(body?.querySelectorAll('tr[data-row-key]') ?? []).find((item) => item.getAttribute('data-row-key') === rowKey(next));
      const target = tr?.querySelector<HTMLElement>('[data-material-field="' + field + '"] input:not(:disabled), [data-material-field="' + field + '"] .cell-preview:not(:disabled)');
      if (target?.matches('button')) target.click();
      else {
        target?.focus();
        if (target instanceof HTMLInputElement) target.select();
      }
      return;
    }
  }
  const canExpand = (row: StyleMaterial) => canRead(row);
  const materialKind = (row: StyleMaterial) => !canRead(row) ? '' : row.snapshot?.accessory ? '辅料' : '面料';
  const kinds = computed(() => ['全部', '面料', '辅料'].map((value) => {
    const count = value === '全部' ? model.value.length : model.value.filter((row) => materialKind(row) === value).length;
    return { value, label: value + ' ' + count };
  }));
  const restricted = computed(() => kind.value !== '全部' || !!keyword.value.trim() || !!grid.value?.hasQuery);
  const moveHint = computed(() => !props.readonly && restricted.value && model.value.length > 1 ? '清除筛选和排序后可调整行序。' : '');
  const filtered = computed(() => {
    const term = keyword.value.trim().toLocaleLowerCase();
    return model.value.filter((row) => {
      if (kind.value !== '全部' && materialKind(row) !== kind.value) return false;
      if (!term) return true;
      const before = queryRow(row);
      const values = [snapshot(row)?.code, snapshot(row)?.name, sourceView(row, 'specifications') ? before.specName : undefined, before.usageName];
      return values.some((value) => value?.toLocaleLowerCase().includes(term));
    });
  });
  function resetGrid() {
    grid.value?.reset();
    kind.value = '全部';
    keyword.value = '';
  }
  function setExpanded(keys: string[]) {
    expanded.value = keys;
  }
  function syncVisible(rows: StyleMaterial[]) {
    visible.value = rows;
    const keys = new Set(rows.map(rowKey));
    checked.value = checked.value.filter((key) => keys.has(key));
    expanded.value = expanded.value.filter((key) => keys.has(key));
  }
  const selectedRows = computed(() => {
    const keys = new Set(checked.value);
    return visible.value.filter((row) => keys.has(rowKey(row)) && isCurrent(row));
  });
  const selectable = (row: StyleMaterial) => !rowLocked(row) ||
    (reviewEnabled.value && !props.confirmationBlocked && !!row.id && !!row.confirmation && canRead(row));
  const selection = computed(() => props.readonly && (!reviewEnabled.value || props.confirmationBlocked) ? undefined : ({
    fixed: pinLeft.value,
    columnWidth: 48,
    selectedRowKeys: checked.value,
    getCheckboxProps: (row: StyleMaterial) => ({ disabled: !selectable(row), 'aria-label': '选择第 ' + (indexOf(row) + 1) + ' 行' }),
    onChange(keys: string[]) {
      const allowed = new Set(visible.value.filter(selectable).map(rowKey));
      checked.value = keys.filter((key) => allowed.has(key));
    },
  }));
  const canRemove = computed(() => !!checked.value.length && checked.value.length === selectedRows.value.length && selectedRows.value.every((row) => !rowLocked(row)));
  const removing = shallowRef<StyleMaterial[]>();
  function setRemoving(open: boolean) {
    removing.value = open && canRemove.value ? [...selectedRows.value] : undefined;
  }
  const selectionUnchanged = () => removing.value && canRemove.value && removing.value.length === selectedRows.value.length &&
    removing.value.every((row, i) => row === selectedRows.value[i]);
  watch([selectedRows, canRemove], () => {
    if (!selectionUnchanged()) removing.value = undefined;
  });
  function removeChecked() {
    if (!selectionUnchanged()) return;
    remove(selectedRows.value);
    removing.value = undefined;
    design.queue('详情·移除');
  }
  const canChange = (confirm: boolean, reviewing = false) => {
    if (props.confirmationBlocked || !checked.value.length || checked.value.length !== selectedRows.value.length) return false;
    if (reviewing ? !(confirm ? canApprove.value : canRevoke.value) : !(confirm ? canConfirm.value : canUnconfirm.value)) return false;
    return selectedRows.value.every((row) => {
      if (!row.id || !row.confirmation || !canRead(row)) return false;
      const { confirmed, approved } = row.confirmation;
      return reviewing ? approved === !confirm : !approved && confirmed === !confirm;
    });
  };
  function changeStatus(confirm: boolean, reviewing = false) {
    if (!canChange(confirm, reviewing)) return;
    emit('confirmMaterial', selectedRows.value.map((row) => row.id!), confirm, reviewing);
  }
  const reviewHint = computed(() => {
    if (!reviewEnabled.value) return '';
    if (props.confirmationBlocked) return '确认或审核前，请先保存修改并打开有效款号。';
    if (!canChange(true) && !canChange(false) && !canChange(true, true) && !canChange(false, true)) return '请勾选可执行同一操作的用料行。';
    return '';
  });
  watch(model, () => {
    editing.value = undefined;
    removing.value = undefined;
    primaryChange.value = undefined;
    preview.value = false;
    checked.value = [];
    expanded.value = [];
    pickerKind.value = undefined;
    if (!props.retaining) resetGrid();
  });
  watch([() => props.readonly, () => props.confirmationBlocked, reviewEnabled], () => {
    checked.value = checked.value.filter((key) => visible.value.some((row) => rowKey(row) === key && selectable(row)));
    if (props.readonly) pickerKind.value = undefined;
  });

  const pinLeft = ref(false);
  const pinRight = ref(false);
  const tableHeight = ref(420);
  watch(host, (el, _, cleanup) => {
    if (!el || typeof ResizeObserver === 'undefined' || !el.closest) return;
    const frame = el.closest<HTMLElement>('.record-panel-body');
    const update = () => {
      const width = el.clientWidth;
      pinLeft.value = width >= 780;
      pinRight.value = width >= 990;
      const start = el.querySelector('.material-lines .ant-table-body')?.getBoundingClientRect().top;
      const end = frame?.getBoundingClientRect().bottom || window.innerHeight - 64;
      if (start && el.offsetWidth) tableHeight.value = Math.max(196, Math.floor(end - start - 55));
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (frame) observer.observe(frame);
    window.addEventListener('resize', update);
    cleanup(() => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    });
  }, { flush: 'post' });

  const rowStatus = (row: StyleMaterial) => !row.id ? '未保存' : [
    row.confirmation?.confirmed != null && showResult('confirmed') && (row.confirmation.confirmed ? '已确认' : '待确认'),
    row.confirmation?.approved != null && showResult('approved') && (row.confirmation.approved ? '已审核' : '待审核'),
  ].filter(Boolean).join(' ');
  const columns = computed(() => {
    const fixed = pinLeft.value ? 'left' : undefined;
    const reading = model.value.filter(canRead);
    const hasSpecs = reading.some((row) => sourceView(row, 'specifications') && (row.snapshot?.specs?.length || row.specName));
    const hasColors = reading.some((row) => sourceView(row, 'colors') && (row.snapshot?.colors?.length || row.colorNumber || row.alternateColor));
    const numeric = { align: 'right', headerCompare: compareNumber };
    const ordinary = [
      { dataIndex: 'seq', title: '行号', width: 52, headerQuery: false, fixed, align: 'center' },
      { dataIndex: 'material', title: '物料名称 / 编码', width: 215, fixed, configurable: false,
        headerValue: (row: StyleMaterial) => canRead(row) ? [snapshot(row)?.name, snapshot(row)?.code].filter(Boolean).join(' ') : '来源不可访问' },
      { dataIndex: 'kind', title: '类型', width: 104, headerValue: (row: StyleMaterial) => canRead(row) && row.primaryFlag ? '主面料' : materialKind(row) },
      { dataIndex: 'usageName', title: '使用部位', width: 190, headerValue: (row: StyleMaterial) => queryRow(row).usageName },
      { dataIndex: 'quantity', title: '用量', width: 122, ...numeric, configurable: false, headerValue: (row: StyleMaterial) => displayDecimal(queryRow(row).quantity) },
      { dataIndex: 'unit', title: '单位', width: 96, headerValue: (row: StyleMaterial) => snapshot(row)?.processUnit || '' },
      { dataIndex: 'lossRate', title: '损耗率%', width: 120, ...numeric, headerValue: (row: StyleMaterial) => displayDecimal(queryRow(row).lossRate) },
      { dataIndex: 'grossUsage', title: '含损耗用量', width: 140, ...numeric, headerValue: (row: StyleMaterial) => queryRow(row).quantity ? gross(queryRow(row)) : '' },
      ...(hasSpecs ? [{ dataIndex: 'specName', title: '选用规格', width: 175, headerValue: (row: StyleMaterial) => sourceView(row, 'specifications') ? queryRow(row).specName || '' : '' }] : []),
      ...(hasColors ? [{ dataIndex: 'colorNumber', title: '选用色号', width: 162, headerValue: (row: StyleMaterial) => sourceView(row, 'colors') ? queryRow(row).colorNumber || '' : '' }] : []),
      ...(hasColors && showResult('alternateColor') ? [{ dataIndex: 'alternateColor', title: '替代色号', width: 160, headerValue: (row: StyleMaterial) => canSeeValue(row, 'alternateColor') ? queryRow(row).alternateColor || '' : '' }] : []),
      ...(canViewColors.value && (props.colors.length || reading.some((row) => row.styleColor)) ? [{ dataIndex: 'styleColor', title: '适用款色', width: 155, headerValue: (row: StyleMaterial) => queryRow(row).styleColor }] : []),
      ...(canViewSizes.value && (props.sizes.length || reading.some((row) => row.styleSize)) ? [{ dataIndex: 'styleSize', title: '适用款码', width: 155, headerValue: (row: StyleMaterial) => queryRow(row).styleSize }] : []),
      { dataIndex: 'remark', title: '款号用料说明', width: 195, headerValue: (row: StyleMaterial) => queryRow(row).remark },
      ...rowColumns.columns('materials'),
      ...lineFields.value,
      ...(showResult('confirmed') || showResult('approved') ? [{ dataIndex: 'status', title: '确认与审核', width: 160, headerValue: rowStatus }] : []),
    ];
    if (props.readonly) return ordinary;
    return [
      ...ordinary,
      { dataIndex: 'position', title: '调序', width: 84, align: 'center', headerQuery: false },
      { dataIndex: 'actions', title: '操作', width: 108, fixed: pinRight.value ? 'right' : undefined, align: 'center', headerQuery: false },
    ];
  });
  const currentKey = ref<string>();
  const rowClass = (row: StyleMaterial) => currentKey.value === rowKey(row) ? 'material-target' : '';
  async function revealRow(index: number, field?: string) {
    const row = model.value[index];
    if (!row) return;
    resetGrid();
    currentKey.value = rowKey(row);
    await nextTick();
    if (!host.value?.querySelector) return;
    const target = host.value.querySelector<HTMLElement>('.material-lines .material-target');
    const body = target?.closest<HTMLElement>('.ant-table-body');
    if (!body || !target) return;
    const top = target.getBoundingClientRect().top - body.getBoundingClientRect().top;
    if (top < 0 || top + target.offsetHeight > body.clientHeight) {
      body.scrollTop += top - (body.clientHeight - target.offsetHeight) / 2;
    }
    if (!field) {
      body.scrollLeft = 0;
      return;
    }
    const cell = Array.from(target.querySelectorAll<HTMLElement>('[data-material-field]')).find((el) => el.dataset.materialField === field);
    cell?.scrollIntoView({ block: 'nearest', inline: 'center' });
    cell?.querySelector<HTMLElement>('input:not(:disabled),button:not(:disabled),textarea:not(:disabled)')?.focus({ preventScroll: true });
  }
  function capturePosition() {
    const before = model.value;
    const selected = new Set(checked.value);
    const opened = new Set(expanded.value);
    const active = currentKey.value;
    return () => {
      const lookup = savedRows(before, model.value, (row) =>
        JSON.stringify([row.materialId, row.styleColor, row.styleSize, row.usageName, row.specName, row.colorNumber].map((s) => s?.trim() || ''))
      );
      const shown = new Set(visible.value);
      const nextChecked: string[] = [];
      const nextExpanded: string[] = [];
      currentKey.value = undefined;
      for (const prior of before) {
        const match = lookup(prior);
        if (!match || !shown.has(match)) continue;
        const key = rowKey(prior);
        if (selected.has(key) && selectable(match)) nextChecked.push(rowKey(match));
        if (opened.has(key)) nextExpanded.push(rowKey(match));
        if (key === active) currentKey.value = rowKey(match);
      }
      checked.value = nextChecked;
      expanded.value = nextExpanded;
    };
  }
  defineExpose({ revealRow, capturePosition });
  function duplicate(source: StyleMaterial) {
    if (props.readonly || full.value || !isCurrent(source) || !canRead(source)) return;
    const index = indexOf(source) + 1;
    const row = { ...source, id: undefined, primaryFlag: false, confirmation: undefined };
    if (!showResult('alternateColor') || !canAlternate.value) delete row.alternateColor;
    rowColumns.copy('materials', source, row);
    model.value.splice(index, 0, row);
    void revealRow(index);
  }
  function remove(rows: StyleMaterial[]) {
    if (!rows.length || rows.some((row) => rowLocked(row) || !isCurrent(row))) return;
    const indexes = rows.map(indexOf).sort((a, b) => b - a);
    for (const index of indexes) model.value.splice(index, 1);
    if (kind.value !== '全部' && !model.value.some((row) => materialKind(row) === kind.value)) kind.value = '全部';
    if (!model.value.length) resetGrid();
  }
  function movable(row: StyleMaterial, step: number) {
    const adjacent = model.value[indexOf(row) + step];
    return !restricted.value && isCurrent(row) && !rowLocked(row) && !!adjacent && !rowLocked(adjacent);
  }
  function move(row: StyleMaterial, step: number) {
    if (!movable(row, step)) return;
    const index = indexOf(row);
    model.value.splice(index, 1);
    model.value.splice(index + step, 0, row);
    currentKey.value = rowKey(row);
  }
  const primaryChange = shallowRef<{ before: StyleMaterial; after: StyleMaterial }>();
  function confirmPrimary() {
    const change = primaryChange.value;
    primaryChange.value = undefined;
    if (!change || !change.before.primaryFlag || !isCurrent(change.before) || !visible.value.includes(change.after)) return;
    setPrimary(change.after, true, change.before);
  }
  function setPrimary(row: StyleMaterial, checked: boolean, previous?: StyleMaterial) {
    if (primaryLocked.value || rowLocked(row) || row.snapshot?.accessory || !isCurrent(row)) return;
    const prior = model.value.find((item) => item.primaryFlag && item !== row);
    if (checked && prior && prior !== previous && !visible.value.includes(prior)) {
      primaryChange.value = { before: prior, after: row };
      return;
    }
    for (const item of model.value) {
      if (item.primaryFlag || item === row) item.primaryFlag = checked && item === row;
    }
  }
  function choose(type: '面料' | '辅料') {
    if (props.readonly || full.value || !canUse(type === '辅料')) return;
    pickerKind.value = type;
  }
  function appendRows(rows: StyleMaterial[]) {
    const chosen = pickerKind.value;
    if (!chosen || !rows.length || props.readonly || rows.length + model.value.length > 200 ||
        rows.some((row) => !!row.id || materialKind(row) !== chosen)) return;
    const index = model.value.length;
    model.value.push(...rows);
    design.queue(chosen === '辅料' ? '详情·引用辅料' : '详情·引用面料');
    pickerKind.value = undefined;
    void revealRow(index);
  }

  const previewError = computed(() => {
    if (model.value.some((row) => !canRead(row))) return '有用料来源不可访问，请重新打开款号核对，暂不能试算。';
    if (model.value.some((row) => (row.styleColor && !canViewColors.value) || (row.styleSize && !canViewSizes.value) ||
        (row.specName && !sourceView(row, 'specifications')) || (row.colorNumber && !sourceView(row, 'colors'))))
      return '部分用料的适用范围、规格或色号不可见，暂不能试算。';
    return issue.value?.message;
  });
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
  // 试算涵盖被清单筛选隐藏的用料。列表和试算共用档案批读，展开详情只查询已展开的行。
  const previewLines = computed(() => preview.value && ready.value && !previewError.value ? relevant.value.filter((row) => row.quantity) : []);
  const listLines = computed(() => previewLines.value.length ? [...new Set([...filtered.value, ...previewLines.value])] : filtered.value);
  const expandedLines = computed(() => {
    const keys = new Set(expanded.value);
    return filtered.value.filter((row) => keys.has(rowKey(row)));
  });
  const rowAnchors = useReferenceAnchors();
  function useMaterialSource(accessory: boolean, view: 'list' | 'detail') {
    const source = accessory ? 'materialAccessory' : 'materialItem';
    const rows = view === 'detail' ? expandedLines : listLines;
    const matches = (row: StyleMaterial) => row.snapshot?.accessory === accessory;
    return useReferenceFields<StyleMaterial>({
      source, slot: source, label: accessory ? '当前辅料' : '当前面料', view,
      completeRows: view === 'list',
      enabled: () => materialVisible() && canUse(accessory) && (view === 'detail' ? expandedLines.value.some(matches)
        : (rowAnchors.visible('material') && model.value.some(matches)) || previewLines.value.some(matches)),
      rows: () => rows.value,
      id: (row) => matches(row) && canRead(row) ? row.materialId : undefined,
    });
  }
  const fabricSource = useMaterialSource(false, 'list');
  const accessorySource = useMaterialSource(true, 'list');
  const fabricDetail = useMaterialSource(false, 'detail');
  const accessoryDetail = useMaterialSource(true, 'detail');
  const sources = [fabricSource, accessorySource, fabricDetail, accessoryDetail, colorSource, sizeSource];
  const failedFields = computed(() => sources.some((source) => source.failed.value));
  const loadingFields = computed(() => sources.some((source) => source.loading.value));
  function retryFields() {
    for (const source of sources) if (source.failed.value) void source.reload();
  }
  function listFields(rows: StyleMaterial[]) {
    return [
      ...(rows.some((row) => row.snapshot?.accessory === false) ? fabricSource.columns.value : []),
      ...(rows.some((row) => row.snapshot?.accessory === true) ? accessorySource.columns.value : []),
    ];
  }
  // 仅改变可读行集，保留表头。否则关键词临时无匹配会触发表格清理该列的查排条件。
  const lineFields = computed(() => rowAnchors.visible('material') ? listFields(model.value) : []);
  function expandedFields(row: StyleMaterial) {
    if (row.snapshot?.accessory === true) return accessoryDetail.columns.value;
    if (row.snapshot?.accessory === false) return fabricDetail.columns.value;
    return [];
  }
  const previewSource = ['物料', '规格', '色号', '含损耗用量', '工艺单位'].map((title, i) => ({
    title,
    width: [220, 136, 136, 155, 132][i],
    headerCompare: i === 3 ? compareNumber : undefined,
    dataIndex: ['name', 'spec', 'color', 'gross', 'unit'][i],
  }));
  const previewBase = ref(previewSource);
  function setColumns(next: typeof previewSource) {
    previewBase.value = permittedColumns(next, (item) => previewSource.some((col) => col.dataIndex === item.dataIndex));
  }
  const totals = computed(() => previewError.value ? [] : usageTotals(relevant.value.map((row) => ({ ...row, snapshot: snapshot(row) })), pieces.value));
  type Total = ReturnType<typeof usageTotals>[number];
  const previewOrigins = computed(() => {
    // 对应 usageTotals 的完整分组键。同组类型不明确时不补档案值，绝不按显示名称认料。
    const origins = new Map<string, StyleMaterial | null>();
    for (const row of previewLines.value) {
      const key = JSON.stringify([row.materialId, row.sourceVersion, row.specName, row.colorNumber, snapshot(row)?.processUnit]);
      const prior = origins.get(key);
      origins.set(key, prior === undefined || prior?.snapshot?.accessory === row.snapshot?.accessory ? row : null);
    }
    return origins;
  });
  const previewFields = computed(() => listFields(previewLines.value).map((column) => {
    const headerValue = (total: Total) => {
      const origin = previewOrigins.value.get(total.key);
      return origin ? column.headerValue(origin) : '';
    };
    return { ...column, companyDisplay: (total: Total) => headerValue(total) || '—', headerValue };
  }));
  const { columns: previewColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => previewBase.value, undefined, () => [...previewBase.value, ...(referenceVisible('name') ? previewFields.value : [])],
  );
  const { detailTable, localPage, matched, page: previewPage, size, hasPages, switchPage, queryChanged, syncRows, reveal } = useDetailPage(totals);
  const resetView = () => reveal(0);
  watch([pickedColor, pickedSize, pieces], resetView);
</script>
<style scoped>
  .style-materials {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
  }
  .style-materials :deep(.table-btn-block) { margin: 0; }
  .reference-option { display: flex; align-items: baseline; gap: 12px; min-width: 0; }
  .option-label, .option-fields { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .option-label { flex: 0 1 auto; min-width: 34%; }
  .option-fields { flex: 1 1 52%; font-size: 0.93em; opacity: 0.82; }
  .material-search { width: 218px; max-width: 100%; }
  .batch-tools, .grid-foot, .line-actions, .line-state, .snapshot-header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .batch-tools { flex-basis: 100%; }
  .line-actions { flex-wrap: nowrap; justify-content: center; gap: 0; }
  .line-state :deep(.ant-tag) { margin-inline-end: 0; }
  .material-label { display: grid; gap: 2px; line-height: 1.45; overflow-wrap: anywhere; }
  .material-label strong, .snapshot-header { font-weight: 500; }
  .line-details {
    position: sticky;
    left: 0;
    min-width: 0;
    max-width: 100%;
    padding: 4px 12px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .snapshot-header { margin-bottom: 8px; gap: 16px; }
  .spec-label { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
  .muted, .grid-foot { color: var(--ant-color-text-secondary, var(--di-secondary)); }
  .grid-foot { font-size: 13px; column-gap: 16px; }
  .material-lines :deep(.ant-table-cell) { font-variant-numeric: tabular-nums; }
  .material-lines :deep(.material-target > td:first-child) { box-shadow: inset 3px 0 var(--di-link); }
  .material-lines :deep(.ant-table-cell:focus-within) { box-shadow: inset 0 0 0 1px var(--di-link); }
</style>
