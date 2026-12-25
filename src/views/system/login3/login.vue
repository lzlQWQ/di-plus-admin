<!--  * 登录  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <div class="login-container">
    <div class="login-layout">
      <div class="brand-panel">
        <img class="brand-mark" :src="config.appearanceMode === 'dark' ? '/brand/mark-white.svg' : '/brand/mark.svg'" alt="" />
        <span>{{ websiteName }}</span>
      </div>
      <div class="login">
        <h1 class="login-title">账号登录</h1>
        <a-form ref="formRef" class="login-form" layout="vertical" :required-mark="false" :model="loginForm" :rules="rules">
          <a-form-item name="username" label="用户名"> <a-input autocomplete="username" v-model:value.trim="loginForm.username" placeholder="请输入用户名" /> </a-form-item>
          <a-form-item name="emailCode" label="邮箱验证码" v-if="emailCodeShowFlag">
            <div class="verification">
              <a-input v-model:value="loginForm.emailCode" autocomplete="one-time-code" placeholder="请输入邮箱验证码" />
              <a-button @click="sendSmsCode" class="code-btn" type="primary" :disabled="emailCodeButtonDisabled"> {{ emailCodeTips }} </a-button>
            </div>
          </a-form-item>
          <a-form-item name="password" label="密码">
            <a-input-password
              v-model:value="loginForm.password"
              autocomplete="current-password"
              :type="showPassword ? 'text' : 'password'"
              placeholder="请输入密码"
            />
          </a-form-item>
          <a-form-item v-if="captchaEnabled" name="captchaCode" label="图形验证码">
            <div class="verification">
            <a-input class="captcha-input" v-model:value.trim="loginForm.captchaCode" placeholder="请输入验证码" />
            <button class="captcha-img" type="button" aria-label="刷新图形验证码" @click="getCaptcha"><img :src="captchaBase64Image" alt="图形验证码" /></button>
            </div>
          </a-form-item>
          <a-form-item> <a-button type="primary" class="btn" :loading="submitting" @click="onLogin">登录</a-button> </a-form-item>
        </a-form>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { message } from 'ant-design-vue';
  import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';
  import { useRouter } from 'vue-router';
  import { dictApi } from '/@/api/support/dict-api'; //--------------------- 登录表单 ---------------------------------
  import { loginApi } from '/@/api/system/login-api';
  import { Loading } from '/@/components/framework/loading';
  import LocalStorageKeyConst from '/@/constants/local-storage-key-const';
  import { LOGIN_DEVICE_ENUM } from '/@/constants/system/login-device-const';
  import { encryptData } from '/@/lib/encrypt';
  import { errorReporter } from '/@/lib/error-reporter';
  import {
    captureSession,
    getCurrentLoginStamp,
    getSessionGeneration,
    isCurrentSession,
    isStaleSessionError,
    rotateLoginStamp,
  } from '/@/lib/session-response';
  import { buildRoutes } from '/@/router/index';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { useUserStore } from '/@/store/modules/system/user';
  import { localSave } from '/@/utils/local-util';
  const config = useAppConfigStore();
  const websiteName = computed(() => config.websiteName);
  // 开发和测试环境免图形验证码，预发和生产构建仍启用校验。
  const captchaEnabled = !import.meta.env.DEV && import.meta.env.MODE !== 'test';
  const loginForm = reactive({ username: '', emailCode: '', password: '', captchaCode: '', captchaUuid: '', loginDevice: LOGIN_DEVICE_ENUM.PC.value });
  const rules = {
    username: [{ required: true, message: '用户名不能为空' }],
    password: [{ required: true, message: '密码不能为空' }],
    captchaCode: [{ required: captchaEnabled, message: '验证码不能为空' }],
  };
  const showPassword = ref(false);
  const router = useRouter();
  const formRef = ref();
  onMounted(() => {
    document.onkeyup = (e) => {
      if (e.key === 'Enter' && !e.isComposing && !(e.target instanceof HTMLButtonElement)) {
        onLogin();
      }
    };
  });
  let isUnmounted = false;
  let loginAttemptSeq = 0;
  onUnmounted(() => {
    isUnmounted = true;
    document.onkeyup = null;
    stopRefreshCaptchaInterval();
    if (countDownTimer) clearInterval(countDownTimer);
  }); //登录
  const submitting = ref(false);
  async function onLogin() {
    if (submitting.value) return;
    submitting.value = true;
    try {
      await formRef.value.validate();
    } catch {
      submitting.value = false;
      return;
    }
    const attemptId = ++loginAttemptSeq;
    const attemptGeneration = getSessionGeneration();
    const attemptStamp = getCurrentLoginStamp();
    const loginSnapshot = { token: '', generation: attemptGeneration, loginStamp: attemptStamp };
    Loading.show();
    try {
      const res = await loginApi.login(
        { ...loginForm, password: encryptData(loginForm.password) },
        { sessionSnapshot: loginSnapshot }
      );
      if (
        isUnmounted ||
        attemptId !== loginAttemptSeq ||
        getSessionGeneration() !== attemptGeneration ||
        getCurrentLoginStamp() !== attemptStamp
      ) {
        return;
      }
      stopRefreshCaptchaInterval();
      const nextLoginStamp = rotateLoginStamp();
      localSave(LocalStorageKeyConst.USER_TOKEN, res.data.token);
      useUserStore().setUserLoginInfo(res.data, { loginStamp: nextLoginStamp, newLogin: true });
      buildRoutes();
      const activeSnapshot = captureSession();
      if (useUserStore().hasPermission('support:dict:query')) {
        try {
          const dictRes = await dictApi.queryDataList();
          if (isCurrentSession(activeSnapshot)) {
            useDictStore().initData(dictRes.data);
          }
        } catch (error) {
          if (!isStaleSessionError(error)) {
            errorReporter.captureError(error);
          }
        }
      }
      if (!isCurrentSession(activeSnapshot)) return;
      message.success('登录成功');
      await router.push('/home');
    } catch (error) {
      if (!isStaleSessionError(error)) {
        loginForm.captchaCode = '';
        void getCaptcha();
        errorReporter.captureError(error);
      }
    } finally {
      submitting.value = false;
      Loading.hide();
    }
  } //--------------------- 验证码 ---------------------------------
  const captchaBase64Image = ref('');
  async function getCaptcha() {
    // 统一阻止初始化、登录失败和定时刷新在开发和测试环境请求验证码。
    if (!captchaEnabled) {
      return;
    }
    try {
      let captchaResult = await loginApi.queryCaptcha();
      captchaBase64Image.value = captchaResult.data.captchaBase64Image;
      loginForm.captchaUuid = captchaResult.data.captchaUuid;
      beginRefreshCaptchaInterval(captchaResult.data.expireSeconds);
    } catch (e) {
      console.log(e);
    }
  }
  let refreshCaptchaInterval: ReturnType<typeof setInterval> | null = null;
  function beginRefreshCaptchaInterval(expireSeconds: number) {
    if (refreshCaptchaInterval === null) {
      refreshCaptchaInterval = setInterval(getCaptcha, (expireSeconds - 5) * 1000);
    }
  }
  function stopRefreshCaptchaInterval() {
    if (refreshCaptchaInterval != null) {
      clearInterval(refreshCaptchaInterval);
      refreshCaptchaInterval = null;
    }
  }
  onMounted(() => {
    getCaptcha();
    getTwoFactorLoginFlag();
  }); //--------------------- 邮箱验证码 ---------------------------------
  const emailCodeShowFlag = ref(false);
  let emailCodeTips = ref('获取邮箱验证码');
  let emailCodeButtonDisabled = ref(false); // 定时器
  let countDownTimer: ReturnType<typeof setInterval> | null = null; // 开始倒计时
  function runCountDown() {
    emailCodeButtonDisabled.value = true;
    let countDown = 60;
    emailCodeTips.value = `${countDown}秒后重新获取`;
    countDownTimer = setInterval(() => {
      if (countDown > 1) {
        countDown--;
        emailCodeTips.value = `${countDown}秒后重新获取`;
      } else {
        if (countDownTimer) clearInterval(countDownTimer);
        emailCodeButtonDisabled.value = false;
        emailCodeTips.value = '获取验证码';
      }
    }, 1000);
  } // 获取双因子登录标识
  async function getTwoFactorLoginFlag() {
    try {
      let result = await loginApi.queryTwoFactorFlag();
      emailCodeShowFlag.value = result.data;
    } catch (e) {
      errorReporter.captureError(e);
    }
  } // 发送邮箱验证码
  async function sendSmsCode() {
    try {
      Loading.show();
      await loginApi.sendEmailCode(loginForm.username);
      message.success('验证码发送成功!请登录邮箱查看验证码~');
      runCountDown();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }
</script>
<style lang="less" scoped>
  @import './login.less';
</style>
