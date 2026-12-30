<template>
  <RecordPanel
    ref="panel"
    :navigation="navigation"
    :draft="draft"
    :save-changes="allowed ? save : undefined"
    :change-labels="{ options: '可选条数', defaultSize: '默认每页条数' }"
    title="分页设置"
    v-model:open="visible"
    :busy="busy"
    :dirty="dirty"
  >
    <a-alert v-if="notice" :message="notice" type="warning" show-icon />
    <a-form :disabled="!allowed || busy" layout="vertical" :model="draft">
      <a-form-item name="options" label="可选条数" extra="输入 1 至 500 的整数后按回车添加，点击标签上的 × 移除。">
        <a-select
          v-model:value="draft.options"
          mode="tags"
          :token-separators="[',', '，', ' ']"
          placeholder="添加每页条数"
          :disabled="busy || !allowed"
        />
      </a-form-item>
      <a-form-item name="defaultSize" label="默认每页条数">
        <a-select v-model:value="draft.defaultSize" :options="choices" :disabled="busy || !allowed" />
      </a-form-item>
      <a-alert v-if="!valid" type="warning" show-icon message="请保留至少一个有效选项，并从中选择默认条数。" />
    </a-form>
    <template #footer="{ close }">
      <a-button :disabled="busy" @click="close()">{{ allowed ? '取消' : '关闭' }}</a-button>
      <a-button v-if="allowed" type="primary" :loading="busy" :disabled="!valid || !dirty" @click="save">保存</a-button>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { configApi } from '/@/api/support/config-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, applyPageSettings, type PageSettings } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { isConfigId, readSavedConfig } from '../saved-config';
  import { captureSession, getSessionGeneration, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  defineProps<{ navigation?: RecordNavigation }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const emit = defineEmits(['saved']);
  const configKey = 'page_settings';
  const visible = ref(false);
  const busy = ref(false);
  const id = ref<string>();
  const user = useUserStore();
  const draft = reactive({ options: [] as string[], defaultSize: undefined as number | undefined });
  const initial = ref('');
  const notice = ref('');
  const dirty = computed(() => initial.value !== JSON.stringify(draft));
  const mayView = () => user.hasPermission('support:config:query');
  const authorized = () => mayView() && user.hasPermission(id.value ? 'support:config:update' : 'support:config:add');
  const allowed = computed(() => !notice.value && authorized());
  let opening = 0;
  const choices = computed(() =>
    draft.options
      .filter((n) => /^[1-9]\d{0,2}$/.test(n) && Number(n) <= 500)
      .map(Number)
      .sort((a, b) => a - b)
      .map((value) => ({ value, label: value + ' 条' }))
  );
  const valid = computed(() => new Set(draft.options).size === draft.options.length && choices.value.length === draft.options.length && choices.value.some((item) => item.value === draft.defaultSize));
  watch(choices, (items) => {
    if (!items.some((item) => item.value === draft.defaultSize)) draft.defaultSize = undefined;
  });
  function fill(policy: PageSettings) {
    if (!Array.isArray(policy?.options) || !policy.options.includes(policy.defaultSize)
      || policy.options.some((n) => !Number.isInteger(n) || n < 1 || n > 500)
      || new Set(policy.options).size !== policy.options.length) throw new Error('分页设置格式不正确');
    draft.options = [...policy.options].sort((a, b) => a - b).map(String);
    draft.defaultSize = policy.defaultSize;
    initial.value = JSON.stringify(draft);
  }
  function clear() {
    id.value = undefined;
    draft.options = [];
    draft.defaultSize = undefined;
    initial.value = JSON.stringify(draft);
  }
  onBeforeUnmount(() => ++opening);
  watch([getSessionGeneration, mayView], () => {
    ++opening;
    clear();
    notice.value = '登录状态或权限已变化，请关闭后重新核对。';
  }, { flush: 'sync' });
  async function show() {
    if (visible.value || busy.value || !mayView()) return;
    const session = captureSession();
    const seq = ++opening;
    busy.value = true;
    clear();
    notice.value = '';
    try {
      const { data } = await configApi.queryByKey(configKey);
      if (seq !== opening || !isCurrentSession(session) || !mayView()) return;
      if (data && (!isConfigId(data.id) || data.configKey !== configKey)) throw new Error('分页设置标识不匹配');
      id.value = data?.id;
      fill(data ? JSON.parse(data.configValue) : { defaultSize: PAGE_SIZE, options: PAGE_SIZE_OPTIONS.map(Number) });
      visible.value = true;
    } catch (e) {
      if (seq === opening && isCurrentSession(session)) {
        message.error('无法读取分页设置，请重新打开。');
        errorReporter.captureError(e);
      }
    } finally {
      busy.value = false;
    }
  }

  async function save() {
    if (!visible.value || !allowed.value || !authorized() || busy.value || !valid.value || !draft.defaultSize || !dirty.value) return false;
    const session = captureSession();
    const seq = opening;
    const current = () => seq === opening && visible.value && isCurrentSession(session);
    const settings = { defaultSize: draft.defaultSize, options: choices.value.map((item) => item.value) };
    const payload = { configKey, configName: '列表分页设置', configValue: JSON.stringify(settings), remark: '全系统默认每页条数及可选范围' };
    const restore = panel.value?.captureScroll?.();
    let target = id.value;
    let saved = false;
    busy.value = true;
    try {
      if (target) await configApi.update({ ...payload, id: target });
      else target = (await configApi.create(payload))?.data;
      saved = true;
      if (!current()) return false;
      if (!mayView() || !isConfigId(target)) {
        if (!mayView()) clear();
        notice.value = '分页设置已保存，无法核对最新配置，请关闭后重新打开。';
        return false;
      }
      id.value = target;
      const result = await readSavedConfig(target, configKey);
      if (!current()) return false;
      if (!mayView() || id.value !== target || notice.value) {
        clear();
        notice.value = '分页设置已保存，权限已变化，请关闭后重新核对。';
        return false;
      }
      const policy: PageSettings = JSON.parse(result.configValue);
      fill(policy);
      applyPageSettings(policy);
      await nextTick();
      if (!current() || !mayView()) return false;
      panel.value?.resetChanges?.();
      message.success('分页设置已保存');
      return true;
    } catch (e) {
      if (!current()) return false;
      const { code } = readSaveFailure(e);
      if (saved) notice.value = '分页设置已保存，无法读取最新配置，请关闭后重新打开。';
      else if (code === 30004) notice.value = '已拦截重复提交，请等待上次保存完成后重新打开核对。';
      else if (code === undefined) notice.value = '保存结果尚未确认，请关闭后核对，避免重复提交。';
      else if ([30002, 30005, 30038].includes(code)) notice.value = '配置或权限已变化，请关闭后重新核对。';
      if (!mayView() || code === 30005) clear();
      errorReporter.captureError(e);
      return false;
    } finally {
      busy.value = false;
      if (current()) {
        if (saved && notice.value) initial.value = JSON.stringify(draft);
        if (saved && mayView()) emit('saved', id.value);
        await nextTick();
        if (current()) await restore?.();
      }
    }
  }
  function requestClose() {
    return !busy.value && (!visible.value || panel.value?.requestClose() || false);
  }
  defineExpose({ show, visible, busy, requestClose });
</script>
