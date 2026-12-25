<template>
  <a-button :type="rule ? 'primary' : 'default'" :ghost="!!rule" size="small" :aria-label="label + '值校验'" @click="openEditor">
    <CheckCircleOutlined v-if="rule" />{{ rule ? '已设校验' : '值校验' }}
  </a-button>
  <a-modal v-if="open" v-model:open="open" :title="label + ' · 值校验'" :width="548" :mask-closable="false" centered>
    <div class="rule-editor">
      <div class="hint">仅校验已填写的值，留空由「必填」控制。上下限包含边界，可单独设置。</div>
      <div class="bounds">
        <label v-for="(side, i) in sides" :key="side">
          {{ labels[kind][i] }}
          <a-date-picker v-if="kind === 'DATE'" v-model:value="draft[side]" value-format="YYYY-MM-DD" placeholder="不限" />
          <a-input
            v-else
            v-model:value="draft[side]"
            :maxlength="34"
            :inputmode="kind === 'NUMBER' ? 'decimal' : 'numeric'"
            allow-clear
            placeholder="不限"
          />
        </label>
      </div>
      <label v-if="kind === 'NUMBER'">
        最多小数位
        <a-input-number v-model:value="draft.scale" :min="0" :max="12" placeholder="不限，填 0 表示只允许整数" />
      </label>
      <template v-if="kind === 'TEXT'">
        <label
          >正则表达式
          <a-input v-model:value="draft.pattern" :maxlength="200" allow-clear placeholder="例如 [A-Z]{2}-[0-9]{4}" />
        </label>
        <div class="presets">
          <span class="hint">填入示例</span>
          <a-button
            v-for="preset in presets"
            :key="preset.name"
            size="small"
            @click="
              draft.pattern = preset.pattern;
              sample = preset.sample;
            "
            >{{ preset.name }}</a-button
          >
        </div>
        <span class="hint">使用 RE2 整串匹配，无需在两端加斜杠。不支持前后查找和反向引用。</span>
      </template>
      <label
        >不通过时的提示
        <a-input v-model:value="draft.message" :maxlength="100" allow-clear placeholder="留空时自动说明原因" />
      </label>
      <div class="server">
        <a-switch v-model:checked="draft.serverValidate" aria-label="后端值校验" />
        <span>{{ draft.serverValidate ? '同时校验接口和导入' : '仅网页校验，接口和导入跳过此规则' }}</span>
      </div>
      <div class="trial">
        <label
          >试填验证
          <a-date-picker v-if="kind === 'DATE'" v-model:value="sample" value-format="YYYY-MM-DD" placeholder="选择测试日期" />
          <a-input
            v-else
            v-model:value="sample"
            :maxlength="500"
            allow-clear
            :placeholder="kind === 'MULTI' ? '用逗号分隔选项，例如 红,白,蓝' : '输入测试值，不会写入业务数据'"
          />
        </label>
        <a-typography-text v-if="error || sample?.trim()" :type="error || reason ? 'danger' : 'success'" role="status">{{
          error || reason || '验证通过'
        }}</a-typography-text>
      </div>
    </div>
    <template #footer>
      <div class="controls">
        <a-button v-if="rule" danger @click="apply(undefined)">移除校验</a-button>
        <span class="hint">发布页面后生效</span>
        <a-button @click="open = false">取消</a-button>
        <a-button type="primary" :disabled="!!error" @click="apply(clean)">应用规则</a-button>
      </div>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { CheckCircleOutlined } from '@ant-design/icons-vue';
  import { configurationError, violation, type FieldRule } from './value-rule';
  const props = defineProps<{ label: string; kind: FieldRule['kind']; rule?: FieldRule | null; dynamic?: boolean }>();
  const emit = defineEmits<{ change: [value: FieldRule | undefined] }>();
  const sides = ['min', 'max'] as const;
  const labels = {
    TEXT: ['最少字符', '最多字符'],
    NUMBER: ['最小值', '最大值'],
    DATE: ['最早日期', '最晚日期'],
    MULTI: ['最少选择数', '最多选择数'],
  };
  const presets = [
    { name: '字母数字', pattern: '[A-Za-z0-9]+', sample: 'AW2026' },
    { name: '款号', pattern: '[A-Z]{2}-[0-9]{4}', sample: 'KH-0023' },
    { name: '手机号', pattern: '1[3-9][0-9]{9}', sample: '13800000000' },
  ];
  const open = ref(false);
  const sample = ref('');
  const draft = ref<FieldRule>({ kind: props.kind });
  function openEditor() {
    draft.value = { ...props.rule, kind: props.kind, serverValidate: props.rule?.serverValidate !== false };
    sample.value = '';
    open.value = true;
  }
  const clean = computed<FieldRule>(() => ({
    ...draft.value,
    min: draft.value.min?.trim() || undefined,
    max: draft.value.max?.trim() || undefined,
    message: draft.value.message?.trim() || undefined,
    pattern: draft.value.pattern || undefined,
    scale: draft.value.scale ?? undefined,
  }));
  const error = computed(() => configurationError(clean.value, props.dynamic ? 500 : 10000));
  const reason = computed(() =>
    error.value ? undefined : violation(clean.value, props.kind === 'MULTI' ? sample.value.split(/[,，]/) : sample.value)
  );
  function apply(value?: FieldRule) {
    emit('change', value);
    open.value = false;
  }
</script>

<style scoped>
  .rule-editor,
  .trial,
  label {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  .rule-editor {
    gap: 14px;
    max-height: calc(100dvh - 190px);
    overflow: auto;
    padding: 4px;
  }
  .bounds {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .rule-editor :deep(.ant-input-number) {
    width: 100%;
  }
  .controls,
  .server,
  .presets {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .controls {
    justify-content: flex-end;
  }
  .controls .hint {
    margin-right: auto;
  }
  .hint {
    font-size: 13px;
    color: var(--di-text-secondary, inherit);
  }
  .trial {
    padding: 12px;
    border: 1px solid var(--di-line);
    border-radius: 8px;
  }
</style>
