<template>
  <div class="center-container">
    <!--  页面标题-->
    <div class="header-title">个人中心</div>

    <!--  内容区域-->
    <div class="center-form-area">
      <a-row class="profile-grid">
        <a-col :xs="24" :lg="14" class="profile-section">
          <a-form ref="formRef" :disabled="!form.id || submitting" :model="form" :rules="rules" layout="vertical">
            <a-form-item label="登录账号" name="username">
              <a-input class="form-item" v-model:value.trim="form.username" placeholder="请输入登录账号" disabled />
            </a-form-item>
            <a-form-item label="所属部门">
              <a-input class="form-item" :value="departmentName || '-'" disabled />
            </a-form-item>
            <a-form-item label="员工名称" name="realName" :class="{ changed: modified.includes('realName') }">
              <a-input class="form-item" v-model:value.trim="form.realName" placeholder="请输入员工名称" />
            </a-form-item>
            <a-form-item label="性别" name="gender" :class="{ changed: modified.includes('gender') }">
              <EnumSelect class="form-item" v-model:value="form.gender" placeholder="请选择性别" enum-name="GENDER_ENUM" />
            </a-form-item>
            <a-form-item label="手机号码" name="phone" :class="{ changed: modified.includes('phone') }">
              <a-input class="form-item" v-model:value.trim="form.phone" placeholder="请输入手机号码" />
            </a-form-item>
            <a-form-item label="邮箱" name="email" :class="{ changed: modified.includes('email') }">
              <a-input v-model:value.trim="form.email" placeholder="请输入邮箱" />
            </a-form-item>
            <a-form-item label="职务" name="positionId" :class="{ changed: modified.includes('positionId') }">
              <PositionSelect v-model:value="form.positionId" placeholder="请选择职务" />
            </a-form-item>
            <a-form-item label="备注" name="remark" :class="{ changed: modified.includes('remark') }">
              <a-textarea class="form-item" v-model:value="form.remark" placeholder="请输入备注" :rows="4" />
            </a-form-item>
          </a-form>
          <a-button type="primary" :loading="submitting" :disabled="!form.id" @click="onSubmit">更新个人信息</a-button>
        </a-col>
        <a-col :xs="24" :lg="10" class="profile-section">
          <a-form layout="vertical">
            <a-form-item label="头像" name="avatar">
              <br />
              <FileUpload
                v-if="useUserStore().hasPermission('support:file:upload')"
                :default-file-list="avatarFiles"
                :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
                accept=".jpg,.jpeg,.png,.gif"
                :max-size="10"
                :max-upload-size="1"
                button-text="上传头像"
                @change="changeAvatar"
              />
              <a-avatar v-else :src="avatarUrl" :size="100" />
            </a-form-item>
          </a-form>
        </a-col>
      </a-row>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import { phoneRule, normalizePhone } from '/@/utils/identity-validation';
  import { computed, onMounted, reactive, ref } from 'vue';
  import PositionSelect from '/@/components/system/position-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { loginApi } from '/@/api/system/login-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import { message, theme } from 'ant-design-vue';
  const { token: themeToken } = theme.useToken();
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { userApi } from '/@/api/system/user-api';
  import { Loading } from '/@/components/framework/loading/index';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import type { Id } from '/@/types/id';
  import { createAvatarFiles, getAvatarStorageKey } from './avatar-file';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

  const formRef = ref();
  const departmentName = ref('');

  const formDefault = {
    id: undefined as Id | undefined,
    avatar: undefined as string | undefined,
    username: '',
    realName: '',
    gender: undefined as number | undefined,
    phone: '',
    email: undefined as string | undefined,
    positionId: undefined as Id | undefined,
    disabledFlag: undefined as boolean | undefined,
    remark: '',
  };
  const form = reactive({ ...formDefault });
  const baseline = ref({ ...formDefault });
  const submitting = ref(false);
  const labels = { realName: '员工名称', gender: '性别', phone: '手机号码', email: '邮箱', positionId: '职务', remark: '备注' };
  const fields = Object.keys(labels) as (keyof typeof labels)[];
  const modified = computed(() => fields.filter((field) => form[field] !== baseline.value[field]));
  async function requestLeave() {
    if (submitting.value) return false;
    if (!modified.value.length) return true;
    const session = captureSession();
    const action = await confirmChanges(
      modified.value.map((key) => labels[key]),
      true
    );
    if (action === 'stay' || !isCurrentSession(session)) return false;
    if (action === 'save') return onSubmit();
    Object.assign(form, baseline.value);
    formRef.value?.clearValidate();
    return true;
  }
  defineExpose({ requestLeave });
  const rules = {
    realName: [
      { required: true, message: '姓名不能为空' },
      { max: 30, message: '姓名不能大于30个字符', trigger: 'blur' },
    ],
    phone: [phoneRule()],
    gender: [{ required: true, message: '性别不能为空' }],
    email: [{ required: true, message: '请输入邮箱' }],
  };
  // 头像地址

  let avatarUrl = ref<string | undefined>();

  // 查询登录信息

  async function getLoginInfo(avatarOnly = false) {
    const snapshot = captureSession();
    try {
      const res = await loginApi.queryInfo({ sessionSnapshot: snapshot });
      if (!isCurrentSession(snapshot)) return;
      const data = res.data;
      useUserStore().setUserLoginInfo(data);
      avatarUrl.value = data.avatar;
      avatarFiles.value = createAvatarFiles(data.avatar);
      if (avatarOnly) return;
      departmentName.value = data.departmentName || '';
      form.id = data.id;
      form.username = data.username;
      form.realName = data.realName;
      form.gender = data.gender;
      form.phone = data.phone;
      form.email = data.email;
      form.positionId = data.positionId;
      form.remark = data.remark;
      form.disabledFlag = data.disabledFlag;
      baseline.value = { ...form };
    } catch (e) {
      if (!isStaleSessionError(e)) {
        errorReporter.captureError(e);
      }
    }
  }

  // 头像上传

  const avatarFiles = ref<UploadPreviewFile[]>([]);
  async function changeAvatar(files: UploadPreviewFile[]) {
    const avatar = getAvatarStorageKey(files);
    if (avatar === undefined) return;
    const snapshot = captureSession();
    try {
      await userApi.updateAvatar({ avatar });
      if (!isCurrentSession(snapshot)) return;
      message.success('头像已更新');
      await getLoginInfo(true);
    } catch (error) {
      if (!isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    }
  }

  // 更新员工信息

  async function onSubmit() {
    if (submitting.value || !form.id) return false;
    const snapshot = captureSession();
    submitting.value = true;
    try {
      form.phone = normalizePhone(form.phone);
      try {
        await formRef.value.validate();
      } catch {
        message.error('参数验证错误，请仔细填写表单数据!');
        return false;
      }
      if (!isCurrentSession(snapshot)) return false;
      Loading.show();
      try {
        await userApi.updateCenter({ ...form });
        if (!isCurrentSession(snapshot)) return false;
        baseline.value = { ...form };
        message.success('更新成功');
        await getLoginInfo();
        return isCurrentSession(snapshot);
      } finally {
        Loading.hide();
      }
    } catch (error) {
      if (!isStaleSessionError(error)) errorReporter.captureError(error);
      return false;
    } finally {
      submitting.value = false;
    }
  }

  onMounted(() => getLoginInfo());
</script>
<style lang="less" scoped>
  .changed :deep(.ant-form-item-label label) {
    color: v-bind('themeToken.colorPrimary');
    font-weight: 600;
    &::after {
      display: inline;
      content: '已修改';
      margin-left: 8px;
      font-size: 12px;
    }
  }
  .center-container {
    height: 100%;
    display: flex;
    flex-direction: column;

    .header-title {
      font-size: 20px;
      flex-shrink: 0;
    }

    .center-form-area {
      background: v-bind('themeToken.colorBgLayout');
      .profile-grid {
        display: grid;
        grid-template-columns: 7fr 5fr;
        gap: 16px;
      }
      .profile-section {
        max-width: 100%;
        min-width: 0;
        background: v-bind('themeToken.colorBgContainer');
        border-radius: 6px;
        padding: 20px;
      }
      @media (max-width: 991px) {
        .profile-grid {
          grid-template-columns: 1fr;
        }
      }

      margin-top: 20px;
      flex: 1;
      overflow-y: auto;
      min-height: 0;

      .avatar-container {
        position: relative;
        border-radius: 50%;
        overflow: hidden;
        width: 100%;
        height: 100%;

        .avatar-image {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .overlay {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background-color: rgba(0, 0, 0, 0.5);
          opacity: 0;
          transition: opacity 0.3s ease;
          display: flex;
          justify-content: center;
          align-items: center;
          color: #ffffff;
          font-size: 17px;
        }

        &:hover .overlay {
          opacity: 1; /* 鼠标悬停时显示蒙版 */
        }
      }

      .avatar-uploader {
        :deep(.ant-upload) {
          border-radius: 50%;
          width: 150px;
          height: 150px;
        }
      }

      .ant-upload-select-picture-card i {
        font-size: 32px;
        color: var(--di-subtle);
      }

      .ant-upload-select-picture-card .ant-upload-text {
        margin-top: 8px;
        color: var(--di-secondary);
      }
    }
  }
</style>
