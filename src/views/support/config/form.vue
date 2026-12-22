<!--
 * 系统设置表单
 *
 * @author lzl
 * @date 2026-08-19
-->
<template>
  <RecordPanel :busy="submitting" :open="visible" :title="form.id ? '编辑' : '添加'" @cancel="onClose">
    <a-form ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }">
      <a-form-item label="参数Key" name="configKey">
        <a-input v-model:value="form.configKey" placeholder="请输入参数Key" :maxlength="255" />
      </a-form-item>
      <a-form-item label="参数名称" name="configName">
        <a-input v-model:value="form.configName" placeholder="请输入参数名称" :maxlength="255" />
      </a-form-item>
      <a-form-item label="参数值" name="configValue">
        <a-input v-model:value="form.configValue" placeholder="请输入参数值" />
      </a-form-item>
      <a-form-item label="备注" name="remark">
        <a-textarea v-model:value="form.remark" :maxlength="255" :rows="3" show-count placeholder="请输入备注" />
      </a-form-item>
    </a-form>

    <template #footer="{ close: requestClose }">
      <div style="text-align: left">
        <a-space>
          <a-button @click="requestClose">取消</a-button>
          <a-button
            v-if="$privilege(form.id ? 'support:config:update' : 'support:config:add')"
            type="primary"
            :loading="submitting"
            @click="submitOnce"
            >保存</a-button
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import type { Rule } from 'ant-design-vue/es/form';
  import { nextTick, reactive, ref } from 'vue';
  import { configApi, type ConfigAddDTO, type ConfigUpdateDTO, type ConfigVO } from '/@/api/support/config-api';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';

  const MAX_CONFIG_VALUE_LENGTH = 60000;

  const emit = defineEmits(['reloadList']);
  const formRef = ref<FormInstance>();
  const visible = ref(false);

  const formDefault = {
    id: undefined as string | undefined,
    configKey: '',
    configName: '',
    configValue: '',
    remark: '',
  };
  const form = reactive({ ...formDefault });

  const rules: Record<string, Rule[]> = {
    configKey: [
      { required: true, whitespace: true, message: '请输入参数key' },
      { max: 255, message: '参数key最多255个字符' },
    ],
    configName: [
      { required: true, whitespace: true, message: '请输入参数名称' },
      { max: 255, message: '参数名称最多255个字符' },
    ],
    configValue: [
      {
        validator: async () => {
          if (!form.configValue || !form.configValue.trim()) {
            throw new Error('请输入参数值');
          }
          if (form.configValue.length > MAX_CONFIG_VALUE_LENGTH) {
            throw new Error(`参数值最多${MAX_CONFIG_VALUE_LENGTH}个字符`);
          }
        },
        trigger: ['change', 'blur'],
      },
    ],
  };

  function showModal(rowData?: ConfigVO) {
    if (visible.value) {
      message.warning('请先完成或关闭当前表单');
      return;
    }
    Object.assign(form, formDefault);
    if (rowData) {
      Object.assign(form, {
        id: rowData.id,
        configKey: rowData.configKey ?? '',
        configName: rowData.configName ?? '',
        configValue: rowData.configValue ?? '',
        remark: rowData.remark ?? '',
      });
    }
    visible.value = true;
    void nextTick(() => formRef.value?.clearValidate());
  }

  function onClose() {
    Object.assign(form, formDefault);
    visible.value = false;
  }

  function onSubmit() {
    if (!useUserStore().hasPermission(form.id ? 'support:config:update' : 'support:config:add')) return;
    return formRef.value
      ?.validate()
      .then(async () => {
        if (!useUserStore().hasPermission(form.id ? 'support:config:update' : 'support:config:add')) return;
        Loading.show();
        try {
          if (form.id) {
            const payload: ConfigUpdateDTO = {
              id: form.id,
              configKey: form.configKey,
              configName: form.configName,
              configValue: form.configValue,
              remark: form.remark,
            };
            await configApi.update(payload);
          } else {
            const payload: ConfigAddDTO = {
              configKey: form.configKey,
              configName: form.configName,
              configValue: form.configValue,
              remark: form.remark,
            };
            await configApi.create(payload);
          }
          message.success(`${form.id ? '修改' : '添加'}成功`);
          emit('reloadList');
          onClose();
        } catch (error) {
          errorReporter.captureError(error);
        } finally {
          Loading.hide();
        }
      })
      .catch((error) => {
        const validationMessage = error?.errorFields?.[0]?.errors?.[0] || '参数验证错误，请仔细填写表单数据!';
        message.error(validationMessage);
      });
  }

  defineExpose({ showModal });
  const submitting = ref(false);
  async function submitOnce() {
    if (submitting.value || !visible.value) return;
    submitting.value = true;
    try {
      await onSubmit();
    } finally {
      submitting.value = false;
    }
  }
</script>
