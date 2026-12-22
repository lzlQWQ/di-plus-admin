<!--
  * 员工下拉选择框
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <a-select
    v-model:value="selectValue"
    :style="`width: ${width}`"
    :placeholder="props.placeholder"
    :show-search="true"
    :allow-clear="true"
    :size="size"
    @change="onChange"
  >
    <a-select-option v-for="item in userList" :key="item.id" :value="item.id">
      {{ formatOptionLabel(item) }}
    </a-select-option>
  </a-select>
</template>
<script setup lang="ts">
  import type { SelectProps, SelectValue } from 'ant-design-vue/es/select';
  import { onMounted, ref, watch, type PropType } from 'vue';
  import { userApi } from '/@/api/system/user-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  interface UserOptionItem {
    id: Id;
    realName?: string;
    departmentName?: string;
  }

  const SYSTEM_USER_RESOURCE = 'systemUser';
  const userStore = useUserStore();

  const props = defineProps({
    // 后端人员主键以字符串返回，保留已有数字值和数组调用兼容。
    value: [String, Number, Array] as PropType<SelectValue>,
    placeholder: { type: String, default: '请选择' },
    width: { type: String, default: '100%' },
    size: { type: String as PropType<SelectProps['size']>, default: 'middle' },
    roleId: { type: [String, Number], default: null },
    disabledFlag: { type: [Number, Boolean], default: null },
  });

  const emit = defineEmits<{
    'update:value': [value: SelectValue];
    change: [value: SelectValue];
  }>();

  const userList = ref<UserOptionItem[]>([]);
  let querySeq = 0;

  function canViewField(fieldCode: string): boolean {
    return Boolean(userStore.permissionsReady) && userStore.canViewField(SYSTEM_USER_RESOURCE, fieldCode);
  }

  function formatOptionLabel(item: UserOptionItem): string {
    const name = canViewField('realName') && item.realName ? item.realName : '';
    const dept = canViewField('departmentId') && item.departmentName ? item.departmentName : '';
    if (name && dept) return `${name}（${dept}）`;
    if (name) return name;
    if (dept) return `${item.id}（${dept}）`;
    return item.id;
  }

  async function query() {
    if (!userStore.hasPermission('system:user:query')) {
      userList.value = [];
      return;
    }
    const seq = ++querySeq;
    const snapshot = captureSession(userStore.getToken);
    try {
      const params: Record<string, unknown> = {};
      if (props.roleId) {
        params.roleId = props.roleId;
      }
      if (props.disabledFlag !== null && props.disabledFlag !== undefined) {
        params.disabledFlag = props.disabledFlag;
      }
      const resp = await userApi.queryAll(params);
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      userList.value = resp.data || [];
    } catch (e) {
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      errorReporter.captureError(e);
    }
  }

  onMounted(query);

  const selectValue = ref<SelectValue>(props.value);
  watch(
    () => props.value,
    (newValue) => {
      selectValue.value = newValue;
    }
  );

  function onChange(value: SelectValue) {
    emit('update:value', value);
    emit('change', value);
  }
</script>
