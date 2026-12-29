<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :dialog-width="900"
    :title="heading"
    :draft="tracked"
    :dirty="dirty"
    :change-labels="{ ...title, extensions: '动态字段' }"
    :tracking-ready="!loading"
    :navigation="original.id ? navigation : undefined"
    :busy="busy"
    :save-changes="editable && !busy ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-form v-if="isOpen && !loading" layout="vertical" :model="draft" :disabled="busy">
        <a-space wrap class="summary">
          <strong v-if="view('number')">{{ draft.number || '保存后生成单号' }}</strong>
          <a-tag v-if="view('status') && draft.status">{{ states[draft.status] }}</a-tag>
        </a-space>
        <a-row :gutter="16">
          <a-col v-for="key in shown" :key="key" :xs="24" :md="longKeys.has(key) ? 24 : key === 'materialId' ? 12 : 8">
            <a-form-item :name="key" :label="inputs[key]" :required="writable(key) && required(key)" :data-change-field="key">
              <template v-if="!writable(key)">
                <div class="readonly">{{ key === 'materialId' ? materialLabel(draft) || '—' : draft[key] || '—' }}</div>
                <span v-if="editable" class="denied">【无{{ draft.id ? '修改' : '新增' }}权限】</span>
              </template>
              <a-date-picker v-else-if="key === 'fillDate'" v-model:value="draft.fillDate" value-format="YYYY-MM-DD" style="width: 100%" />
              <div v-else-if="key === 'materialId'" class="picker">
                <ItemPicker
                  kind="fabricPurchase"
                  :value="draft.materialId"
                  :label="materialLabel(draft)"
                  :disabled="busy"
                  show-code
                  show-name
                  @pick="pick"
                />
                <a-button v-if="draft.materialId" type="text" aria-label="清空关联面料" @click="pick()"><CloseOutlined /></a-button>
              </div>
              <a-textarea v-else-if="longKeys.has(key)" v-model:value="draft[key]" :maxlength="500" :auto-size="{ minRows: 2, maxRows: 5 }" />
              <a-input v-else v-model:value="draft[key]" allow-clear :maxlength="lengths[key]" />
            </a-form-item>
          </a-col>
        </a-row>
        <InlineFields :disabled="busy || !editable" :unsaved="dirty" />
        <a-descriptions v-if="auditEntries.length" size="small" :column="2">
          <a-descriptions-item v-for="entry in auditEntries" :key="entry.key" :label="entry.label">{{ entry.value }}</a-descriptions-item>
        </a-descriptions>
      </a-form>
    </a-spin>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editable"
          type="primary"
          data-design-button="保存"
          data-design-trigger="saved"
          :loading="saving"
          :disabled="busy || !dirty"
          @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { CloseOutlined } from '@ant-design/icons-vue';
  import dayjs from 'dayjs';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { isRequired, missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import {
    audit,
    developmentAccess,
    developmentPatch,
    inputs,
    inputKeys,
    materialLabel,
    resource,
    states,
    title,
  } from '/@/constants/business/material/development/development-const';
  import { developmentApi as api } from '/@/api/business/material/development/development-api';
  import type { DevelopmentInput, DevelopmentVO } from '/@/api/business/material/development/development-model';
  import type { Id } from '/@/types/id';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  type Key = keyof DevelopmentInput;
  const { can, view, write, edit } = developmentAccess(useUserStore());
  const extra = useInlineFields(resource);
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const draft = ref<Partial<DevelopmentVO>>({});
  const original = shallowRef<Partial<DevelopmentVO>>({});
  const isOpen = ref(false),
    loading = ref(false),
    saving = ref(false);
  const busy = computed(() => loading.value || saving.value);
  const editable = computed(() => isOpen.value && !loading.value && edit(original.value));
  const heading = computed(() => (draft.value.id ? (editable.value ? '编辑' : '查看') : '新增') + '面料开发单');
  const shown = computed(() => inputKeys.filter((key) => view(key) && extra.design.shown(key)));
  const longKeys = new Set(['technique', 'demand', 'remark']);
  const lengths: Partial<Record<Key, number>> = { name: 120, composition: 200, spec: 100, yarnCount: 80, density: 80, weight: 80 };
  const writable = (key: Key) => editable.value && shown.value.includes(key) && write(key, original.value);
  const required = (key: Key) => key === 'name' || key === 'fillDate' || isRequired(appearance.value, key);
  const patch = computed(() => developmentPatch(draft.value, original.value, writable));
  const dirty = computed(() => editable.value && (!!Object.keys(patch.value).length || extra.dirty.value));
  const tracked = computed(() => ({ ...draft.value, extensions: extra.patch.value }));
  const auditEntries = computed(() =>
    (Object.keys(audit) as (keyof typeof audit)[])
      .filter((key) => view(key) && draft.value[key])
      .map((key) => ({ key, label: audit[key], value: draft.value[key] }))
  );
  function pick(materialId?: Id, materialCode?: string, materialName?: string) {
    if (!busy.value && writable('materialId')) Object.assign(draft.value, { materialId, materialCode, materialName });
  }
  let token = 0;
  function close() {
    ++token;
    isOpen.value = false;
    draft.value = {};
    original.value = {};
  }
  async function open(id?: Id) {
    if (busy.value || !can('query') || (!id && !can('add'))) return;
    if (!id) {
      const missing = (['name', 'fillDate'] as const).filter((k) => !write(k, {}));
      if (missing.length) return message.warning('缺少新增权限，请核对' + missing.map((k) => inputs[k]).join('、'));
    }
    const seq = ++token,
      session = captureSession();
    isOpen.value = loading.value = true;
    try {
      const row = id ? (await api.queryDetail(id)).data : undefined;
      if (seq !== token || !isCurrentSession(session)) return;
      if (id && (row?.id !== id || row.version == null)) throw new Error('开发单已变化，请重新打开');
      original.value = row ?? { fillDate: dayjs().format('YYYY-MM-DD') };
      draft.value = { ...original.value };
      await extra.load(row?.id, row?.version, false, row, edit(original.value));
    } catch (error) {
      if (seq === token && isCurrentSession(session)) {
        close();
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === token || !isOpen.value) loading.value = false;
    }
  }
  async function save() {
    if (busy.value || !editable.value || !dirty.value) return;
    saving.value = true;
    const session = captureSession(),
      seq = token;
    try {
      const old = original.value,
        row = draft.value;
      const allowed = (key: string) => inputKeys.includes(key as Key) && writable(key as Key);
      const issue = mainViolation(appearance.value, row, old.id ? old : undefined, allowed);
      const missing =
        shown.value.find((k) => writable(k) && required(k) && !row[k]?.trim() && (!old.id || !!old[k])) ||
        missingRequired(appearance.value, row, old.id ? old : undefined, allowed);
      if (issue || missing) {
        message.warning(issue?.message || '请填写' + inputs[missing as Key]);
        return;
      }
      if (!extra.validate()) return;
      // 新建时保留默认开单日期，编辑只提交改动字段。
      const body = extra.attach(old.id ? patch.value : developmentPatch(row, {}, writable));
      if (old.id && old.version != null) await api.update({ ...body, id: old.id, version: old.version });
      else if (!old.id) await api.create(body);
      else return;
      if (seq !== token || !isCurrentSession(session)) return;
      message.success('面料开发单已保存');
      close();
      emit('reloadList');
    } catch (error) {
      if (seq === token && isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      saving.value = false;
    }
  }
  onBeforeUnmount(close);
  defineExpose({ open, isOpen, busy, dirty, requestClose: () => panel.value?.requestClose() ?? true });
</script>
<style scoped>
  .summary {
    margin-bottom: 16px;
  }
  .readonly {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .denied {
    color: var(--di-secondary);
  }
  .picker {
    display: flex;
    min-width: 0;
  }
  .picker > :first-child {
    flex: 1;
    min-width: 0;
  }
</style>
