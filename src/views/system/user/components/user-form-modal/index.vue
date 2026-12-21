<!--
  * 员工表单弹窗
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <a-drawer :title="form.id ? '编辑' : '添加'" :width="600" :open="visible" :mask-closable="false" :destroy-on-close="true" @close="onClose">
    <a-form ref="formRef" :model="form" :rules="rules" layout="vertical">
      <a-form-item label="姓名" name="realName">
        <a-input v-model:value.trim="form.realName" placeholder="请输入姓名" />
      </a-form-item>
      <a-form-item label="手机号" name="phone">
        <a-input v-model:value.trim="form.phone" placeholder="请输入手机号" />
      </a-form-item>
      <a-form-item label="所属部门" name="departmentId">
        <DepartmentTreeSelect v-model:value="form.departmentId" placeholder="请选择所属部门" />
      </a-form-item>
      <a-form-item label="登录名" name="username">
        <a-input v-model:value.trim="form.username" placeholder="请输入登录名" />
        <p class="hint">初始密码默认为：随机</p>
      </a-form-item>
      <a-form-item label="邮箱" name="email">
        <a-input v-model:value.trim="form.email" placeholder="请输入邮箱（选填）" />
      </a-form-item>
      <a-form-item label="性别" name="gender">
        <EnumSelect style="width: 100%" v-model:value="form.gender" placeholder="请选择性别" enum-name="GENDER_ENUM" />
      </a-form-item>
      <a-form-item label="状态" name="disabledFlag">
        <a-select v-model:value="form.disabledFlag" placeholder="请选择状态">
          <a-select-option :value="false">启用</a-select-option>
          <a-select-option :value="true">禁用</a-select-option>
        </a-select>
      </a-form-item>
      <a-form-item label="职务" name="positionId">
        <PositionSelect v-model:value="form.positionId" placeholder="请选择职务" />
      </a-form-item>
      <a-form-item label="角色" name="roleIdList">
        <a-select mode="multiple" v-model:value="form.roleIdList" option-filter-prop="title" placeholder="请选择角色">
          <a-select-option v-for="item in roleList" :key="item.id" :value="item.id" :title="item.roleName">
            {{ item.roleName }}
          </a-select-option>
        </a-select>
      </a-form-item>
      <a-form-item label="备注" name="remark">
        <a-textarea v-model:value="form.remark" :maxlength="200" :rows="3" placeholder="请输入备注（选填）" />
      </a-form-item>
    </a-form>
    <template #footer>
      <a-space>
        <a-button @click="onClose">取消</a-button>
        <a-button v-if="userStore.hasPermission(form.id ? 'system:user:update' : 'system:user:add')" type="primary" @click="onSubmit(false)">
          保存
        </a-button>
        <a-button v-if="!form.id && userStore.hasPermission('system:user:add')" type="primary" @click="onSubmit(true)"> 保存并继续添加 </a-button>
      </a-space>
    </template>
  </a-drawer>
</template>

<script setup lang="ts">
  import { message, type FormInstance } from 'ant-design-vue';
  import { nextTick, reactive, ref } from 'vue';
  import { roleApi } from '/@/api/system/role-api';
  import { userApi, type UserVO } from '/@/api/system/user-api';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { Loading } from '/@/components/framework/loading';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import PositionSelect from '/@/components/system/position-select/index.vue';
  import { GENDER_ENUM } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { normalizePhone, phoneRule } from '/@/utils/identity-validation';

  interface RoleOptionItem {
    id: Id;
    roleName: string;
    roleCode?: string;
  }

  interface UserFormState {
    id: Id | undefined;
    departmentId: Id | undefined;
    realName: string | undefined;
    disabledFlag: boolean;
    gender: number;
    username: string | undefined;
    phone: string | undefined;
    roleIdList: Id[];
    positionId: Id | undefined;
    email: string | undefined;
    remark: string | undefined;
  }

  const emit = defineEmits<{
    refresh: [];
    'show-account': [accountName: string | undefined, password: string];
  }>();

  const userStore = useUserStore();
  const visible = ref(false);
  const roleList = ref<RoleOptionItem[]>([]);
  const formRef = ref<FormInstance>();

  const createDefaults = (): UserFormState => ({
    id: undefined,
    departmentId: undefined,
    realName: undefined,
    disabledFlag: false,
    gender: GENDER_ENUM.MAN.value,
    username: undefined,
    phone: undefined,
    roleIdList: [],
    positionId: undefined,
    email: undefined,
    remark: undefined,
  });

  const form = reactive<UserFormState>(createDefaults());

  const rules = {
    realName: [
      { required: true, whitespace: true, message: '姓名不能为空' },
      { max: 30, message: '姓名不能大于30个字符', trigger: 'blur' },
    ],
    phone: [phoneRule()],
    departmentId: [{ required: true, message: '请选择所属部门' }],
    username: [
      { required: true, whitespace: true, message: '登录账号不能为空' },
      { max: 30, message: '登录账号不能大于30个字符', trigger: 'blur' },
    ],
    gender: [{ required: true, message: '性别不能为空' }],
    disabledFlag: [{ required: true, message: '状态不能为空' }],
    email: [{ type: 'email', message: '邮箱格式不正确', trigger: 'blur' }],
  };

  function applyRowToForm(rowData?: UserVO) {
    const defaults = createDefaults();
    Object.assign(form, defaults);
    if (!rowData) {
      return;
    }
    form.id = rowData.id ?? undefined;
    form.departmentId = rowData.departmentId ?? undefined;
    form.realName = rowData.realName ?? undefined;
    form.disabledFlag = rowData.disabledFlag !== undefined ? Boolean(rowData.disabledFlag) : defaults.disabledFlag;
    form.gender = rowData.gender ?? defaults.gender;
    form.username = rowData.username ?? undefined;
    form.phone = rowData.phone ?? undefined;
    form.roleIdList = Array.isArray(rowData.roleIdList) ? [...rowData.roleIdList] : [];
    form.positionId = rowData.positionId ?? undefined;
    form.email = rowData.email ?? undefined;
    form.remark = rowData.remark ?? undefined;
  }

  function reset() {
    applyRowToForm();
    formRef.value?.clearValidate();
  }

  function onClose() {
    reset();
    visible.value = false;
  }

  async function queryAllRole() {
    if (!userStore.hasPermission('system:role:query')) return;
    try {
      const res = await roleApi.queryAll();
      roleList.value = res.data || [];
    } catch (error) {
      errorReporter.captureError(error);
    }
  }

  async function showDrawer(rowData?: UserVO) {
    applyRowToForm(rowData);
    visible.value = true;
    void nextTick(() => {
      formRef.value?.clearValidate();
      void queryAllRole();
    });
  }

  function buildPayload() {
    const normalizedEmail = form.email?.trim() ? form.email.trim() : undefined;
    const normalizedRemark = form.remark?.trim() ? form.remark.trim() : undefined;
    const basePayload = {
      departmentId: form.departmentId,
      realName: form.realName,
      disabledFlag: Boolean(form.disabledFlag),
      gender: form.gender,
      username: form.username,
      phone: form.phone,
      roleIdList: [...form.roleIdList],
      positionId: form.positionId,
      email: normalizedEmail,
      remark: normalizedRemark,
    };
    return form.id ? { ...basePayload, id: form.id } : basePayload;
  }

  async function onSubmit(keepAdding: boolean) {
    if (!userStore.hasPermission(form.id ? 'system:user:update' : 'system:user:add')) return;
    form.phone = normalizePhone(form.phone || '');
    try {
      await formRef.value?.validate();
    } catch {
      message.error('参数验证错误，请仔细填写表单数据!');
      return;
    }
    Loading.show();
    if (form.id) {
      await updateUser(keepAdding);
    } else {
      await addUser(keepAdding);
    }
  }

  async function addUser(keepAdding: boolean) {
    try {
      const { data } = await userApi.create(buildPayload());
      message.success('添加成功');
      emit('show-account', form.username, data);
      if (keepAdding) {
        reset();
      } else {
        onClose();
      }
      emit('refresh');
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      Loading.hide();
    }
  }

  async function updateUser(keepAdding: boolean) {
    try {
      await userApi.update(buildPayload());
      message.success('更新成功');
      if (keepAdding) {
        reset();
      } else {
        onClose();
      }
      emit('refresh');
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      Loading.hide();
    }
  }

  defineExpose({ showDrawer });
</script>
<style scoped lang="less">
  .hint {
    margin-top: 5px;
    color: #bfbfbf;
  }
</style>
