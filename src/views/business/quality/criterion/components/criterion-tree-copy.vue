<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :dialog-width="900"
    :busy="saving"
    :title="copied ? '复制结果' : '复制整树'"
    :draft="draft"
    :dirty="ready && !!draft.name.trim()"
    :change-labels="{ name: '新根名称' }"
    :tracking-ready="ready || copied"
    :save-changes="ready ? save : undefined"
    save-label="复制整树"
    @close="close"
  >
    <a-alert v-if="failed" :message="failed" type="warning" show-icon />
    <a-spin v-else-if="loading" tip="正在核对全部下级"><div class="tree-loading" /></a-spin>
    <template v-else-if="ready || copied">
      <a-form v-if="ready" layout="vertical" :model="draft" :disabled="saving" @finish="save">
        <a-form-item name="name" data-change-field="name" required :label="craft ? '新工艺节点名称' : '新项目类别名称'">
          <a-input v-model:value="draft.name" :maxlength="64" placeholder="请输入同级未使用的名称" show-count />
        </a-form-item>
      </a-form>
      <a-alert v-if="copied" type="success" show-icon message="已保存，可打开新根节点核对详情。" />
      <a-alert
        v-else
        type="info"
        show-icon
        :message="craft ? '共享的不良定义只复制一次，保留树内的全部上级。' : '保留项目及级别值域。为避免物测模板重名，不复制默认物测类别及上下限。'"
      />
      <RecordSection child :title="(copied ? '已复制' : '来源预览') + ' · 共 ' + rows.length + ' 项'" :hint="copied ? '' : '含根节点与全部下级，一次保存'">
        <RecordTable
          :table-id="TABLE_ID_CONST.EMBEDDED.CRITERION_TREE_COPY"
          @column-visibility="rowAnchors.changed"
          :columns="sourceDisplayColumns"
          :data-source="rows"
          row-key="id"
          :pagination="false"
          :scroll="{ x: 'max-content', y: '42vh' }"
          size="small"
          bordered
        >
          <template #bodyCell="{ record, column }">{{ display(record, column.dataIndex) }}</template>
        </RecordTable>
      </RecordSection>
    </template>
    <template #footer>
      <a-space>
        <a-button :disabled="saving" @click="panel?.requestClose()">{{ failed || copied ? '关闭' : '取消' }}</a-button>
        <a-button v-if="copied && !failed" type="primary" :disabled="saving" @click="openRoot">打开新根节点</a-button>
        <a-button v-if="ready" type="primary" :loading="saving" :disabled="!draft.name.trim()" @click="save">确认复制</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { qualityCriterionApi as api } from '/@/api/business/quality/criterion/criterion-api';
  import type { QualityCriterionVO } from '/@/api/business/quality/criterion/criterion-model';
  import type { Id } from '/@/types/id';
  import {
    criterionAccess,
    display,
    labels,
    previewTree,
    TreeWarning,
    uncertain,
    type Column,
  } from '/@/constants/business/quality/criterion/criterion-const';

  const emit = defineEmits<{ saved: [id?: Id]; openRoot: [id: Id] }>();
  const copied = ref(false);
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const { treeAllowed, view } = criterionAccess(useUserStore());
  const isOpen = ref(false),
    loading = ref(false),
    saving = ref(false),
    failed = ref('');
  const rows = shallowRef<QualityCriterionVO[]>([]);
  const draft = reactive({ name: '' });
  const ready = computed(() => isOpen.value && !copied.value && !loading.value && !failed.value && treeAllowed(rows.value[0]?.kind));
  const craft = computed(() => rows.value[0]?.kind === 'CRAFT');
  const columns = computed(() => {
    const fields: Column[] = ['kind', 'name', 'parentId', craft.value ? 'extraParentIds' : 'accepted', 'sortOrder', 'nameEn', 'remark'];
    return fields.map((dataIndex) => ({
      key: dataIndex,
      dataIndex,
      title: labels[dataIndex],
      ellipsis: true,
      width: ['kind', 'accepted', 'sortOrder'].includes(dataIndex) ? 108 : 195,
    }));
  });
  let sequence = 0;
  function close() {
    sequence++;
    copied.value = false;
    isOpen.value = false;
    loading.value = false;
    rows.value = [];
    draft.name = '';
    failed.value = '';
  }
  async function showModal(selected: QualityCriterionVO) {
    if (isOpen.value || !treeAllowed(selected.kind) || selected.disabledFlag !== false) return;
    const token = ++sequence,
      session = captureSession();
    const valid = () => token === sequence && isCurrentSession(session) && treeAllowed(selected.kind);
    isOpen.value = loading.value = true;
    try {
      const { data: root } = await api.detail(selected.id);
      if (!valid()) return;
      if (root.id !== selected.id || root.version !== selected.version || root.kind !== selected.kind)
        throw new TreeWarning('来源已变化，请刷新后重试');
      const pageSize = PAGE_SIZE;
      const source = await previewTree(root, async (parentId, pageNum) => (await api.page({ parentId, pageNum, pageSize })).data, valid);
      if (!valid()) return;
      rows.value = source;
      loading.value = false;
      await nextTick();
      if (valid()) panel.value?.resetChanges();
    } catch (error) {
      if (!valid()) return;
      failed.value = error instanceof TreeWarning ? error.message : '未能核对完整来源，请关闭后重试';
      if (!(error instanceof TreeWarning)) errorReporter.captureError(error);
    } finally {
      if (token === sequence) {
        if (!valid()) close();
        loading.value = false;
      }
    }
  }
  function openRoot() {
    const root = rows.value[0];
    if (!copied.value || failed.value || saving.value || !root || !treeAllowed(root.kind)) return;
    close();
    emit('openRoot', root.id);
  }
  async function save() {
    if (!ready.value || saving.value) return false;
    const name = draft.name.trim();
    if (!name || name.toLowerCase() === rows.value[0].name?.trim().toLowerCase()) {
      message.warning('请填写与来源不同的新名称');
      return false;
    }
    const token = sequence,
      session = captureSession();
    const valid = () => token === sequence && isCurrentSession(session);
    saving.value = true;
    try {
      const restore = panel.value?.captureScroll?.();
      const source = rows.value[0];
      const { data: id } = await api.create({ name, copyTree: rows.value.map(({ id, version }) => ({ id, version })) });
      if (!valid()) return false;
      message.success('已复制 ' + rows.value.length + ' 项检验参数');
      try {
        if (!id || id === source.id || !treeAllowed(source.kind)) throw new Error('新根节点不可用');
        const { data: root } = await api.detail(id);
        if (!valid()) return false;
        if (root?.id !== id || root.kind !== source.kind || !treeAllowed(root.kind)) throw new Error('新根节点不可用');
        const result = await previewTree(root, async (parentId, pageNum) =>
          (await api.page({ parentId, pageNum, pageSize: PAGE_SIZE })).data, () => valid() && treeAllowed(root.kind));
        if (!valid()) return false;
        if (!treeAllowed(root.kind) || result.length !== rows.value.length) throw new Error('新整树不可用');
        rows.value = result;
        copied.value = true;
        draft.name = '';
        await nextTick();
        if (!valid()) return false;
        panel.value?.resetChanges?.();
        await restore?.();
        return valid();
      } catch {
        if (valid()) {
          rows.value = [];
          failed.value = '已保存，暂时无法核对新整树。请关闭后从列表重新打开。';
        }
        return false;
      } finally {
        if (valid()) emit('saved', id);
      }
    } catch (error) {
      if (!valid()) return false;
      errorReporter.captureError(error);
      if (uncertain(error)) {
        message.warning('复制结果或版本已变化，请刷新核对后再操作');
        failed.value = '复制结果待核对，请关闭后从列表确认。';
        emit('saved');
      }
      return false;
    } finally {
      saving.value = false;
    }
  }
  onBeforeUnmount(() => sequence++);
  defineExpose({ showModal, isOpen });

  const rowAnchors = useReferenceAnchors();
  const sourceReferences = useProductionReferences(() => rows.value, [
    {
      source: 'qualityCriterion', label: '检验参数', slot: 'criterionId',
      enabled: () => isOpen.value && !failed.value && treeAllowed(rows.value[0]?.kind) && !loading.value && rowAnchors.visible('name'),
      id: row => row.id,
    },
    {
      source: 'qualityCriterion', label: '上级', slot: 'parentId',
      enabled: () => isOpen.value && !failed.value && treeAllowed(rows.value[0]?.kind) && view('parentId')
        && !loading.value && rowAnchors.visible('parentId'), id: row => row.parentId,
    },
    {
      source: 'qualityCriterion', label: '其他上级', slot: 'extraParentIds',
      enabled: () => isOpen.value && !failed.value && craft.value && treeAllowed(rows.value[0]?.kind) && view('extraParentIds')
        && !loading.value && rowAnchors.visible('extraParentIds'), id: row => row.extraParentIds,
    },
  ], 'detail');
  const sourceDisplayColumns = computed(() => [...(columns.value), ...sourceReferences.value]);
</script>
<style scoped>
  .tree-loading {
    min-height: 110px;
  }
</style>
