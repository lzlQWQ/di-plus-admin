<template>
  <a-card v-if="view('colors')" data-change-field="colors" :bordered="false" size="small">
    <template #title>
      款色
      <span class="variant-count">共 {{ visibleColors.length }} 条<template v-if="colorList.selected.length">，已选 {{ colorList.selected.length }} 条</template></span>
    </template>
    <template #extra>
      <RowSettings group="colors" />
      <a-button size="small" type="link" :aria-label="compact ? '展开款色' : '返回基本信息'" @click="emit('expand', 'colors')">
        {{ compact ? '展开全部字段' : '返回基本信息' }}
      </a-button>
    </template>
    <p v-if="!readonly && !edit('colors')" class="denied">【无修改权限】</p>
    <div v-if="edit('colors') || draft.colors.length" ref="colorPane" class="variant" :class="{ compact }">
      <RecordTable
        @column-visibility="colorAnchors.changed"
        :table-id="TABLE_ID_CONST.EMBEDDED.ITEM_COLORS"
        ref="colorTable"
        size="small"
        bordered
        :pagination="false"
        v-bind="colorList.table"
        :row-key="rowKey"
        :data-source="draft.colors"
        :columns="colorTableColumns"
        :pin-leading="['code']"
        :local-value="colorValue"
        @rows-change="visibleColors = $event"
      >
        <template #action>
          <template v-if="edit('colors')">
            <div v-if="canPickColors" class="color-picker">
              <CommonSelect v-model:value="colorIds" type="productColor" multiple width="100%" placeholder="已审核的启用颜色" />
              <a-button data-design-button="带入颜色" :loading="pending" :disabled="!colorIds.length" @click="addColors">带入颜色</a-button>
            </div>
            <a-button data-design-button="添加款色" type="primary" @click="addBlankColor">添加款色</a-button>
            <a-button data-design-button="款色·移除所选" danger :disabled="!canRemoveColors" @click="removeColor"
              >移除所选</a-button
            >
          </template>
          <a-button data-design-button="译名与配色" v-if="draft.colors.length" :disabled="!colorList.single" @click="expanded = expanded === colorList.single ? undefined : colorList.single">
            {{ expanded && expanded === colorList.single ? '收起' : '译名与配色' }}
          </a-button>
          <a-button data-design-button="发送所选款色" data-design-key="明细·colors" v-if="design.callable('明细·colors') || design.designing.value && design.schema.value?.appearance.flows?.['明细·colors']" :disabled="!colorList.targets.length || design.designing.value" :loading="design.busy.value" @click="sendRows('colors',colorList.targets)">发送所选款色</a-button>
          <a-button data-design-button="查看款色" v-if="draft.colors.length" :disabled="!colorList.single" @click="colorList.single && colorList.open(colorList.single)">查看款色</a-button>
          <a-button v-if="colorTable?.hasQuery" @click="colorTable.reset()">重置筛选</a-button>
          <a-button v-if="colorSource.failed.value" :loading="colorSource.loading.value" @click="colorSource.reload()">重新读取档案字段</a-button>
        </template>
        <template #emptyText>{{ draft.colors.length ? '没有符合筛选条件的款色' : '暂无款色' }}</template>
        <template #bodyCell="{ record: row, column }">
          <RowCell v-if="column.dynamic" :rows="[row]" group="colors" :item="column.dynamic" :editable="edit('colors')" />
          <template v-else-if="column.dataIndex === 'code'"
            ><a-input v-model:value="row.code" placeholder="色号" :disabled="!edit('colors') || linked(row.id, 'color')" :maxlength="64"
          /></template>
          <template v-if="column.dataIndex === 'name'"
            ><a-input v-model:value="row.name" placeholder="色名" :disabled="!edit('colors')" :maxlength="160"
          /></template>
          <template v-if="column.dataIndex === 'embroideryColorCode'">
            <a-input v-model:value="row.embroideryColorCode" :disabled="!edit('colors') || !edit('embroideryColorCode', 'productItemColor')" :maxlength="50" />
          </template>
          <template v-if="column.dataIndex === 'embroideryColorName'">
            <a-input v-model:value="row.embroideryColorName" :disabled="!edit('colors') || !edit('embroideryColorName', 'productItemColor')" :maxlength="50" />
          </template>
          <template v-if="column.dataIndex === 'sortOrder'"
            ><a-input-number v-model:value="row.sortOrder" :disabled="!edit('colors')" :min="0" :precision="0"
          /></template>
          <template v-if="column.dataIndex === 'disabledFlag'"
            ><BooleanSelect
              v-model:value="row.disabledFlag"
              true-label="停用"
              false-label="启用"
              placeholder="默认启用"
              :disabled="!status('colors', 'productItemColor')"
            />
            <div v-if="!readonly && !status('colors', 'productItemColor')" class="denied">【无修改权限】</div></template
          >
          <ProductPhoto
            v-if="imageKeys.includes(column.dataIndex)"
            :editable="edit('colors')"
            :file="row[column.dataIndex]"
            @pending="photoPending"
            @change="setPhoto(row, column.dataIndex, $event)"
          />
        </template>
      </RecordTable>
      <RecordPreview :list="colorList" :columns="[...colorColumns, ...colorDetail.columns.value]" title="款色详情">
        <template v-if="colorDetail.failed.value" #children>
          <a-button :loading="colorDetail.loading.value" @click="colorDetail.reload()">重新读取颜色档案字段</a-button>
        </template>
        <template #value="{ column, value }">
          <ProductPhoto v-if="isPhoto(column.dataIndex)" :file="value as UploadPreviewFile" :width="140" />
          <span v-else>{{ typeof value === 'boolean' ? (value ? '停用' : '启用') : value ?? '—' }}</span>
        </template>
      </RecordPreview>
      <a-row v-if="expanded && visibleColors.includes(expanded)" :gutter="12">
        <a-col v-for="(label, key) in colorFields" :key="key" :xs="12" :lg="compact ? 12 : 6">
          <a-form-item :label="label"><a-input v-model:value="expanded[key]" :disabled="!edit('colors')" /></a-form-item>
        </a-col>
      </a-row>
    </div>
    <a-empty v-else description="暂无款色" />
  </a-card>
  <a-card v-if="view('sizes')" data-change-field="sizes" :bordered="false" size="small">
    <template #title>
      款码
      <span class="variant-count">共 {{ visibleSizes.length }} 条<template v-if="sizeList.selected.length">，已选 {{ sizeList.selected.length }} 条</template></span>
    </template>
    <template #extra>
      <RowSettings group="sizes" />
      <a-button size="small" type="link" :aria-label="compact ? '展开款码' : '返回基本信息'" @click="emit('expand', 'sizes')">
        {{ compact ? '展开全部字段' : '返回基本信息' }}
      </a-button>
    </template>
    <p v-if="!readonly && !edit('sizes')" class="denied">【无修改权限】</p>
    <div v-if="edit('sizes') || draft.sizes.length" ref="sizePane" class="variant" :class="{ compact }">
      <RecordTable
        @column-visibility="sizeAnchors.changed"
        :table-id="TABLE_ID_CONST.EMBEDDED.ITEM_SIZES"
        ref="sizeTable"
        size="small"
        bordered
        :pagination="false"
        v-bind="sizeList.table"
        :row-key="rowKey"
        :data-source="draft.sizes"
        :columns="sizeTableColumns"
        :pin-leading="['code']"
        @rows-change="visibleSizes = $event"
      >
        <template #action>
          <template v-if="edit('sizes')">
            <a-button data-design-button="带入组内尺码"
              v-if="user.hasPermission('product:sizeGroup:query') && view('sizeGroupId')"
              :disabled="!draft.sizeGroupId || pending"
              :title="draft.sizeGroupId ? '浏览并选择要带入的尺码' : '请先选择尺码组'"
              class="size-picker"
              @click="browseSizes"
              >带入组内尺码</a-button
            >
            <a-button data-design-button="添加款码" type="primary" @click="addBlankSize">添加款码</a-button>
            <a-button data-design-button="款码·移除所选" danger :disabled="!canRemoveSizes" @click="removeSize"
              >移除所选</a-button
            >
          </template>
          <a-button data-design-button="发送所选款码" data-design-key="明细·sizes" v-if="design.callable('明细·sizes') || design.designing.value && design.schema.value?.appearance.flows?.['明细·sizes']" :disabled="!sizeList.targets.length || design.designing.value" :loading="design.busy.value" @click="sendRows('sizes',sizeList.targets)">发送所选款码</a-button>
          <a-button data-design-button="查看款码" v-if="draft.sizes.length" :disabled="!sizeList.single" @click="sizeList.single && sizeList.open(sizeList.single)">查看款码</a-button>
          <a-button v-if="sizeTable?.hasQuery" @click="sizeTable.reset()">重置筛选</a-button>
          <a-button v-if="sizeSource.failed.value" :loading="sizeSource.loading.value" @click="sizeSource.reload()">重新读取档案字段</a-button>
        </template>
        <template #emptyText>{{ draft.sizes.length ? '没有符合筛选条件的款码' : '暂无款码' }}</template>
        <template #bodyCell="{ record: row, column }">
          <RowCell v-if="column.dynamic" :rows="[row]" group="sizes" :item="column.dynamic" :editable="edit('sizes')" />
          <template v-else-if="column.dataIndex === 'code'"
            ><a-input v-model:value="row.code" placeholder="尺码编码" :disabled="!edit('sizes') || linked(row.id, 'size')"
          /></template>
          <template v-if="column.dataIndex === 'name'"
            ><a-input v-model:value="row.name" placeholder="尺码名称" :disabled="!edit('sizes')"
          /></template>
          <template v-if="column.dataIndex === 'sizeSpec'"><a-input v-model:value="row.sizeSpec" :disabled="!edit('sizes')" /></template>
          <template v-if="column.dataIndex === 'cupModel'"><a-input v-model:value="row.cupModel" :disabled="!edit('sizes')" /></template>
          <template v-if="column.dataIndex === 'outPrice'"
            ><a-input-number :formatter="decimalInput"
              v-model:value="row.outPrice"
              string-mode
              :min="0"
              :precision="4"
              :disabled="!edit('sizes') || !edit('outPrice', 'productItemSize')"
            />
            <div v-if="!readonly && !edit('outPrice', 'productItemSize')" class="denied">【无修改权限】</div></template
          >
          <template v-if="weightKeys.includes(column.dataIndex)"
            ><a-input-number :formatter="decimalInput" v-model:value="row[column.dataIndex]" :disabled="!edit('sizes')" :min="0" string-mode :precision="4"
          /></template>
          <template v-if="column.dataIndex === 'piecesPerCarton'"
            ><a-input-number v-model:value="row.piecesPerCarton" :disabled="!edit('sizes')" :min="1" :precision="0"
          /></template>
          <template v-if="column.dataIndex === 'customerCode'">
            <a-input v-model:value="row.customerCode" :disabled="!edit('sizes') || !edit('customerCode', 'productItemSize')" :maxlength="50" />
          </template>
          <template v-if="column.dataIndex === 'customerProductName'">
            <a-input v-model:value="row.customerProductName" :disabled="!edit('sizes') || !edit('customerProductName', 'productItemSize')" :maxlength="100" />
          </template>
          <template v-if="column.dataIndex === 'pieceLength'">
            <a-input-number v-model:value="row.pieceLength" :disabled="!edit('sizes') || !edit('pieceLength', 'productItemSize')" :formatter="decimalInput" string-mode :min="0" :precision="4" />
          </template>
          <template v-if="column.dataIndex === 'pieceWidth'">
            <a-input-number v-model:value="row.pieceWidth" :disabled="!edit('sizes') || !edit('pieceWidth', 'productItemSize')" :formatter="decimalInput" string-mode :min="0" :precision="4" />
          </template>
          <template v-if="column.dataIndex === 'pieceHeight'">
            <a-input-number v-model:value="row.pieceHeight" :disabled="!edit('sizes') || !edit('pieceHeight', 'productItemSize')" :formatter="decimalInput" string-mode :min="0" :precision="4" />
          </template>
          <template v-if="column.dataIndex === 'pieceVolume'">
            <a-input-number v-model:value="row.pieceVolume" :disabled="!edit('sizes') || !edit('pieceVolume', 'productItemSize')" :formatter="decimalInput" string-mode :min="0" :precision="4" />
          </template>
          <template v-if="column.dataIndex === 'netWeight'">
            <a-input-number v-model:value="row.netWeight" :disabled="!edit('sizes') || !edit('netWeight', 'productItemSize')" :formatter="decimalInput" string-mode :min="0" :precision="6" />
          </template>
          <template v-if="column.dataIndex === 'sortOrder'"
            ><a-input-number v-model:value="row.sortOrder" :disabled="!edit('sizes')" :min="0" :precision="0"
          /></template>
          <template v-if="column.dataIndex === 'disabledFlag'"
            ><BooleanSelect
              v-model:value="row.disabledFlag"
              true-label="停用"
              false-label="启用"
              placeholder="默认启用"
              :disabled="!status('sizes', 'productItemSize')"
            />
            <div v-if="!readonly && !status('sizes', 'productItemSize')" class="denied">【无修改权限】</div></template
          >
        </template>
      </RecordTable>
      <RecordPreview :list="sizeList" :columns="[...sizeColumns, ...sizeDetail.columns.value]" title="款码详情">
        <template v-if="sizeDetail.failed.value" #children>
          <a-button :loading="sizeDetail.loading.value" @click="sizeDetail.reload()">重新读取尺码档案字段</a-button>
        </template>
        <template #value="{ column, value }">
          <span v-if="['pieceWeight', 'cartonWeight', 'outPrice', 'pieceLength', 'pieceWidth', 'pieceHeight', 'pieceVolume', 'netWeight'].includes(column.dataIndex || '')">{{ displayDecimal(value) }}</span>
          <span v-else>{{ typeof value === 'boolean' ? (value ? '停用' : '启用') : value ?? '—' }}</span>
        </template>
      </RecordPreview>
    </div>
    <a-empty v-else description="暂无款码" />
  </a-card>
  <SizeGroupBrowser
    v-if="browsingSizes"
    :draft="draft"
    :readonly="!edit('sizes')"
    @cancel="cancelSizes"
    @add="appendSizes"
  />
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import { captureRows } from '/@/views/business/product/item/components/saved-position';
  const rowColumns = useRowColumns();

  import { decimalInput, displayDecimal } from '/@/lib/decimal';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { fittingColumns } from '/@/components/framework/record-list/table-space';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { useRecordList, type RecordTableHandle } from '/@/components/framework/record-list';
  import { ref, computed, shallowRef, watch, nextTick, onBeforeUnmount, type Ref } from 'vue';
  import { message } from 'ant-design-vue';
  import type { Draft, Item, ItemColor, ItemSize } from '/@/api/business/product/item/item-model';
  import { useItemColors, useItemSizes } from './variant-reference';
  import { productColorApi } from '/@/api/business/product/color/color-api';
  import SizeGroupBrowser from './size-group-browser.vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const emit = defineEmits<{ pending: [busy: boolean]; expand: [group: 'sizes' | 'colors'] }>();
  const sizeTable = ref<RecordTableHandle>();
  const colorTable = ref<RecordTableHandle>();
  import {useDesign} from '/@/components/business/design/page-design';
  const design=useDesign();
  function sendRows(section:string,rows:readonly {id?:string}[]){
    if(props.blocked||!props.original?.id||!rows.length||rows.some(row=>!row.id))return message.info('请先保存并选择明细');
    void design.runHook('明细·'+section,[props.original.id],{section,ids:rows.map(row=>row.id!)});
  }
  const props = withDefaults(defineProps<{ readonly: boolean; original?: Item; blocked?: boolean; compact?: boolean; active?: boolean }>(), { active: true });
  const draft = defineModel<Draft>({ required: true });
  const keys = new WeakMap<object, string>();
  let serial = 0;
  function rowKey(row: { id?: string }) {
    if (row.id) return row.id;
    if (!keys.has(row)) keys.set(row, 'draft-' + ++serial);
    return keys.get(row)!;
  }
  const visibleColors = shallowRef<Draft['colors']>([]);
  const visibleSizes = shallowRef<Draft['sizes']>([]);
  // 源记录跟随草稿。RecordTable 的可见行只用于收窄选区，清空明细后不能继续操作旧行。
  const colorList = useRecordList(() => draft.value.colors, { key: rowKey });
  const sizeList = useRecordList(() => draft.value.sizes, { key: rowKey });
  function removeColor() {
    const targets = colorList.targets;
    if (!edit('colors') || !canRemoveColors.value) return;
    draft.value.colors = draft.value.colors.filter((row) => !targets.includes(row));
    colorList.clear();
    colorList.locate(undefined);
    expanded.value = undefined;
  }
  function removeSize() {
    const targets = sizeList.targets;
    if (!edit('sizes') || !canRemoveSizes.value) return;
    draft.value.sizes = draft.value.sizes.filter((row) => !targets.includes(row));
    sizeList.clear();
    sizeList.locate(undefined);
  }
  // 按明细主键对照原值，筛选、排序后仍标记同一单元格。
  function variantColumns(group: 'colors' | 'sizes') {
    const originals = computed(() => new Map((props.original?.[group] ?? []).map((row) => [row.id, row])));
    return (title: string, dataIndex: string, width = 150) => ({
      title,
      dataIndex,
      width,
      customCell(row: Record<string, unknown> & { id?: string }) {
        const prior = originals.value.get(row.id) as Record<string, unknown> | undefined;
        const changed = !prior || draftValue(prior[dataIndex]) !== draftValue(row[dataIndex]);
        if (!changed) return {};
        const code = prior?.code || row.code;
        const label = title.replace(/\s*\*$/, '');
        return { 'data-record-cell': code ? code + ' · ' + label : label };
      },
    });
  }
  const colorColumn = variantColumns('colors');
  const sizeColumn = variantColumns('sizes');
  const uploads = ref(0);
  function photoPending(active: boolean) {
    uploads.value += active ? 1 : -1;
    emit('pending', active);
  }
  const colorPane = ref<HTMLElement>();
  const sizePane = ref<HTMLElement>();

  // 按表格真实宽度决定附加列。始终保留编码和名称，上传期间不卸载图片控件。
  function summary(pane: Ref<HTMLElement | undefined>, fields: ReturnType<typeof colorColumn>[]) {
    const count = ref(2);
    watch([pane, uploads, () => props.compact], ([el, busy, compact], _, cleanup) => {
      if (!el || busy || !compact || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        if (!el.clientWidth || uploads.value) return;
        count.value = fittingColumns(el.clientWidth, fields, 2);
      });
      observer.observe(el);
      cleanup(() => observer.disconnect());
    }, { flush: 'post' });
    return computed(() => fields.slice(0, count.value));
  }
  const colorSummary = summary(colorPane, [
    colorColumn('色号*', 'code', 98), colorColumn('色名*', 'name', 98),
    colorColumn('色图', 'imageFile', 96), colorColumn('成衣图', 'garmentFile', 100),
  ]);
  const sizeSummary = summary(sizePane, [
    sizeColumn('编码*', 'code', 98), sizeColumn('名称*', 'name', 98),
    sizeColumn('号型', 'sizeSpec', 96), sizeColumn('杯型', 'cupModel', 96),
  ]);
  const colorColumns = computed(() => [
    colorColumn('色号 *', 'code'),
    colorColumn('色名 *', 'name'),
    colorColumn('色图', 'imageFile', 110),
    colorColumn('成衣图', 'garmentFile', 110),
    ...(view('embroideryColorCode', 'productItemColor') ? [colorColumn('印绣花色号', 'embroideryColorCode', 168)] : []),
    ...(view('embroideryColorName', 'productItemColor') ? [colorColumn('印绣花色名', 'embroideryColorName', 168)] : []),
    colorColumn('排序', 'sortOrder', 110),
    ...(view('disabledFlag', 'productItemColor') ? [colorColumn('状态', 'disabledFlag')] : []),
  ]);
  const sizeColumns = computed(() => [
    sizeColumn('尺码编码 *', 'code'),
    sizeColumn('尺码名称 *', 'name'),
    sizeColumn('号型', 'sizeSpec'),
    sizeColumn('杯型', 'cupModel'),
    ...(view('outPrice', 'productItemSize') ? [sizeColumn('出货价（元）', 'outPrice')] : []),
    sizeColumn('单重（克）', 'pieceWeight'),
    sizeColumn('箱重（克）', 'cartonWeight'),
    sizeColumn('每箱件数', 'piecesPerCarton'),
    ...(view('customerCode', 'productItemSize') ? [sizeColumn('客户编码', 'customerCode', 168)] : []),
    ...(view('customerProductName', 'productItemSize') ? [sizeColumn('客户产品名称', 'customerProductName', 168)] : []),
    ...(view('pieceLength', 'productItemSize') ? [sizeColumn('单件长', 'pieceLength', 168)] : []),
    ...(view('pieceWidth', 'productItemSize') ? [sizeColumn('单件宽', 'pieceWidth', 168)] : []),
    ...(view('pieceHeight', 'productItemSize') ? [sizeColumn('单件高', 'pieceHeight', 168)] : []),
    ...(view('pieceVolume', 'productItemSize') ? [sizeColumn('单件体积', 'pieceVolume', 168)] : []),
    ...(view('netWeight', 'productItemSize') ? [sizeColumn('净重', 'netWeight', 168)] : []),
    sizeColumn('排序', 'sortOrder', 110),
    ...(view('disabledFlag', 'productItemSize') ? [sizeColumn('状态', 'disabledFlag')] : []),
  ]);
  const user = useUserStore();
  const view = (key: string, resource = 'productItem') => user.canViewField(resource, key);
  const colorAnchors = useReferenceAnchors();
  const sizeAnchors = useReferenceAnchors();
  const colorSource = useItemColors<ItemColor>({ rows: () => draft.value.colors, id: (row) => row.colorId,
    enabled: () => props.active && colorAnchors.visible('code', 'name') });
  const sizeSource = useItemSizes<ItemSize>({ rows: () => draft.value.sizes, id: (row) => row.sizeId,
    enabled: () => props.active && sizeAnchors.visible('code', 'name') });
  const colorDetail = useItemColors<ItemColor>({
    view: 'detail', rows: () => colorList.current ? [colorList.current] : [], id: (row) => row.colorId,
    enabled: () => props.active && colorList.previewOpen,
  });
  const sizeDetail = useItemSizes<ItemSize>({
    view: 'detail', rows: () => sizeList.current ? [sizeList.current] : [], id: (row) => row.sizeId,
    enabled: () => props.active && sizeList.previewOpen,
  });
  const colorTableColumns = computed(() => {
    const base = props.compact ? colorSummary.value : colorColumns.value;
    return [...base.slice(0, 2), ...colorSource.columns.value, ...base.slice(2), ...rowColumns.columns('colors')];
  });
  const sizeTableColumns = computed(() => {
    const base = props.compact ? sizeSummary.value : sizeColumns.value;
    return [...base.slice(0, 2), ...sizeSource.columns.value, ...base.slice(2), ...rowColumns.columns('sizes')];
  });
  const edit = (key: string, resource = 'productItem') => !props.readonly && view(key, resource) && user.canEditField(resource, key);
  const status = (key: string, resource: string) => edit(key) && edit('disabledFlag', resource) && user.hasPermission('product:item:status');
  const linked = (id: string | undefined, type: 'color' | 'size') =>
    !!id && draft.value.skus?.some((s) => (type === 'color' ? s.itemColorId : s.itemSizeId) === id);
  const canRemoveColors = computed(() => colorList.targets.length > 0 && !colorList.targets.some((row: ItemColor) => linked(row.id, 'color')));
  const canRemoveSizes = computed(() => sizeList.targets.length > 0 && !sizeList.targets.some((row: Draft['sizes'][number]) => linked(row.id, 'size')));
  const colorFields = {
    nameEn: '英文名',
    nameTw: '繁体中文名',
    nameVi: '越南语名',
    nameJa: '日文名',
    customerColorCode: '客户色号',
    customerColorName: '客户色名',
    liningColorCode: '内胆色号',
    liningColorName: '内胆色名',
  } as const;
  const colorIds = ref<string[]>([]);
  // 清空或改选后再选回同一颜色，也需要重新确认，旧查询不能写入本轮草稿。
  let colorRevision = 0;
  watch(colorIds, () => { colorRevision++; }, { deep: true, flush: 'sync' });
  const expanded = ref<ItemColor>();
  function capturePosition() {
    const color = expanded.value;
    const colors = captureRows(colorList, draft.value.colors, rowKey, (row) => row.code?.trim());
    const sizes = captureRows(sizeList, draft.value.sizes, rowKey, (row) => row.code?.trim());
    return () => {
      if (view('colors')) expanded.value = colors(draft.value.colors)(color);
      if (view('sizes')) sizes(draft.value.sizes);
    };
  }
  defineExpose({ capturePosition });
  const pending = ref(false);
  const imageKeys = ['imageFile', 'garmentFile'] as const;
  const weightKeys = ['pieceWeight', 'cartonWeight'] as const;

  function isPhoto(field?: string) {
    return imageKeys.some((key) => key === field);
  }
  function colorValue(row: ItemColor, field: string) {
    const value = row[field as keyof ItemColor];
    return isPhoto(field) ? (value ? '有图' : '无图') : value;
  }
  function setPhoto(row: ItemColor, key: (typeof imageKeys)[number], file?: UploadPreviewFile) {
    if (!edit('colors')) return;
    row[key] = file;
    row[key === 'imageFile' ? 'imageFileId' : 'garmentFileId'] = file?.id;
  }
  const canPickColors = computed(() => view('colors') && edit('colors') && user.hasPermission('product:color:query') &&
    view('name', 'productColor') && view('code', 'productColor'));
  let mounted = true;
  onBeforeUnmount(() => { mounted = false; });
  function appendColors(rows: ItemColor[], manual: boolean) {
    if (!edit('colors') || !rows.length) return;
    const start = draft.value.colors.length;
    colorTable.value?.reset();
    colorList.clear();
    colorList.locate(undefined);
    draft.value.colors.push(...rows);
    const id = rowKey(draft.value.colors[start]);
    void nextTick(() => colorTable.value?.focusRow(id, undefined, manual));
  }
  function addBlankColor() {
    appendColors([{ code: '', name: '', sortOrder: draft.value.colors.length + 1 }], true);
  }
  async function addColors() {
    if (!canPickColors.value || pending.value || !colorIds.value.length) return;
    const session = captureSession();
    const target = draft.value;
    const ids = [...colorIds.value];
    const revision = colorRevision;
    pending.value = true;
    try {
      const { data } = await productColorApi.queryList({ garmentOnly: true, approvedFlag: true, disabledFlag: false });
      if (!mounted || revision !== colorRevision || !isCurrentSession(session) || target !== draft.value || !canPickColors.value ||
          colorIds.value.length !== ids.length || !colorIds.value.every((id, i) => ids[i] === id)) return;
      // 以用户所选顺序为准，候选列表的查询顺序不能改变款色的排序。
      const options = new Map(data.map((color) => [color.id, color]));
      const selected = ids.flatMap((id) => options.get(id) ?? []);
      if (selected.length !== ids.length || selected.some((c) => !c.code?.trim() || !c.name?.trim()))
        return message.warning('所选颜色不可用或无权查看色号、色名');
      if (new Set(selected.map((c) => c.code!.trim())).size !== selected.length ||
          selected.some((c) => target.colors.some((r) => r.colorId === c.id || r.code.trim() === c.code!.trim())))
        return message.warning('存在相同色号，未覆盖已有款色');
      const readable = (key: string) => view(key, 'productColor');
      appendColors(selected.map((c, index) => ({
        colorId: c.id,
        code: c.code!,
        name: c.name!,
        sortOrder: target.colors.length + index + 1,
        nameEn: readable('nameEn') ? c.nameEn ?? undefined : undefined,
        nameTw: readable('nameTw') ? c.nameTw ?? undefined : undefined,
        nameVi: readable('nameVi') ? c.nameVi ?? undefined : undefined,
        nameJa: readable('nameJa') ? c.nameJa ?? undefined : undefined,
        customerColorCode: readable('customerColorCode') ? c.customerColorCode ?? undefined : undefined,
        customerColorName: readable('customerColorName') ? c.customerColorName ?? undefined : undefined,
        imageFileId: readable('imageFileId') ? c.imageFileId ?? undefined : undefined,
        imageFile: readable('imageFileId') ? c.imageFile ?? undefined : undefined,
      })), false);
      design.queue('详情·带入颜色');
      colorIds.value = [];
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      pending.value = false;
    }
  }
  const browsingSizes = ref(false);
  let sizeOpener: HTMLButtonElement | undefined;
  function browseSizes(event?: MouseEvent) {
    if (!edit('sizes') || pending.value || !draft.value.sizeGroupId || !view('sizeGroupId') || !user.hasPermission('product:sizeGroup:query')) return;
    sizeOpener = event?.currentTarget as HTMLButtonElement | undefined;
    browsingSizes.value = true;
  }
  function cancelSizes() {
    browsingSizes.value = false;
    const button = sizeOpener;
    sizeOpener = undefined;
    void nextTick(() => {
      if (!mounted || browsingSizes.value || !button?.isConnected || button.disabled) return;
      const doc = button.ownerDocument;
      if (doc.activeElement === doc.body) button.focus({ preventScroll: true });
    });
  }
  function addBlankSize() {
    if (!edit('sizes')) return;
    appendSizes([{ code: '', name: '', sortOrder: draft.value.sizes.length + 1 }], false);
  }
  function appendSizes(rows: Draft['sizes'], fromGroup = true) {
    if (!edit('sizes') || !rows.length) return;
    if (fromGroup && (!browsingSizes.value || !draft.value.sizeGroupId || !view('sizeGroupId') ||
      !user.hasPermission('product:sizeGroup:query'))) return;
    browsingSizes.value = false;
    sizeOpener = undefined;
    sizeTable.value?.reset();
    sizeList.clear();
    sizeList.locate(undefined);
    const start = draft.value.sizes.length;
    draft.value.sizes.push(...rows);
    if (fromGroup) design.queue('详情·带入组内尺码');
    const id = rowKey(draft.value.sizes[start]);
    void nextTick(() => sizeTable.value?.focusRow(id, undefined, !fromGroup));
  }
</script>
<style scoped>
  .variant-count {
    margin-inline-start: 6px;
    font-size: 12px;
    font-weight: 400;
  }
  .variant {
    min-width: 0;
  }
  .variant :deep(.table-btn-block) {
    margin-bottom: 8px;
    align-items: flex-start;
  }
  .variant :deep(.table-operate-block) {
    min-width: 0;
    flex-wrap: wrap;
  }
  .variant.compact :deep(.table-operate-block) {
    gap: 8px 6px;
  }
  .variant.compact :deep(.table-operate-block > .ant-btn) {
    font-size: 13px;
    height: 28px;
    padding-inline: 6px;
  }
  .compact .color-picker {
    width: 100%;
  }
  .color-picker {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    width: min(100%, 320px);
    min-width: 0;
  }
  .variant :deep(.ant-input-number) {
    width: 100%;
  }
</style>
