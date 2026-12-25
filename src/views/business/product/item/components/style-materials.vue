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
        <RecordTable :columns="previewColumns" :data-source="totals" row-key="key" size="small" :pagination="false" :scroll="{ x: 670, y: 380 }" />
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
          ><a-tag :color="row.snapshot?.accessory ? 'gold' : 'blue'">{{ row.snapshot?.accessory ? '辅料' : '面料' }}</a-tag>
          <a-checkbox v-if="!row.snapshot?.accessory" :disabled="readonly" :checked="row.primaryFlag" @update:checked="setPrimary(index, $event)"
            >主面料</a-checkbox
          >
          <a-tag>来源版本 {{ row.sourceVersion }}</a-tag
          ><a-button data-design-button="移除" v-if="!readonly" danger size="small" @click="remove(index)">移除</a-button></a-space
        ></template
      >
      <a-descriptions size="small" :column="{ xs: 1, sm: 1, md: 2 }">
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
            :disabled="readonly"
            :options="colors.filter((c) => c.code).map((c) => ({ label: c.code + ' · ' + c.name, value: c.code }))"
        /></label>
        <label v-if="row.snapshot?.colors?.length"
          >选用色号<a-select
            :disabled="readonly"
            v-model:value="row.colorNumber"
            placeholder="未指定"
            allow-clear
            :options="row.snapshot.colors.map((value) => ({ value }))"
        /></label>
        <label v-if="sizes.length"
          >适用款码<a-select
            :disabled="readonly"
            v-model:value="row.styleSize"
            placeholder="所有款码"
            allow-clear
            :options="sizes.filter((s) => s.code).map((s) => ({ label: s.code + ' · ' + s.name, value: s.code }))"
        /></label>
        <label v-if="row.snapshot?.specs?.length"
          >选用规格<a-select
            :disabled="readonly"
            v-model:value="row.specName"
            allow-clear
            placeholder="未指定"
            :options="row.snapshot.specs.map((v) => ({ value: v.name, label: [v.code, v.name].filter(Boolean).join(' · ') }))"
        /></label>
        <label>损耗率（%）<DecimalNumber v-model:value="row.lossRate" :disabled="readonly" :min="0" :precision="8" style="width: 100%" /></label>
        <label>使用部位<ArchiveText kind="part" :context="row" :disabled="readonly" v-model:value="row.usageName" :maxlength="120" placeholder="使用部位" /></label>
        <label
          >用量（{{ row.snapshot?.processUnit || '工艺单位' }}）<DecimalNumber
            :precision="8"
            style="width: 100%"
            v-model:value="row.quantity"
            :disabled="readonly"
        /></label>
        <label>款号用料说明<a-input v-model:value="row.remark" :disabled="readonly" :maxlength="300" /></label>
      </div>
      <a-space wrap style="margin-top: 10px">
        <a-button data-design-button="复制用料行" v-if="!readonly" size="small" :disabled="model.length >= 200" @click="duplicate(index)">复制用料行</a-button>
        <span v-if="row.quantity">含损耗用量 {{ gross(row) }} {{ row.snapshot?.processUnit }}</span>
      </a-space>
      <RowFields group="materials" :row="row" :editable="!readonly" />
    </a-card>
  </div>
  <a-modal v-model:open="open" :title="accessory ? '选择辅料' : '选择面料'" :footer="null" :width="720" @cancel="close">
    <a-input-search v-model:value="keyword" placeholder="按编码或名称搜索" enter-button="查询" @search="search(1)" />
    <a-spin :spinning="pending"
      ><a-list :data-source="rows" size="small"
        ><template #renderItem="{ item }">
          <a-list-item
            ><a-list-item-meta :title="[item.code, item.name].filter(Boolean).join(' · ')" :description="item.specifications?.join('、')" />
            <a-button size="small" type="link" :disabled="pending || readonly" @click="add(item)">选用</a-button></a-list-item
          >
        </template></a-list
      ></a-spin
    >
    <a-pagination :total="total" :page-size="PAGE_SIZE" :current="page" :show-size-changer="false" @change="search" />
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
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { computed, ref, onBeforeUnmount } from 'vue';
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
  const props = defineProps<{ readonly: boolean; colors: { code: string; name: string }[]; sizes: { code: string; name: string }[] }>();
  const model = defineModel<StyleMaterial[]>({ required: true });
  const user = useUserStore();
  const accessory = ref(false);
  const canUse = (a: boolean) =>
    user.hasPermission(a ? 'material:accessory:query' : 'material:item:query') && user.canViewField(a ? 'materialAccessory' : 'materialItem', 'name');
  const canPick = computed(() => canUse(accessory.value));
  const api = computed(() => (accessory.value ? materialAccessoryApi : materialItemApi));
  function duplicate(index: number) {
    const row = { ...model.value[index], id: undefined, primaryFlag: false };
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
      if (kind.value !== '全部' && (kind.value === '辅料') !== !!row.snapshot?.accessory) return [];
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
    if (props.readonly) return;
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
  const previewColumns = ['物料', '规格', '色号', '含损耗用量', '工艺单位'].map((title, i) => ({
    title,
    dataIndex: ['name', 'spec', 'color', 'gross', 'unit'][i],
  }));
  const totals = computed(() => usageTotals(relevant.value, pieces.value));
  const dict = useDictStore();
  const session = captureSession();
  const open = ref(false),
    pending = ref(false),
    keyword = ref(''),
    page = ref(1),
    total = ref(0),
    rows = ref<MaterialItemVO[]>([]);
  let seq = 0;
  function setPrimary(index: number, checked: boolean) {
    if (!props.readonly) model.value = model.value.map((row, i) => ({ ...row, primaryFlag: checked && index === i }));
  }
  function choose(isAccessory: boolean) {
    kind.value = '全部';
    accessory.value = isAccessory;
    open.value = true;
    keyword.value = '';
    void search(1);
  }
  function close() {
    open.value = false;
    seq++;
    pending.value = false;
    rows.value = [];
  }
  onBeforeUnmount(close);
  async function search(n: number) {
    const key = ++seq;
    pending.value = true;
    try {
      const { data } = await api.value.queryPage({
        pageNum: n,
        pageSize: PAGE_SIZE,
        keyword: keyword.value,
        disabledFlag: user.canViewField(accessory.value ? 'materialAccessory' : 'materialItem', 'disabledFlag') ? false : undefined,
      });
      if (key === seq && isCurrentSession(session) && canPick.value) {
        rows.value = data.list;
        total.value = data.total;
        page.value = n;
      }
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      if (key === seq) pending.value = false;
    }
  }
  type Option = { id: string; dataValue: string; dataLabel: string };
  function label(code: string, id?: string | null) {
    return (dict.getDictData(code) as Option[]).find((v) => v.id === id)?.dataLabel;
  }
  async function add(item: MaterialItemVO) {
    if (props.readonly || pending.value || !canPick.value) return;
    const key = ++seq;
    pending.value = true;
    try {
      const { data: r } = await api.value.queryDetail(item.id);
      if (key !== seq || props.readonly || !canPick.value || !isCurrentSession(session)) return;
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
