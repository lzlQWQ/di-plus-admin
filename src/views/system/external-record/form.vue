<template>
  <RecordPanel :open="true" title="外部已办记录" :navigation="navigation" :dirty="false" @close="emit('close')">
    <div v-if="loading" class="loading" role="status"><a-spin /> 正在加载外部记录…</div>
    <a-empty v-else-if="!record" description="无法加载记录，请重试或确认权限">
      <a-button @click="load">重试</a-button>
    </a-empty>
    <template v-else>
      <RecordSection :title="module.title">
        <template #meta>
          <a-tag :color="record.withdrawn ? 'default' : 'success'">{{ record.withdrawn ? '来源已撤回' : '来源有效' }}</a-tag>
          <strong v-if="view('docNo')" class="value">{{ record.docNo }}</strong>
          <span v-if="view('sourceVersion')" class="value">来源版本 {{ record.sourceVersion ?? '—' }}</span>
        </template>
        <p class="notice">仅供核对。状态以来源系统为准，修改、撤回或恢复请在来源系统办理。本地单据需另行核对。</p>
      </RecordSection>
      <a-tabs v-model:active-key="tab" :class="{ 'facts-only': !lineColumns.length }">
        <a-tab-pane key="main" tab="来源信息">
          <dl class="facts">
            <div v-if="view('title')" class="wide">
              <dt>标题</dt>
              <dd>{{ record.title || '—' }}</dd>
            </div>
            <div v-if="view('appId')">
              <dt>来源应用 ID</dt>
              <dd>{{ record.appId || '—' }}</dd>
            </div>
            <div v-if="view('externalId')">
              <dt>外部记录键</dt>
              <dd>{{ record.externalId || '—' }}</dd>
            </div>
            <div v-if="view('completedAt')">
              <dt>外部办结时间</dt>
              <dd>{{ record.completedAt || '—' }}</dd>
            </div>
            <div v-if="view('referenceNo')">
              <dt>关联单号</dt>
              <dd>{{ record.referenceNo || '—' }}</dd>
            </div>
            <div>
              <dt>首次同步时间</dt>
              <dd>{{ record.createTime }}</dd>
            </div>
            <div>
              <dt>最近同步时间</dt>
              <dd>{{ record.updateTime }}</dd>
            </div>
            <div v-if="view('reason')" class="wide">
              <dt>撤回或恢复原因</dt>
              <dd>{{ record.reason || '—' }}</dd>
            </div>
          </dl>
        </a-tab-pane>
        <a-tab-pane v-if="lineColumns.length" key="lines" :tab="'外部明细（' + lines.length + '）'">
          <RecordTable
            size="small"
            bordered
            row-key="key"
            :columns="lineColumns"
            :table-id="TABLE_ID_CONST.SYSTEM.EXTERNAL_RECORD_LINES"
            :data-source="lines"
            :pagination="false"
            :local-page="page"
            empty-hint="该记录未提供明细"
            @query-change="page.current = 1"
            @local-total="total = $event"
          />
          <div class="query-table-page">
            <a-pagination
              v-model:current="page.current"
              v-model:page-size="page.pageSize"
              :page-size-options="PAGE_SIZE_OPTIONS"
              :total="total"
              :show-total="showTableTotal"
              show-size-changer
              show-quick-jumper
              show-less-items
            />
          </div>
        </a-tab-pane>
      </a-tabs>
    </template>
    <template #footer="{ close }"><a-button @click="close">关闭</a-button></template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { externalRecordApi } from '/@/api/system/external-record-api';
  import type { ExternalModule, ExternalRecord, ExternalRecordLine } from '/@/api/system/external-record-model';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ id: Id; module: ExternalModule; navigation: RecordNavigation }>();
  const emit = defineEmits<{ close: [] }>();
  const user = useUserStore();
  const view = (field: keyof ExternalRecord | keyof ExternalRecordLine) => user.canViewField('externalRecord', field);
  const record = shallowRef<ExternalRecord>();
  const loading = ref(false);
  const tab = ref('main');
  const page = reactive({ current: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const fields: [keyof ExternalRecordLine, string, number][] = [
    ['lineNo', '外部行号', 120],
    ['itemCode', '项目编号 / 款号', 206],
    ['quantity', '数量', 150],
    ['unit', '单位', 100],
    ['referenceLineNo', '关联行号', 140],
  ];
  const lineColumns = computed(() =>
    view('lines') ? fields.filter(([field]) => view(field)).map(([dataIndex, title, width]) => ({ dataIndex, title, width })) : []
  );
  const lines = computed(() => {
    const columns = lineColumns.value;
    if (!columns.length) return [];
    return (record.value?.lines ?? []).map((line, key) => {
      const visible: ExternalRecordLine = {};
      for (const { dataIndex } of columns) visible[dataIndex] = line[dataIndex];
      return { ...visible, key };
    });
  });
  watch(lineColumns, (columns) => {
    if (!columns.length) tab.value = 'main';
  });
  const session = captureSession();
  let epoch = 0;
  async function load() {
    const request = ++epoch;
    const current = () => request === epoch && isCurrentSession(session) && user.hasPermission('system:externalRecord:query');
    record.value = undefined;
    page.current = 1;
    if (!current()) return;
    loading.value = true;
    try {
      const { data } = await externalRecordApi.detail(props.module.kind, props.id);
      if (current()) record.value = data;
    } catch (error) {
      if (current()) errorReporter.captureError(error);
    } finally {
      if (request === epoch) loading.value = false;
    }
  }
  watch([() => props.module.kind, () => props.id], load, { immediate: true });
  onBeforeUnmount(() => ++epoch);
</script>

<style scoped lang="less">
  .facts-only :deep(.ant-tabs-nav) {
    display: none;
  }
  .loading {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: center;
    padding: 40px 0;
  }
  .value,
  dd {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .notice,
  dt {
    color: var(--di-secondary);
  }
  .facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
    gap: 16px 24px;
    > div {
      min-width: 0;
    }
    .wide {
      grid-column: 1 / -1;
    }
    dd {
      margin: 4px 0 0;
      color: var(--di-text);
    }
  }
</style>
