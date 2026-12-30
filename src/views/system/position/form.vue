<!--  * 职务表  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :draft="form"
    :save-changes="writable ? onSubmit : undefined"
    :title="form.id ? '职务详情' : '新建职务'"
    :navigation="form.id && navigation?.recordKey === form.id ? navigation : undefined"
    :open="visibleFlag"
    :busy="submitting"
    :dirty="dirty"
    @close="onClose"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="savedNotice || '保存未确认，请先核对列表，再关闭此窗口重新打开。'" />
    <a-form ref="formRef" :disabled="!writable || submitting" :model="form" :rules="rules" :label-col="{ span: 6 }">
      <a-form-item label="职务名称" name="positionName">
        <a-input :disabled="!writable || submitting" style="width: 100%" v-model:value="form.positionName" placeholder="职务名称" />
      </a-form-item>
      <a-form-item label="职级" name="positionLevel">
        <a-input :disabled="!writable || submitting" style="width: 100%" v-model:value="form.positionLevel" placeholder="职级" />
      </a-form-item>
      <a-form-item label="排序" name="sort">
        <a-input-number
          :disabled="!writable || submitting"
          :min="0"
          :step="1"
          :precision="0"
          style="width: 100%"
          v-model:value="form.sort"
          placeholder="排序"
        />
      </a-form-item>
      <a-form-item label="备注" name="remark">
        <a-input :disabled="!writable || submitting" style="width: 100%" v-model:value="form.remark" placeholder="备注" />
      </a-form-item>
      <a-form-item v-if="form.id" label="创建时间">{{ createTime || '—' }}</a-form-item>
    </a-form>
    <template #footer="{ close }">
      <a-space style="display: flex; justify-content: flex-start">
        <a-button @click="close">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writable" type="primary" :loading="submitting" @click="onSubmit">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import type { RecordNavigation } from '/@/components/framework/record-list';
  defineProps<{ navigation?: RecordNavigation }>();
  import { usePanelDraft } from '/@/views/system/use-panel-draft';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { computed, reactive, ref, nextTick } from 'vue';
  import { message } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { positionApi } from '/@/api/system/position-api';
  import type { PositionForm, PositionVO } from '/@/api/system/position-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter'; // ------------------------ 事件 ------------------------
  const emits = defineEmits(['reloadList']); // ------------------------ 显示与隐藏 ------------------------
  // 是否显示
  const createTime = ref<string>();
  const visibleFlag = ref(false);
  async function show(rowData?: PositionVO) {
    if (visibleFlag.value && !(await requestClose())) return;
    fill(rowData);
    markSaved();
    visibleFlag.value = true;
    nextTick(() => formRef.value?.clearValidate());
  }
  function fill(rowData?: PositionVO) {
    Object.assign(form, formDefault);
    if (rowData) {
      const { id, positionName, positionLevel, sort, remark } = rowData;
      Object.assign(form, { id, positionName, positionLevel, sort, remark });
    }
    createTime.value = rowData?.createTime;
  }
  function onClose() {
    Object.assign(form, formDefault);
    visibleFlag.value = false;
  } // ------------------------ 表单 ------------------------
  // 组件ref
  const formRef = ref();
  const formDefault: PositionForm = {
    id: undefined,
    positionName: undefined, //职务名称
    positionLevel: undefined, //职纪
    sort: 0,
    remark: undefined, //备注
  };
  let form = reactive({ ...formDefault });
  const submitting = ref(false);
  const { panel, dirty, markSaved, blocked, requestClose, beginSave, guardFailure, savedNotice } = usePanelDraft(form, visibleFlag, submitting);
  const writable = computed(() => !blocked.value && (form.id ? useUserStore().hasPermission('system:position:update') : useUserStore().hasPermission('system:position:add')));
  const rules = { positionName: [{ required: true, message: '请输入职务名称' }] }; // 点击确定，验证表单

  async function onSubmit() {
    if (!writable.value || submitting.value) return;
    const state = beginSave();
    submitting.value = true;
    try {
      await formRef.value.validateFields();
      if (state.current()) return await save(state);
    } catch {
      message.error('参数验证错误，请仔细填写表单数据!');
    } finally {
      submitting.value = false;
    }
  } // 新建、编辑API
  async function save(state: ReturnType<typeof beginSave>) {
    if (!useUserStore().hasPermission(form.id ? 'system:position:update' : 'system:position:add')) return;
    Loading.show();
    try {
      const id = form.id;
      const result = id ? await positionApi.update(form) : await positionApi.add(form);
      if (!state.current()) return false;
      const savedId = id ?? result?.data;
      message.success('操作成功');
      emits('reloadList');
      return await state.accept(async () => {
        if (!savedId) return;
        const { data } = await positionApi.queryList();
        return (data as PositionVO[]).find((row) => row.id === savedId);
      }, fill, () => useUserStore().hasPermission('system:position:query'));
    } catch (err) {
      if (!state.current()) return false;
      guardFailure(err);
      errorReporter.captureError(err);
    } finally {
      Loading.hide();
    }
  }
  defineExpose({ visible: visibleFlag, requestClose, show });
</script>
