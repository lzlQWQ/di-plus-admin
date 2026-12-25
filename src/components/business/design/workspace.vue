<template>
  <a-drawer :open="true" :width="'min(1150px, 100vw)'" :title="meta.title + (readonly ? ' · 来源动态字段' : ' · 动态字段')" @close="emit('close')">
    <div class="bar">
      <a-input v-model:value.trim="keyword" allow-clear placeholder="编码、名称或记录主键" style="width: min(260px, 100%)" @press-enter="load(1)" />
      <a-button type="primary" @click="load(1)">查询</a-button>
      <a-button @click="reset">重置</a-button>
      <span class="spacer" />
      <a-button v-if="canExport" :disabled="!total" @click="download(false)">导出筛选结果</a-button>
      <a-button v-if="canUpdate && canExport" :disabled="!total" @click="download(true)">下载维护模板</a-button>
      <a-button v-if="canUpdate" :loading="uploading" @click="file?.click()">导入更新</a-button>
      <input ref="file" type="file" accept=".xlsx" hidden @change="upload" />
    </div>
    <a-form layout="vertical"><FieldFilters @change="filter = $event" /></a-form>
    <p v-if="readonly">仅展示有权限的{{ modules[meta.source].title }}来源记录，不会修改台账。</p>
    <p v-else-if="canUpdate">仅更新已有记录。空白保留，输入 #清空 删除原值，多选项用换行分隔。一次最多 1000 行，任意一行失败会撤销整批。</p>
    <RecordTable
      style="height: clamp(240px, 55vh, 680px)"
      size="small"
      bordered
      :loading="loading"
      :data-source="rows"
      :columns="columns"
      row-key="id"
      :scroll="{ x: 'max-content' }"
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
    <a-pagination
      class="pager"
      :current="page"
      :total="total"
      :page-size="PAGE_SIZE"
      :show-size-changer="false"
      :show-total="(n: number) => '共 ' + n + ' 条'"
      @change="load"
    />
    <a-drawer :open="!!current" :width="'min(480px,100vw)'" :title="current && title(current)" @close="close">
      <a-form v-if="current" layout="vertical">
        <a-form-item v-for="f in design.fields.value.filter((item) => design.shown(item.field.code))" :key="f.field.code" :label="f.field.name"
          :required="current.editable && f.edit && f.field.required">
          <FieldInput
            v-model:value="design.values.value[f.field.code]"
            :item="f"
            :disabled="!current.editable || !f.edit || saving"
            style="width: 100%"
          />
        </a-form-item>
      </a-form>
      <template #footer>
        <div class="bar">
          <a-button @click="close">关闭</a-button>
          <a-button v-if="current && editable(current)" type="primary" :loading="saving" :disabled="!dirty" @click="save">保存修改</a-button>
        </div>
      </template>
    </a-drawer>
  </a-drawer>
</template>
<script setup lang="ts">
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { computed, ref, onMounted, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { getDownload, getRequest, putRequest, postRequest } from '/@/lib/axios';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { missingRequired, useDesign, type Values } from './page-design';
  import { modules } from './modules';
  import FieldInput from './field-input.vue';
  import FieldFilters from './field-filters.vue';
  const emit = defineEmits(['close', 'saved']);
  const design = useDesign();
  const user = useUserStore();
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
    file = ref<HTMLInputElement>();
  const canExport = computed(
    () => user.hasPermission(meta.permission + ':export') && user.hasPermission(modules[meta.source].permission + ':export')
  );
  const canUpdate = computed(
    () =>
      !readonly &&
      user.hasPermission(meta.permission + ':import') &&
      user.hasPermission(meta.permission + (design.resource === 'productItemRoute' ? ':save' : ':update')) &&
      design.writable.value
  );
  const dirty = computed(() => Object.keys(design.patch.value).length > 0);
  const title = (r: Entry) => [r.code, r.label].filter(Boolean).join(' · ') || '记录 ' + r.id;
  const editable = (r: Entry) => r.editable && design.writable.value;
  const columns = computed(() => [
    { key: 'record', title: '业务记录', fixed: 'left', width: 210 },
    ...design.columns.value.filter((c) => !design.schema.value?.appearance.hidden.includes(c.dataIndex)).map((c) => ({ ...c, key: c.dataIndex })),
    { key: 'action', title: '操作', width: 84, fixed: 'right' },
  ]);
  let seq = 0;
  const params = () => ({ keyword: keyword.value || undefined, extensionFilter: filter.value });
  async function load(n = 1) {
    const session = captureSession(),
      token = ++seq;
    loading.value = true;
    try {
      const { data } = (await getRequest(base + '/page', { ...params(), page: n, size: PAGE_SIZE })) as unknown as {
        data: { rows: Entry[]; total: number };
      };
      if (token !== seq || !isCurrentSession(session)) return;
      rows.value = data.rows;
      total.value = Number(data.total);
      page.value = n;
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  watch(design.schema, () => {
    seq++;
    rows.value = [];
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
    design.reset(row, false);
    current.value = row;
  }
  function close() {
    if (saving.value) return;
    if (dirty.value)
      Modal.confirm({
        title: '放弃未保存的动态字段修改？',
        onOk: () => {
          current.value = undefined;
        },
      });
    else current.value = undefined;
  }
  async function save() {
    if (!current.value || saving.value) return;
    const missing = missingRequired(design.fields.value, design.values.value, design.initial.value, false);
    if (missing) return message.warning('请填写' + missing.field.name);
    const session = captureSession();
    saving.value = true;
    try {
      const { id, version } = current.value;
      await putRequest(base + '/values', { id, version, revision: design.schema.value?.revision, values: design.patch.value });
      if (!isCurrentSession(session)) return;
      current.value = undefined;
      message.success('动态字段已更新');
      emit('saved');
      await load(page.value);
    } finally {
      saving.value = false;
    }
  }
  function download(template: boolean) {
    return getDownload(base + '/export', { ...params(), template });
  }
  function upload() {
    const input = file.value,
      selected = input?.files?.[0];
    if (!input || !selected) return;
    input.value = '';
    const session = captureSession();
    Modal.confirm({
      title: '确认更新动态字段？',
      content: selected.name + '，仅更新文件中填写的字段。',
      okText: '确认导入',
      onOk: async () => {
        if (!isCurrentSession(session)) return;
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
  .bar,
  .pager {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
  }
  .pager {
    justify-content: flex-end;
    margin-top: 16px;
  }
  .spacer {
    flex: 1;
  }
  p {
    color: var(--di-text-secondary);
    margin: 12px 0;
  }
</style>
