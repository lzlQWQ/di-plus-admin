<!--  * 三级等保配置  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-alert closable>
    <template v-slot:message> <h4>三级等保：</h4> </template>
    <template v-slot:description>
      <pre>
  1.三级等保是中国国家等级保护认证中的最高级别认证，该认证包含了五个等级保护安全技术要求和五个安全管理要求，共涉及测评分类73类，要求非常严格。  2.三级等保是地市级以上国家机关、重要企事业单位需要达成的认证，在金融行业中，可以看作是除了银行机构以外最高级别的信息安全等级保护。  3.具体要求请依据公司安全规范文档执行。</pre
      >
    </template>
  </a-alert>
  <br />
  <!---------- 三级等保配置表单 begin ----------->
  <a-card title="三级等保配置" v-if="user.hasPermission('support:protect:query')">
    <template #extra>
      <a-button type="primary" :disabled="busy || visible || !ready" @click="show">详情</a-button>
    </template>
    <a-empty v-if="ready && !configured" description="当前未配置三级等保" />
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
      :change-labels="labels"
      :save-changes="writable ? onSubmit : undefined"
      :busy="busy"
    >
      <a-form
        :model="form"
        :disabled="!writable || busy"
        :rules="rules"
        ref="formRef"
        style="width: 100%"
        :label-col="{ span: 6 }"
        :wrapper-col="{ span: 18 }"
        autocomplete="off"
        class="query-form"
      >
        <a-form-item
          label="配置双因子登录模式"
          name="twoFactorLoginEnabled"
          class="query-form-item"
          extra="在用户登录时，需要同时提供用户名和密码以及其他形式的身份验证信息，例如短信验证码等"
        >
          <a-switch v-model:checked="form.twoFactorLoginEnabled" checked-children="开启 " un-checked-children="关闭 " />
        </a-form-item>
        <a-form-item
          label="最大连续登录失败次数"
          class="query-form-item"
          extra="连续登录失败超过一定次数，则需要锁定；默认5次；0则不锁定；"
          name="loginFailMaxTimes"
        >
          <a-input-number :min="0" :max="10" v-model:value="form.loginFailMaxTimes" placeholder="最大连续登录失败次数" addon-after="次" />
        </a-form-item>
        <a-form-item
          name="loginFailLockMinutes"
          label="连续登录失败锁定分钟"
          class="query-form-item"
          extra="连续登录失败锁定的时间；默认30分钟，0则不锁定"
        >
          <a-input-number :min="0" v-model:value="form.loginFailLockMinutes" placeholder="连续登录失败锁定时分钟" addon-after="分钟" />
        </a-form-item>
        <a-form-item
          name="loginActiveTimeoutMinutes"
          label="登录后无操作自动退出的分钟"
          class="query-form-item"
          extra="如：登录1小时没操作自动退出当前登录状态；默认30分钟"
        >
          <a-input-number :min="-1" v-model:value="form.loginActiveTimeoutMinutes" placeholder="登录后无操作自动退出的分钟" addon-after="分钟" />
        </a-form-item>
        <a-form-item
          label="开启密码复杂度"
          name="passwordComplexityEnabled"
          class="query-form-item"
          extra="密码长度为8-20位且必须包含字母、数字、特殊符号（如：@#$%^&*()_+-=）等三种字符"
        >
          <a-switch v-model:checked="form.passwordComplexityEnabled" checked-children="开启 " un-checked-children="关闭 " />
        </a-form-item>
        <a-form-item name="regularChangePasswordMonths" label="定期修改密码时间间隔" class="query-form-item" extra="定期修改密码时间间隔，默认3个月">
          <a-input-number :min="-1" :max="6" v-model:value="form.regularChangePasswordMonths" placeholder="定期修改密码时间间隔" addon-after="月" />
        </a-form-item>
        <a-form-item
          name="regularChangePasswordNotAllowRepeatTimes"
          label="定期修改密码不允许重复次数"
          class="query-form-item"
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
          class="query-form-item"
          extra="对文件类型、恶意文件进行检测；（具体请看后端： SecurityFileService 类 checkFile 方法 ）"
        >
          <a-switch v-model:checked="form.fileDetectFlag" checked-children="开启 " un-checked-children="关闭 " />
        </a-form-item>
        <a-form-item name="maxUploadFileSizeMb" label="上传文件大小限制" class="query-form-item" extra="上传文件大小限制，默认 50 mb ( 0 表示不限制)">
          <a-input-number :min="0" v-model:value="form.maxUploadFileSizeMb" placeholder="上传文件大小限制" addon-after="mb(兆)" />
        </a-form-item>
        <br />
      </a-form>
      <template #footer="{ close }">
        <a-space wrap>
          <a-button :disabled="busy" @click="close()">{{ writable ? '取消' : '关闭' }}</a-button>
          <template v-if="writable">
            <a-button type="primary" :loading="busy" @click="onSubmit">保存配置</a-button>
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
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { computed, onMounted, reactive, ref } from 'vue';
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
  const writable = computed(() => ready.value && user.hasPermission('support:protect:query') && user.hasPermission('support:protect:update'));
  function show() {
    if (visible.value || busy.value || !ready.value || !user.hasPermission('support:protect:query')) return;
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
  async function getConfig() {
    if (!useUserStore().hasPermission('support:protect:query')) return;
    Loading.show();
    try {
      const session = captureSession();
      const res = await level3ProtectApi.queryConfig();
      if (!isCurrentSession(session) || !user.hasPermission('support:protect:query')) return;
      if (!res.data) {
        ready.value = true;
        message.warn('当前未配置三级等保');
        return;
      }
      let json = JSON.parse(res.data);
      form.loginFailMaxTimes = json.loginFailMaxTimes;
      form.loginFailLockMinutes = json.loginFailLockMinutes;
      form.loginActiveTimeoutMinutes = json.loginActiveTimeoutMinutes;
      form.passwordComplexityEnabled = json.passwordComplexityEnabled;
      form.regularChangePasswordMonths = json.regularChangePasswordMonths;
      form.regularChangePasswordNotAllowRepeatTimes = json.regularChangePasswordNotAllowRepeatTimes;
      form.twoFactorLoginEnabled = json.twoFactorLoginEnabled;
      form.maxUploadFileSizeMb = json.maxUploadFileSizeMb;
      form.fileDetectFlag = json.fileDetectFlag;
      Object.assign(saved, form);
      configured.value = true;
      ready.value = true;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }
  onMounted(getConfig);
  const formRef = ref(); // 提交修改
  async function onSubmit() {
    if (busy.value || !writable.value || !visible.value) return;
    const session = captureSession();
    busy.value = true;
    try {
      try {
        await formRef.value.validate();
      } catch {
        message.error('参数验证错误，请仔细填写表单数据!');
        return;
      }
      if (!isCurrentSession(session) || !writable.value) return;
      const res = await level3ProtectApi.update({ ...form });
      if (!isCurrentSession(session)) return;
      Object.assign(saved, form);
      configured.value = true;
      visible.value = false;
      message.success(res.msg);
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      busy.value = false;
    }
  }
  function reset() {
    if (busy.value || !writable.value) return;
    Object.assign(form, protectDefaultValues);
  }
  function clear() {
    if (busy.value || !writable.value) return;
    const session = captureSession();
    Modal.confirm({
      title: '清除三级等保配置？',
      content: '清除并保存后将关闭相关安全保护，请确认。',
      okText: '清除并保存',
      okType: 'danger',
      onOk() {
        if (!isCurrentSession(session) || !writable.value || !visible.value || busy.value) return;
        Object.assign(form, noProtectDefaultValues);
        return onSubmit();
      },
      cancelText: '取消',
    });
  }
</script>
