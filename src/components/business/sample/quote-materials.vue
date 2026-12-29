<template>
  <a-button v-if="allowed" data-design-button="带入款号用料" data-design-trigger="saved" :disabled="disabled" @click="show">带入款号用料</a-button>
  <a-modal
    v-model:open="visible"
    title="带入款号用料"
    :width="860"
    :ok-text="(refresh ? '更新所选用量' : '追加所选') + '（' + selected.length + '）'"
    :ok-button-props="{ disabled: !selected.length || loading || disabled }"
    @ok="apply"
    @cancel="close"
  >
    <a-spin :spinning="loading">
      <div class="preview">
        <div class="variants">
          <a-select v-if="colors.length" :disabled="!!colorName" placeholder="选款色 · 默认仅通用" v-model:value="color" allow-clear :options="colors" />
          <a-select v-if="sizes.length" :disabled="!!sizeName" placeholder="选款码 · 默认仅通用" v-model:value="size" allow-clear :options="sizes" />
          <a-checkbox v-model:checked="prices">带入同单位采购价</a-checkbox>
          <a-checkbox v-if="loss && spec && lines.some((row: Line) => row.materialId)" v-model:checked="refresh">更新已有行用量</a-checkbox>
        </div>
        <span v-if="refresh">只更新物料和规格唯一匹配的单件净用量和损耗率。已填单价不变，勾选带价时只补同单位的空白单价。应用后请核对草稿并保存。</span>
        <span v-else>按当前款色和款码追加单件{{ loss ? '净用量和损耗率' : '含损耗用量' }}，包含通用行。仅带入可见且用量有效的明细，单价缺失或单位不一致请手填。已有报价行不变。</span>
        <a-empty v-if="!choices.length" description="没有符合条件的可用用料" />
        <template v-else>
          <a-checkbox
            :checked="selected.length === choices.length"
            :indeterminate="!!selected.length && selected.length < choices.length"
            @change="selected = $event.target.checked ? choices : []"
            >选择全部 {{ choices.length }} 行</a-checkbox
          >
          <div class="materials">
            <label v-for="(row, i) in choices" :key="i">
              <a-checkbox
                :checked="selected.includes(row)"
                @change="selected = $event.target.checked ? [...selected, row] : selected.filter((r: unknown) => r !== row)"
              />
              <div>
                <strong>{{ row.materialName }}</strong
                ><br />{{ [row.spec, row.lineRemark].filter(Boolean).join(' · ') || '通用' }}
              </div>
              <span>{{ row.quantity }} {{ row.unit || '单位待核' }}{{ loss ? ' · 损耗 ' + row.lossRate + '%' : '' }}</span>
              <span>{{ prices && row.price ? '¥ ' + row.price : '单价待填' }}</span>
              <a-tag v-if="lines.some((r: Line) => r.materialId === row.materialId)">已有此物料</a-tag>
            </label>
          </div>
        </template>
      </div>
    </a-spin>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { sampleApi } from '/@/api/business/sample/sample-api';
  import { refreshUsage } from '/@/api/business/sample/sample-drafts';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { gross, type Item } from '/@/api/business/product/item/item-model';
  import { displayDecimal } from '/@/lib/decimal';
  import type { Line } from '/@/api/business/sample/sample-api';
  const props = defineProps<{ loss: boolean; id: string; spec: boolean; note: boolean; disabled: boolean; lines: Line[]; colorName?: string; sizeName?: string }>();
  const emit = defineEmits<{ append: [items: Line[]]; refresh: [items: Line[]] }>();
  const refresh = ref(false);
  const user = useUserStore();
  const allowed = computed(
    () =>
      user.permissionsReady &&
      user.hasPermission('product:item:query') &&
      ['materials', 'colors', 'sizes'].every((k) => user.canViewField('productItem', k))
  );
  const visible = ref(false),
    loading = ref(false),
    source = ref<Item>(),
    prices = ref(false);
  const color = ref<string>(),
    size = ref<string>();
  const options = (rows: { code: string; name: string; disabledFlag?: boolean }[] = []) =>
    rows.filter((x) => x.code && !x.disabledFlag).map((x) => ({ value: x.code, label: [x.code, x.name].filter(Boolean).join(' · ') }));
  const colors = computed(() => options(source.value?.colors)),
    sizes = computed(() => options(source.value?.sizes));
  const choices = computed(() =>
    (source.value?.materials ?? []).flatMap((row) => {
      const snap = row.snapshot;
      if (
        !row.materialId ||
        !snap?.name ||
        !snap.code ||
        !row.quantity ||
        (row.styleColor && row.styleColor !== color.value) ||
        (row.styleSize && row.styleSize !== size.value)
      )
        return [];
      const quantity = props.loss ? row.quantity : gross(row);
      if (quantity === '0') return [];
      const unit = snap.processUnit;
      const price = unit && unit === snap.purchaseUnit && snap.purchasePrice != null ? displayDecimal(snap.purchasePrice) : undefined;
      return [
        {
          materialId: row.materialId,
          materialName: snap.code + ' · ' + snap.name,
          quantity,
          lossRate: props.loss ? row.lossRate ?? '0' : undefined,
          unit,
          price,
          spec: props.spec && row.specName && row.specName.length <= 120 ? row.specName : undefined,
          oversizedSpec: !!row.specName && row.specName.length > 120,
          lineRemark: props.note
            ? [row.usageName, row.colorNumber, row.styleColor, row.styleSize, unit].filter(Boolean).join(' · ') || undefined
            : undefined,
        },
      ];
    })
  );
  const selected = ref<typeof choices.value>([]);
  let token = 0,
    session = captureSession();
  function close() {
    ++token;
    visible.value = false;
    loading.value = false;
    source.value = undefined;
    selected.value = [];
    size.value = color.value = undefined;
    prices.value = refresh.value = false;
  }
  watch(choices, () => {
    selected.value = [];
  });
  watch(() => [props.id, props.colorName, props.sizeName, allowed.value], close);
  onBeforeUnmount(close);
  async function show() {
    close();
    if (!allowed.value || props.disabled) return;
    const t = ++token;
    session = captureSession();
    visible.value = loading.value = true;
    try {
      const [{ data }, active] = await Promise.all([itemApi.detail(props.id), sampleApi('quote').options('materialId', undefined, props.id)]);
      const usable = new Set(active.data.map(option => option.id));
      if (t !== token || !isCurrentSession(session) || data.id !== props.id || data.disabledFlag) return;
      source.value = { ...data, materials: data.materials?.filter(row => usable.has(row.materialId)) };
      const row = source.value.materials?.find(
        (r) =>
          r.quantity &&
          r.snapshot?.name &&
          r.snapshot.code &&
          (r.styleColor || r.styleSize) &&
          (!r.styleColor || colors.value.some((c) => c.value === r.styleColor)) &&
          (!r.styleSize || sizes.value.some((s) => s.value === r.styleSize))
      );
      const matchingColors = data.colors?.filter((c) => c.name === props.colorName && c.code && !c.disabledFlag) ?? [];
      const matchingSizes = data.sizes?.filter((s) => s.name === props.sizeName && s.code && !s.disabledFlag) ?? [];
      if ((props.colorName && matchingColors.length !== 1) || (props.sizeName && matchingSizes.length !== 1)) {
        close();
        return message.warning('无法唯一匹配该款色或款码，请核对款号档案');
      }
      color.value = props.colorName ? matchingColors[0].code : row?.styleColor || colors.value[0]?.value;
      size.value = props.sizeName ? matchingSizes[0].code : row?.styleSize || sizes.value[0]?.value;
    } finally {
      if (t === token) loading.value = false;
    }
  }
  async function apply() {
    if (!allowed.value || !isCurrentSession(session) || props.disabled || loading.value || !selected.value.length) return;
    if (refresh.value) {
      if (!props.loss || !props.spec || !source.value || selected.value.some((row) => row.oversizedSpec)) return message.warning('请先核对报价规格');
      const t = token;
      loading.value = true;
      try {
        const { data } = await itemApi.detail(props.id);
        if (t !== token || !isCurrentSession(session) || !allowed.value || !props.spec || props.disabled || !refresh.value) return;
        if (data.id !== props.id || data.disabledFlag || data.version == null || data.version !== source.value.version) {
          close();
          return message.warning('款号用料已变化，请重新选择');
        }
        const rows = choices.value.filter((row) => selected.value.includes(row));
        const next = rows.length === selected.value.length && rows.every((row) => !row.oversizedSpec)
          ? refreshUsage(props.lines, choices.value, rows, prices.value)
          : undefined;
        if (!next) return message.warning('所选物料和规格须在用料与报价中各出现一次，请核对后再更新');
        emit('refresh', next);
        close();
      } finally {
        if (t === token) loading.value = false;
      }
      return;
    }
    emit(
      'append',
      choices.value
        .filter((r) => selected.value.includes(r))
        .map(({ materialId, materialName, quantity, lossRate, price, spec, lineRemark }) => ({
          materialId,
          materialName,
          quantity,
          lossRate,
          price: prices.value ? price : undefined,
          spec,
          lineRemark,
        }))
    );
    close();
  }
</script>
<style scoped>
  .preview,
  .materials {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  .materials {
    gap: 0;
    max-height: 45dvh;
    overflow: auto;
  }
  .variants,
  .materials label {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  .variants .ant-select {
    min-width: min(100%, 220px);
  }
  .materials label {
    border-top: 1px solid var(--ant-color-border-secondary);
    padding: 10px;
    cursor: pointer;
  }
  .materials label:hover {
    background: var(--ant-color-fill-tertiary);
  }
  .materials label div {
    flex: 1 1 190px;
    overflow-wrap: anywhere;
  }
</style>
