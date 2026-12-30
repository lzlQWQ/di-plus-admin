<template>
  <RecordPanel
    ref="panel"
    v-model:open="visible"
    title="公司自动化配置"
    :navigation="navigation"
    :busy="busy"
    :draft="draft"
    :dirty="!blocked && !!changes.length"
    :change-labels="labels"
    :save-changes="canSave ? save : undefined"
    save-label="保存并生效"
    @close="clear"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
    <a-alert v-else type="info" show-icon message="保存后影响全公司。自动执行时仍会核对来源、目标、仓库和操作权限，任一环节失败整单回滚。" />
    <template #sections><ArchiveTabBar v-model="group" :tabs="groups" /></template>
    <a-form v-if="!blocked" layout="vertical" :model="draft">
      <a-form-item
        v-for="item in fields"
        :key="item.code"
        :ref="(el: Element | ComponentPublicInstance | null) => register(item.code, el)"
        :name="item.code"
        :data-change-field="item.code"
        :label="item.title"
        :validate-status="errorOf(item) ? 'error' : undefined"
        :help="errorOf(item)"
      >
        <div class="control">
          <span v-if="!item.editable">{{ displayValue(item, item.value) }} · 只读</span>
          <EnableSwitch
            v-else-if="item.type === 'BOOLEAN'"
            :aria-label="item.title"
            :disabled="busy"
            :value="draft[item.code] === 'true' ? ENABLE_STATUS_ENUM.ENABLED.value : ENABLE_STATUS_ENUM.DISABLED.value"
            :confirm-change="(value) => setValue(item, value === ENABLE_STATUS_ENUM.ENABLED.value ? 'true' : 'false')"
          />
          <DecimalNumber
            v-else-if="item.type === 'DECIMAL'"
            :aria-label="item.title"
            :disabled="busy"
            :value="draft[item.code]"
            @update:value="setValue(item, $event)"
          />
          <a-input
            v-else-if="item.type === 'PAY_TYPE'"
            :aria-label="item.title"
            :disabled="busy"
            :maxlength="32"
            :value="draft[item.code]"
            allow-clear
            placeholder="填写付款类型"
            @update:value="setValue(item, $event)"
          />
          <a-select
            v-else
            :aria-label="item.title"
            :disabled="busy"
            :value="selection(item)"
            :options="options(item)"
            :allow-clear="item.type === 'REFERENCE'"
            :show-search="item.type === 'REFERENCE'"
            option-filter-prop="label"
            placeholder="请选择"
            @update:value="setValue(item, $event)"
          >
            <template #option="{ label, value }">
              {{ label }}
              <small v-if="optionNote(item, value)" style="display: block; white-space: normal; overflow-wrap: anywhere">{{ optionNote(item, value) }}</small>
            </template>
          </a-select>
          <span>默认值 {{ displayValue(item, item.defaultValue) }}</span>
          <a-button
            v-if="item.editable && !sameValue(item, draft[item.code], item.defaultValue)"
            :disabled="busy"
            type="link"
            @click="setValue(item, item.defaultValue)"
            >恢复默认</a-button
          >
        </div>
        <template #extra>
          <div v-if="optionNote(item, draft[item.code])">{{ optionNote(item, draft[item.code]) }}</div>
          <div>{{ item.description }}</div>
          <div v-if="item.requires.length">前置条件 {{ item.requires.map(requirement).join('、') }}</div>
          <div v-if="item.type === 'DECIMAL'">{{ range(item) }}</div>
        </template>
      </a-form-item>
    </a-form>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="busy" @click="close()">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writable" type="primary" :loading="busy" :disabled="!canSave" @click="save">保存并生效</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useOptionNotes } from '/@/components/business/workforce/references';
  import { computed, nextTick, onBeforeUnmount, ref, watch, type ComponentPublicInstance } from 'vue';
  import { message } from 'ant-design-vue';
  import Decimal from 'decimal.js';
  import { automationApi } from '/@/api/business/automation/automation-api';
  import {
    canView,
    canWrite as writableField,
    displayValue,
    sameValue,
    type AutomationConfig,
    type AutomationItem,
  } from '/@/api/business/automation/automation-model';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { ENABLE_STATUS_ENUM } from '/@/constants/common-const';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ config: AutomationConfig; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [saved?: AutomationConfig] }>();
  const user = useUserStore();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const blocked = ref('');
  let savedVersion: number | undefined;
  const visible = ref(false);
  const busy = ref(false);
  const group = ref('');
  const draft = ref<Record<string, string>>({});
  const groups = computed(() => [...new Set(props.config.items.map((item) => item.group))]);
  const fields = computed(() => props.config.items.filter((item) => item.group === group.value));
  const byCode = computed(() => new Map(props.config.items.map((item) => [item.code, item])));
  const labels = computed(() => Object.fromEntries(props.config.items.map((item) => [item.code, item.title])));
  const writable = computed(() => !blocked.value && props.config.items.some(canWrite));
  const changes = computed(() => props.config.items.filter((item) => !sameValue(item, draft.value[item.code], item.value)));
  const canSave = computed(() => visible.value && !busy.value && !blocked.value && !!changes.value.length && changes.value.every(canWrite));
  let session = captureSession();
  const elements = new Map<string, Element>();
  function register(code: string, element: Element | ComponentPublicInstance | null) {
    if (element) elements.set(code, '$el' in element ? element.$el : element);
    else elements.delete(code);
  }
  async function locate(item: AutomationItem) {
    group.value = item.group;
    await nextTick();
    elements.get(item.code)?.scrollIntoView?.({ block: 'nearest' });
  }
  function showModal(code?: string) {
    if (busy.value || blocked.value || !user.permissionsReady || !user.hasPermission('automation:query')) return;
    const item = code ? props.config.items.find((item) => item.code === code) : props.config.items[0];
    if (!item || !canView(user, item)) return;
    if (!visible.value) {
      session = captureSession();
      fill();
      visible.value = true;
    }
    void locate(item);
  }
  defineExpose({ visible, showModal });
  function fill() {
    draft.value = Object.fromEntries(props.config.items.map((item) => [item.code, item.value]));
  }
  function clear() {
    savedVersion = undefined;
    blocked.value = '';
    visible.value = false;
    draft.value = {};
    busy.value = false;
  }
  watch(() => props.config, (config) => {
    // 仅本次写入的响应可以替换编辑基线。权限变化等外部刷新仍清空窗口。
    if (!visible.value || !busy.value || savedVersion !== config.version || !isCurrentSession(session)) return clear();
    fill();
    if (!groups.value.includes(group.value)) group.value = groups.value[0] ?? '';
  });
  onBeforeUnmount(clear);

  function canWrite(item: AutomationItem) {
    return writableField(user, item);
  }
  function setValue(item: AutomationItem, value?: string | null) {
    if (visible.value && !busy.value && isCurrentSession(session) && canWrite(item)) draft.value[item.code] = value ?? '';
  }
  function options(item: AutomationItem) {
    const parent = item.parentCode && draft.value[item.parentCode];
    return parent ? item.options.filter((option) => option.parentValue === parent) : item.options;
  }
  function selection(item: AutomationItem) {
    return options(item).find((option) => option.value === draft.value[item.code])?.value;
  }
  function range(item: AutomationItem) {
    return [
      item.min != null && '最小值 ' + item.min,
      item.max != null && '最大值 ' + item.max,
      item.scale != null && '小数位最多 ' + item.scale + ' 位',
    ]
      .filter(Boolean)
      .join('，');
  }
  function requirement(key: string) {
    return (byCode.value.get(key)?.type === 'BOOLEAN' ? '启用' : '设置') + '「' + labels.value[key] + '」';
  }
  function errorOf(item: AutomationItem) {
    const value = draft.value[item.code];
    if (item.type === 'BOOLEAN' && value === 'true') {
      const missing = item.requires.filter((key) => (byCode.value.get(key)?.type === 'BOOLEAN' ? draft.value[key] !== 'true' : !draft.value[key]));
      if (missing.length) return '请先' + missing.map(requirement).join('、') + '，或禁用本项';
    }
    if (item.type === 'DECIMAL') {
      if (!value || !/^(?:0|[1-9]\d{0,17})(?:\.\d{1,12})?$/.test(value)) return '请输入非负十进制数';
      const numeric = new Decimal(value);
      if (
        (item.scale != null && (value.split('.')[1]?.length || 0) > item.scale) ||
        (item.min != null && numeric.lt(item.min)) ||
        (item.max != null && numeric.gt(item.max))
      )
        return '请检查数值范围和小数位数';
    }
    if (item.type === 'CHOICE' && !selection(item)) return '请选择有效选项';
    if (item.type === 'REFERENCE' && value && !selection(item)) return '当前选择已失效，请按所属仓库重新选择或清空';
    if (item.type === 'PAY_TYPE' && (value !== value.trim() || !/^[\p{Script=Han}A-Za-z0-9 ()（）%％+_./-]{0,32}$/u.test(value)))
      return '请填写有效的付款类型，首尾不要留空格';
  }
  async function save() {
    if (!canSave.value || !isCurrentSession(session) || !changes.value.every(canWrite)) return;
    const invalid = props.config.items.find(errorOf);
    if (invalid) {
      void locate(invalid);
      message.warning(invalid.title + '，' + errorOf(invalid));
      return;
    }
    const payload = {
      version: props.config.version,
      changes: changes.value.map(({ code }) => ({ code, value: draft.value[code] })),
    };
    const restore = panel.value?.captureScroll?.();
    const snapshot = session;
    const origin = props.config;
    const valid = () => visible.value && session === snapshot && isCurrentSession(snapshot) && changes.value.every(canWrite);
    busy.value = true;
    try {
      const { data } = await automationApi.update(payload);
      if (!valid()) return;
      if (data && Number.isSafeInteger(data.version) && data.version > payload.version && Array.isArray(data.items)) {
        savedVersion = data.version;
        emit('reloadList', data);
        await nextTick();
      }
      if (!visible.value || session !== snapshot || !isCurrentSession(snapshot)) return false;
      if (props.config === origin || props.config.version !== savedVersion) {
        blocked.value = '配置已保存，未取得最新版本，请关闭后刷新核对';
        message.warning(blocked.value);
        return false;
      }
      panel.value?.resetChanges?.();
      message.success('公司自动化配置已保存');
      await restore?.();
      return true;
    } catch (error) {
      if (!valid()) return;
      const { code } = readSaveFailure(error);
      if (code == null || [30004, 30005, 30038].includes(code)) {
        clear();
        emit('reloadList');
        message.warning('请核对最新配置后再操作');
      }
    } finally {
      if (session === snapshot) {
        savedVersion = undefined;
        busy.value = false;
      }
    }
  }

  function useLocationNotes(location: boolean) {
    const matching = computed(() => fields.value.filter((item) =>
      item.type === 'REFERENCE' && !!item.parentCode === location && canView(user, item)));
    const rows = computed(() => matching.value.flatMap((item) => item.editable ? options(item) :
      options(item).filter((choice) => choice.value === draft.value[item.code])));
    return useOptionNotes(() => rows.value, () => visible.value && !blocked.value && !!rows.value.length, [
      { source: location ? 'basicLocation' : 'basicWarehouse', slot: location ? 'location' : 'warehouse',
        label: location ? '库位' : '仓库', id: (option) => option.value },
    ]);
  }
  const warehouseNote = useLocationNotes(false);
  const locationNote = useLocationNotes(true);
  function optionNote(item: AutomationItem, value: unknown) {
    if (item.type !== 'REFERENCE' || !canView(user, item) || !options(item).some((option) => option.value === value)) return;
    return item.parentCode ? locationNote(value) : warehouseNote(value);
  }
</script>

<style scoped>
  .ant-form {
    margin-top: var(--record-section-gap);
  }
  .control {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 12px;
  }
  .control > span:last-of-type {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .control :is(.ant-select, .ant-input-number, .ant-input-affix-wrapper) {
    width: min(100%, 220px);
  }
  .control .ant-btn-link {
    padding-inline: 0;
  }
</style>
