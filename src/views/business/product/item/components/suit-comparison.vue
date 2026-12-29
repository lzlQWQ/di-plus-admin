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
            <a-descriptions-item v-if="view('designNo')" label="设计款号">{{ child.designNo || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('volume')" label="款号体积">{{ child.volume ?? '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('remark')" label="备注">{{ child.remark || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('images')" label="款图">
              <ProductPhoto v-for="image in child.images" :key="image.fileId" :file="image.file" />
              <span v-if="!child.images?.length">—</span>
            </a-descriptions-item>
            <a-descriptions-item v-if="view('colors')" label="款色">{{ variants(child.colors) }}</a-descriptions-item>
            <a-descriptions-item v-if="view('sizes')" label="款码">{{ variants(child.sizes) }}</a-descriptions-item>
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
  import { computed, ref, shallowRef, watch } from 'vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { displayDecimal } from '/@/lib/decimal';
  import type { Item, SetPart, StyleMaterial } from '/@/api/business/product/item/item-model';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';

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
    if (!user.hasPermission('product:item:query') || !view('parts')) return [];
    const retained = new Map(props.draftParts.map((row) => [row.id, row.childItemId]));
    return (props.item.parts || []).filter((part): part is SavedPart =>
      !!part.id && !!part.childItemId && retained.get(part.id) === part.childItemId &&
      (!part.ownerSetId || part.ownerSetId === props.item.id));
  });
  watch(parts, () => (start.value = 0));
  const panes = computed(() => parts.value.slice(start.value, start.value + 2));
  const label = (part: SavedPart) => [view('code') && part.childCode, view('name') && part.childName].filter(Boolean).join(' · ') || '子款';
  function variants(rows: Item['colors'] | Item['sizes']) {
    return rows?.map((row) => [row.code, row.name].filter(Boolean).join(' · ')).filter(Boolean).join('、') || '—';
  }
  function material(line: StyleMaterial) {
    const source = line.snapshot?.accessory ? 'materialAccessory' : 'materialItem';
    const permitted = user.hasPermission(line.snapshot?.accessory ? 'material:accessory:query' : 'material:item:query');
    return [permitted && user.canViewField(source, 'code') && line.snapshot?.code,
      permitted && user.canViewField(source, 'name') && line.snapshot?.name, line.usageName,
      line.quantity && '单耗 ' + displayDecimal(line.quantity)].filter(Boolean).join(' · ') || '—';
  }
  // 限制为当前两款。切换、关闭或身份变动后，旧响应不得写入新面板。
  watch([panes, revision, collapsed], ([current], _, invalidate) => {
    let valid = true;
    invalidate(() => (valid = false));
    loaded.value = {};
    if (collapsed.value) return;
    const session = captureSession();
    for (const part of current) {
      const id = part.childItemId;
      void itemApi.detail(id, part.ownerSetId).then(({ data }) => {
        if (!valid || !isCurrentSession(session)) return;
        const matches = data.id === id && (data.ownerSetId ?? null) === (part.ownerSetId ?? null);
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
  .child-pane :deep(.ant-descriptions-item-label) { width: 92px; white-space: nowrap; }
  .child-pane :deep(.ant-descriptions-view table) { table-layout: fixed; }
</style>
