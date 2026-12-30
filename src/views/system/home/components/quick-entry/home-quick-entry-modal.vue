<template>
  <RecordPanel
    ref="panel"
    :draft="form"
    :save-changes="onSubmit"
    :open="visible"
    :title="savedRow ? '快捷入口详情' : '新建快捷入口'"
    :busy="submitting"
    :dirty="dirty"
    @close="onClose"
  >
    <a-form ref="formRef" :disabled="submitting" :model="form" :rules="rules">
      <a-form-item label="图标" name="icon" data-change-field="icon">
        <IconSelect @updateIcon="selectIcon">
          <template #iconSelect>
            <a-input v-model:value="form.icon" placeholder="请输入菜单图标" style="width: 200px" />
            <component v-if="form.icon" :is="($antIcons as Record<string, unknown>)[form.icon]" class="margin-left15" style="font-size: 20px" />
          </template>
        </IconSelect>
      </a-form-item>
      <a-form-item label="标题" name="title">
        <a-input v-model:value="form.title" placeholder="请输入标题" />
      </a-form-item>
      <a-form-item label="路径" name="path">
        <a-input v-model:value="form.path" placeholder="请输入路径" />
      </a-form-item>
    </a-form>
    <template #footer="{ close }">
      <a-button @click="close">取消</a-button>
      <a-button type="primary" :loading="submitting" @click="onSubmit">保存</a-button>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { usePanelDraft } from '/@/views/system/use-panel-draft';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { nextTick, reactive, ref, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import IconSelect from '/@/components/framework/icon-select/index.vue';

  const emit = defineEmits(['addQuickEntry']);

  // 组件ref

  const formRef = ref();
  const formDefault = {
    icon: '',
    title: '',
    path: '',
  };
  let form = reactive({ ...formDefault });
  const rules = {
    icon: [{ required: true, message: '请选择图标' }],
    title: [{ required: true, message: '标题不能为空' }],
    path: [{ required: true, message: '路径不能为空' }],
  };

  const visible = ref(false);
  const submitting = ref(false);
  const { panel, dirty, markSaved, requestClose } = usePanelDraft(form, visible, submitting);

  async function showModal() {
    if (visible.value && !(await requestClose())) return;
    markSaved();
    visible.value = true;
  }
  function selectIcon(icon: string) {
    form.icon = icon;
  }
  const savedRow = shallowRef<typeof form>();
  function onClose() {
    savedRow.value = undefined;
    Object.assign(form, formDefault);
    visible.value = false;
  }
  function onSubmit() {
    if (submitting.value) return;
    submitting.value = true;
    return formRef.value
      .validate()
      .then(async () => {
        if (!visible.value) return false;
        const row = { ...form };
        let accepted = false;
        emit('addQuickEntry', row, savedRow.value, () => { accepted = true; });
        if (!accepted) {
          message.warning('原记录已移除或保存失败，请关闭后重试');
          return false;
        }
        savedRow.value = row;
        await nextTick();
        markSaved();
        message.success('保存成功');
        return true;
      })
      .catch(() => {
        message.error('参数验证错误，请仔细填写表单数据!');
      })
      .finally(() => {
        submitting.value = false;
      });
  }
  defineExpose({ showModal, requestClose });
</script>
<style lang="less" scoped></style>
