<template>
  <a-drawer :open="true" :width="'min(1150px, 100vw)'" :title="meta.title + (readonly ? ' · 来源动态字段' : ' · 动态字段')" :closable="!saving" :keyboard="!current" @close="closeWorkspace">
    <div v-if="layoutStale" role="status" class="bar">
      页面设置已变化，请重新读取后再操作。
      <a-button :loading="readingLayout" @click="design.retryLayout()">重新读取设置</a-button>
    </div>
    <template v-else>
    <div class="query-form">
      <a-form @submit="load(1)">
        <a-row class="query-form-row">
          <a-form-item class="query-form-item">
            <a-input v-model:value.trim="keyword" allow-clear placeholder="编码、名称或记录主键" style="width: min(260px, 100%)" />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-button type="primary" html-type="submit">查询</a-button>
            <a-button @click="reset">重置</a-button>
          </a-form-item>
        </a-row>
      </a-form>
      <a-form layout="vertical"><FieldFilters @change="filter = $event" /></a-form>
    </div>
    <p v-if="readonly">仅展示有权限的{{ modules[meta.source].title }}来源字段，不能在此修改。</p>
    <p v-else-if="!design.fields.value.length">请选择一条业务记录查看明细动态字段的变更历史。</p>
    <p v-else-if="canUpdate">仅更新已有记录。空白保留，输入 #清空 删除原值，多选项用换行分隔。一次最多 1000 行，任意一行失败会撤销整批。</p>
    <div v-if="canExport || canUpdate" class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-if="canExport" :disabled="!total" @click="download(false)">导出筛选结果</a-button>
        <a-button v-if="canUpdate && canExport" :disabled="!total" @click="download(true)">下载维护模板</a-button>
        <a-button v-if="canUpdate" :loading="uploading" @click="file?.click()">导入更新</a-button>
        <input ref="file" type="file" accept=".xlsx" hidden @change="upload" />
      </div>
    </div>
    <RecordTable
      size="small"
      bordered
      :loading="loading"
      :data-source="rows"
      :columns="columns"
      :query="headerQuery"
      @query-change="load(1)"
      row-key="id"
      :scroll="{ x: 'max-content', y: 'clamp(240px, 55dvh, 680px)' }"
      :pagination="false"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'record'">{{ title(record) }}</template>
        <a-button v-else-if="column.key === 'action'" type="link" size="small" @click="select(record)">{{
          editable(record) ? '编辑' : '查看'
        }}</a-button>
        <template v-else>{{ design.display(column.key, record) }}</template>
      </template>
    </RecordTable>
    <div class="query-table-page">
      <a-pagination
        :current="page"
        :total="total"
        :page-size="PAGE_SIZE"
        :show-size-changer="false"
        :show-total="(n: number) => '共 ' + n + ' 条'"
        @change="load"
      />
    </div>
    </template>
    <a-drawer :open="!!current" :width="'min(480px,100vw)'" :title="layoutStale ? '动态字段' : current && title(current)" :closable="!saving" :keyboard="!saving" :mask-closable="!saving" @close="close">
      <div v-if="layoutStale" role="status" class="bar">
        页面设置已变化，暂不能提交。
        <a-button :loading="readingLayout" @click="design.retryLayout()">重新读取设置</a-button>
      </div>
      <a-alert v-else-if="blocked" type="warning" show-icon message="动态字段已保存，未能读取最新记录。请关闭后刷新列表并核对查看权限。" />
      <FieldHistory v-if="current && !layoutStale && !blocked && !readonly && design.access.value.query" :resource="design.resource" :record-id="current.id" :version="current.version" />
      <a-form v-if="current && !layoutStale && !blocked" layout="vertical">
        <a-form-item v-for="f in shownFields" :key="f.field.code" :label="f.field.name"
          :required="editable(current) && f.edit && f.field.required">
          <FieldInput
            v-model:value="design.values.value[f.field.code]"
            :item="f"
            :disabled="!editable(current) || !f.edit || saving"
            style="width: 100%"
          />
        </a-form-item>
      </a-form>
      <template #footer>
        <div class="bar">
          <a-button :disabled="saving" @click="close">关闭</a-button>
          <a-button v-if="current && !blocked && editable(current)" type="primary" :loading="saving" :disabled="!dirty" @click="save">保存修改</a-button>
        </div>
      </template>
    </a-drawer>
  </a-drawer>
</template>
<script setup lang="ts">
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { provideHeaderFilters } from '/@/components/framework/record-list/header-filters';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { computed, ref, onBeforeUnmount, onMounted, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { getDownload, getRequest, putRequest, postRequest } from '/@/lib/axios';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { fieldIssue, reconcileDraft, useDesign, type Values } from './page-design';
  import { modules } from './modules';
  import FieldInput from './field-input.vue';
  import FieldHistory from './field-history.vue';
  import FieldFilters from './field-filters.vue';
  const emit = defineEmits(['close', 'saved']);
  // 工作簿与外层业务列表可同时打开，不能互相替换动态筛选入口。
  provideHeaderFilters();
  const design = useDesign();
  const { layoutStale, readingLayout } = design;
  const meta = modules[design.resource];
  const readonly = meta.source !== design.resource;
  const base = '/admin/pageFields/' + design.resource;
  type Entry = { id: string; code?: string; label?: string; version: number; editable: boolean; extensions: Values };
  const keyword = ref(''),
    filter = ref<string>(),
    rows = ref<Entry[]>([]),
    current = ref<Entry>(),
    page = ref(1),
    total = ref(0);
  const uploading = ref(false),
    loading = ref(false),
    saving = ref(false),
    blocked = ref(false),
    file = ref<HTMLInputElement>();
  const shownFields = computed(() => design.fields.value.filter((item) => design.shown(item.field.code)));
  const canExport = computed(() => !layoutStale.value && !!design.fields.value.length && design.access.value.export);
  const canUpdate = computed(() => !layoutStale.value && !!design.fields.value.length && design.access.value.import && design.writable.value);
  const dirty = computed(() => Object.keys(design.patch.value).length > 0);
  const title = (r: Entry) => [r.code, r.label].filter(Boolean).join(' · ') || '记录 ' + r.id;
  const editable = (r: Entry) => !layoutStale.value && design.access.value.update && r.editable && design.writable.value;
  const headerQuery: HeaderQuery = {
    get headerFilters() {
      return keyword.value ? [{ field: 'record', value: keyword.value }] : [];
    },
    set headerFilters(next) {
      keyword.value = next?.find(c => c.field === 'record')?.value ?? '';
    },
  };
  const columns = computed(() => [
    { key: 'record', title: '业务记录', fixed: 'left', width: 210, headerQuery: 'filter' },
    ...design.columns.value.filter((c) => !design.schema.value?.appearance.hidden.includes(c.dataIndex)).map((c) => ({ ...c, key: c.dataIndex })),
    { key: 'action', title: '操作', width: 84, fixed: 'right', headerQuery: 'resize' },
  ]);
  let seq = 0;
  const params = () => ({ keyword: keyword.value || undefined, extensionFilter: filter.value });
  async function load(n = 1) {
    if (layoutStale.value || !design.access.value.query) return;
    const session = captureSession(),
      token = ++seq;
    loading.value = true;
    try {
      const { data } = (await getRequest(base + '/page', { ...params(), page: n, size: PAGE_SIZE })) as unknown as {
        data: { rows: Entry[]; total: number };
      };
      if (token !== seq || !isCurrentSession(session) || layoutStale.value || !design.access.value.query) return;
      rows.value = data.rows;
      total.value = Number(data.total);
      page.value = n;
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  onBeforeUnmount(() => {
    seq++;
    current.value = undefined;
  });
  watch(layoutStale, stale => {
    if (!stale) return;
    seq++;
    loading.value = false;
    rows.value = [];
  });
  watch(design.schema, (now, previous) => {
    if (now && now.revision === previous?.revision && design.access.value.query) return;
    seq++;
    rows.value = [];
    if (now && previous && design.access.value.query && current.value && !blocked.value) {
      // 重新读到布局后，只保留仍可见、类型未变且仍有修改权的输入，原记录版本继续参与保存校验。
      const row = current.value;
      const draft = reconcileDraft(previous.fields, shownFields.value, design.values.value, design.initial.value, false, editable(row));
      current.value = { ...row, extensions: draft.initial };
      design.reset(current.value, false);
      design.values.value = draft.values;
      if (draft.discarded) message.warning('部分字段权限或定义已变化，已移除不可提交的值');
      else if (draft.count) message.warning('页面设置已变化，未保存的修改已保留，请核对后再保存');
      void load(page.value);
      return;
    }
    current.value = undefined;
    emit('close');
  });
  onMounted(() => {
    design.filters.value = {};
    void load();
  });
  function reset() {
    keyword.value = '';
    design.filters.value = {};
    void load();
  }
  function select(row: Entry) {
    if (layoutStale.value || saving.value || current.value || !design.access.value.query) return;
    blocked.value = false;
    design.reset(row, false);
    current.value = row;
  }
  function closeWorkspace() {
    if (current.value) close();
    else if (!saving.value) emit('close');
  }
  function close() {
    if (saving.value) return;
    const row = current.value;
    if (!blocked.value && dirty.value)
      Modal.confirm({
        title: '放弃未保存的动态字段修改？',
        onOk: () => {
          if (row === current.value && !saving.value) current.value = undefined;
        },
      });
    else current.value = undefined;
  }
  async function save() {
    if (!current.value || !editable(current.value) || !dirty.value || saving.value || blocked.value || !design.access.value.query) return;
    const missing = fieldIssue(design.fields.value, design.values.value, design.initial.value, false);
    if (missing) return message.warning(missing.message);
    const session = captureSession();
    const row = current.value;
    const revision = design.schema.value?.revision;
    const active = () => !layoutStale.value && isCurrentSession(session) && row === current.value && design.access.value.query && revision === design.schema.value?.revision;
    function blockCommitted() {
      if (!isCurrentSession(session) || current.value?.id !== row.id) return;
      blocked.value = true;
      design.reset({}, false);
      current.value = { id: row.id, version: row.version, editable: false, extensions: {} };
    }
    saving.value = true;
    try {
      const { id, version } = row;
      await putRequest(base + '/values', { id, version, revision, values: design.patch.value });
      if (!active()) return blockCommitted();
      // 保存后可能不再匹配当前列表条件，必须按主键单独回读，不依赖列表页或猜测新版本。
      const response = await getRequest(base + '/page', { ids: id, size: 1 }).catch(() => undefined) as unknown as
        { data: { rows: Entry[] } } | undefined;
      if (!active()) return blockCommitted();
      const latest = response?.data?.rows?.[0];
      if (latest && latest.id === id && Number.isSafeInteger(latest.version) && latest.version >= version) {
        design.reset(latest, false);
        current.value = latest;
        rows.value = rows.value.map(item => item.id === id ? latest : item);
        message.success('动态字段已更新');
      } else {
        blocked.value = true;
        design.reset({}, false);
        current.value = { id, version, editable: false, extensions: {} };
        rows.value = rows.value.filter(item => item.id !== id);
      }
      emit('saved');
      void load(page.value).catch(() => {
        if (isCurrentSession(session) && current.value) message.warning('动态字段已保存，列表刷新失败');
      });
    } finally {
      saving.value = false;
    }
  }
  function download(template: boolean) {
    if (!canExport.value || (template && !canUpdate.value)) return;
    return getDownload(base + '/export', { ...params(), template });
  }
  function upload() {
    const input = file.value,
      selected = input?.files?.[0];
    if (!input || !selected || !canUpdate.value || uploading.value) return;
    input.value = '';
    const session = captureSession();
    Modal.confirm({
      title: '确认更新动态字段？',
      content: selected.name + '，仅更新文件中填写的字段。',
      okText: '确认导入',
      onOk: async () => {
        if (!isCurrentSession(session) || !canUpdate.value || uploading.value) return;
        uploading.value = true;
        try {
          const form = new FormData();
          form.append('file', selected);
          const { data } = await postRequest(base + '/import', form);
          if (!isCurrentSession(session)) return;
          message.success('已更新 ' + data + ' 条记录');
          emit('saved');
          await load(page.value);
        } finally {
          uploading.value = false;
        }
      },
    });
  }
</script>
<style scoped>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
  }
  p {
    color: var(--di-text-secondary);
    margin: 12px 0;
  }
</style>
