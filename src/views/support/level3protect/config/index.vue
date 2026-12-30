<!--  * 三级等保配置  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-alert class="margin-bottom10" closable type="info" show-icon message="请按公司安全规范核对配置，修改前确认适用范围。" />
  <!---------- 三级等保配置表单 begin ----------->
  <a-card title="三级等保配置" v-if="user.hasPermission('support:protect:query')">
    <template #extra>
      <a-button v-if="loadFailed" :disabled="busy || visible" @click="getConfig">重新读取</a-button>
      <a-button v-else type="primary" :disabled="busy || visible || !ready" @click="show">详情</a-button>
    </template>
    <a-alert v-if="loadFailed" type="warning" message="无法确认当前安全配置，请重新读取。" show-icon />
    <a-empty v-else-if="ready && !configured" description="当前未配置三级等保" />
    <a-descriptions v-else-if="ready" :column="{ xs: 1, sm: 1, md: 2 }">
      <a-descriptions-item v-for="(label, key) in labels" :key="key" :label="label">
        {{ typeof saved[key] === 'boolean' ? (saved[key] ? '开启' : '关闭') : saved[key] }}
      </a-descriptions-item>
    </a-descriptions>
    <RecordPanel
      ref="panel"
      title="三级等保配置"
      v-model:open="visible"
      :draft="form"
      :dirty="savedWithoutRead ? false : undefined"
      :change-labels="labels"
      :save-changes="writable ? onSubmit : undefined"
      :busy="busy"
    >
      <a-alert v-if="notice" type="warning" :message="notice" show-icon />
      <a-form
        :model="form"
        :disabled="!writable || busy"
        :rules="rules"
        ref="formRef"
        layout="vertical"
        autocomplete="off"
      >
        <a-form-item
          label="配置双因子登录模式"
          name="twoFactorLoginEnabled"
          extra="在用户登录时，需要同时提供用户名和密码以及其他形式的身份验证信息，例如短信验证码等"
        >
          <a-switch v-model:checked="form.twoFactorLoginEnabled" checked-children="开启 " un-checked-children="关闭 " />
        </a-form-item>
        <a-form-item
          label="最大连续登录失败次数"
          extra="连续登录失败超过一定次数，则需要锁定；默认5次；0则不锁定；"
          name="loginFailMaxTimes"
        >
          <a-input-number :min="0" :max="10" v-model:value="form.loginFailMaxTimes" placeholder="最大连续登录失败次数" addon-after="次" />
        </a-form-item>
        <a-form-item
          name="loginFailLockMinutes"
          label="连续登录失败锁定分钟"
          extra="连续登录失败锁定的时间；默认30分钟，0则不锁定"
        >
          <a-input-number :min="0" v-model:value="form.loginFailLockMinutes" placeholder="连续登录失败锁定时分钟" addon-after="分钟" />
        </a-form-item>
        <a-form-item
          name="loginActiveTimeoutMinutes"
          label="登录后无操作自动退出的分钟"
          extra="如：登录1小时没操作自动退出当前登录状态；默认30分钟"
        >
          <a-input-number :min="-1" v-model:value="form.loginActiveTimeoutMinutes" placeholder="登录后无操作自动退出的分钟" addon-after="分钟" />
        </a-form-item>
        <a-form-item
          label="开启密码复杂度"
          name="passwordComplexityEnabled"
          extra="密码长度为8-20位且必须包含字母、数字、特殊符号（如：@#$%^&*()_+-=）等三种字符"
        >
          <a-switch v-model:checked="form.passwordComplexityEnabled" checked-children="开启 " un-checked-children="关闭 " />
        </a-form-item>
        <a-form-item name="regularChangePasswordMonths" label="定期修改密码时间间隔" extra="定期修改密码时间间隔，默认3个月">
          <a-input-number :min="-1" :max="6" v-model:value="form.regularChangePasswordMonths" placeholder="定期修改密码时间间隔" addon-after="月" />
        </a-form-item>
        <a-form-item
          name="regularChangePasswordNotAllowRepeatTimes"
          label="定期修改密码不允许重复次数"
          extra="定期修改密码不允许重复次数，默认：3次以内密码不能相同"
        >
          <a-input-number
            :min="-1"
            :max="6"
            v-model:value="form.regularChangePasswordNotAllowRepeatTimes"
            placeholder="相同密码不允许重复次数"
            addon-after="次"
          />
        </a-form-item>
        <a-form-item
          label="文件安全检测"
          name="fileDetectFlag"
          extra="对文件类型、恶意文件进行检测；（具体请看后端： SecurityFileService 类 checkFile 方法 ）"
        >
          <a-switch v-model:checked="form.fileDetectFlag" checked-children="开启 " un-checked-children="关闭 " />
        </a-form-item>
        <a-form-item name="maxUploadFileSizeMb" label="上传文件大小限制" extra="上传文件大小限制，默认 50 mb ( 0 表示不限制)">
          <a-input-number :min="0" v-model:value="form.maxUploadFileSizeMb" placeholder="上传文件大小限制" addon-after="mb(兆)" />
        </a-form-item>
      </a-form>
      <template #footer="{ close }">
        <a-space wrap>
          <a-button :disabled="busy" @click="close()">{{ writable ? '取消' : '关闭' }}</a-button>
          <template v-if="writable">
            <a-button type="primary" :loading="busy" :disabled="configured && !changed" @click="onSubmit">保存配置</a-button>
            <a-button :disabled="busy" @click="reset">恢复三级等保默认配置</a-button>
            <a-button :disabled="busy" danger @click="clear">清除所有配置</a-button>
          </template>
        </a-space>
      </template>
    </RecordPanel>
  </a-card>
  <!---------- 请求参数加密 end ----------->
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { captureSession, getSessionGeneration, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { level3ProtectApi } from '/@/api/support/level3-protect-api';
  import { Loading } from '/@/components/framework/loading/index';
  import { errorReporter } from '/@/lib/error-reporter';
  import { message, Modal } from 'ant-design-vue'; // 三级等保的默认值
  const protectDefaultValues = {
    // 连续登录失败次数则锁定
    loginFailMaxTimes: 5, // 连续登录失败锁定分钟
    loginFailLockMinutes: 30, // 最低活跃时间分钟
    loginActiveTimeoutMinutes: 30, // 密码复杂度
    passwordComplexityEnabled: true, // 定期修改密码时间间隔 月份
    regularChangePasswordMonths: 3, // 定期修改密码不允许重复次数，默认：3次以内密码不能相同
    regularChangePasswordNotAllowRepeatTimes: 3, // 开启双因子登录
    twoFactorLoginEnabled: true, // 文件检测，默认：不开启
    fileDetectFlag: true, // 文件大小限制，单位 mb ，(默认：50 mb)
    maxUploadFileSizeMb: 50,
  }; // 三级等保的不保护的默认值
  const noProtectDefaultValues = {
    // 连续登录失败次数则锁定
    loginFailMaxTimes: 0, // 连续登录失败锁定分钟
    loginFailLockMinutes: 0, // 最低活跃时间分钟
    loginActiveTimeoutMinutes: 0, // 密码复杂度
    passwordComplexityEnabled: false, // 定期修改密码时间间隔 月份
    regularChangePasswordMonths: 0, // 定期修改密码不允许重复次数，
    regularChangePasswordNotAllowRepeatTimes: 0, // 开启双因子登录
    twoFactorLoginEnabled: false, // 文件大小限制，单位 mb ，
    maxUploadFileSizeMb: 0,
  }; // 三级等保配置表单
  const form = reactive({ ...protectDefaultValues });
  const saved = reactive({ ...protectDefaultValues });
  const labels: Record<keyof typeof saved, string> = {
    twoFactorLoginEnabled: '双因子登录',
    loginFailMaxTimes: '最大连续登录失败次数',
    loginFailLockMinutes: '失败锁定时间（分钟）',
    loginActiveTimeoutMinutes: '无操作自动退出（分钟）',
    passwordComplexityEnabled: '密码复杂度',
    regularChangePasswordMonths: '定期修改密码（月）',
    regularChangePasswordNotAllowRepeatTimes: '不允许重复次数',
    fileDetectFlag: '文件安全检测',
    maxUploadFileSizeMb: '文件大小限制（MB）',
  };
  const user = useUserStore();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const visible = ref(false);
  const ready = ref(false);
  const configured = ref(false);
  const busy = ref(false);
  const loadFailed = ref(false);
  const notice = ref('');
  const savedWithoutRead = ref(false);
  const keys = Object.keys(labels) as (keyof typeof labels)[];
  const changed = computed(() => keys.some((key) => form[key] !== saved[key]));
  const mayView = () => user.hasPermission('support:protect:query');
  const mayWrite = () => user.hasPermission('support:protect:update');
  const writable = computed(() => !notice.value && ready.value && mayView() && mayWrite());
  let sequence = 0;
  let confirmClear: ReturnType<typeof Modal.confirm> | undefined;

  function invalidate() {
    ++sequence;
    confirmClear?.destroy();
    confirmClear = undefined;
  }
  watch(visible, invalidate, { flush: 'sync' });
  onBeforeUnmount(invalidate);
  watch([getSessionGeneration, mayView, mayWrite], () => {
    invalidate();
    visible.value = false;
    Object.assign(form, protectDefaultValues);
    Object.assign(saved, protectDefaultValues);
    configured.value = ready.value = false;
    loadFailed.value = true;
  }, { flush: 'sync' });
  function show() {
    if (visible.value || busy.value || !ready.value || !user.hasPermission('support:protect:query')) return;
    notice.value = '';
    savedWithoutRead.value = false;
    Object.assign(form, saved);
    visible.value = true;
  }
  const rules = {
    loginFailMaxTimes: [{ required: true, message: '请输入 最大连续登录失败次数' }],
    loginFailLockMinutes: [{ required: true, message: '请输入 连续登录失败锁定分钟' }],
    loginActiveTimeoutMinutes: [{ required: true, message: '请输入 最低活跃时间分钟' }],
    regularChangePasswordMonths: [{ required: true, message: '请输入 定期修改密码时间间隔' }],
    regularChangePasswordNotAllowRepeatTimes: [{ required: true, message: '请输入 定期修改密码时间间隔' }],
    maxUploadFileSizeMb: [{ required: true, message: '请输入 上传文件大小限制' }],
  }; //获取配置
  function applyConfig(raw: string) {
    const data = JSON.parse(raw);
    // 只接收约定的配置项，不用默认值代替服务端缺失的安全策略。
    const next = { ...protectDefaultValues };
    for (const key of keys) {
      const value = data?.[key];
      if (typeof next[key] === 'boolean' ? typeof value !== 'boolean' : !Number.isSafeInteger(value)) {
        throw new Error('不完整的三级等保配置');
      }
      Object.assign(next, { [key]: value });
    }
    Object.assign(saved, next);
    Object.assign(form, next);
    configured.value = true;
    ready.value = true;
    loadFailed.value = false;
  }

  async function getConfig() {
    if (busy.value || visible.value || !mayView()) return;
    const session = captureSession();
    const seq = ++sequence;
    busy.value = true;
    Loading.show();
    try {
      const res = await level3ProtectApi.queryConfig();
      if (seq !== sequence || !isCurrentSession(session) || !mayView()) return;
      if (!res.data) {
        loadFailed.value = false;
        configured.value = false;
        ready.value = true;
        message.warn('当前未配置三级等保');
        return;
      }
      applyConfig(res.data);
    } catch (e) {
      if (seq !== sequence || !isCurrentSession(session)) return;
      loadFailed.value = true;
      errorReporter.captureError(e);
    } finally {
      busy.value = false;
      Loading.hide();
    }
  }
  onMounted(getConfig);
  const formRef = ref();

  async function onSubmit() {
    if (busy.value || !writable.value || !visible.value || (configured.value && !changed.value)) return false;
    const session = captureSession();
    const seq = sequence;
    const current = () => seq === sequence && visible.value && isCurrentSession(session) && mayView();
    const restore = panel.value?.captureScroll?.();
    let committed = false;
    busy.value = true;
    try {
      try {
        await formRef.value.validate();
      } catch {
        if (current()) message.error('参数验证错误，请仔细填写表单数据!');
        return false;
      }
      if (!current() || !mayWrite()) return false;
      await level3ProtectApi.update({ ...form });
      committed = true;
      if (!current()) return false;
      const result = await level3ProtectApi.queryConfig();
      if (!current()) return false;
      applyConfig(result.data);
      await nextTick();
      if (!current()) return false;
      formRef.value?.clearValidate?.();
      panel.value?.resetChanges?.();
      message.success('三级等保配置已保存');
      return true;
    } catch (error) {
      if (!current()) return false;
      const { code } = readSaveFailure(error);
      if (committed) {
        notice.value = '安全配置已保存，未能确认最新值，请关闭后重新读取。';
        savedWithoutRead.value = true;
      } else if (code === 30004) {
        notice.value = '已拦截重复提交，请等待上次保存完成后重新读取。';
      } else if (code === undefined) {
        notice.value = '保存结果尚未确认，请关闭后重新读取，避免重复提交。';
      } else if ([30002, 30005, 30038].includes(code)) {
        notice.value = '配置或权限已变化，请关闭后重新读取。';
      }
      if (notice.value) {
        ready.value = false;
        loadFailed.value = true;
      }
      if (code === 30005) {
        Object.assign(saved, protectDefaultValues);
        Object.assign(form, protectDefaultValues);
      }
      errorReporter.captureError(error);
      return false;
    } finally {
      busy.value = false;
      await nextTick();
      if (current()) await restore?.();
    }
  }
  function reset() {
    if (busy.value || !writable.value) return;
    Object.assign(form, protectDefaultValues);
  }
  function clear() {
    if (busy.value || !writable.value || confirmClear) return;
    const session = captureSession();
    const seq = sequence;
    confirmClear = Modal.confirm({
      title: '清除三级等保配置？',
      content: '清除并保存后将关闭相关安全保护，请确认。',
      okText: '清除并保存',
      okType: 'danger',
      onOk() {
        if (seq !== sequence || !isCurrentSession(session) || !writable.value || !visible.value || busy.value) return;
        Object.assign(form, noProtectDefaultValues);
        return onSubmit();
      },
      afterClose() {
        if (seq === sequence) confirmClear = undefined;
      },
      cancelText: '取消',
    });
  }
</script>
