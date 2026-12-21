<!--  * 角色 表单  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <a-modal :title="form.id ? '编辑角色' : '添加角色'" :width="600" :open="modalVisible" @cancel="onClose" :footer="null">
    <a-form ref="formRef" :model="form" :rules="rules" :labelCol="{ span: 4 }">
      <a-form-item label="角色名称" name="roleName">
        <a-input style="width: 100%" placeholder="请输入角色名称" v-model:value="form.roleName" />
      </a-form-item>
      <a-form-item label="角色编码" name="roleCode">
        <a-input style="width: 100%" placeholder="请输入角色编码" v-model:value="form.roleCode" />
      </a-form-item>
      <a-form-item label="角色备注"> <a-input style="width: 100%" placeholder="请输入角色备注" v-model:value="form.remark" /> </a-form-item>
    </a-form>
    <div class="footer">
      <a-button style="margin-right: 8px" @click="onClose">取消</a-button> <a-button v-if="$privilege(form.id ? 'system:role:update' : 'system:role:add')" type="primary" @click="submitForm">提交</a-button>
    </div>
  </a-modal>
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import { message } from 'ant-design-vue';
  import { reactive, ref } from 'vue';
  import { roleApi } from '/@/api/system/role-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { Loading } from '/@/components/framework/loading'; // ----------------------- 以下是字段定义 emits props ---------------------
let emits = defineEmits(['refresh']);
defineExpose({ showModal }); // ----------------------- modal 显示与隐藏 ---------------------
const modalVisible = ref(false);
function showModal(role) {
    Object.assign(form, formDefault);
    if (role) {
      Object.assign(form, role);
    }
    modalVisible.value = true;
  }
function onClose() {
    Object.assign(form, formDefault);
    modalVisible.value = false;
  } // ----------------------- 表单 ---------------------
const formRef = ref();
const formDefault = { id: undefined, remark: undefined, roleCode: undefined, roleName: undefined };
  let form = reactive({ ...formDefault }); // 表单规则
  const rules = { roleName: [{ required: true, message: '请输入角色名称' }], roleCode: [{ required: true, message: '请输入角色编码' }] }; // 提交表单
  async function submitForm() {
    if (!useUserStore().hasPermission(form.id ? 'system:role:update' : 'system:role:add')) return;
    formRef.value
      .validate()
      .then(
async () => {
        Loading.show();
        try {
          if (form.id) {
            await roleApi.update(form);
          } else {
            await roleApi.create(form);
          }
          message.info(`${form.id ? '编辑' : '添加'}成功`);
          emits('refresh');
          onClose();
        } catch (e) {
          errorReporter.captureError(e);
        } finally {
          Loading.hide();
        }
      })
      .catch((error) => {
        message.error('参数验证错误，请仔细填写表单数据!');
      });
  }
</script>
<style scoped lang="less">
  .footer {
    width: 100%;
    border-top: 1px solid #e9e9e9;
    padding: 10px 16px;
    background: #fff;
    text-align: right;
    z-index: 1;
  }
</style>
