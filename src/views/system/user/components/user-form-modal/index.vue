<!--
  * 员工表单弹窗
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <RecordPanel
    ref="panel"
    :draft="form"
    :save-changes="writable ? () => onSubmit(false) : undefined"
    :title="form.id ? '用户详情' : '新建用户'"
    :navigation="form.id && navigation?.recordKey === form.id ? navigation : undefined"
    :open="visible"
    :busy="submitting"
    :dirty="dirty"
    @close="onClose"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="savedNotice || saveNotice" />
    <a-typography-paragraph v-if="userStore.administratorFlag && form.id">员工 ID {{ form.id }}</a-typography-paragraph>
    <a-form ref="formRef" :disabled="!writable || submitting" :model="form" :rules="rules" layout="vertical">
      <a-form-item v-if="canView('realName')" label="姓名" name="realName">
        <a-input v-model:value.trim="form.realName" :disabled="isReadonly('realName') || submitting" placeholder="请输入姓名" />
        <p v-if="realNameManaged" class="hint">姓名由开放平台维护</p>
        <p v-else-if="!blocked && isReadonly('realName')" class="field-readonly-tip">【无修改权限】</p>
      </a-form-item>

      <a-form-item v-if="canView('phone')" label="手机号" name="phone">
        <a-input v-model:value.trim="form.phone" :disabled="isReadonly('phone') || submitting" placeholder="请输入手机号" />
        <p v-if="!blocked && isReadonly('phone')" class="field-readonly-tip">【无修改权限】</p>
      </a-form-item>

      <a-form-item v-if="canView('departmentId')" label="所属部门" name="departmentId" data-change-field="departmentId">
        <DepartmentTreeSelect
          v-if="canEdit('departmentId')"
          :disabled="submitting"
          v-model:value="form.departmentId"
          source="options"
          placeholder="请选择所属部门"
        />
        <a-input v-else :value="readonlyDisplay.departmentName" disabled placeholder="无" />
        <p v-if="!blocked && isReadonly('departmentId')" class="field-readonly-tip">【无修改权限】</p>
      </a-form-item>

      <a-form-item v-if="canView('username')" label="登录名" name="username">
        <a-input v-model:value.trim="form.username" :disabled="isReadonly('username') || submitting" placeholder="请输入登录名" />
        <p v-if="!form.id" class="hint">初始密码默认为：随机</p>
        <p v-if="usernameManaged" class="hint">登录账号由开放平台维护</p>
        <p v-else-if="!blocked && isReadonly('username')" class="field-readonly-tip">【无修改权限】</p>
      </a-form-item>

      <a-form-item v-if="canView('email')" label="邮箱" name="email">
        <a-input v-model:value.trim="form.email" :disabled="isReadonly('email') || submitting" placeholder="请输入邮箱（选填）" />
        <p v-if="!blocked && isReadonly('email')" class="field-readonly-tip">【无修改权限】</p>
      </a-form-item>

      <a-form-item v-if="canView('gender')" label="性别" name="gender" data-change-field="gender">
        <EnumSelect
          style="width: 100%"
          v-model:value="form.gender"
          :disabled="isReadonly('gender') || submitting"
          placeholder="请选择性别"
          enum-name="GENDER_ENUM"
        />
        <p v-if="!blocked && isReadonly('gender')" class="field-readonly-tip">【无修改权限】</p>
      </a-form-item>

      <a-form-item v-if="canView('disabledFlag')" label="状态" name="disabledFlag">
        <BooleanSelect
          v-model:value="form.disabledFlag"
          style="width: 100%"
          :disabled="isReadonly('disabledFlag') || submitting"
          :allow-clear="false"
          true-label="禁用"
          false-label="启用"
          placeholder="请选择状态"
        />
        <p v-if="!blocked && isReadonly('disabledFlag')" class="field-readonly-tip">【无修改权限】</p>
      </a-form-item>

      <a-form-item v-if="canView('positionId')" label="职务" name="positionId" data-change-field="positionId">
        <PositionSelect v-if="canEdit('positionId')" :disabled="submitting" v-model:value="form.positionId" placeholder="请选择职务" />
        <a-input v-else :value="readonlyDisplay.positionName" disabled placeholder="无" />
        <p v-if="!blocked && isReadonly('positionId')" class="field-readonly-tip">【无修改权限】</p>
      </a-form-item>

      <a-form-item v-if="canView('roleIdList')" label="角色" name="roleIdList" data-change-field="roleIdList">
        <a-select
          v-if="canEdit('roleIdList')"
          mode="multiple"
          v-model:value="form.roleIdList"
          option-filter-prop="title"
          allow-clear
          placeholder="请选择角色"
        >
          <a-select-option v-for="item in roleList" :key="item.id" :value="item.id" :title="item.roleName">
            {{ item.roleName }}
          </a-select-option>
        </a-select>
        <a-input v-else :value="readonlyDisplay.roleNames.join('，')" disabled placeholder="无" />
        <p v-if="!blocked && isReadonly('roleIdList')" class="field-readonly-tip">【无修改权限】</p>
      </a-form-item>

      <a-form-item v-if="canView('remark')" label="备注" name="remark">
        <a-textarea
          v-model:value="form.remark"
          :disabled="isReadonly('remark') || submitting"
          :maxlength="200"
          :rows="3"
          placeholder="请输入备注（选填）"
        />
        <p v-if="!blocked && isReadonly('remark')" class="field-readonly-tip">【无修改权限】</p>
      </a-form-item>
      <a-form-item v-if="form.id && canView('administratorFlag')" label="超级管理员">
        {{ administrator == null ? '—' : administrator ? '是' : '否' }}
      </a-form-item>
    </a-form>

    <template #footer="{ close }">
      <a-space>
        <a-button @click="close">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writable" type="primary" :loading="submitting" :disabled="submitting" @click="onSubmit(false)"> 保存 </a-button>
        <a-button
          v-if="writable && !form.id && userStore.hasPermission('system:user:add')"
          type="primary"
          :loading="submitting"
          :disabled="submitting"
          @click="onSubmit(true)"
        >
          保存并继续添加
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import type { RecordNavigation } from '/@/components/framework/record-list';
  defineProps<{ navigation?: RecordNavigation }>();
  import { usePanelDraft } from '/@/views/system/use-panel-draft';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import { computed, nextTick, reactive, ref } from 'vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { roleApi } from '/@/api/system/role-api';
  import { userApi, type UserCreateDTO, type UserUpdateDTO, type UserVO } from '/@/api/system/user-api';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { Loading } from '/@/components/framework/loading';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import PositionSelect from '/@/components/system/position-select/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete, type SessionSnapshot } from '/@/lib/session-response';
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
    disabledFlag: boolean | undefined;
    gender: number | undefined;
    username: string | undefined;
    phone: string | undefined;
    roleIdList: Id[];
    positionId: Id | undefined;
    email: string | undefined;
    remark: string | undefined;
  }

  interface InitialUserValues {
    departmentId: Id | undefined;
    realName: string | undefined;
    disabledFlag: boolean | undefined;
    gender: number | undefined;
    username: string | undefined;
    phone: string | undefined;
    roleIdList: Id[];
    positionId: Id | null;
    email: string | null;
    remark: string | null;
  }

  interface ReadonlyDisplayState {
    departmentName: string;
    positionName: string;
    roleNames: string[];
  }

  const SYSTEM_USER_RESOURCE = 'systemUser';
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const REQUIRED_CREATE_FIELDS = [
    { fieldCode: 'realName', label: '姓名' },
    { fieldCode: 'phone', label: '手机号' },
    { fieldCode: 'departmentId', label: '所属部门' },
    { fieldCode: 'username', label: '登录账号' },
    { fieldCode: 'disabledFlag', label: '状态' },
  ] as const;

  const emit = defineEmits<{
    refresh: [];
    'show-account': [accountName: string | undefined, password: string];
  }>();

  const userStore = useUserStore();
  const visible = ref(false);
  const duplicateSave = ref(false);
  const duplicateNotice = '已拦截重复提交。请等上次保存完成后，重新打开核对。';
  const saveNotice = computed(() => duplicateSave.value ? duplicateNotice : '保存未确认，请先核对列表，再关闭此窗口重新打开。');
  const administrator = ref<boolean>();
  const usernameManaged = ref(false);
  const realNameManaged = ref(false);
  const submitting = ref(false);
  const roleList = ref<RoleOptionItem[]>([]);
  const formRef = ref<FormInstance>();
  let roleLoadSeq = 0;

  function canView(fieldCode: string): boolean {
    return Boolean(userStore.permissionsReady) && userStore.canViewField(SYSTEM_USER_RESOURCE, fieldCode);
  }

  function canEdit(fieldCode: string): boolean {
    if ((fieldCode === 'username' && usernameManaged.value) || (fieldCode === 'realName' && realNameManaged.value)) return false;
    return writable.value && canView(fieldCode) && userStore.canEditField(SYSTEM_USER_RESOURCE, fieldCode);
  }

  function isReadonly(fieldCode: string): boolean {
    return canView(fieldCode) && !canEdit(fieldCode);
  }

  function normalizeText(value?: string | null): string | undefined {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
  }

  function normalizeNullableText(value?: string | null): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  function normalizeNullableId(value?: Id | null): Id | null {
    return value !== undefined && value !== null && value !== '' ? value : null;
  }

  function normalizeUniqueIds(ids?: Id[] | null): Id[] {
    if (!Array.isArray(ids)) return [];
    const seen = new Set<Id>();
    const result: Id[] = [];
    for (const id of ids) {
      if (id !== undefined && id !== null && id !== '' && !seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    }
    return result;
  }

  function sameIdSet(left: Id[], right: Id[]): boolean {
    if (left.length !== right.length) return false;
    const rightSet = new Set(right);
    return left.every((id) => rightSet.has(id));
  }

  function createDefaults(isCreateMode = true): UserFormState {
    return {
      id: undefined,
      departmentId: undefined,
      realName: undefined,
      disabledFlag: isCreateMode && userStore.canEditField(SYSTEM_USER_RESOURCE, 'disabledFlag') ? false : undefined,
      gender: undefined,
      username: undefined,
      phone: undefined,
      roleIdList: [],
      positionId: undefined,
      email: undefined,
      remark: undefined,
    };
  }

  function createEmptyInitialValues(): InitialUserValues {
    return {
      departmentId: undefined,
      realName: undefined,
      disabledFlag: undefined,
      gender: undefined,
      username: undefined,
      phone: undefined,
      roleIdList: [],
      positionId: null,
      email: null,
      remark: null,
    };
  }

  function createEmptyReadonlyDisplay(): ReadonlyDisplayState {
    return {
      departmentName: '',
      positionName: '',
      roleNames: [],
    };
  }

  const form = reactive<UserFormState>(createDefaults(true));
  const { panel, dirty, markSaved, blocked, requestClose, beginSave, savedNotice } = usePanelDraft(form, visible, submitting);
  const writable = computed(() => !blocked.value && userStore.hasPermission(form.id ? 'system:user:update' : 'system:user:add'));
  const initialValues = ref<InitialUserValues>(createEmptyInitialValues());
  const readonlyDisplay = ref<ReadonlyDisplayState>(createEmptyReadonlyDisplay());

  const rules = computed(() => {
    const activeRules: Record<string, Array<Record<string, unknown>>> = {};
    if (canEdit('realName')) {
      activeRules.realName = [
        { required: true, whitespace: true, message: '姓名不能为空' },
        { max: 30, message: '姓名不能大于30个字符', trigger: 'blur' },
      ];
    }
    if (canEdit('phone')) {
      // 专用账号可能未设置手机号。仅允许保留原有空值，新建及已有号码仍必填。
      activeRules.phone = [phoneRule(!form.id || Boolean(initialValues.value.phone))];
    }
    if (canEdit('departmentId')) {
      activeRules.departmentId = [{ required: true, message: '请选择所属部门' }];
    }
    if (canEdit('username')) {
      activeRules.username = [
        { required: true, whitespace: true, message: '登录账号不能为空' },
        { max: 30, message: '登录账号不能大于30个字符', trigger: 'blur' },
      ];
    }
    if (canEdit('disabledFlag')) {
      activeRules.disabledFlag = [
        {
          required: true,
          validator: (_rule: unknown, value: unknown) => (typeof value === 'boolean' ? Promise.resolve() : Promise.reject(new Error('状态不能为空'))),
        },
      ];
    }
    if (canEdit('gender')) {
      activeRules.gender = [
        {
          validator: (_rule: unknown, value: unknown) => {
            if (form.id && initialValues.value.gender !== undefined && (value === undefined || value === null)) {
              return Promise.reject(new Error('性别不能为空'));
            }
            return Promise.resolve();
          },
        },
      ];
    }
    if (canEdit('email')) {
      activeRules.email = [
        {
          trigger: 'blur',
          validator: (_rule: unknown, value?: string | null) => {
            const trimmed = typeof value === 'string' ? value.trim() : '';
            if (!trimmed || EMAIL_PATTERN.test(trimmed)) return Promise.resolve();
            return Promise.reject(new Error('邮箱格式不正确'));
          },
        },
      ];
    }
    if (canEdit('remark')) {
      activeRules.remark = [{ max: 200, message: '备注不能大于200个字符', trigger: 'blur' }];
    }
    return activeRules;
  });

  function getMissingCreateFields(): string[] {
    return REQUIRED_CREATE_FIELDS.filter((item) => !canView(item.fieldCode) || !userStore.canEditField(SYSTEM_USER_RESOURCE, item.fieldCode)).map(
      (item) => item.label
    );
  }

  function applyRowToForm(rowData?: UserVO) {
    duplicateSave.value = false;
    usernameManaged.value = canView('username') && rowData?.usernameManaged === true;
    realNameManaged.value = canView('realName') && rowData?.realNameManaged === true;
    administrator.value = canView('administratorFlag') ? rowData?.administratorFlag : undefined;
    const isCreate = !rowData;
    Object.assign(form, createDefaults(isCreate));
    initialValues.value = createEmptyInitialValues();
    readonlyDisplay.value = createEmptyReadonlyDisplay();
    if (!rowData) {
      return;
    }

    form.id = rowData.id ?? undefined;
    if (canView('departmentId')) {
      form.departmentId = rowData.departmentId ?? undefined;
      initialValues.value.departmentId = rowData.departmentId ?? undefined;
      readonlyDisplay.value.departmentName = rowData.departmentName || '';
    }
    if (canView('realName')) {
      form.realName = rowData.realName ?? undefined;
      initialValues.value.realName = normalizeText(rowData.realName);
    }
    if (canView('disabledFlag')) {
      const value = typeof rowData.disabledFlag === 'boolean' ? rowData.disabledFlag : undefined;
      form.disabledFlag = value;
      initialValues.value.disabledFlag = value;
    }
    if (canView('gender')) {
      const value = typeof rowData.gender === 'number' ? rowData.gender : undefined;
      form.gender = value;
      initialValues.value.gender = value;
    }
    if (canView('username')) {
      form.username = rowData.username ?? undefined;
      initialValues.value.username = normalizeText(rowData.username);
    }
    if (canView('phone')) {
      form.phone = rowData.phone ?? undefined;
      initialValues.value.phone = normalizePhone(rowData.phone) || undefined;
    }
    if (canView('roleIdList')) {
      const roleIds = normalizeUniqueIds(rowData.roleIdList);
      form.roleIdList = [...roleIds];
      initialValues.value.roleIdList = [...roleIds];
      readonlyDisplay.value.roleNames = Array.isArray(rowData.roleNameList) ? [...rowData.roleNameList] : [];
    }
    if (canView('positionId')) {
      form.positionId = rowData.positionId ?? undefined;
      initialValues.value.positionId = normalizeNullableId(rowData.positionId);
      readonlyDisplay.value.positionName = rowData.positionName || '';
    }
    if (canView('email')) {
      form.email = rowData.email ?? undefined;
      initialValues.value.email = normalizeNullableText(rowData.email);
    }
    if (canView('remark')) {
      form.remark = rowData.remark ?? undefined;
      initialValues.value.remark = normalizeNullableText(rowData.remark);
    }
  }

  function reset() {
    applyRowToForm();
    formRef.value?.clearValidate();
  }

  function onClose() {
    roleLoadSeq += 1;
    reset();
    visible.value = false;
  }

  async function queryAllRole() {
    const requiredPermission = form.id ? 'system:user:update' : 'system:user:add';
    if (!canEdit('roleIdList') || !userStore.hasPermission(requiredPermission)) return;
    const seq = ++roleLoadSeq;
    const snapshot = captureSession(userStore.getToken);
    try {
      const res = await roleApi.queryAll();
      if (seq !== roleLoadSeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      roleList.value = res.data || [];
    } catch (error) {
      if (seq !== roleLoadSeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      errorReporter.captureError(error);
    }
  }

  async function showDrawer(rowData?: UserVO) {
    if (visible.value && !(await requestClose())) return;
    if (rowData) {
      if (!userStore.hasPermission('system:user:query') && !userStore.hasPermission('system:user:update')) return;
    } else {
      if (!userStore.hasPermission('system:user:add')) return;
      const missingFields = getMissingCreateFields();
      if (missingFields.length > 0) {
        message.warning(`缺少新增员工必填字段的修改权限：${missingFields.join('、')}`);
        return;
      }
    }
    applyRowToForm(rowData);
    markSaved();
    visible.value = true;
    void nextTick(() => {
      formRef.value?.clearValidate();
      if (canEdit('roleIdList')) {
        void queryAllRole();
      }
    });
  }

  function buildCreatePayload(): UserCreateDTO {
    const payload: UserCreateDTO = {
      departmentId: form.departmentId!,
      realName: normalizeText(form.realName)!,
      username: normalizeText(form.username)!,
      phone: normalizePhone(form.phone)!,
      disabledFlag: Boolean(form.disabledFlag),
    };
    if (canEdit('gender') && typeof form.gender === 'number') {
      payload.gender = form.gender;
    }
    if (canEdit('email')) {
      const email = normalizeNullableText(form.email);
      if (email !== null) payload.email = email;
    }
    if (canEdit('positionId')) {
      const positionId = normalizeNullableId(form.positionId);
      if (positionId !== null) payload.positionId = positionId;
    }
    if (canEdit('roleIdList')) {
      const roleIds = normalizeUniqueIds(form.roleIdList);
      if (roleIds.length > 0) payload.roleIdList = roleIds;
    }
    if (canEdit('remark')) {
      const remark = normalizeNullableText(form.remark);
      if (remark !== null) payload.remark = remark;
    }
    return payload;
  }

  function buildUpdatePayload(): UserUpdateDTO {
    const payload: UserUpdateDTO = {
      id: form.id!,
    };
    if (canEdit('realName')) {
      const next = normalizeText(form.realName);
      if (next !== undefined && next !== initialValues.value.realName) {
        payload.realName = next;
      }
    }
    if (canEdit('phone')) {
      const next = normalizePhone(form.phone) || undefined;
      if (next !== undefined && next !== initialValues.value.phone) {
        payload.phone = next;
      }
    }
    if (canEdit('departmentId')) {
      if (form.departmentId !== undefined && form.departmentId !== initialValues.value.departmentId) {
        payload.departmentId = form.departmentId;
      }
    }
    if (canEdit('username')) {
      const next = normalizeText(form.username);
      if (next !== undefined && next !== initialValues.value.username) {
        payload.username = next;
      }
    }
    if (canEdit('disabledFlag')) {
      if (typeof form.disabledFlag === 'boolean' && form.disabledFlag !== initialValues.value.disabledFlag) {
        payload.disabledFlag = form.disabledFlag;
      }
    }
    if (canEdit('gender')) {
      if (typeof form.gender === 'number' && form.gender !== initialValues.value.gender) {
        payload.gender = form.gender;
      }
    }
    if (canEdit('email')) {
      const next = normalizeNullableText(form.email);
      if (next !== initialValues.value.email) {
        payload.email = next;
      }
    }
    if (canEdit('positionId')) {
      const next = normalizeNullableId(form.positionId);
      if (next !== initialValues.value.positionId) {
        payload.positionId = next;
      }
    }
    if (canEdit('roleIdList')) {
      const next = normalizeUniqueIds(form.roleIdList);
      if (!sameIdSet(next, initialValues.value.roleIdList)) {
        payload.roleIdList = next;
      }
    }
    if (canEdit('remark')) {
      const next = normalizeNullableText(form.remark);
      if (next !== initialValues.value.remark) {
        payload.remark = next;
      }
    }
    return payload;
  }

  async function onSubmit(keepAdding: boolean) {
    if (!writable.value || submitting.value) return;
    const isEdit = Boolean(form.id);
    const requiredPermission = isEdit ? 'system:user:update' : 'system:user:add';
    if (!userStore.hasPermission(requiredPermission)) return;
    if (!isEdit) {
      const missingFields = getMissingCreateFields();
      if (missingFields.length > 0) {
        message.warning(`缺少新增员工必填字段的修改权限：${missingFields.join('、')}`);
        return;
      }
    }

    const snapshot = captureSession(userStore.getToken);
    const state = beginSave();
    submitting.value = true;
    let loadingShown = false;
    try {
      if (canEdit('phone')) {
        form.phone = normalizePhone(form.phone) || undefined;
      }
      try {
        await formRef.value?.validate();
      } catch {
        if (isCurrentSession(snapshot, userStore.getToken)) {
          message.error('参数验证错误，请仔细填写表单数据!');
        }
        return;
      }
      if (!state.current() || !isCurrentSession(snapshot, userStore.getToken) || !userStore.hasPermission(requiredPermission)) {
        return;
      }
      if (isEdit) {
        const updatePayload = buildUpdatePayload();
        if (Object.keys(updatePayload).length <= 1) {
          message.info('未修改任何内容');
          return;
        }
        Loading.show();
        loadingShown = true;
        return await updateUser(updatePayload, snapshot, state);
      } else {
        const missingFields = getMissingCreateFields();
        if (missingFields.length > 0) {
          message.warning(`缺少新增员工必填字段的修改权限：${missingFields.join('、')}`);
          return;
        }
        Loading.show();
        loadingShown = true;
        return await addUser(buildCreatePayload(), snapshot, keepAdding, state);
      }
    } finally {
      submitting.value = false;
      if (loadingShown) {
        Loading.hide();
      }
    }
  }

  function handleSaveFailure(error: unknown, code?: number) {
    duplicateSave.value = code === 30004;
    if (duplicateSave.value) {
      // 复用统一响应层的消息键，避免防重提示和“结果未知”同时出现。
      message.warning({ key: 'request-error', content: duplicateNotice });
    } else if (code === undefined) {
      message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
    }
    errorReporter.captureError(error);
    if (duplicateSave.value || code === undefined || code === 30038 || code === 30002 || code === 30005) {
      blocked.value = true;
      emit('refresh');
    }
  }

  type SaveState = ReturnType<typeof beginSave>;
  async function savedUser(state: SaveState, id?: Id, username?: string) {
    emit('refresh');
    const allowed = () => userStore.hasPermission('system:user:query') && !!userStore.permissionsReady && (!username || canView('username'));
    return state.accept(async () => {
      let savedId = id;
      if (!savedId && username) {
        const { data } = await userApi.queryPage({ keyword: username, pageNum: 1, pageSize: PAGE_SIZE });
        if (!state.current() || !allowed() || !Array.isArray(data?.list) || data.total !== data.list.length) return;
        const matches = (data.list as UserVO[]).filter((row) => row.username === username);
        if (matches.length !== 1) return;
        savedId = matches[0].id;
      }
      if (!savedId) return;
      const { data } = await userApi.detail(savedId);
      const row = data as UserVO | undefined;
      if (row?.id !== savedId || (username && row.username !== username)) return;
      return row;
    }, (row) => {
      applyRowToForm(row);
      formRef.value?.clearValidate();
      if (canEdit('roleIdList')) void queryAllRole();
    }, allowed);
  }

  async function addUser(payload: UserCreateDTO, snapshot: SessionSnapshot, keepAdding: boolean, state: SaveState) {
    try {
      const { data } = await userApi.create(payload);
      if (!state.current() || !isCurrentSession(snapshot, userStore.getToken)) return false;
      message.success('添加成功');
      if (data && userStore.hasPermission('system:user:add')) emit('show-account', canView('username') ? payload.username : undefined, data);
      if (keepAdding && userStore.hasPermission('system:user:add')) {
        reset();
        await nextTick();
        markSaved();
        emit('refresh');
        return true;
      }
      return savedUser(state, undefined, payload.username);
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '员工已创建，但部分会话注销或缓存清理未完成，本次生成的初始密码无法取回；请先完成清理，仍需交付密码时请由有权人员另行重置',
          passwordUnavailable: true,
          mode: 'saved',
        });
        return savedUser(state, undefined, payload.username);
      } else {
        handleSaveFailure(error, failure.code);
      }
    }
  }

  async function updateUser(payload: UserUpdateDTO, snapshot: SessionSnapshot, state: SaveState) {
    try {
      await userApi.update(payload);
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      if (!state.current()) return false;
      message.success('更新成功');
      return savedUser(state, payload.id);
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '员工资料已保存，但部分会话注销或缓存清理未完成',
          mode: 'saved',
        });
        return savedUser(state, payload.id);
      } else {
        handleSaveFailure(error, failure.code);
      }
    }
  }

  defineExpose({ visible, requestClose, showDrawer, onClose });
</script>

<style scoped lang="less">
  .hint {
    margin-top: 5px;
    color: var(--di-subtle);
  }

  .field-readonly-tip {
    margin: 4px 0 0;
    color: var(--di-danger);
    font-size: 12px;
    line-height: 1.4;
  }
</style>
