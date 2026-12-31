<template>
  <a-card v-if="parts.length" title="子款对比" size="small" :bordered="false">
    <template #extra>
      <a-space wrap>
        <a-button v-if="parts.length > 2" size="small" :disabled="!start" @click="start--">上一款</a-button>
        <span>{{ start + 1 }}{{ panes.length > 1 ? '–' + (start + panes.length) : '' }} / {{ parts.length }}</span>
        <a-button v-if="parts.length > 2" size="small" :disabled="start + 2 >= parts.length" @click="start++">下一款</a-button>
        <a-button size="small" @click="revision++" :disabled="collapsed">刷新</a-button>
        <a-button size="small" @click="collapsed = !collapsed">{{ collapsed ? '展开' : '收起' }}</a-button>
      </a-space>
    </template>
    <a-button v-if="!collapsed && failedSources.length" size="small" @click="retrySources">重新读取档案字段</a-button>
    <div v-if="!collapsed" class="child-grid">
      <section v-for="part in panes" :key="part.id" class="child-pane">
        <a-space wrap>
          <a-tag :color="part.primaryFlag ? 'blue' : undefined">{{ part.primaryFlag ? '主体 · ' : '' }}{{ part.ownerSetId ? '内建子款' : '独立款' }}</a-tag>
          <strong>{{ label(part) }} × {{ part.quantity }}</strong>
          <a-tag v-if="view('disabledFlag') && loaded[part.childItemId]?.disabledFlag" color="orange">已停用</a-tag>
          <a-button size="small" :disabled="blocked || !loaded[part.childItemId]" @click="emit('navigate', part.childItemId, part.ownerSetId ?? undefined)">打开子款</a-button>
          <a-button v-if="view('materials')" size="small" :disabled="blocked || !loaded[part.childItemId]" @click="emit('navigate', part.childItemId, part.ownerSetId ?? undefined, 'materials')">子款用料</a-button>
          <a-button v-if="view('attachments')" size="small" :disabled="blocked || !loaded[part.childItemId]" @click="emit('navigate', part.childItemId, part.ownerSetId ?? undefined, 'attachments')">技术附件</a-button>
        </a-space>
        <a-alert v-if="loaded[part.childItemId] === null" type="warning" message="子款已变化或不可访问，请刷新套装后重试" />
        <a-skeleton v-else-if="!loaded[part.childItemId]" active />
        <template v-for="child in [loaded[part.childItemId]]" v-else :key="child?.id">
          <a-descriptions v-if="child" size="small" :column="1" bordered>
            <a-descriptions-item v-for="field in childSource.columns.value" :key="field.dataIndex" :label="field.title">
              {{ field.companyDisplay(child) }}
            </a-descriptions-item>
            <a-descriptions-item v-if="view('designNo')" label="设计款号">{{ child.designNo || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('volume')" label="款号体积">{{ child.volume ?? '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('remark')" label="备注">{{ child.remark || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('images')" label="款图">
              <ProductPhoto v-for="image in child.images" :key="image.fileId" :file="image.file" />
              <span v-if="!child.images?.length">—</span>
            </a-descriptions-item>
            <a-descriptions-item v-if="view('colors')" label="款色">{{ variants(child.colors, colorSource.columns.value) }}</a-descriptions-item>
            <a-descriptions-item v-if="view('sizes')" label="款码">{{ variants(child.sizes, sizeSource.columns.value) }}</a-descriptions-item>
            <a-descriptions-item v-if="view('materials')" label="面辅料">
              <div v-for="line in child.materials" :key="line.id">{{ material(line) }}</div>
              <span v-if="!child.materials?.length">—</span>
            </a-descriptions-item>
            <a-descriptions-item v-if="view('measurements')" label="尺寸表">
              <div v-for="(row, i) in child.measurements" :key="i">{{ [row.position, view('sizes') && row.sizeCode, row.length && row.length + ' cm', row.tolerance && '±' + row.tolerance].filter(Boolean).join(' · ') }}</div>
              <span v-if="!child.measurements?.length">—</span>
            </a-descriptions-item>
            <a-descriptions-item v-if="view('crafts')" label="工艺说明">
              <div v-for="(row, i) in child.crafts" :key="i">{{ [row.position, row.instruction].filter(Boolean).join(' · ') }}</div>
              <span v-if="!child.crafts?.length">—</span>
            </a-descriptions-item>
            <a-descriptions-item v-if="view('operations')" label="二次工艺">
              <div v-for="(row, i) in child.operations" :key="i">{{ [row.position, row.name, row.quantity].filter(Boolean).join(' · ') }}</div>
              <span v-if="!child.operations?.length">—</span>
            </a-descriptions-item>
            <a-descriptions-item v-if="view('attachments')" label="技术附件">
              <FileUpload v-if="child.attachmentFiles?.length" :default-file-list="child.attachmentFiles" disabled :show-upload-btn="false" list-type="text" />
              <span v-else>—</span>
            </a-descriptions-item>
          </a-descriptions>
        </template>
      </section>
    </div>
  </a-card>
</template>
<script setup lang="ts">
  import { canQueryItem, canReadItem } from '/@/api/business/product/item/item-stage';
  import { computed, ref, shallowRef, watch } from 'vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { displayDecimal } from '/@/lib/decimal';
  import type { Item, ItemColor, ItemSize, SetPart, StyleMaterial } from '/@/api/business/product/item/item-model';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import { referenceText, useItemColors, useItemSizes } from './variant-reference';

  const props = defineProps<{ item: Item; draftParts: SetPart[]; blocked: boolean }>();
  const emit = defineEmits<{ navigate: [id: string, owner?: string, section?: 'attachments' | 'materials'] }>();
  const user = useUserStore();
  const view = (field: string) => user.canViewField('productItem', field);
  const start = ref(0);
  const revision = ref(0);
  const collapsed = ref(false);
  const loaded = shallowRef<Record<string, Item | null>>({});
  type SavedPart = SetPart & { id: string; childItemId: string };
  const parts = computed(() => {
    if (!canQueryItem(user) || !view('parts')) return [];
    const retained = new Map(props.draftParts.map((row) => [row.id, row.childItemId]));
    return (props.item.parts || []).filter((part): part is SavedPart =>
      !!part.id && !!part.childItemId && retained.get(part.id) === part.childItemId &&
      (!part.ownerSetId || part.ownerSetId === props.item.id));
  });
  watch(parts, () => (start.value = 0));
  const panes = computed(() => parts.value.slice(start.value, start.value + 2));
  const label = (part: SavedPart) => [view('code') && part.childCode, view('name') && part.childName].filter(Boolean).join(' · ') || '子款';
  // 只批读当前对比中已经校验过主键、套装归属的子款，不使用组成行号或历史款色、款码文本。
  const children = computed(() => collapsed.value ? [] : panes.value.flatMap(part => {
    const child = loaded.value[part.childItemId];
    return child && (child.ownerSetId ?? null) === (part.ownerSetId ?? null) ? [child] : [];
  }));
  const childSource = useReferenceFields<Item>({
    source: 'productItem', label: '子款', slot: 'child', view: 'detail',
    rows: () => children.value, id: row => row.id, enabled: () => !!children.value.length && (view('code') || view('name')),
  });
  const colorSource = useItemColors<ItemColor>({
    rows: () => children.value.flatMap(child => child.colors ?? []), id: row => row.colorId, view: 'detail',
    enabled: () => children.value.some(child => child.colors?.some(row => row.colorId)),
  });
  const sizeSource = useItemSizes<ItemSize>({
    rows: () => children.value.flatMap(child => child.sizes ?? []), id: row => row.sizeId, view: 'detail',
    enabled: () => children.value.some(child => child.sizes?.some(row => row.sizeId)),
  });
  function useMaterialSource(accessory: boolean) {
    const source = accessory ? 'materialAccessory' : 'materialItem';
    const rows = computed(() => children.value.flatMap(child => child.materials ?? [])
      .filter(line => line.snapshot?.accessory === accessory && !!line.materialId));
    return useReferenceFields<StyleMaterial>({
      source, label: accessory ? '辅料' : '面料', slot: accessory ? 'accessory' : 'fabric', view: 'detail',
      rows: () => rows.value, id: line => line.materialId,
      enabled: () => view('materials') && user.hasPermission(accessory ? 'material:accessory:query' : 'material:item:query') &&
        user.canViewField(source, 'name') && !!rows.value.length,
    });
  }
  const fabricSource = useMaterialSource(false);
  const accessorySource = useMaterialSource(true);
  const failedSources = computed(() => [childSource, colorSource, sizeSource, fabricSource, accessorySource]
    .filter(fields => fields.failed.value && !fields.loading.value));
  async function retrySources() {
    await Promise.all(failedSources.value.map(fields => fields.reload()));
  }
  function variants<Row extends ItemColor | ItemSize>(rows: Row[] | undefined, columns: readonly { title: string; companyDisplay(row: Row): string }[]) {
    return rows?.map(row => [row.code, row.name, referenceText(columns, row)].filter(Boolean).join(' · ')).filter(Boolean).join('、') || '—';
  }
  function material(line: StyleMaterial) {
    const source = line.snapshot?.accessory ? 'materialAccessory' : 'materialItem';
    const permitted = user.hasPermission(line.snapshot?.accessory ? 'material:accessory:query' : 'material:item:query');
    const fields = line.snapshot?.accessory === true ? accessorySource : line.snapshot?.accessory === false ? fabricSource : undefined;
    return [permitted && user.canViewField(source, 'code') && line.snapshot?.code,
      permitted && user.canViewField(source, 'name') && line.snapshot?.name, line.usageName,
      line.quantity && '单耗 ' + displayDecimal(line.quantity),
      fields && line.materialId && referenceText(fields.columns.value, line)].filter(Boolean).join(' · ') || '—';
  }
  // 限制为当前两款。切换、关闭或身份变动后，旧响应不得写入新面板。
  watch([panes, revision, collapsed, () => user.permissionVersion, () => user.sessionGeneration], ([current], _, invalidate) => {
    let valid = true;
    invalidate(() => (valid = false));
    loaded.value = {};
    if (collapsed.value) return;
    const session = captureSession();
    for (const part of current) {
      const id = part.childItemId;
      void itemApi.detail(id, part.ownerSetId).then(({ data }) => {
        if (!valid || !isCurrentSession(session)) return;
        const matches = canReadItem(user, data) && data.id === id && (data.ownerSetId ?? null) === (part.ownerSetId ?? null);
        loaded.value = { ...loaded.value, [id]: matches ? data : null };
      }).catch((error) => {
        if (!valid || !isCurrentSession(session) || isStaleSessionError(error)) return;
        loaded.value = { ...loaded.value, [id]: null };
        errorReporter.captureError(error);
      });
    }
  }, { immediate: true });
</script>
<style scoped>
  :deep(.ant-card-head-wrapper) { flex-wrap: wrap; gap: 8px; padding: 8px 0; }
  :deep(.ant-card-head-title), :deep(.ant-card-extra) { padding: 0; }
  :deep(.ant-card-extra) { max-width: 100%; }
  .child-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); }
  .child-pane { display: grid; min-width: 0; gap: 8px; align-content: start; overflow-wrap: anywhere; }
  .child-pane :deep(.ant-descriptions-item-label) { width: clamp(78px, 28%, 112px); white-space: normal; overflow-wrap: anywhere; }
  .child-pane :deep(.ant-descriptions-view table) { table-layout: fixed; }
</style>
