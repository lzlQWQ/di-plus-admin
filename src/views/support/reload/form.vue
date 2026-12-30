<!--  * reload 表单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    save-label="确认执行"
    :draft="form"
    :save-changes="!unverified && user.hasPermission('support:reload:update') ? submitOnce : undefined"
    :busy="submitting"
    :open="visible"
    title="执行Reload"
    @cancel="onClose"
  >
    <a-alert v-if="unverified" type="warning" show-icon message="执行结果待核对，请关闭后核实执行记录，勿重复操作。" />
    <a-form ref="formRef" :disabled="submitting || unverified" :model="form" :rules="rules" :label-col="{ span: 5 }">
      <a-form-item label="标签"> <a-input v-model:value="form.tag" :disabled="true" /> </a-form-item>
      <a-form-item label="运行标识" name="identification"> <a-input v-model:value="form.identification" placeholder="请输入运行标识" /> </a-form-item>
      <a-form-item label="参数" name="args"> <a-input v-model:value="form.args" placeholder="请输入参数" /> </a-form-item>
    </a-form>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">取消</a-button>
        <a-button v-if="$privilege('support:reload:update')" type="primary" :disabled="unverified" :loading="submitting" @click="submitOnce">确认</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { message, Modal } from 'ant-design-vue';
  import { onBeforeUnmount, reactive, ref } from 'vue';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { reloadApi } from '/@/api/support/reload-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { Loading } from '/@/components/framework/loading'; // emit
  const emit = defineEmits(['refresh']);
  const user = useUserStore();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  defineExpose({ showModal, requestClose: () => panel.value?.requestClose() }); // ----------------------- 表单 隐藏 与 显示 ------------------------
  // 是否展示
  const visible = ref(false);
  const unverified = ref(false);
  let opening: ReturnType<typeof captureSession> | undefined;
  onBeforeUnmount(() => { opening = undefined; });
  async function showModal(tag: string) {
    const snapshot = captureSession();
    if (visible.value && !(await panel.value?.requestClose())) return;
    if (!isCurrentSession(snapshot)) return;
    opening = snapshot;
    unverified.value = false;
    form.tag = tag;
    form.identification = '';
    form.args = '';
    visible.value = true;
  }
  function onClose() {
    opening = undefined;
    Object.assign(form, formDefault);
    visible.value = false;
  } //  组件
  const formRef = ref();
  const formDefault = { tag: '', identification: '', args: '' };
  let form = reactive({ ...formDefault });
  const rules = { identification: [{ required: true, message: '请输入运行标识' }], args: [{ required: true, message: '请输入参数值' }] }; // ----------------------- 提交 ------------------------
  function onSubmit() {
    const session = opening;
    const current = () => !!session && opening === session && visible.value && isCurrentSession(session) &&
      useUserStore().hasPermission('support:reload:update');
    if (!current() || unverified.value) return;
    return formRef.value
      .validate()
      .then(async () => {
        if (!current()) return;
        const confirmed = await new Promise<boolean>((resolve) => {
          Modal.confirm({
            title: '确认执行热加载？',
            content: form.tag,
            okText: '执行',
            cancelText: '取消',
            okType: 'danger',
            onOk: () => {
              resolve(true);
            },
            onCancel: () => {
              resolve(false);
            },
            afterClose: () => resolve(false),
          });
        });
        if (!confirmed || !current()) return;
        Loading.show();
        try {
          await reloadApi.execute(form);
          if (!current()) return;
          message.success('reload成功');
          emit('refresh');
          onClose();
        } catch (error) {
          if (!current()) return;
          const { code } = readSaveFailure(error);
          if (code == null || code === 30004 || code === 30038) {
            unverified.value = true;
            emit('refresh');
          }
          errorReporter.captureError(error);
        } finally {
          Loading.hide();
        }
      })
      .catch(() => {
        if (current()) message.error('参数验证错误，请仔细填写表单数据!');
      });
  }
  const submitting = ref(false);
  async function submitOnce() {
    if (submitting.value || unverified.value || !visible.value) return;
    submitting.value = true;
    try {
      await onSubmit();
    } finally {
      submitting.value = false;
    }
  }
</script>
