<!--  * 字典 数据 表单 弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :navigation="form.id ? navigation : undefined"
    :draft="form"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting"
    :open="visible"
    :title="(form.id ? '字典值详情' : '新建字典值') + (form.dictCode ? ' · ' + form.dictCode : '')"
    @cancel="onClose"
  >
    <a-descriptions v-if="form.id" size="small" :column="2">
      <a-descriptions-item label="ID">{{ form.id }}</a-descriptions-item>
      <a-descriptions-item label="更新时间">{{ metadata?.updateTime }}</a-descriptions-item>
      <a-descriptions-item label="状态">{{ metadata?.disabledFlag == null ? '—' : metadata.disabledFlag ? '停用' : '启用' }}</a-descriptions-item>
    </a-descriptions>
    <a-form :disabled="!writable || submitting" ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }" :wrapper-col="{ span: 16 }">
      <a-form-item label="字典项名称" name="dataLabel"> <a-input v-model:value="form.dataLabel" placeholder="请输入字典项名称" /> </a-form-item>
      <a-form-item label="字典项值" name="dataValue"> <a-input v-model:value="form.dataValue" placeholder="请输入字典项值" /> </a-form-item>
      <a-form-item label="显示样式" name="dataStyle">
        <a-select ref="dataStyleSelect" v-model:value="form.dataStyle" :allowClear="true">
          <template v-for="item in DICT_DATA_STYLE_ENUM" :key="item.value">
            <a-select-option :value="item.value">
              <div :style="{ color: String(token[item.color as keyof typeof token]) }">{{ item.desc }}({{ item.value }})</div>
            </a-select-option>
          </template>
        </a-select>
      </a-form-item>
      <a-form-item label="排序" name="sortOrder" help="值越大越靠前">
        <a-input-number style="width: 100%" v-model:value="form.sortOrder" :min="0" :max="1000" />
      </a-form-item>
      <a-form-item label="备注" name="remark">
        <a-textarea v-model:value="form.remark" style="width: 100%; height: 100px; outline: none" />
      </a-form-item>
    </a-form>

    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writable" :disabled="!!form.id && panel?.dirty === false" type="primary" :loading="submitting" @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { computed, ref, reactive } from 'vue';
  import { message, theme } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { dictApi } from '/@/api/support/dict-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { DICT_DATA_STYLE_ENUM } from '/@/constants/support/dict-const';
  const { useToken } = theme;
  const { token } = useToken(); // emit
  const emit = defineEmits(['reloadList']); //  组件
  const formRef = ref();
  const formDefault = {
    dictId: undefined as string | undefined,
    dictCode: undefined as string | undefined,
    id: undefined,
    sortOrder: 0,
    dataValue: '',
    dataLabel: '',
    dataStyle: DICT_DATA_STYLE_ENUM.DEFAULT.value,
    remark: '',
  };
  let form = reactive({ ...formDefault });
  const rules = {
    dataValue: [{ required: true, message: '请输入字典项值' }],
    dataLabel: [{ required: true, message: '请输入字典项名称' }],
    sortOrder: [{ required: true, message: '请输入排序' }],
  }; // 是否展示
  const visible = ref(false);
  const metadata = ref<{ updateTime?: string; createTime?: string; disabledFlag?: boolean }>();
  async function showModal(rowData: Record<string, unknown> | undefined, dictId: string, dictCode?: string) {
    if (visible.value && !(await requestClose())) return;
    if (!user.hasPermission(rowData?.id ? 'support:dictData:query' : 'support:dictData:add')) return;
    metadata.value = rowData;
    Object.assign(form, formDefault);
    if (rowData) {
      Object.assign(form, Object.fromEntries(Object.keys(formDefault).map((key) => [key, rowData[key]])));
    }
    form.dictId = dictId;
    form.dictCode = dictCode;
    visible.value = true;
  }
  function onClose() {
    Object.assign(form, formDefault);
    visible.value = false;
  }
  function onSubmit() {
    if (!useUserStore().hasPermission(form.id ? 'support:dictData:update' : 'support:dictData:add')) return;
    return formRef.value
      .validate()
      .then(async () => {
        if (!useUserStore().hasPermission(form.id ? 'support:dictData:update' : 'support:dictData:add')) return;
        Loading.show();
        try {
          if (form.id) {
            await dictApi.updateData(form);
          } else {
            const { dictId, dataValue, dataLabel, dataStyle, remark, sortOrder } = form;
            await dictApi.createData({ dictId, dataValue, dataLabel, dataStyle, remark, sortOrder });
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
      .catch(() => {
        message.error('参数验证错误，请仔细填写表单数据!');
      });
  }
  defineProps<{ navigation?: RecordNavigation }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  const writable = computed(() =>
    form.id
      ? user.hasPermission('support:dictData:query') && user.hasPermission('support:dictData:update')
      : user.hasPermission('support:dictData:add')
  );
  function requestClose() {
    return !visible.value || panel.value?.requestClose() || false;
  }
  defineExpose({ showModal, visible, requestClose, editing: computed(() => !!form.id) });
  const submitting = ref(false);
  async function submitOnce() {
    if (submitting.value || !visible.value || !writable.value || (form.id && panel.value?.dirty === false)) return;
    submitting.value = true;
    try {
      await onSubmit();
    } finally {
      submitting.value = false;
    }
  }
</script>
