<!--  * 职务表  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-modal
    :title="form.id ? '编辑' : '新建'"
    width="80%"
    :open="visibleFlag"
    @cancel="onClose"
    :mask-closable="false"
    :destroy-on-close="true"
    force-render
  >
    <a-form ref="formRef" :model="form" :rules="rules" :label-col="{ span: 6 }">
      <a-form-item label="职务名称" name="positionName">
        <a-input style="width: 100%" v-model:value="form.positionName" placeholder="职务名称" />
      </a-form-item>
      <a-form-item label="职级" name="positionLevel">
        <a-input style="width: 100%" v-model:value="form.positionLevel" placeholder="职级" />
      </a-form-item>
      <a-form-item label="排序" name="sort">
        <a-input-number :min="0" :step="1" :precision="0" style="width: 100%" v-model:value="form.sort" placeholder="排序" />
      </a-form-item>
      <a-form-item label="备注" name="remark"> <a-input style="width: 100%" v-model:value="form.remark" placeholder="备注" /> </a-form-item>
    </a-form>
    <template #footer>
      <a-space style="display: flex; justify-content: flex-start">
        <a-button @click="onClose">取消</a-button> <a-button type="primary" @click="onSubmit">保存</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { reactive, ref, nextTick } from 'vue';
  import { message } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { positionApi } from '/@/api/system/position-api';
  import type { PositionForm, PositionVO } from '/@/api/system/position-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter'; // ------------------------ 事件 ------------------------
  const emits = defineEmits(['reloadList']); // ------------------------ 显示与隐藏 ------------------------
  // 是否显示
  const visibleFlag = ref(false);
  function show(rowData?: PositionVO) {
    Object.assign(form, formDefault);
    if (rowData) {
      Object.assign(form, rowData);
    }
    visibleFlag.value = true;
    nextTick(() => {
      formRef.value.clearValidate();
    });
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
  const rules = { positionName: [{ required: true, message: '请输入职务名称' }] }; // 点击确定，验证表单
  async function onSubmit() {
    try {
      await formRef.value.validateFields();
      save();
    } catch {
      message.error('参数验证错误，请仔细填写表单数据!');
    }
  } // 新建、编辑API
  async function save() {
    if (!useUserStore().hasPermission(form.id ? 'system:position:update' : 'system:position:add')) return;
    Loading.show();
    try {
      if (form.id) {
        await positionApi.update(form);
      } else {
        await positionApi.add(form);
      }
      message.success('操作成功');
      emits('reloadList');
      onClose();
    } catch (err) {
      errorReporter.captureError(err);
    } finally {
      Loading.hide();
    }
  }
  defineExpose({ show });
</script>
