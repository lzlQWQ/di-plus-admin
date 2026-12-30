<template>
  <a-alert v-if="result.issue" type="warning" show-icon :message="result.issue" />
  <a-space v-else wrap>
    <span role="status">已保存 {{ result.ids.length }} 张单据，本批录入内容已锁定。</span>
    <a-select v-if="allowed" v-model:value="selected" aria-label="选择已保存的单据" placeholder="请选择单据" style="min-width: 136px"
      :disabled="busy" :options="options" :dropdown-match-select-width="360" @dropdown-visible-change="choosing = $event">
      <template #option="{ label, value }">
        <ReferenceOption :label="label" :detail="savedText(value)" />
      </template>
    </a-select>
    <a-button v-if="allowed" :disabled="!selected || !!child" :loading="loading" @click="open">打开已保存单据</a-button>
    <ReferenceValues v-if="selected && allowed && result.ids.includes(selected)" :source="'supply' + kind"
      :id="selected" label="已保存单据" :enabled="allowed && !busy" inline />
  </a-space>
  <component
    v-if="child && allowed" :is="child" ref="panel" :kind="kind" embedded
    @saved="emit('saved', selected)" @reload-list="emit('saved', selected)" @close="clear"
  />
</template>

<script setup lang="ts">
  import ReferenceOption from './reference-option.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { referenceText, useSupplyColumns } from './references';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch, type Component } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { SavedBatch } from './saved-record';

  const props = defineProps<{ kind: string; result: SavedBatch }>();
  const emit = defineEmits<{ saved: [id?: string] }>();
  const user = useUserStore();
  const session = captureSession();
  const allowed = computed(() => user.permissionsReady && user.hasPermission('supply:' + props.kind.toLowerCase() + ':query'));
  const selected = ref(props.result.ids.length === 1 ? props.result.ids[0] : undefined);
  const options = computed(() => props.result.ids.map((value, i) => ({ value, label: '第 ' + (i + 1) + ' 张' })));
  const loading = ref(false);
  const child = shallowRef<Component>();
  const panel = shallowRef<{ detail(id: string): Promise<void>; showModal(row: { id: string }): Promise<void> }>();
  const busy = computed(() => loading.value || !!child.value);
  const choosing = ref(false);
  const savedColumns = useSupplyColumns(() => options.value, [{
    source: 'supply' + props.kind, label: '已保存单据', slot: 'saved',
    enabled: () => choosing.value && allowed.value && !props.result.issue && !busy.value,
    id: row => row.value,
  }], 'list');
  const savedText = (id: string) => referenceText(savedColumns.value, options.value.find(row => row.value === id));
  let epoch = 0;
  function clear() {
    choosing.value = false;
    ++epoch;
    child.value = undefined;
    loading.value = false;
  }
  watch(() => [user.permissionVersion, user.loginStamp, allowed.value, props.result, props.kind], clear);
  onBeforeUnmount(clear);
  async function open() {
    const id = selected.value;
    if (!id || !props.result.ids.includes(id) || busy.value || !allowed.value || !isCurrentSession(session)) return;
    const token = ++epoch;
    const valid = () => epoch === token && allowed.value && isCurrentSession(session);
    loading.value = true;
    try {
      const inspection = ['FabricQuality', 'AccessoryQuality'].includes(props.kind);
      const entry = inspection ? await import('./inspection/form.vue') : await import('./list.vue');
      if (!valid()) return;
      child.value = entry.default;
      await nextTick();
      if (!valid() || !panel.value) return;
      if (inspection) await panel.value.showModal({ id });
      else await panel.value.detail(id);
    } catch (error) {
      if (valid()) {
        message.warning('无法打开该单据，请核对查看权限或稍后重试');
        errorReporter.captureError(error);
      }
      if (epoch === token) clear();
    } finally {
      if (epoch === token) {
        loading.value = false;
        if (!valid() || !panel.value) clear();
      }
    }
  }
</script>
