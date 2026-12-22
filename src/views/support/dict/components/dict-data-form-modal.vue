<!--  * 字典 数据 表单 弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :busy="submitting" :open="visible" :title="form.id ? '编辑字典值' : '添加字典值'" @cancel="onClose">
    <br />
    <a-form ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }" :wrapper-col="{ span: 16 }">
      <a-form-item label="字典项名称" name="dataLabel"> <a-input v-model:value="form.dataLabel" placeholder="请输入 字典项名称" /> </a-form-item>
      <a-form-item label="字典项值" name="dataValue"> <a-input v-model:value="form.dataValue" placeholder="请输入 字典项值" /> </a-form-item>
      <a-form-item label="显示样式">
        <a-select ref="dataStyleSelect" v-model:value="form.dataStyle" :allowClear="true">
          <template v-for="item in DICT_DATA_STYLE_ENUM" :key="item.value">
            <a-select-option :value="item.value">
              <div :style="{ color: token[item.color] }">{{ item.desc }}({{ item.value }})</div>
            </a-select-option>
          </template>
        </a-select>
      </a-form-item>
      <a-form-item label="排序" name="sort" help="值越大越靠前">
        <a-input-number style="width: 100%" v-model:value="form.sortOrder" :min="0" :max="1000" />
      </a-form-item>
      <a-form-item label="备注" name="remark">
        <a-textarea v-model:value="form.remark" style="width: 100%; height: 100px; outline: none" />
      </a-form-item>
    </a-form>

    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">取消</a-button>
        <a-button
          v-if="$privilege(form.id ? 'support:dictData:update' : 'support:dictData:add')"
          type="primary"
          :loading="submitting"
          @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { ref, reactive } from 'vue';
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
    dictId: undefined,
    dictCode: undefined,
    id: undefined,
    sortOrder: 0,
    dataValue: '',
    dataLabel: '',
    dataStyle: '',
    remark: '',
  };
  let form = reactive({ ...formDefault });
  const rules = {
    dataValue: [{ required: true, message: '请输入 字典项值' }],
    dataLabel: [{ required: true, message: '请输入 字典项名称' }],
    sortOrder: [{ required: true, message: '请输入排序' }],
  }; // 是否展示
  const visible = ref(false);
  function showModal(rowData, dictId, dictCode) {
    if (visible.value) {
      message.warning('请先完成或关闭当前表单');
      return;
    }
    Object.assign(form, formDefault);
    if (rowData) {
      Object.assign(form, rowData);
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
            await dictApi.createData(form);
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
        console.log('error', error);
        message.error('参数验证错误，请仔细填写表单数据!');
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
