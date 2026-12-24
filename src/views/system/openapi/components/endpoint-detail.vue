<template>
  <article>
    <div class="toolbar">
      <a-button size="small" @click="$emit('back')">← 返回模块</a-button>
      <strong>{{ endpoint.title }}</strong>
      <a-button type="link" size="small" @click="download">下载 OpenAPI</a-button>
    </div>
    <code class="path">{{ endpoint.key }}</code>
    <p>{{ operation.description }}</p>
    <a-tabs>
      <a-tab-pane key="demo" tab="调用示例">
        <p>使用 HTTPS，将尖括号内的内容、主键、版本和业务值替换为当前环境的数据。每次使用新的请求 ID。</p>
        <h4>请求示例</h4>
        <pre>{{ pretty(operation['x-request-example']) }}</pre>
        <h4>成功返回</h4>
        <pre>{{ pretty(operation['x-response-example']) }}</pre>
        <p>示例为合成数据。实际返回受字段权限限制，缺失字段请勿按空值回写。</p>
      </a-tab-pane>
      <a-tab-pane key="params" tab="请求参数">
        <div v-for="h in ['X-App-Id', 'X-App-Key']" :key="h" class="prop">
          <code>{{ h }}</code
          >header · 必填 · {{ h === 'X-App-Id' ? '应用 ID' : '应用密钥' }}
        </div>
        <div v-for="p in operation.parameters" :key="p.in + p.name" class="prop">
          <code>{{ p.name }}</code
          >{{ p.in }} · {{ p.required ? '必填' : '选填' }} · {{ type(p.schema) }} {{ p.description || p.schema.description }}
        </div>
        <template v-for="(media, name) in operation.requestBody?.content" :key="name">
          <h4>请求正文 · {{ name }}</h4>
          <pre>{{ pretty(expand(media.schema)) }}</pre>
        </template>
      </a-tab-pane>
      <a-tab-pane key="result" tab="返回与错误">
        <div v-for="(response, status) in operation.responses" :key="status">
          <h4>HTTP {{ status }} · {{ response.description }}</h4>
          <pre v-for="(media, key) in response.content" :key="key">{{ pretty(media.schema ? expand(media.schema) : media.example) }}</pre>
        </div>
      </a-tab-pane>
      <a-tab-pane key="types" tab="字段模型">
        <details v-for="(model, name) in doc.components.schemas" :key="name">
          <summary>{{ name }}</summary>
          <div v-for="(prop, key) in model.properties" :key="key" class="prop">
            <code>{{ key }}</code
            >{{ type(prop) }} {{ model.required?.includes(String(key)) ? ' · 必填' : '' }} {{ prop.description }}
          </div>
          <pre v-if="!model.properties">{{ pretty(model) }}</pre>
        </details>
        <p v-if="!Object.keys(doc.components.schemas).length">本接口的模型已内联在请求或返回参数中。</p>
      </a-tab-pane>
    </a-tabs>
  </article>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import type { Endpoint, EndpointDoc, DocSchema } from '/@/api/system/open-api';
  const props = defineProps<{ endpoint: Endpoint; doc: EndpointDoc }>();
  defineEmits<{ back: [] }>();
  const operation = computed(() => Object.values(Object.values(props.doc.paths)[0])[0]);
  const pretty = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  const refName = (s: DocSchema) => s.$ref?.split('/').pop();
  const expand = (s: DocSchema) => props.doc.components.schemas[refName(s) ?? ''] ?? s;
  function type(s: DocSchema): string {
    if (s.items) return type(s.items) + '[]';
    return refName(s) ?? s.format ?? s.enum?.join(' / ') ?? s.type ?? 'object';
  }
  function download() {
    const url = URL.createObjectURL(new Blob([pretty(props.doc)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = props.endpoint.key.replace(/[^a-zA-Z0-9_-]+/g, '-') + '.openapi.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>
<style scoped>
  article {
    padding: 0 16px 16px;
    overflow-wrap: anywhere;
  }
  .toolbar {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 12px 0;
    flex-wrap: wrap;
    background: var(--di-surface);
    position: sticky;
    top: 0;
    z-index: 3;
  }
  .toolbar strong {
    flex: 1;
  }
  .path,
  summary {
    color: var(--di-link);
  }
  p {
    color: var(--di-secondary);
    margin: 8px 0;
  }
  pre {
    background: var(--di-muted);
    border-radius: 6px;
    padding: 12px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: 13px;
  }
  .prop,
  summary {
    padding: 8px 0;
    border-bottom: 1px solid var(--di-line);
  }
  summary {
    cursor: pointer;
  }
  .prop code {
    display: inline-block;
    min-width: 160px;
    font-weight: 600;
    margin-right: 8px;
  }
</style>
