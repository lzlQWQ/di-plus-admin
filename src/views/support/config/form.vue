<!--
 * 系统设置表单
 *
 * @author lzl
 * @date 2026-08-19
-->
<template>
  <RecordPanel
    ref="panel"
    :navigation="form.id ? navigation : undefined"
    :draft="form"
    :dirty="saved ? false : undefined"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting"
    :open="visible"
    :title="form.id || saved ? '配置项详情' : '新建配置项'"
    @cancel="onClose"
  >
    <a-alert v-if="notice" :message="notice" type="warning" show-icon />
    <a-descriptions v-if="form.id" size="small" :column="2">
      <a-descriptions-item label="ID">{{ form.id }}</a-descriptions-item>
      <a-descriptions-item label="更新时间">{{ metadata?.updateTime }}</a-descriptions-item>
      <a-descriptions-item label="创建时间">{{ metadata?.createTime }}</a-descriptions-item>
    </a-descriptions>
    <a-form :disabled="!writable || submitting" ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }">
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
          <a-button @click="requestClose">{{ writable ? '取消' : '关闭' }}</a-button>
          <a-button v-if="writable" :disabled="!!form.id && panel?.dirty === false" type="primary" :loading="submitting" @click="submitOnce"
            >保存</a-button
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { FormInstance } from 'ant-design-vue';
  import type { Rule } from 'ant-design-vue/es/form';
  import { computed, nextTick, reactive, ref } from 'vue';
  import { configApi, type ConfigAddDTO, type ConfigVO } from '/@/api/support/config-api';
  import { useRetainedSave } from '../retained-save';
  import { useUserStore } from '/@/store/modules/system/user';

  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { isConfigId, readSavedConfig } from './saved-config';

  const MAX_CONFIG_VALUE_LENGTH = 60000;

  const emit = defineEmits(['reloadList']);
  const formRef = ref<FormInstance>();
  const visible = ref(false);
  const metadata = ref<{ updateTime?: string; createTime?: string; disabledFlag?: boolean }>();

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

  defineProps<{ navigation?: RecordNavigation }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  const mayView = () => user.hasPermission('support:config:query');

  function fill(rowData?: ConfigVO) {
    metadata.value = rowData;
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
  }

  const { submitting, writable, notice, saved, submitOnce } = useRetainedSave<ConfigVO>({
    visible,
    panel: () => panel.value,
    id: () => form.id,
    setId: (id) => { form.id = id; },
    permissions: () => ['query', 'add', 'update'].map((key) => user.hasPermission('support:config:' + key)).join(','),
    canRead: mayView,
    canWrite: () => form.id ? mayView() && user.hasPermission('support:config:update') : user.hasPermission('support:config:add'),
    clear: () => fill(),
    validate: async () => {
      if (!formRef.value) throw new Error('配置项表单尚未就绪');
      await formRef.value.validate();
    },
    write: async () => {
      const payload: ConfigAddDTO = {
        configKey: form.configKey,
        configName: form.configName,
        configValue: form.configValue,
        remark: form.remark,
      };
      if (form.id) return configApi.update({ ...payload, id: form.id });
      return (await configApi.create(payload))?.data;
    },
    read: (id) => readSavedConfig(id, form.configKey),
    apply: (row) => {
      fill(row);
      formRef.value?.clearValidate();
    },
    refresh: (id) => emit('reloadList', id),
  });

  async function showModal(rowData?: ConfigVO) {
    const session = captureSession();
    if (submitting.value || (visible.value && !(await requestClose()))) return;
    if (!isCurrentSession(session) || (rowData ? !isConfigId(rowData.id) || !mayView() : !user.hasPermission('support:config:add'))) return;
    fill(rowData);
    visible.value = true;
    void nextTick(() => formRef.value?.clearValidate());
  }

  function onClose() {
    visible.value = false;
    fill();
  }

  function requestClose() {
    return !visible.value || panel.value?.requestClose() || false;
  }
  defineExpose({ showModal, visible, requestClose, editing: computed(() => !!form.id), recordId: computed(() => form.id) });
</script>
