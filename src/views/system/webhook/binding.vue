<template>
  <div class="binding">
    <a-form-item label="按钮名称">
      <a-input v-model:value="alias" :placeholder="label" :maxlength="24" allow-clear />
    </a-form-item>
    <template v-if="supported">
      <div class="heading">
        <strong>Webhook</strong>
        <a-button v-if="canBind && can('add') && trigger" size="small" @click="editor?.show(undefined, resource)"
          ><PlusOutlined />新建并绑定</a-button
        >
      </div>
      <p v-if="!trigger">该操作没有可确认的已保存记录。请使用列表独立发送，或绑定详情保存按钮。</p>
      <p v-else-if="busy">正在加载可绑定的配置…</p>
      <p v-else-if="!canBind">需要查询、绑定配置以及查看分类和名称的权限。</p>
      <template v-else>
        <p>{{ hint }}</p>
        <div class="picker">
          <a-select
            show-search
            allow-clear
            option-filter-prop="label"
            :value="flow?.hook"
            :loading="busy"
            placeholder="选择已有配置，或新建并绑定"
            :options="groups"
            @change="choose"
          />
          <a-button v-if="current" @click="editor?.show(current, resource)">查看配置</a-button>
        </div>
        <a-alert v-if="flow && !busy && (!current || current.disabled)" type="warning" message="配置不可用，请重新选择或清空绑定。" show-icon />
        <small>配置保存后立即生效。按钮名称、显示和绑定在页面发布后生效。</small>
      </template>
      <HookForm v-if="trigger && can('query') && can('bind')" :key="resource + buttonKey" ref="editor" @saved="saved" />
    </template>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { Appearance } from '/@/components/business/design/page-design';
  import HookForm from './form.vue';
  import { hooksApi, archives, type Options } from './hooks';
  const props = defineProps<{ resource: string; appearance: Appearance; buttonKey: string; label: string; trigger?: string }>();
  const layout = computed(() => props.appearance);
  const alias = computed({
    get: () => layout.value.aliases?.[props.buttonKey] ?? '',
    set: (value: string) => {
      const aliases = { ...layout.value.aliases };
      if (value.trim()) aliases[props.buttonKey] = value;
      else delete aliases[props.buttonKey];
      layout.value.aliases = aliases;
    },
  });
  const user = useUserStore(),
    can = (key: string) => user.hasPermission('system:webhook:' + key);
  const busy = ref(false),
    editor = ref<InstanceType<typeof HookForm>>(),
    options = ref<Options>();
  const supported = computed(() => archives.some((a) => a.value === props.resource));
  const canBind = computed(
    () => can('query') && can('bind') && (!!options.value && ['name', 'category'].every((k) => options.value?.view.includes(k)))
  );
  const flow = computed(() => layout.value.flows?.[props.buttonKey]);
  const current = computed(() => options.value?.items.find((i) => i.id === flow.value?.hook));
  const groups = computed(() => {
    const list = options.value?.items ?? [];
    return [...new Set(list.map((i) => i.category))].map((label) => ({
      label,
      options: list
        .filter((i) => i.category === label)
        .map((i) => ({ value: i.id, label: label + ' / ' + i.name + (i.disabled ? ' · 已停用' : ''), disabled: i.disabled })),
    }));
  });
  const hint = computed(() =>
    props.buttonKey.startsWith('明细·')
      ? '仅发送所选明细，请在正文中映射对应的明细数组。'
      : props.trigger === 'manual'
      ? '点击独立按钮发送已保存的数据，列表支持一次选择 1 至 100 条。'
      : props.trigger === 'copy'
      ? '仅在复制新增保存成功后触发。'
      : props.trigger === 'saved'
      ? '操作改变表单后，保存成功才通知。取消编辑不会发送。'
      : props.trigger === 'click'
      ? '查看时通知，仅读取已保存的数据。'
      : '业务操作成功后自动通知，原有操作权限和调用权限均需满足。'
  );
  let seq = 0;
  async function load() {
    const turn = ++seq,
      session = captureSession();
    options.value = undefined;
    if (!supported.value || !user.permissionsReady || !can('query') || !can('bind') || !props.trigger) {
      busy.value = false;
      return;
    }
    busy.value = true;
    try {
      const response = await hooksApi.list(props.resource);
      if (turn === seq && isCurrentSession(session)) options.value = response;
    } catch {
      if (turn === seq) options.value = undefined;
    } finally {
      if (turn === seq) busy.value = false;
    }
  }
  function choose(id?: string) {
    if (!canBind.value || !props.trigger) return;
    const flows = { ...layout.value.flows };
    if (id) flows[props.buttonKey] = { hook: id, kind: 'WEBHOOK', trigger: props.trigger };
    else delete flows[props.buttonKey];
    layout.value.flows = flows;
  }
  async function saved(id: string) {
    await load();
    if (options.value?.items.some((i) => i.id === id)) choose(id);
  }
  watch(() => [props.resource, props.trigger, user.permissionVersion], load, { immediate: true });
</script>
<style scoped>
  .binding {
    padding: 12px 0;
  }
  .heading,
  .picker {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .picker .ant-select {
    flex: 1 1 220px;
    min-width: 0;
  }
  .binding p,
  .binding small {
    display: block;
    margin: 10px 0;
    color: var(--di-text-secondary);
  }
</style>
