<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :dialog-width="900"
    :busy="saving"
    title="复制整树"
    :draft="draft"
    :dirty="ready && !!draft.name.trim()"
    :change-labels="{ name: '新根名称' }"
    :tracking-ready="ready"
    :save-changes="ready ? save : undefined"
    save-label="复制整树"
    @close="close"
  >
    <a-alert v-if="failed" :message="failed" type="warning" show-icon />
    <a-spin v-else-if="loading" tip="正在核对全部下级"><div class="tree-loading" /></a-spin>
    <template v-else-if="ready">
      <a-form layout="vertical" :model="draft" :disabled="saving" @finish="save">
        <a-form-item name="name" data-change-field="name" required :label="craft ? '新工艺节点名称' : '新项目类别名称'">
          <a-input v-model:value="draft.name" :maxlength="64" placeholder="请输入同级未使用的名称" show-count />
        </a-form-item>
      </a-form>
      <a-alert
        type="info"
        show-icon
        :message="craft ? '共享的不良定义只复制一次，保留树内的全部上级。' : '保留项目及级别值域。为避免物测模板重名，不复制默认物测类别及上下限。'"
      />
      <RecordSection child :title="'来源预览 · 共 ' + rows.length + ' 项'" hint="含根节点与全部下级，一次保存">
        <RecordTable
          :columns="columns"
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
        <a-button :disabled="saving" @click="panel?.requestClose()">{{ failed ? '关闭' : '取消' }}</a-button>
        <a-button v-if="ready" type="primary" :loading="saving" :disabled="!draft.name.trim()" @click="save">确认复制</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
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
  import {
    criterionAccess,
    display,
    labels,
    previewTree,
    TreeWarning,
    uncertain,
    type Column,
  } from '/@/constants/business/quality/criterion/criterion-const';

  const emit = defineEmits<{ saved: [] }>();
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const { treeAllowed } = criterionAccess(useUserStore());
  const isOpen = ref(false),
    loading = ref(false),
    saving = ref(false),
    failed = ref('');
  const rows = shallowRef<QualityCriterionVO[]>([]);
  const draft = reactive({ name: '' });
  const ready = computed(() => isOpen.value && !loading.value && !failed.value && treeAllowed(rows.value[0]?.kind));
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
      await api.create({ name, copyTree: rows.value.map(({ id, version }) => ({ id, version })) });
      if (!valid()) return false;
      message.success('已复制 ' + rows.value.length + ' 项检验参数');
      close();
      emit('saved');
      return true;
    } catch (error) {
      if (!valid()) return false;
      errorReporter.captureError(error);
      if (uncertain(error)) {
        message.warning('复制结果或版本已变化，请刷新核对后再操作');
        close();
        emit('saved');
      }
      return false;
    } finally {
      saving.value = false;
    }
  }
  onBeforeUnmount(() => sequence++);
  defineExpose({ showModal, isOpen });
</script>
<style scoped>
  .tree-loading {
    min-height: 110px;
  }
</style>
