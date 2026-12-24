<template>
  <section class="routes">
    <div class="filters">
      <a-input v-model:value="keyword" allow-clear placeholder="接口名称 / 路径 / 权限码" style="width: min(100%, 290px)" />
      <a-select v-model:value="group" allow-clear show-search placeholder="全部模块" :options="groups" style="width: 180px" />
      <a-select v-model:value="method" allow-clear placeholder="全部方法" :options="methods" style="width: 134px" />
      <a-checkbox v-if="modelValue" v-model:checked="only">仅已选</a-checkbox>
    </div>
    <div class="filters">
      <span
        >匹配 {{ filtered.length }} 项<span v-if="modelValue"> · 已选 {{ modelValue.length }} 项</span></span
      >
      <template v-if="modelValue && !disabled">
        <a-button size="small" :disabled="!filtered.length || (!group && !keyword.trim() && !method)" @click="choose(filtered, true)"
          >选中筛选结果</a-button
        >
        <a-button size="small" :disabled="!filtered.length || (!group && !keyword.trim() && !method && !only)" @click="choose(filtered, false)"
          >移除筛选结果</a-button
        >
      </template>
    </div>
    <div class="entries">
      <a-empty v-if="!filtered.length" description="未找到匹配的接口" />
      <label v-for="row in filtered" :key="row.key" class="entry" :class="{ selected: chosen.has(row.key) }">
        <a-checkbox v-if="modelValue" :checked="chosen.has(row.key)" :disabled="disabled" @change="choose([row], !chosen.has(row.key))" />
        <a-tag :color="row.key.startsWith('GET ') ? 'blue' : 'gold'">{{ row.key.split(' ')[0] }}</a-tag>
        <div class="desc">
          <strong>{{ row.group }} · {{ row.title }}</strong
          ><code>{{ row.key.split(' ')[1] }}</code>
        </div>
        <span class="perm">{{ row.permissions.join(row.any ? ' 或 ' : ' + ') }}</span>
      </label>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { visibleRoutes, applyVisible, type Endpoint } from '/@/api/system/open-api';
  const props = defineProps<{ catalog: Endpoint[]; modelValue?: string[]; disabled?: boolean }>();
  const emit = defineEmits<{ (e: 'update:modelValue', value: string[]): void }>();
  const keyword = ref(''),
    group = ref<string>(),
    method = ref<string>(),
    only = ref(false);
  const options = (list: string[]) => [...new Set(list)].sort().map((value) => ({ value, label: value }));
  const groups = computed(() => options(props.catalog.map((r) => r.group))),
    methods = computed(() => options(props.catalog.map((r) => r.key.split(' ')[0])));
  const chosen = computed(() => new Set(props.modelValue));
  const filtered = computed(() =>
    visibleRoutes(props.catalog, keyword.value, group.value, method.value).filter((r) => !only.value || chosen.value.has(r.key))
  );
  function choose(rows: Endpoint[], enable: boolean) {
    if (!props.disabled && props.modelValue) emit('update:modelValue', applyVisible(props.modelValue, rows, enable));
  }
</script>
<style scoped>
  .routes {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  .filters,
  .entry {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }
  .entries {
    max-height: max(255px, calc(100dvh - 475px));
    overflow: auto;
    border: 1px solid var(--di-border);
    border-radius: 6px;
  }
  .entry {
    padding: 10px 12px;
    border-bottom: 1px solid var(--di-border);
  }
  .entry:hover,
  .selected {
    background: var(--di-canvas);
  }
  .desc {
    display: grid;
    flex: 1 1 250px;
    gap: 4px;
    overflow-wrap: anywhere;
    min-width: 0;
  }
  .perm,
  code {
    font-size: 12px;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
</style>
