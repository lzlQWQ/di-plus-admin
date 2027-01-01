<template>
  <section v-if="can('query')">
    <a-form :model="query" class="query-form" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="keywords.length" class="query-form-item" label="关键词">
          <a-input v-model:value.trim="query.keyword" allow-clear :maxlength="100" :placeholder="keywordHint" />
        </a-form-item>
        <a-form-item v-if="!category && relation()" class="query-form-item" label="所属分类">
          <CommonSelect type="materialGalleryCategory" width="220px" :value="parent?.id" :historical-label="parent?.label"
            :disabled="blocked" placeholder="全部分类" @change="choose" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="defaults({})"><ReloadOutlined />重置</a-button>
            <QuickFilter :key="epoch" :module="resource" :base="base" :value="query.extensionFilter" @apply="filter" @apply-defaults="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div v-if="category && relation()" class="parent-title">
        <a-button size="small" :type="!browseAll && !parent ? 'primary' : 'default'" :disabled="blocked" @click="level(0)">根分类</a-button>
        <a-button v-for="(item, index) in path" :key="item.id" type="link" :disabled="blocked" @click="level(index + 1)">
          {{ item.label }}
        </a-button>
        <a-button size="small" :type="browseAll ? 'primary' : 'default'" :disabled="blocked" @click="level(-1)">全部分类</a-button>
      </div>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked || !canCreate" data-design-button="新建" @click="form?.open()">
            <PlusOutlined />{{ category ? (parent ? '新建子分类' : '新建分类') : '新建材质' }}
          </a-button>
          <a-button v-if="!category && add() && write('picture') && relation()" :disabled="blocked || !parent"
            data-design-button="批量上传" title="先选择所属分类，再上传图片或工作簿" @click="batch = true">批量上传</a-button>
          <a-button :disabled="blocked || !list.single" data-design-button="详情" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-if="can('update')" :disabled="blocked || !permitted('update', list.single)" data-design-button="编辑"
            @click="list.single && list.open(list.single)">编辑</a-button>
          <a-button v-if="category && relation()" :disabled="blocked || !list.single" data-design-button="下级分类" @click="children">下级分类</a-button>
          <a-button v-if="!category && can('approve')" data-design-button="审核" :disabled="!eligible('approve')" @click="confirmAction('approve')">审核</a-button>
          <a-button v-if="!category && can('unapprove')" data-design-button="撤销审核" :disabled="!eligible('unapprove')" @click="confirmAction('unapprove')">撤销审核</a-button>
          <a-button v-if="can('move') && can('update') && relation()" data-design-button="移类" :disabled="!movable" @click="openMove">移类</a-button>
          <a-button v-if="can('delete')" danger :disabled="!eligible('delete')" data-design-button="删除" @click="confirmAction('delete')">删除</a-button>
          <a-button v-if="templateRight" :disabled="blocked || (category ? !isWorkbook(list.single) : !parent)"
            data-design-button="下载分类模板" @click="downloadTemplate">下载分类模板</a-button>
          <a-button v-if="can('export')" v-privilege="permission + 'export'" data-design-button="导出" :loading="exporting"
            :disabled="blocked || !applied" @click="download">导出</a-button>
          <CompanyTools
            ref="company"
            :key="epoch"
            :module="resource"
            :columns="columns"
            :rows="rows"
            inline-values
            :targets="list.targets"
            :unsaved="!!form?.dirty"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch + '-' + tableId"
            :model-value="columns"
            :table-id="tableId"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon :message="title + '加载失败，请重新查询'" />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :columns="personalListColumns"
        :data-source="rows"
        :query="query"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        size="small"
        bordered
        @query-change="search"
      >
        <template #bodyCell="{ column, record }">
          <a v-if="column.dataIndex === primary && record[primary]" @click.stop="list.open(record)" @dblclick.stop>{{ record[primary] }}</a>
          <a-button v-else-if="column.dataIndex === 'picture' && isWorkbook(record) && view('picture')" size="small"
            type="link" :disabled="blocked" @click.stop="workbook = record" @dblclick.stop>预览 Excel</a-button>
          <a-button v-else-if="column.dataIndex === 'picture' && record.picture && view('picture')" size="small"
            type="link" :disabled="blocked" @click.stop="preview?.showPreview({ id: record.id, fileName: title, type: 'image/png' })" @dblclick.stop>查看图片</a-button>
          <template v-else-if="keys.includes(column.dataIndex)">{{ display(record, column.dataIndex) }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :disabled="busy"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="page"
        />
      </div>
    </a-card>
    <FilePreviewModal v-if="view('picture')" :key="'preview' + epoch" ref="preview" :content-reader="readPicture" />
    <WorkbookPreview v-if="workbook && view('picture')" :key="'excel' + epoch" :category="category" :row="workbook"
      @close="workbook = undefined" />
    <RecordPanel v-if="moving" :open="true" title="移类" :busy="switching" :dirty="false" @close="closeMove">
      <a-alert type="info" show-icon :message="'将逐条移动已选的 ' + moving.length + ' 条记录，遇到失败会停止并保留已成功的结果。'" />
      <a-form layout="vertical" class="move-form">
        <a-form-item label="目标分类" required>
          <CommonSelect type="materialGalleryCategory" :disabled="switching" :value="target?.id" :historical-label="target?.label"
            :exclude-values="category ? moving.map(row => row.id) : []" @change="pickMove" />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-space>
          <a-button :disabled="switching" @click="closeMove">取消</a-button>
          <a-button type="primary" :loading="switching" :disabled="!target || switching" @click="move">确认移类</a-button>
        </a-space>
      </template>
    </RecordPanel>
    <GalleryBatch v-if="batch && parent && relation() && add(parent) && write('picture')" :key="'batch' + epoch"
      :category="parent" @close="batch = false" @saved="saved" />
    <GalleryForm
      :category="category"
      :key="'form' + epoch"
      ref="form"
      :parent="parent"
      :navigation="form?.recordId === list.current?.id ? list.navigation : undefined"
      @saved="saved"
    />
  </section>
  <a-alert v-else-if="user.permissionsReady" type="warning" show-icon :message="'无权查询' + title" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import FilePreviewModal from '/@/components/support/file-preview-modal/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import type { CategoryOption, Gallery, GalleryQuery } from '/@/api/business/material/gallery/gallery-model';
  import type { Id } from '/@/types/id';
  import { galleryApi, galleryCategoryApi } from '/@/api/business/material/gallery/gallery-api';
  import { access, actions, display, isWorkbook, option, valid } from './rules';
  import WorkbookPreview from './workbook.vue';
  import GalleryForm from './form.vue';
  import GalleryBatch from './batch.vue';

  const props = defineProps<{ category: boolean }>();
  const category = props.category;
  const api = category ? galleryCategoryApi : galleryApi;
  const user = useUserStore();
  const { view, can, add, write, relation, permitted, resource, permission, title, fields, labels, link, searchable } = access(category, user);
  const path = ref<CategoryOption[]>([]);
  const parent = computed(() => path.value.at(-1));
  const browseAll = ref(false);
  const batch = ref(false);
  const workbook = ref<Gallery>();
  const templateRight = computed(() => can('query') && user.hasPermission('material:galleryCategory:query') &&
    user.canViewField('materialGalleryCategory', 'picture') && (category || relation()));
  const moving = ref<Gallery[]>();
  const target = ref<CategoryOption>();
  const preview = ref<InstanceType<typeof FilePreviewModal>>();
  const primary = category ? 'code' : 'name';
  const tableId = category ? TABLE_ID_CONST.BUSINESS.MATERIAL_GALLERY_CATEGORY : TABLE_ID_CONST.BUSINESS.MATERIAL_GALLERY;
  const query = reactive<GalleryQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = shallowRef<GalleryQuery>();
  const rows = ref<Gallery[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0),
    epoch = ref(0);
  const company = shallowRef<InstanceType<typeof CompanyTools>>(),
    form = shallowRef<InstanceType<typeof GalleryForm>>();
  const loading = ref(false),
    exporting = ref(false),
    switching = ref(false),
    failed = ref(false);
  const busy = computed(() => batch.value || loading.value || exporting.value || switching.value || !!form.value?.busy);
  const blocked = computed(() => busy.value || !!moving.value || !!form.value?.isOpen || !!workbook.value);
  const canCreate = computed(() => add(parent.value));
  const keys = computed(() => fields.filter((key) => view(key) && (key !== link || relation())));
  const keywords = computed(() => searchable.filter(view));
  const keywordHint = computed(() => keywords.value.map((key) => labels[key]).join(' / '));
  const list = useRecordList<Gallery>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.open(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => keys.value.some((key) => key === col.dataIndex));
  }
  const base = computed(() => {
    const values: Record<string, string> = {};
    if (keywords.value.length && query.keyword) values.keyword = query.keyword.trim();
    return values;
  });
  let sequence = 0;
  async function reload(retain = false): Promise<boolean> {
    if (!can('query')) return false;
    preview.value?.close();
    workbook.value = undefined;
    const token = ++sequence,
      session = captureSession();
    const current = () => token === sequence && isCurrentSession(session) && can('query');
    const params: GalleryQuery = retain && applied.value ? { ...applied.value, pageNum: query.pageNum } : {
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      keyword: base.value.keyword,
      ...(category ? { parentId: parent.value?.id, rootsOnly: relation() && !browseAll.value && !parent.value } : { categoryId: parent.value?.id }),
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.map((filter) => ({ ...filter })),
      headerSort: query.headerSort ? { ...query.headerSort } : undefined,
    };
    if (!retain) {
      list.clear();
      list.locate(undefined);
    }
    if (!retain) applied.value = undefined;
    failed.value = false;
    loading.value = true;
    try {
      const { data } = await api.queryPage(params);
      if (!current()) return false;
      // 旧层级或错层记录不能显示在新列表，也不能进入本次选择和导出。
      if (data.list.some((row) => !valid(row) || (parent.value && row[link] !== parent.value.id))) {
        throw new Error('档案归属已变化，请刷新重试');
      }
      total.value = Number(data.total);
      if (!data.list.length && query.pageNum > 1 && total.value <= (query.pageNum - 1) * query.pageSize) {
        query.pageNum = Math.max(1, Math.ceil(total.value / query.pageSize));
        return await reload(retain);
      }
      rows.value = data.list;
      applied.value = params;
      return true;
    } catch (error) {
      if (!current()) return false;
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function page(pageNum: number, pageSize: number) {
    if (batch.value || moving.value || switching.value || exporting.value || !((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const search = () => page(1, query.pageSize);
  const refresh = () => page(query.pageNum, query.pageSize);
  const saved = (id?: Id) => {
    void list.refreshAfterSave(() => reload(true), id);
  };
  function filter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function defaults(values: Record<string, string>, extensionFilter?: string) {
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.keyword = keywords.value.length ? values.keyword?.slice(0, 100) : undefined;
    if (!category && parent.value && !Object.keys(values).length && !extensionFilter) path.value = [];
    filter(extensionFilter);
  }
  async function download() {
    if (blocked.value || !can('export') || !applied.value) return;
    exporting.value = true;
    const session = captureSession();
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1 });
    } catch (error) {
      if (isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  async function downloadTemplate() {
    if (blocked.value || !templateRight.value) return;
    const original = category ? list.single : parent.value;
    if (!original || !valid(original)) return;
    const revision = epoch.value, session = captureSession();
    const current = () => isCurrentSession(session) && revision === epoch.value && templateRight.value;
    switching.value = true;
    try {
      // 跟随已选择分类的真实版本，不按分类名称推断模板，也不能从材质详情借用文件。
      const row = (await galleryCategoryApi.queryDetail(original.id)).data;
      if (!current()) return;
      if (!valid(row) || row.id !== original.id || row.version !== original.version) {
        message.warning('分类已变化，请刷新后重新选择');
        return;
      }
      if (!isWorkbook(row)) {
        message.info('该分类没有可下载的工作簿模板');
        return;
      }
      await galleryCategoryApi.downloadWorkbook(row);
    } catch (error) {
      if (current()) errorReporter.captureError(error);
    } finally {
      switching.value = false;
    }
  }

  async function readPicture(file: UploadPreviewFile) {
    const row = rows.value.find((item) => item.id === file.id);
    if (!row?.picture || isWorkbook(row) || !view('picture') || !valid(row)) throw new Error('当前图片不可见');
    const token = epoch.value, session = captureSession();
    const blob = await api.picture(row);
    if (!isCurrentSession(session) || token !== epoch.value || !view('picture') || !rows.value.includes(row)) {
      throw new Error('当前图片已变更');
    }
    return blob;
  }
  function level(index: number) {
    if (blocked.value || !relation()) return;
    path.value = index < 1 ? [] : path.value.slice(0, index);
    browseAll.value = index < 0;
  }
  async function resolve(id?: Id | Id[], version?: number) {
    if (typeof id !== 'string' || !relation()) return;
    const session = captureSession(), revision = epoch.value;
    switching.value = true;
    try {
      const loaded = (await galleryCategoryApi.queryDetail(id)).data;
      if (!isCurrentSession(session) || epoch.value !== revision || !relation()) return;
      const source = option(id, loaded, version);
      if (!source) message.warning('分类已变化，请刷新后重新选择');
      return source;
    } catch (error) {
      if (isCurrentSession(session) && epoch.value === revision) errorReporter.captureError(error);
    } finally {
      switching.value = false;
    }
  }
  async function choose(id?: Id | Id[]) {
    if (blocked.value || category || !relation()) return;
    const source = await resolve(id);
    if (!id || source) path.value = source ? [source] : [];
  }
  async function children() {
    const row = list.single;
    if (blocked.value || !category || !row || !relation()) return;
    const source = await resolve(row.id, row.version);
    if (source && row.id === list.single?.id) {
      path.value = [...path.value, source];
      browseAll.value = false;
    }
  }
  function eligible(action: keyof typeof actions) {
    return !blocked.value && !!list.targets.length && list.targets.every(row => permitted(action, row));
  }
  const movable = computed(() => !blocked.value && !!list.targets.length &&
    list.targets.every(row => permitted('update', row) && write(link, row)));
  function openMove() {
    if (!movable.value) return;
    moving.value = [...list.targets];
    target.value = undefined;
  }
  function closeMove() {
    if (switching.value) return;
    moving.value = undefined;
    target.value = undefined;
  }
  async function pickMove(id?: Id | Id[]) {
    if (switching.value || !moving.value) return;
    target.value = await resolve(id);
  }
  async function move() {
    const source = target.value, selected = moving.value;
    if (switching.value || !source || !selected?.length) return;
    if (selected.some(row => row[link] === source.id || (category && row.id === source.id))) {
      message.warning('请选择与当前位置不同的目标分类');
      return;
    }
    switching.value = true;
    try {
      await run(selected, 'move', source);
    } finally {
      switching.value = false;
      closeMove();
    }
  }
  async function run(selected: Gallery[], action: keyof typeof actions | 'move', source?: CategoryOption) {
    const session = captureSession(), revision = epoch.value;
    const current = () => isCurrentSession(session) && revision === epoch.value;
    let count = 0;
    const name = action === 'move' ? '移类' : actions[action];
    try {
      for (const row of selected) {
        if (!current()) return;
        if (!rows.value.includes(row) || !permitted(action === 'move' ? 'update' : action, row)) throw new Error('档案或权限已变化');
        const key = { id: row.id, version: row.version };
        if (action === 'delete') await api.remove(key);
        else if (action === 'move') {
          if (!source || !write(link, row)) throw new Error('移类权限已变化');
          await api.update(category ? { ...key, parentId: source.id, parentVersion: source.version }
            : { ...key, categoryId: source.id, categoryVersion: source.version });
        } else await galleryApi[action](key);
        count++;
      }
      if (current()) message.success(name + '成功，共 ' + count + ' 条');
    } catch (error) {
      if (current()) {
        const code = readSaveFailure(error).code;
        message.warning('已完成 ' + count + ' 条。' + (!code || code === 30004 ? '当前项结果未知，请刷新核对，避免重复提交。' : '后续处理已停止。'));
        errorReporter.captureError(error);
      }
    } finally {
      if (current()) await reload();
    }
  }
  function confirmAction(action: keyof typeof actions) {
    if (!eligible(action)) return;
    const revision = epoch.value, session = captureSession(), selected = [...list.targets];
    const label = actions[action];
    switching.value = true;
    Modal.confirm({
      title: '确认' + label + '已选的 ' + selected.length + ' 条记录？',
      content: selected.length > 1 ? '逐条处理，遇到失败停止，已成功的操作不会撤销。' : undefined,
      okText: label,
      cancelText: '取消',
      okType: action === 'delete' ? 'danger' : 'primary',
      async onOk() {
        if (revision === epoch.value && isCurrentSession(session)) await run(selected, action);
      },
      afterClose() {
        switching.value = false;
      },
    });
  }
  watch([() => user.sessionGeneration, () => user.permissionVersion, relation], () => {
    // 权限代次变化后不可保留上级名称、主键与旧选择。
    workbook.value = undefined;
    path.value = [];
    browseAll.value = false;
    moving.value = undefined;
    target.value = undefined;
    batch.value = false;
  });
  watch(
    [
      () => parent.value?.id,
      () => browseAll.value,
      () => user.sessionGeneration,
      () => user.permissionVersion,
      () => can('query'),
      () => keys.value.join(','),
      () => fields.filter((key) => user.canEditField(resource, key)).join(','),
      () => fields.filter((key) => user.canEditField(resource + 'Create', key)).join(','),
    ],
    () => {
      sequence++;
      epoch.value++;
      loading.value = false;
      rows.value = [];
      total.value = 0;
      list.clear();
      applied.value = undefined;
      columns.value = keys.value.map((dataIndex) => ({
        dataIndex,
        key: dataIndex,
        title: labels[dataIndex],
        ellipsis: true,
        width: dataIndex.endsWith('Time') ? 185 : ['remark', 'parentId', 'categoryId', 'uploadedAt'].includes(dataIndex) ? 205 : 155,
        headerQuery: ['createBy', 'updateBy', 'parentId', 'categoryId', 'picture', 'uploader', 'uploadedAt', 'approvedBy', 'status'].includes(dataIndex) ? 'resize' : true,
      }));
      Object.assign(query, {
        pageNum: 1,
        keyword: undefined,
        headerFilters: undefined,
        headerSort: undefined,
        extensionFilter: undefined,
      });
      void reload();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    sequence++;
    epoch.value++;
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...parentFields.value],
  );
  const { columns: parentFields } = useReferenceFields<Gallery>({
    source: 'materialGalleryCategory', label: labels[link], slot: 'galleryCategory', rows: () => rows.value, id: (row) => row[link],
    enabled: () => relation() && referenceVisible(link) && !loading.value && !failed.value,
  });
</script>

<style scoped>
  .move-form { margin-top: 12px; }
  .parent-title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 12px;
    overflow-wrap: anywhere;
  }
</style>
