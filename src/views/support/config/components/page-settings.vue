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
  import { computed, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { configApi } from '/@/api/support/config-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, applyPageSettings, type PageSettings } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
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
  const dirty = computed(() => initial.value !== JSON.stringify(draft));
  const allowed = computed(
    () => user.hasPermission('support:config:query') && user.hasPermission(id.value ? 'support:config:update' : 'support:config:add')
  );
  const choices = computed(() =>
    draft.options
      .filter((n) => /^[1-9]\d{0,2}$/.test(n) && Number(n) <= 500)
      .map(Number)
      .sort((a, b) => a - b)
      .map((value) => ({ value, label: value + ' 条' }))
  );
  const valid = computed(() => choices.value.length === draft.options.length && choices.value.some((item) => item.value === draft.defaultSize));
  watch(choices, (items) => {
    if (!items.some((item) => item.value === draft.defaultSize)) draft.defaultSize = undefined;
  });
  async function show() {
    if (visible.value || busy.value || !user.hasPermission('support:config:query')) return;
    const session = captureSession();
    busy.value = true;
    try {
      const { data } = await configApi.queryByKey(configKey);
      if (!isCurrentSession(session) || !user.hasPermission('support:config:query')) return;
      id.value = data?.id;

      const policy: PageSettings = data ? JSON.parse(data.configValue) : { defaultSize: PAGE_SIZE, options: PAGE_SIZE_OPTIONS.map(Number) };
      draft.options = policy.options.map(String);
      draft.defaultSize = policy.defaultSize;
      initial.value = JSON.stringify(draft);
      visible.value = true;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      busy.value = false;
    }
  }
  async function save() {
    if (!allowed.value || busy.value || !valid.value || !draft.defaultSize || !dirty.value) return;
    const session = captureSession();
    const settings = { defaultSize: draft.defaultSize, options: choices.value.map((item) => item.value) };
    const payload = { configKey, configName: '列表分页设置', configValue: JSON.stringify(settings), remark: '全系统默认每页条数及可选范围' };
    busy.value = true;
    try {
      if (id.value) await configApi.update({ ...payload, id: id.value });
      else await configApi.create(payload);
      if (!isCurrentSession(session)) return;
      applyPageSettings(settings);
      visible.value = false;
      emit('saved');
      message.success('分页设置已保存');
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      busy.value = false;
    }
  }
  function requestClose() {
    return !busy.value && (!visible.value || panel.value?.requestClose() || false);
  }
  defineExpose({ show, visible, busy, requestClose });
</script>
