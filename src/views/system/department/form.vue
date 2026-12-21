<!--
  * 部门新建/编辑表单弹窗
  *
  * @author lzl
  * @date 2026-12-18
-->
<template>
  <a-modal
    :title="form.id ? '编辑部门' : '新建部门'"
    width="600px"
    :open="visibleFlag"
    @cancel="onClose"
    :mask-closable="false"
    :destroy-on-close="true"
  >
    <a-form ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }">
      <a-form-item label="上级部门" name="parentId">
        <DepartmentTreeSelect
          ref="departmentTreeSelectRef"
          v-model:value="form.parentId"
          :exclude-id="form.id"
          placeholder="留空则为顶级部门"
        />
      </a-form-item>
      <a-form-item label="部门名称" name="departmentName">
        <a-input v-model:value.trim="form.departmentName" placeholder="请输入部门名称" :maxlength="50" />
      </a-form-item>
      <a-form-item label="负责人" name="managerId">
        <CommonSelect v-model:value="form.managerId" type="user" placeholder="请选择部门负责人" />
      </a-form-item>
      <a-form-item label="排序" name="sort">
        <a-input-number v-model:value="form.sort" :min="0" :step="1" :precision="0" style="width: 100%" placeholder="数字越小越靠前" />
      </a-form-item>
      <a-form-item label="备注" name="remark">
        <a-textarea v-model:value="form.remark" :rows="3" :maxlength="200" placeholder="请输入备注" />
      </a-form-item>
    </a-form>

    <template #footer>
      <a-space style="display: flex; justify-content: flex-start">
        <a-button @click="onClose">取消</a-button>
        <a-button type="primary" :loading="submitting" @click="onSubmit">保存</a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { nextTick, reactive, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { departmentApi, type DepartmentForm, type DepartmentVO } from '/@/api/system/department-api';
  import { Loading } from '/@/components/framework/loading';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const emits = defineEmits(['reloadList']);

  const visibleFlag = ref(false);
  const submitting = ref(false);
  const formRef = ref();
  const departmentTreeSelectRef = ref();

  const formDefault: DepartmentForm = {
    id: undefined,
    parentId: undefined,
    departmentName: undefined,
    managerId: undefined,
    sort: 0,
    remark: undefined,
  };

  const form = reactive<DepartmentForm>({ ...formDefault });

  const rules = {
    departmentName: [{ required: true, message: '请输入部门名称' }],
  };

  function show(rowData?: DepartmentVO, parentId?: Id) {
    Object.assign(form, formDefault);
    if (rowData) {
      form.id = rowData.id;
      form.parentId = rowData.parentId && rowData.parentId !== '0' ? rowData.parentId : undefined;
      form.departmentName = rowData.departmentName;
      form.managerId = rowData.managerId ?? undefined;
      form.sort = rowData.sort ?? 0;
      form.remark = rowData.remark ?? undefined;
    } else if (parentId && parentId !== '0') {
      form.parentId = parentId;
    }
    visibleFlag.value = true;
    nextTick(() => {
      formRef.value?.clearValidate();
      departmentTreeSelectRef.value?.queryDepartmentTree();
    });
  }

  function onClose() {
    Object.assign(form, formDefault);
    visibleFlag.value = false;
  }

  async function onSubmit() {
    if (submitting.value) return;
    try {
      await formRef.value.validateFields();
    } catch {
      message.error('参数验证错误，请仔细填写表单数据!');
      return;
    }

    const permission = form.id ? 'system:department:update' : 'system:department:add';
    if (!useUserStore().hasPermission(permission)) return;

    submitting.value = true;
    Loading.show();
    try {
      const payload: DepartmentForm = {
        departmentName: form.departmentName,
        parentId: form.parentId || '0',
        managerId: form.managerId || null,
        sort: form.sort ?? 0,
        remark: form.remark,
      };
      if (form.id) {
        await departmentApi.update(form.id, { ...payload, id: form.id });
      } else {
        await departmentApi.add(payload);
      }
      message.success('操作成功');
      emits('reloadList');
      onClose();
    } catch (err) {
      errorReporter.captureError(err);
    } finally {
      submitting.value = false;
      Loading.hide();
    }
  }

  defineExpose({ show });
</script>
