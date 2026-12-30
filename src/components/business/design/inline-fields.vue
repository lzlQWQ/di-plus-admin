<template>
  <DesignTools v-if="!projection && !admin && !buttonAccess && ready" :id="recordId" :disabled="true" :anchors="[]" />
  <section v-if="layoutStale || problem || visible.length || admin || buttonAccess" ref="section" class="inline-fields" aria-label="动态字段">
    <div class="inline-title">
      <strong v-if="problem || visible.length || admin">{{ projection ? '来源动态字段' : '动态字段' }}</strong>
      <a-button
        v-if="admin"
        size="small"
        type="dashed"
        :disabled="layoutStale || !ready || dirty || !!unsaved"
        @click="editor?.openEditor(visible.length || !design.rights.value.fields ? undefined : 'record')"
      >
        {{ visible.length || !design.rights.value.fields ? '字段设置' : '＋ 新增字段' }}
      </a-button>
      <DesignTools
        v-if="!projection && (admin || buttonAccess)"
        ref="editor"
        :embedded="false"
        :id="recordId"
        :disabled="layoutStale || !ready || dirty || !!unsaved"
        :anchors="[{ value: 'record', label: '主记录 · 动态字段' }]"
      />
      <a-pagination
        v-if="visible.length > perPage"
        v-model:current="page"
        @change="invalid = ''"
        size="small"
        simple
        :page-size="perPage"
        :total="visible.length"
        :show-size-changer="false"
      />
      <span v-if="admin && dirty">保存修改后可设置字段</span>
    </div>
    <div v-if="layoutStale" role="status">
      页面设置已变化，请重新读取后再保存。
      <a-button size="small" :loading="readingLayout" @click="design.retryLayout()">重新读取设置</a-button>
    </div>
    <a-alert v-else-if="problem" type="warning" :message="problem">
      <template v-if="reviewDraft" #action>
        <a-button size="small" @click="resumeDraft">继续编辑</a-button>
      </template>
    </a-alert>
    <a-skeleton v-else-if="!ready && visible.length" active :title="false" :paragraph="{ rows: 1 }" />
    <div v-if="ready && visible.length && (!problem || reviewDraft)" class="inline-grid">
      <div
        v-for="f in displayed"
        :key="f.field.code"
        class="inline-item"
        :data-field="f.field.code"
        :data-invalid="invalid === f.field.code && !values[f.field.code]?.some((v: string) => v.trim())"
      >
        <label><span v-if="f.field.required && editable(f)">*</span>{{ f.field.name }}</label>
        <FieldInput
          :item="f"
          :value="values[f.field.code]"
          :disabled="!editable(f)"
          :aria-label="f.field.name"
          @update:value="values[f.field.code] = $event"
        />
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useInlineRecord } from './inline';
  import { modules } from './modules';
  import type { Visible } from './page-design';
  import FieldInput from './field-input.vue';
  import DesignTools from './design-tools.vue';
  const props = defineProps<{ disabled?: boolean; unsaved?: boolean; projectionOnly?: boolean }>();
  const { design, section, recordId, visible, writable, problem, invalid, dirty, ready, retaining, reviewDraft, resumeDraft } = useInlineRecord();
  const { values, creating, resource, layoutStale, readingLayout } = design;
  const perPage = 8;
  const page = ref(1);
  const displayed = computed(() => visible.value.slice((page.value - 1) * perPage, page.value * perPage));
  let previousId: string | undefined;
  watch([ready, recordId, () => visible.value.length], ([loaded, id, count]) => {
    if (!loaded || layoutStale.value) return;
    page.value = retaining.value || (id && id === previousId) ? Math.min(page.value, Math.max(1, Math.ceil(count / perPage))) : 1;
    previousId = id;
  }, { immediate: true });
  watch(invalid, (key) => {
    const idx = visible.value.findIndex((f) => f.field.code === key);
    if (idx >= 0) page.value = Math.floor(idx / perPage) + 1;
  });
  const projection = computed(() => props.projectionOnly || modules[resource].source !== resource);
  const admin = computed(() => !projection.value && (design.rights.value.fields || design.rights.value.required || design.rights.value.layout));
  const buttonAccess = computed(() => !projection.value && (design.rights.value.buttons || (!!recordId.value &&
    Object.keys(design.schema.value?.appearance.flows ?? {}).some((key) =>
      (key === '详情·独立发送' || key.startsWith('明细·')) && design.callable(key, 'manual')))));
  const editor = ref<InstanceType<typeof DesignTools>>();
  const editable = (f: Visible) => !projection.value && !props.disabled && writable.value && (creating.value ? f.create : f.edit);
</script>
<style scoped lang="less">
  .inline-fields {
    grid-column: 1/-1;
    width: 100%;
    min-width: 0;
    margin: 12px 0 16px;
    padding-top: 12px;
    border-top: 1px solid var(--di-line);
  }
  .inline-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }
  .inline-title span {
    font-size: 12px;
    opacity: 0.75;
  }
  .inline-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(228px, 100%), 1fr));
    gap: 12px 16px;
    margin-top: 12px;
  }
  .inline-item {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  // 同排动态字段共享标签高度，长名称换行不再推低单独一个输入框。
  @supports (grid-template-rows: subgrid) {
    .inline-item {
      display: grid;
      grid-row: span 2;
      grid-template-rows: subgrid;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
    }
    .inline-item label {
      align-self: end;
    }
  }
  .inline-item > :deep(*) {
    width: 100%;
  }
  .inline-item label {
    overflow-wrap: anywhere;
  }
  .inline-item label span {
    color: var(--ant-color-error, #d4380d);
    margin-right: 4px;
  }
  .inline-item[data-invalid='true'] {
    outline: 1px solid var(--ant-color-error, #d4380d);
    outline-offset: 3px;
    border-radius: 4px;
  }
</style>
