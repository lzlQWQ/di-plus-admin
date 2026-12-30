<template>
  <RecordPanel :open="true" :title="choosing ? '选择面料规格' : '从关联面料带入'" :dialog-width="830" :dirty="false" @close="cancel">
    <a-space wrap class="source-head">
      <strong>{{ materialLabel(draft) }}</strong>
      <span>{{ choosing ? '请选择一项规格。' : '只填勾选的空字段。取消带入仍保留关联面料。' }}</span>
    </a-space>
    <ReferenceValues
      v-if="source && !failed && !loading && source.materialId === id && valid()"
      source="materialItem"
      label="面料现值（仅供参考）"
      :id="source.materialId"
      :enabled="valid()"
    />
    <a-alert v-if="failed" type="warning" show-icon message="未能核对面料，请重新加载。">
      <template #action><a-button size="small" @click="load">重新加载</a-button></template>
    </a-alert>
    <a-spin v-else :spinning="loading">
      <a-skeleton v-if="loading" active />
      <template v-else-if="choosing">
        <RecordTable
          ref="specTable"
          :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_DEVELOPMENT_SPEC"
          :columns="specColumns"
          :data-source="specRows"
          :local-page="localPage"
          :row-selection="specSelection"
          :custom-row="list.customRow"
          row-key="value"
          :pagination="false"
          size="small"
          bordered
          @query-change="queryChanged"
          @local-rows="syncRows"
        >
          <template #bodyCell="{ column, record }">
            <a-tag v-if="column.dataIndex === 'defaultLabel' && record.defaultLabel" color="blue">默认规格</a-tag>
            <template v-else-if="column.dataIndex === 'value'">{{ record.value }}</template>
          </template>
        </RecordTable>
        <div class="query-table-page">
          <span class="record-count">已选 {{ pending || '—' }}</span>
          <a-pagination
            :current="page"
            :page-size="size"
            :total="matched.length"
            :show-total="showTableTotal"
            :page-size-options="PAGE_SIZE_OPTIONS"
            show-size-changer
            show-less-items
            show-quick-jumper
            @change="switchPage"
          />
        </div>
      </template>
      <RecordTable
        v-else-if="preview.rows.length"
        :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_DEVELOPMENT_SOURCE"
        :columns="columns"
        :data-source="preview.rows"
        :row-selection="selection"
        row-key="key"
        :pagination="false"
        size="small"
        bordered
      >
        <template #bodyCell="{ column, record }">
          <a-space v-if="column.dataIndex === 'proposed'" wrap>
            <span>{{ record.proposed || '—' }}</span>
            <a-tag v-if="record.key === 'spec' && record.proposed && record.proposed === preview.suggested" color="blue">默认</a-tag>
            <a-button
              v-if="record.key === 'spec' && preview.specs.length && !record.current?.trim()"
              size="small"
              @click="selectSpec(record.proposed)"
              >{{ record.proposed ? '更换规格' : '选择规格' }}</a-button
            >
          </a-space>
          <template v-else-if="column.dataIndex === 'current'">{{ record.current || '—' }}</template>
          <template v-else-if="column.dataIndex === 'reason'">{{ record.reason || (checked.includes(record.key) ? '待带入' : '可选') }}</template>
        </template>
      </RecordTable>
      <a-empty v-else description="没有可带入的授权字段" />
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button @click="cancel">{{ choosing ? '取消选规格' : '取消带入' }}</a-button>
        <a-button v-if="choosing" type="primary" :disabled="!pending || !matched.some((row) => row.value === pending)" @click="acceptSpec"
          >确定规格</a-button
        >
        <a-button v-else type="primary" :disabled="loading || failed || !accepted.length" @click="confirm"
          >带入已选（{{ accepted.length }}）</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { developmentAccess, sourcePreview, materialLabel } from '/@/constants/business/material/development/development-const';
  import { developmentApi } from '/@/api/business/material/development/development-api';
  import type { DevelopmentVO, SourceField, DevelopmentSource } from '/@/api/business/material/development/development-model';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ draft: Partial<DevelopmentVO>; writable: (key: SourceField | 'materialId') => boolean }>();
  const emit = defineEmits<{
    close: [];
    loaded: [source: DevelopmentSource];
    apply: [source: DevelopmentSource, keys: SourceField[], spec?: string];
  }>();
  const { materialView } = developmentAccess(useUserStore());
  const target = props.draft;
  const id = target.materialId;
  const session = captureSession();
  let active = true;
  const valid = () => active && isCurrentSession(session) && props.draft === target && target.materialId === id && props.writable('materialId');
  const source = shallowRef<DevelopmentSource>();
  const loading = ref(false),
    failed = ref(false),
    choosing = ref(false),
    checked = ref<SourceField[]>([]);
  const spec = ref<string>(),
    pending = ref<string>();
  const preview = computed(() =>
    source.value && valid()
      ? sourcePreview(source.value, props.draft, props.writable, materialView, spec.value)
      : { rows: [], specs: [], suggested: undefined }
  );
  const accepted = computed(() => preview.value.rows.filter((row) => !row.reason && checked.value.includes(row.key)).map((row) => row.key));
  const selection = computed(() => ({
    selectedRowKeys: accepted.value,
    onChange: (keys: SourceField[]) => {
      checked.value = keys;
    },
    getCheckboxProps: (row: { reason: string; label: string }) => ({ disabled: !!row.reason, 'aria-label': '带入' + row.label }),
  }));
  const columns = [
    { title: '开发单字段', dataIndex: 'label', width: 120 },
    { title: '已填内容', dataIndex: 'current', width: 170 },
    { title: '来源值', dataIndex: 'proposed', width: 250 },
    { title: '处理方式', dataIndex: 'reason', width: 146 },
  ].map((column) => ({ ...column, headerQuery: 'resize', configurable: false }));
  const specColumns = computed(() => [
    { title: '规格', dataIndex: 'value', width: 380, configurable: false },
    ...(preview.value.suggested ? [{ title: '默认规格', dataIndex: 'defaultLabel', width: 150 }] : []),
  ]);
  const specRows = computed(() => preview.value.specs.map((value) => ({ value, defaultLabel: value === preview.value.suggested ? '默认规格' : '' })));
  const { detailTable: specTable, localPage, page, size, matched, offset, switchPage, queryChanged, syncRows } = useDetailPage(specRows);
  const list = useRecordList(() => matched.value.slice(offset.value, offset.value + size.value), {
    key: (row) => row.value,
    disabled: () => !valid() || !choosing.value,
    open: (row) => {
      pending.value = row.value;
      acceptSpec();
    },
  });
  const specSelection = computed(() => ({
    type: 'radio',
    selectedRowKeys: pending.value ? [pending.value] : [],
    onChange: (keys: string[]) => {
      pending.value = keys[0];
    },
    getCheckboxProps: (row: { value: string }) => ({ 'aria-label': '选用规格' + row.value }),
  }));
  function selectSpec(value?: string) {
    pending.value = value;
    page.value =
      Math.floor(
        Math.max(
          0,
          specRows.value.findIndex((row) => row.value === value)
        ) / size.value
      ) + 1;
    choosing.value = true;
  }
  function acceptSpec() {
    if (!valid() || !choosing.value || !pending.value || !matched.value.some((row) => row.value === pending.value)) return;
    spec.value = pending.value;
    if (!checked.value.includes('spec')) checked.value.push('spec');
    choosing.value = false;
  }
  function cancel() {
    if (choosing.value) choosing.value = false;
    else {
      active = false;
      emit('close');
    }
  }
  function confirm() {
    if (!valid() || !source.value || choosing.value || !accepted.value.length) return;
    emit('apply', source.value, accepted.value, spec.value);
  }
  async function load() {
    if (!valid() || !id || loading.value) return;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await developmentApi.source(id, !!target.id);
      if (!valid()) return;
      if (data?.materialId !== id || data.materialVersion == null) throw new Error('面料来源已变化');
      source.value = data;
      emit('loaded', data);
    } catch (error) {
      if (valid()) {
        failed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      loading.value = false;
    }
  }
  watch(valid, (current) => {
    if (!current) emit('close');
  });
  onMounted(load);
  onBeforeUnmount(() => {
    active = false;
  });
</script>
<style scoped>
  .source-head {
    margin-bottom: 12px;
    overflow-wrap: anywhere;
  }
  .record-count {
    max-width: 50%;
    overflow-wrap: anywhere;
  }
</style>
