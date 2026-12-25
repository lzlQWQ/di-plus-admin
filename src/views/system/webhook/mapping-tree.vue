<template>
  <div class="tree">
    <div v-for="(node, i) in nodes" :key="i" class="node">
      <div class="line">
        <a-input v-model:value="node.key" placeholder="JSON 键名" aria-label="JSON 键名" :maxlength="64" />
        <a-select :value="node.kind" :options="kinds" aria-label="值类型" @change="change(node, $event)" />
        <a-select
          v-if="['ARRAY', 'RAW', 'DISPLAY', 'URL', 'BASE64'].includes(node.kind)"
          :value="node.path"
          @change="source(node, $event)"
          :options="options(node.kind)"
          show-search
          option-filter-prop="label"
          :dropdown-match-select-width="false"
          placeholder="搜索字段名称或编码"
        />
        <a-input v-else-if="node.kind === 'CONST'" v-model:value="node.value" placeholder="固定文本" />
        <small v-else>{{ hints[node.kind] }}</small>
        <a-button type="text" danger aria-label="移除映射" @click="rows.splice(i, 1)"><DeleteOutlined /></a-button>
      </div>
      <MappingTree
        v-if="node.children"
        :nodes="node.children"
        :sources="sources"
        :depth="depth + 1"
        :prefix="node.kind === 'OBJECT' ? prefix : node.path === 'records' ? '' : node.path ?? ''"
      />
    </div>
    <a-button type="dashed" @click="rows.push({ kind: 'RAW', key: '' })"><PlusOutlined />{{ depth ? '添加子字段' : '添加字段' }}</a-button>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { DeleteOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { childSources, type Mapping, type Source } from './hooks';
  defineOptions({ name: 'MappingTree' });
  const props = defineProps<{ nodes: Mapping[]; sources: Source[]; prefix: string; depth: number }>();
  const rows = computed(() => props.nodes);
  function source(node: Mapping, path: string) {
    if (node.kind === 'ARRAY' && node.path !== path) node.children = [];
    node.path = path;
  }
  const hints: Record<string, string> = { OBJECT: '嵌套 JSON 对象', TIME: '毫秒时间戳', REQUEST_ID: '与 X-Request-Id 相同', ACTION: '触发动作' };
  const choices = computed(() => childSources(props.sources, props.prefix, props.depth));
  const kinds = computed(() =>
    Object.entries({
      RAW: '实际值',
      DISPLAY: '显示值',
      CONST: '固定文本',
      ARRAY: '数组',
      OBJECT: '对象',
      URL: '图片 URL',
      BASE64: '图片 Base64',
      REQUEST_ID: '请求 ID',
      TIME: '时间戳',
      ACTION: '动作',
    })
      .filter(([key]) => !['ARRAY', 'OBJECT'].includes(key) || props.depth < 6)
      .map(([value, label]) => ({ value, label }))
  );
  function options(kind: string) {
    return choices.value
      .filter((s) =>
        kind === 'ARRAY'
          ? s.type === 'ARRAY'
          : ['BASE64', 'URL'].includes(kind)
          ? s.type.startsWith('IMAGE')
          : s.type !== 'ARRAY' && !s.type.startsWith('IMAGE')
      )
      .map((s) => ({ value: s.path, label: s.label + ' · ' + s.path }));
  }
  function change(node: Mapping, kind: string) {
    if (!options(kind).some((opt) => opt.value === node.path)) node.path = undefined;
    node.kind = kind;
    node.children = ['OBJECT', 'ARRAY'].includes(kind) ? [] : undefined;
    node.value = kind === 'CONST' ? '' : undefined;
  }
</script>
<style scoped>
  .tree,
  .node {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  .tree > .node > .tree {
    margin-left: 10px;
    padding: 4px 0 4px 12px;
    border-left: 2px solid var(--di-border);
  }
  .line {
    display: grid;
    grid-template-columns: minmax(80px, 1fr) minmax(110px, 1fr) minmax(130px, 1.7fr) 32px;
    align-items: center;
    gap: 8px;
  }
  .line > * {
    min-width: 0;
  }
  .tree {
    container-type: inline-size;
  }
  small {
    color: var(--di-subtle);
  }
  @container (max-width:480px) {
    .line {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 32px;
    }
    .line > :nth-child(3) {
      grid-area: 2/1/3/4;
    }
    .line > :last-child {
      grid-area: 1/3;
    }
  }
</style>
