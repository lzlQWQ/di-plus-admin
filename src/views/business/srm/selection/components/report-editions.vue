<template>
  <template v-if="allowed">
    <a-popconfirm
      v-if="canSeal"
      :key="JSON.stringify(params)"
      title="按已查询的筛选条件封存全部匹配记录？不受当前页和勾选范围限制。"
      ok-text="确认封存"
      cancel-text="取消"
      :disabled="disabled || saving || open"
      @confirm="seal"
    >
      <a-button :loading="saving" :disabled="disabled || open" :title="disabled ? '请先查询到报表数据' : ''">封存报表</a-button>
    </a-popconfirm>
    <a-button :disabled="saving || open" @click="showModal()">封存记录</a-button>
    <RecordPanel v-if="open" :open="open" :dirty="false" :title="title" @close="close">
      <p class="edition-hint">仅列出本人最近 100 个版本。封存后不会跟随业务变更，查看和导出仍受当前权限限制。</p>
      <a-space wrap class="picker">
        <EnumSelect
          :value="selected"
          :options="options"
          :disabled="loading"
          width="min(370px, 78vw)"
          placeholder="选择封存时间"
          @update:value="choose"
        />
        <a-button :loading="loading" @click="showModal(selected ?? requested, receipt)">刷新版本</a-button>
      </a-space>
      <a-alert v-if="!loading && receipt && !edition" type="warning" show-icon :message="receipt" />
      <a-alert v-else-if="failed" type="error" show-icon message="封存记录加载失败，请刷新版本或核对权限" />
      <slot v-else-if="edition" :edition="edition" />
      <a-empty v-else-if="!loading" :description="options.length ? '请选择一个封存版本' : '暂无可查看的封存版本'" />
    </RecordPanel>
  </template>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, getSessionGeneration, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { selectionApi } from '/@/api/business/srm/selection/selection-api';
  import { canReadEditions, type SelectionEdition, type SelectionQuery } from '/@/api/business/srm/selection/selection-model';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';

  const props = defineProps<{ params: SelectionQuery; disabled: boolean }>();
  const user = useUserStore();
  const title = computed(() => {
    if (props.params.report === 'DISTRIBUTION') return '等级分布 · 封存记录';
    if (props.params.report === 'RATIO') return '采购未选优质供方占比 · 封存记录';
    return (props.params.scene === 'MATERIAL' ? '物料' : '采购') + '未选优质供方 · 封存记录';
  });
  const allowed = computed(() => !props.params.editionId && canReadEditions(props.params));
  const canSeal = computed(() => allowed.value && user.hasPermission('srm:selection:seal'));
  const open = ref(false);
  const saving = ref(false);
  const loading = ref(false);
  const failed = ref(false);
  const items = shallowRef<SelectionEdition[]>([]);
  const selected = ref<Id>();
  const requested = ref<Id>();
  const receipt = ref('');
  const visible = computed(() => items.value.filter((item) =>
    item.report === props.params.report && (item.report !== 'DETAIL' || item.scene === props.params.scene) && canReadEditions(item)
  ));
  const groups = { TOTAL: '整体', FIRST: '一级分类', CATEGORY: '二级分类' };
  const options = computed(() => visible.value.map(({ id, createTime, groupBy, startDate, endDate }) => ({
    value: id,
    desc: [createTime.replace('T', ' '), groupBy && groups[groupBy], (startDate || endDate) && `${startDate || '不限'} 至 ${endDate || '不限'}`].filter(Boolean).join(' · '),
  })));
  const edition = computed<SelectionQuery | undefined>(() => {
    const item = visible.value.find((entry) => entry.id === selected.value);
    if (!item) return;
    return { report: item.report, scene: item.scene, groupBy: item.groupBy, editionId: item.id, pageNum: 1, pageSize: props.params.pageSize };
  });
  function choose(value?: string | number) {
    selected.value = visible.value.find((item) => item.id === value)?.id;
    if (selected.value) {
      requested.value = selected.value;
      receipt.value = '';
    }
  }
  let sequence = 0;
  function close() {
    ++sequence;
    open.value = loading.value = failed.value = false;
    selected.value = undefined;
    requested.value = undefined;
    receipt.value = '';
    items.value = [];
  }
  watch([allowed, getSessionGeneration, () => user.fieldPermissions, () => user.permissionVersion, () => props.params.report, () => props.params.scene], close);
  onBeforeUnmount(close);
  async function showModal(id?: Id, notice = '') {
    if (!allowed.value || loading.value) return;
    const session = captureSession();
    const ticket = ++sequence;
    const current = () => ticket === sequence && isCurrentSession(session) && allowed.value;
    open.value = loading.value = true;
    failed.value = false;
    requested.value = id;
    receipt.value = notice;
    items.value = [];
    selected.value = undefined;
    try {
      const { data } = await selectionApi.editions(props.params);
      if (!current()) return;
      items.value = data;
      // 只有用户主动打开历史记录时默认展示最近版本。新封存必须精确匹配返回的主键。
      choose(id ?? (notice ? undefined : visible.value[0]?.id));
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (ticket === sequence) loading.value = false;
    }
  }
  async function seal() {
    if (!canSeal.value || props.disabled || saving.value || open.value) return;
    saving.value = true;
    const session = captureSession();
    const ticket = sequence;
    const current = () => ticket === sequence && isCurrentSession(session) && canSeal.value;
    try {
      const data = (await selectionApi.seal({ ...props.params }))?.data;
      if (!current()) return;
      message.success('已封存报表');
      await showModal(data, '报表已封存，但无法读取本次版本。请刷新版本或核对权限。');
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) {
        message.warning('请求结果未知，请在封存记录中核对后再操作');
        await showModal(undefined, '封存结果未确认，请手动选择版本核对。');
      }
    } finally {
      saving.value = false;
    }
  }
</script>
<style scoped>
  .edition-hint {
    color: var(--di-secondary);
  }
  .picker {
    margin-bottom: var(--record-section-gap);
  }
</style>
