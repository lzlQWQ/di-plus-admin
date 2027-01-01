<template>
  <RecordPanel :open="true" :title="category ? '材质分类模板' : '材质图册附件'" :dirty="false" :busy="downloading" :initial-dock-width="1040" @close="close">
    <a-spin :spinning="loading">
      <a-alert v-if="failed" show-icon type="warning" message="附件或权限已变化，请关闭后重新读取原档。" />
      <template v-else-if="preview && readable">
        <a-alert v-if="preview.truncated" type="warning" show-icon message="仅显示前 8 张可见工作表、每表 200 行、前 50 列及 20 万字以内的内容。请下载原件核对完整内容。" />
        <a-typography-paragraph type="secondary">预览显示工作簿保存时的单元格内容，公式不重新计算。版式、合并和图表请以原件为准。</a-typography-paragraph>
        <a-tabs v-model:active-key="active" size="small" :animated="false">
          <a-tab-pane v-for="(item, index) in preview.sheets" :key="String(index)" :tab="item.title" />
        </a-tabs>
        <div v-if="sheet?.columns.length" class="sheet" tabindex="0" :aria-label="sheet.title">
          <RecordTable
            :key="active"
            row-key="number"
            size="small"
            bordered
            :columns="columns"
            :data-source="rows"
            :pagination="false"
            :scroll="{ y: 'min(60vh, 640px)' }"
          />
        </div>
        <a-empty v-else description="此工作表没有可见内容" />
      </template>
    </a-spin>
    <template #footer>
      <a-space>
        <a-button :disabled="downloading" @click="close">关闭</a-button>
        <a-button v-if="readable && preview && !failed" type="primary" :loading="downloading" :disabled="loading || downloading" @click="download">
          {{ category ? '下载分类模板' : '下载原件' }}
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Gallery, GalleryPreview } from '/@/api/business/material/gallery/gallery-model';
  import { galleryApi, galleryCategoryApi } from '/@/api/business/material/gallery/gallery-api';
  import { access, isWorkbook } from './rules';

  const props = defineProps<{ category: boolean; row: Gallery }>();
  const emit = defineEmits<{ close: [] }>();
  const user = useUserStore();
  const api = props.category ? galleryCategoryApi : galleryApi;
  const { view } = access(props.category, user);
  const session = captureSession(), permissionVersion = user.permissionVersion;
  const key = { id: props.row.id, version: props.row.version };
  const readable = computed(() => user.permissionVersion === permissionVersion && view('picture') && isWorkbook(props.row) &&
    props.row.id === key.id && props.row.version === key.version);
  const active = ref('0'), preview = shallowRef<GalleryPreview>();
  const sheet = computed(() => preview.value?.sheets[Number(active.value)]);
  const columns = computed(() => [
    { dataIndex: 'number', title: '行', width: 64, fixed: 'left', headerQuery: false },
    ...(sheet.value?.columns ?? []).map((title, i) => ({ dataIndex: 'c' + i, title, width: 166, headerQuery: false })),
  ]);
  const rows = computed(() => {
    const page = sheet.value;
    if (!page) return [];
    // 行号来自原件，隐藏行可能不连续。列标题仅用于显示，不能当作对象键。
    return page.rows.map((line, index) => ({
      number: page.numbers[index],
      ...Object.fromEntries(page.columns.map((_, i) => ['c' + i, line[i] ?? ''])),
    }));
  });
  const loading = ref(true), downloading = ref(false), failed = ref(false);
  let open = true;
  const current = () => open && readable.value && isCurrentSession(session);
  function clear() {
    open = false;
    preview.value = undefined;
  }
  function close() {
    if (downloading.value) return;
    clear();
    emit('close');
  }
  watch([readable, () => user.sessionGeneration], () => {
    if (current()) return;
    clear();
    emit('close');
  }, { flush: 'sync' });
  onBeforeUnmount(clear);
  onMounted(async () => {
    if (!current()) return close();
    try {
      const { data } = await api.workbook(key);
      if (!current()) return;
      if (!data?.sheets?.length) throw new Error('未获得有效工作表');
      preview.value = data;
    } catch (error) {
      if (current()) {
        failed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      loading.value = false;
    }
  });
  async function download() {
    if (!current() || !preview.value || downloading.value) return;
    downloading.value = true;
    try {
      await api.downloadWorkbook(key);
    } catch (error) {
      if (current()) {
        preview.value = undefined;
        failed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      downloading.value = false;
    }
  }
</script>
<style scoped>
  .sheet :deep(.ant-table-cell) {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    vertical-align: top;
  }
</style>
