<template>
  <a-modal :open="!!project || !!blocked" title="企划分配" width="min(1160px, 96vw)" :closable="!busy" :mask-closable="false" @cancel="close">
    <a-alert v-if="blocked" type="warning" :message="blocked" />
    <template v-if="project">
      <p>{{ project.number }} {{ project.name }} · 共 {{ lines.length }} 行，已分配 {{ allocated }} 行</p>
      <a-alert v-if="!writable && !blocked" type="info" :message="lockedReason" />
      <a-alert
        v-else-if="allocated && allocated !== lines.length"
        type="warning"
        message="可以保存当前进度。提交任务前，请完成所有款式行分配，或全部解除分配沿用原负责人。"
      />
      <div class="allocation">
        <aside>
          <a-radio-group :value="byDesigner" @change="toggleGroup">
            <a-radio-button :value="false">按系列</a-radio-button>
            <a-radio-button :value="true">按设计师</a-radio-button>
          </a-radio-group>
          <a-button type="link" @click="selectNode([])">全部款式（{{ lines.length }}）</a-button>
          <a-tree
            :key="byDesigner ? 'designer' : 'series'"
            block-node
            default-expand-all
            :tree-data="tree"
            :selected-keys="selectedKeys"
            :height="360"
            @select="selectNode"
          />
        </aside>
        <section>
          <a-space v-if="writable" class="actions">
            <a-input v-model:value="series" :maxlength="100" allow-clear placeholder="填写企划系列" :disabled="busy" />
            <CommonSelect
              v-model:value="designerId"
              type="user"
              placeholder="选择设计师"
              width="170px"
              :disabled="busy"
              @option-change="designerChanged"
            />
            <a-button :disabled="busy || !checked.length || !series.trim() || !designerId" type="primary" @click="assign(false)"
              >分配所选（{{ checked.length }}）</a-button
            >
            <a-button :disabled="busy || !checked.length" @click="assign(true)">解除分配</a-button>
            <a-button v-if="table?.hasQuery" :disabled="busy" @click="table?.reset()">清除筛选与排序</a-button>
          </a-space>
          <RecordTable
            ref="table"
            row-key="id"
            :data-source="visibleRows"
            :table-id="TABLE_ID_CONST.EMBEDDED.PROJECT_DESIGN_ALLOCATION"
            @column-visibility="rowAnchors.changed"
            :columns="columns"
            :row-selection="selection"
            size="small"
            :pagination="false"
            :scroll="{ x: 'max-content', y: 'min(46vh,420px)' }"
            @local-rows="syncRows"
            bordered
          />
        </section>
      </div>
    </template>
    <template #footer>
      <div class="actions">
        <a-space>
          <a-button :disabled="busy" @click="close">{{ dirty ? '取消' : '关闭' }}</a-button>
          <a-button v-if="writable" type="primary" :loading="busy" :disabled="!dirty" @click="save">保存分配</a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { computed, ref, watch } from 'vue';
  import { Modal } from 'ant-design-vue';
  import { useProjectSave } from '/@/views/business/project/use-project-save';
  import { useProjectReference } from '/@/views/business/project/use-project-reference';
  import { allocationTree, type Project, type Row } from '/@/api/business/project/project-model';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { RecordTableHandle } from '/@/components/framework/record-list';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  const emit = defineEmits(['reloadList']);
  const user = useUserStore();
  const view = (key: string) => user.canViewField('designTask', key);
  const readable = () => user.hasPermission('project:design:query') && ['lines', 'itemName', 'series', 'designerId', 'status'].every(view);
  const { api, busy, blocked, begin, end, persist } = useProjectSave('design', readable, clear, (id) => emit('reloadList', id));
  const project = ref<Project>();
  const lines = ref<Row[]>([]);
  const dirty = computed(() => {
    const before = new Map(project.value?.lines?.map((row) => [row.id, row]));
    return lines.value.some((row) => {
      const old = before.get(row.id);
      return (old?.series ?? '') !== (row.series ?? '') || (old?.designerId ?? '') !== (row.designerId ?? '');
    });
  });
  const byDesigner = ref(false);
  const selectedKeys = ref<string[]>([]);
  const checked = ref<string[]>([]);
  const table = ref<RecordTableHandle>();
  let matched = new Set<string>();
  const designerId = ref<string>();
  const designerLabel = ref<string>();
  const series = ref('');
  const allocated = computed(() => lines.value.filter((row) => row.series).length);
  const lockedReason = computed(() => {
    if (project.value?.status !== 'DRAFT') return '已提交的任务仅供查看。如需调整分配，请先将任务退回草稿。';
    if (!user.hasPermission('project:design:allocate') || !['lines', 'series', 'designerId'].every((key) => user.canEditField('designTask', key)))
      return '当前仅有查看权限。保存分配需要企划分配操作以及明细、系列和设计师修改权限。';
    if (
      !user.hasPermission('system:user:query') ||
      !user.canViewField('systemUser', 'realName') ||
      lines.value.some((row) => row.series && !row.designerId)
    )
      return '请先核对原设计师的人员范围和姓名查看权限。';
    return '';
  });
  const writable = computed(() => !!project.value && readable() && !blocked.value && !lockedReason.value);
  const tree = computed(() => allocationTree(lines.value, byDesigner.value));
  const visibleRows = computed(() => {
    const nodes = tree.value.flatMap((parent) => [parent, ...parent.children]);
    return nodes.find((node) => node.key === selectedKeys.value[0])?.rows ?? lines.value;
  });
  // 分组和表头是两层独立筛选。只用分页前的交集缩减勾选，保存仍保留其他组的草稿。
  function syncRows(rows: Row[]) {
    matched = new Set(rows.flatMap((row) => row.id ? [row.id] : []));
    checked.value = checked.value.filter((id) => matched.has(id));
  }
  watch(writable, (allowed) => {
    if (!allowed) checked.value = [];
  });
  const rowAnchors = useReferenceAnchors();
  const styleFields = useProjectReference('design', 'style', () => visibleRows.value, () => !!project.value && !blocked.value &&
    readable() && rowAnchors.visible('styleIdLabel'));
  const columns = computed(() => [
    { title: '款名', dataIndex: 'itemName', width: 162 },
    { title: '企划系列', dataIndex: 'series', width: 140 },
    { title: '设计师', dataIndex: 'designerIdLabel', width: 138 },
    ...(view('styleId') ? [{ title: '款号', dataIndex: 'styleIdLabel', width: 182 }] : []),
    ...styleFields.value,
    ...(view('color') ? [{ title: '颜色', dataIndex: 'color', width: 100 }] : []),
    ...(view('size') ? [{ title: '尺码', dataIndex: 'size', width: 88 }] : []),
    ...(view('quantity') ? [{ title: '样衣件数', dataIndex: 'quantity', width: 116 }] : []),
  ]);
  const selection = computed(() =>
    writable.value
      ? {
          selectedRowKeys: checked.value,
          getCheckboxProps: (row: Row) => ({ disabled: busy.value || !row.id }),
          onChange: (ids: string[]) => {
            if (writable.value && !busy.value) checked.value = ids.filter((id) => matched.has(id));
          },
        }
      : undefined
  );
  function selectNode(keys: string[]) {
    selectedKeys.value = keys;
    checked.value = [];
  }
  function toggleGroup() {
    byDesigner.value = !byDesigner.value;
    selectNode([]);
  }
  function designerChanged(id: string | undefined, label?: string) {
    designerLabel.value = id ? label : undefined;
  }
  function assign(clear: boolean) {
    if (!writable.value || busy.value || !checked.value.length) return;
    if (!clear && (!series.value.trim() || !designerId.value || !designerLabel.value)) return;
    const ids = new Set(checked.value);
    const targets = visibleRows.value.filter((row) => row.id && matched.has(row.id) && ids.has(row.id));
    if (!targets.length || targets.length !== ids.size) return;
    for (const row of targets) {
      row.designerId = clear ? undefined : designerId.value;
      row.designerIdLabel = clear ? undefined : designerLabel.value;
      row.series = clear ? undefined : series.value.trim();
    }
    selectNode([]);
  }
  function fill(detail: Project) {
    project.value = detail;
    lines.value = (detail.lines ?? []).map((row) => ({ ...row }));
    const key = selectedKeys.value[0];
    if (key && !tree.value.some((node) => node.key === key || node.children.some((child) => child.key === key))) selectedKeys.value = [];
    return true;
  }
  function showModal(detail: Project) {
    if (busy.value || !readable()) return;
    begin();
    table.value?.reset();
    fill(detail);
    series.value = '';
    designerId.value = undefined;
    designerLabel.value = undefined;
    byDesigner.value = false;
    selectNode([]);
  }
  function clear() {
    project.value = undefined;
    lines.value = [];
    selectNode([]);
    series.value = '';
    designerId.value = undefined;
    designerLabel.value = undefined;
    matched.clear();
  }
  function reset() {
    end();
    clear();
  }
  function close() {
    if (busy.value) return;
    if (!dirty.value) return reset();
    const target = project.value;
    Modal.confirm({
      title: '放弃未保存的企划分配？',
      okText: '放弃',
      cancelText: '继续编辑',
      onOk: () => {
        if (!busy.value && project.value === target) reset();
      },
    });
  }
  async function save() {
    if (!project.value || !dirty.value || !writable.value || busy.value) return;
    const { id, version } = project.value;
    const items = lines.value.map((row) => ({ id: row.id, designerId: row.designerId, series: row.series }));
    const restore = table.value?.captureScroll?.();
    const saved = await persist(project.value, () => api.transition('allocate', { id, version, lines: items }), fill, '企划分配已保存');
    if (saved) await restore?.();
    return saved;
  }
  defineExpose({ showModal });
</script>
<style scoped>
  .allocation {
    display: grid;
    grid-template-columns: minmax(184px, 24%) minmax(0, 1fr);
    gap: 16px;
    margin-top: 16px;
  }
  aside,
  section {
    min-width: 0;
  }
  aside {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    overflow: auto;
  }
  .actions {
    display: flex;
    justify-content: flex-start;
  }
  section .actions {
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
  @media (max-width: 760px) {
    .allocation {
      grid-template-columns: minmax(0, 1fr);
    }
    aside {
      max-height: 180px;
    }
  }
</style>
