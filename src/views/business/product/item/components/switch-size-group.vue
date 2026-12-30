<template>
  <CommonSelect
    v-if="groupFields"
    :key="groupFields"
    v-model:value="choice"
    type="productSizeGroup"
    :historical-labels="{}"
    :disabled="blocked || !!pending"
    :title="reason"
    @option-change="change"
  />
  <span v-else>—</span>
  <div v-if="reason" class="group-help">{{ reason }}</div>
  <a-modal
    v-if="pending"
    :open="true"
    :width="820"
    :title="pending.groupId ? '更换尺码组' : '清除尺码组'"
    :mask-closable="false"
    @cancel="cancel"
  >
    <div class="group-switch" @input.stop @change.stop>
      <div v-if="pending.label" class="group-label">新尺码组 {{ pending.label }}</div>
      <ReferenceValues v-if="pending.groupId" source="productSizeGroup" label="新尺码组" :id="pending.groupId" :enabled="!blocked" inline />
      <div>只调整以下 {{ linked.length }} 行的来源。保留款码、名称、号型和用料，其他手工款码不变。</div>
      <div v-if="loading" role="status"><a-spin size="small" /> 正在核对新组尺码…</div>
      <a-alert v-else-if="error" type="warning" show-icon :message="error">
        <template #action><a-button size="small" @click="readGroup(false)">重新核对</a-button></template>
      </a-alert>
      <template v-else>
        <RecordTable
          @column-visibility="rowAnchors.changed"
          ref="table"
          :columns="columns"
          :data-source="preview"
          :table-id="TABLE_ID_CONST.BUSINESS.ITEM_SIZE_GROUP_SWITCH"
          :scroll="{ x: 'max-content', y: 'clamp(120px, 100dvh - 424px, 336px)' }"
          :pagination="false"
          row-key="key"
          size="small"
          bordered
          @local-total="visible = $event"
        >
          <template #action>
            <span>同码关联 {{ preview.length - manual }} 行，转为手工 {{ manual }} 行</span>
            <a-button v-if="sizeSource.failed.value" :disabled="checking" :loading="sizeSource.loading.value" @click="sizeSource.reload()">重新读取尺码档案字段</a-button>
            <a-button v-if="hidden" type="link" @click="table?.reset()">显示全部后确认</a-button>
          </template>
          <template #bodyCell="{ column, record }">
            <a-tag v-if="column.dataIndex === 'result'" :color="record.sourceId ? 'blue' : 'orange'">{{ record.result }}</a-tag>
            <template v-else>{{ record[column.dataIndex] || '—' }}</template>
          </template>
        </RecordTable>
        <a-checkbox v-if="manual && pending.groupId" v-model:checked="acceptManual" :disabled="checking || hidden">
          新组未找到 {{ manual }} 行对应的可用尺码，同意解除这些行的原组关联并保留为手工款码
        </a-checkbox>
      </template>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="cancel">取消</a-button>
        <a-button type="primary" :disabled="!ready" :loading="checking" @click="readGroup(true)">
          {{ pending.groupId ? '确认换组' : '清除组并转为手工款码' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import type { Id } from '/@/types/id';
  import type { Draft } from '/@/api/business/product/item/item-model';
  import { useItemSizes } from './variant-reference';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { productSizeApi } from '/@/api/business/product/size-group/size-group-api';
  import type { ProductSizeVO } from '/@/api/business/product/size-group/size-group-model';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';

  const props = defineProps<{ disabled: boolean }>();
  const model = defineModel<Draft>({ required: true });
  const user = useUserStore();
  const session = captureSession();
  const choice = ref(model.value.sizeGroupId);
  const pending = shallowRef<{ groupId?: Id; label?: string }>();
  const loading = ref(false);
  const checking = ref(false);
  const error = ref('');
  const acceptManual = ref(false);
  const table = ref<{ reset(): void }>();
  const visible = ref(0);
  // 组标签只来自当前选项。无历史标签的已停用或不可见组显示占位，不能回退成主键。
  const groupFields = computed(() => ['code', 'name'].filter((field) => user.canViewField('productSizeGroup', field)).join('-'));

  // 只处理有来源的原行，不用新组的尺码列表重建款码。款号下游按原行和本款编码关联。
  const linked = computed(() => user.canViewField('productItem', 'sizes') ? model.value.sizes.flatMap((row, index) => row.sizeId
    ? [{ row, index: index + 1, key: row.id ?? 'draft-' + index, code: row.code?.trim(), name: row.name }]
    : []) : []);
  const reason = computed(() => {
    if (model.value.skus?.length && user.canViewField('productItem', 'skus')) return '已生成货品规格，不能更换尺码组';
    if (props.disabled || !linked.value.length) return '';
    if (!user.canEditField('productItem', 'sizes')) return '已有组内款码，换组需要款码修改权限';
    if (!user.canViewField('productSize', 'code')) return '换组需要查看来源尺码编码';
    return '';
  });
  const blocked = computed(() => props.disabled || !groupFields.value || !!model.value.skus?.length || !!reason.value ||
    !user.hasPermission('product:sizeGroup:query') || !user.canViewField('productItem', 'sizeGroupId') ||
    !user.canEditField('productItem', 'sizeGroupId'));
  const showName = computed(() => user.canViewField('productSize', 'name'));
  const columns = computed(() => [
    { dataIndex: 'index', title: '原行', width: 96 },
    { dataIndex: 'code', title: '款码编码', width: 144, configurable: false },
    { dataIndex: 'name', title: '本款尺码名称', width: 174 },
    ...(pending.value?.groupId && showName.value ? [{ dataIndex: 'sourceName', title: '新组尺码名称', width: 174 }] : []),
    ...sizeSource.columns.value,
    { dataIndex: 'result', title: '换组后来源', width: 154, configurable: false },
  ]);
  function compare(sizes: ProductSizeVO[]) {
    const byCode = new Map<string, ProductSizeVO>();
    for (const size of sizes) {
      if (size.disabledFlag || (size.groupId && size.groupId !== pending.value?.groupId)) continue;
      const code = size.code?.trim();
      if (!code || !size.id || byCode.has(code)) return;
      byCode.set(code, size);
    }
    return linked.value.map(({ key, index, code, name }) => {
      const source = byCode.get(code);
      return {
        key, index, code, name, sourceId: source?.id, sourceVersion: source?.version,
        sourceName: showName.value ? source?.name : undefined,
        result: source ? '同码关联' : '转为手工',
      };
    });
  }
  type Preview = NonNullable<ReturnType<typeof compare>>;
  const preview = shallowRef<Preview>([]);
  const rowAnchors = useReferenceAnchors();
  const sizeSource = useItemSizes<Preview[number]>({
    rows: () => preview.value, id: (row) => row.sourceId,
    enabled: () => !!pending.value?.groupId && !blocked.value && !error.value && rowAnchors.visible('code', 'sourceName'),
  });
  const manual = computed(() => preview.value.filter((row) => !row.sourceId).length);
  const hidden = computed(() => visible.value !== preview.value.length);
  const ready = computed(() => !!pending.value && !blocked.value && !loading.value && !error.value &&
    preview.value.length > 0 && !hidden.value && (!pending.value.groupId || !manual.value || acceptManual.value));

  function cancel() {
    pending.value = undefined;
    choice.value = model.value.sizeGroupId;
    preview.value = [];
    acceptManual.value = false;
    error.value = '';
    loading.value = checking.value = false;
  }
  watch([model, () => model.value.id, () => model.value.version, () => model.value.sizeGroupId, linked, blocked, groupFields, showName], cancel);
  onBeforeUnmount(cancel);

  function change(groupId?: Id, label?: string) {
    if (pending.value || blocked.value || !isCurrentSession(session) || groupId === model.value.sizeGroupId) return;
    if (!linked.value.length) {
      model.value.sizeGroupId = groupId;
      return;
    }
    pending.value = { groupId, label: label !== groupId ? label : undefined };
    void readGroup(false);
  }

  async function readGroup(confirm: boolean) {
    const target = pending.value;
    if (!target || blocked.value || loading.value || checking.value || !isCurrentSession(session) || (confirm && !ready.value)) return;
    const draft = model.value;
    const { id, version, sizeGroupId } = draft;
    const before = linked.value;
    const active = () => pending.value === target && !blocked.value && draft === model.value && before === linked.value &&
      id === draft.id && version === draft.version && sizeGroupId === draft.sizeGroupId && isCurrentSession(session);
    if (confirm) checking.value = true;
    else loading.value = true;
    error.value = '';
    try {
      const sizes = target.groupId ? (await productSizeApi.queryList({ groupId: target.groupId, disabledFlag: false })).data : [];
      if (!active()) return;
      const rows = compare(sizes);
      if (!rows) {
        error.value = '新组尺码编码缺失或重复，请核对后再换组。';
        return;
      }
      if (!confirm) {
        preview.value = rows;
        visible.value = rows.length;
        acceptManual.value = false;
        return;
      }
      if (!ready.value) return;
      // 确认前仅重读有权的来源，避免将发生变化的匹配或新失效的来源当作用户已同意的结果。
      if (rows.some((row, i) => row.sourceId !== preview.value[i].sourceId ||
        row.sourceVersion !== preview.value[i].sourceVersion || row.sourceName !== preview.value[i].sourceName)) {
        error.value = '新组尺码已变化，尚未换组。请重新核对。';
        return;
      }
      draft.sizeGroupId = target.groupId;
      before.forEach(({ row }, i) => { row.sizeId = rows[i].sourceId; });
      cancel();
    } catch (err) {
      if (active() && !isStaleSessionError(err)) {
        error.value = '未能读取新组尺码，原组和款码均已保留。';
        errorReporter.captureError(err);
      }
    } finally {
      if (pending.value === target) loading.value = checking.value = false;
    }
  }
</script>

<style scoped>
  .group-help { color: var(--di-secondary); font-size: 12px; line-height: 1.5; margin-top: 4px; }
  .group-switch { display: flex; flex-direction: column; gap: 12px; min-width: 0; overflow-wrap: anywhere; }
  .group-label { font-weight: 600; }
  .group-switch :deep(.ant-table-cell) { overflow-wrap: anywhere; }
  @media (max-width: 540px), (max-height: 540px) {
    .group-switch { gap: 8px; }
  }
</style>
