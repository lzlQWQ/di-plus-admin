<template>
  <article>
    <div class="toolbar">
      <a-button size="small" @click="$emit('back')">← 返回模块</a-button>
      <strong>{{ endpoint.title }}</strong>
      <a-button type="link" size="small" @click="download">下载 OpenAPI</a-button>
    </div>
    <div class="route">
      <a-tag :color="method === 'GET' ? 'blue' : method === 'DELETE' ? 'red' : 'gold'">{{ method }}</a-tag>
      <code>{{ path }}</code>
      <div class="copies">
        <CopyIcon :value="path" label="复制路径" />
        <CopyIcon :value="address" label="复制地址" :title="address" />
      </div>
    </div>
    <dl v-if="sections.length" class="meta notes">
      <template v-for="section in sections" :key="section.title">
        <dt>{{ section.title }}</dt>
        <dd>{{ section.text.replace(/^。+/, '') }}</dd>
      </template>
    </dl>
    <p v-else class="meta">{{ operation.description }}</p>
    <a-tabs v-model:active-key="tab" size="small" class="sections" :tab-bar-gutter="20">
      <a-tab-pane key="request" tab="请求示例" />
      <a-tab-pane key="success" :tab="operation.deprecated ? '停用后返回' : '成功返回'" />
      <a-tab-pane key="params" tab="请求参数" />
      <a-tab-pane key="result" tab="返回与错误" />
      <a-tab-pane key="types" tab="字段模型" />
    </a-tabs>
    <div class="pane" :key="tab">
      <template v-if="tab === 'request'">
        <p>按服务地址选择 HTTP 或 HTTPS，替换占位符及示例业务值。每次调用请生成新的 X-Request-Id。</p>
        <DocCode :value="operation['x-request-example']" />
      </template>
      <template v-else-if="tab === 'success'">
        <p>HTTP 200 · {{ operation.responses['200'].description }} 示例使用合成数据。</p>
        <DocCode :value="operation['x-response-example']" />
      </template>
      <template v-else-if="tab === 'params'">
        <a-radio-group v-model:value="paramPart" size="small" aria-label="参数位置" class="choices">
          <a-radio-button v-for="item in parts" :key="item.key" :value="item.key">{{ item.label }}</a-radio-button>
        </a-radio-group>
        <template v-if="paramPart === 'body'">
          <div v-for="(media, name) in operation.requestBody?.content" :key="name" class="media">
            <p>{{ name }}</p>
            <DocCode :value="expand(media.schema)" />
          </div>
        </template>
        <div v-else class="fields">
          <template v-if="paramPart === 'header'">
            <div v-for="h in ['X-App-Id', 'X-App-Key']" :key="h" class="prop">
              <code>{{ h }}</code
              ><span>必填 · string</span><span>{{ h === 'X-App-Id' ? '应用 ID' : '应用密钥' }}</span>
            </div>
          </template>
          <div v-for="p in parameters" :key="p.name" class="prop">
            <code>{{ p.name }}</code
            ><span>{{ p.required ? '必填' : '选填' }} · {{ type(p.schema) }}</span>
            <span>{{ p.description || p.schema.description }}</span>
          </div>
        </div>
      </template>
      <template v-else-if="tab === 'result'">
        <a-radio-group v-model:value="status" size="small" class="choices" aria-label="HTTP 状态码">
          <a-radio-button v-for="(_, key) in operation.responses" :key="key" :value="key">{{ key }}</a-radio-button>
        </a-radio-group>
        <p>HTTP {{ status }} · {{ response.description }}</p>
        <DocCode v-for="(media, name) in response.content" :key="status + name" :value="media.schema ? expand(media.schema) : media.example" />
      </template>
      <template v-else-if="model">
        <a-tabs v-model:active-key="modelName" size="small" class="models" :tab-bar-gutter="16">
          <a-tab-pane v-for="(_, name) in doc.components.schemas" :key="name" :tab="name" />
        </a-tabs>
        <div v-if="model.properties" :key="modelName" class="fields">
          <div v-for="(prop, key) in model.properties" :key="key" class="prop">
            <code>{{ key }}</code
            ><span>{{ type(prop) }}{{ model.required?.includes(String(key)) ? ' · 必填' : '' }}</span>
            <span>{{ prop.description }}</span>
          </div>
        </div>
        <DocCode v-else :value="model" />
      </template>
      <p v-else>本接口的模型已内联在请求或返回参数中。</p>
    </div>
  </article>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import type { Endpoint, EndpointDoc, DocSchema } from '/@/api/system/open-api';
  import CopyIcon from '/@/components/framework/copy-icon/index.vue';
  import DocCode from './doc-code.vue';
  import { descriptionSections, endpointAddress, formatCode } from './doc-code';
  const props = defineProps<{ endpoint: Endpoint; doc: EndpointDoc }>();
  defineEmits<{ back: [] }>();
  const tab = ref('request'),
    paramPart = ref('header'),
    status = ref('200');
  const modelName = ref(Object.keys(props.doc.components.schemas)[0]);
  const model = computed(() => props.doc.components.schemas[modelName.value]);
  const [method, path] = props.endpoint.key.split(' ');
  const address = endpointAddress(import.meta.env.VITE_APP_API_URL, window.location.origin, path);
  const operation = computed(() => props.doc.paths[path][method.toLowerCase()]);
  const sections = computed(() => descriptionSections(operation.value.description));
  const response = computed(() => operation.value.responses[status.value]);
  const parameters = computed(() => operation.value.parameters.filter((p) => p.in === paramPart.value));
  const parts = computed(() =>
    [
      { key: 'header', label: '请求头' },
      { key: 'path', label: '路径参数' },
      { key: 'query', label: '查询参数' },
      { key: 'body', label: '请求正文' },
    ].filter(
      (item) =>
        item.key === 'header' || (item.key === 'body' ? operation.value.requestBody : operation.value.parameters.some((p) => p.in === item.key))
    )
  );
  const refName = (s: DocSchema) => s.$ref?.split('/').pop();
  const expand = (s: DocSchema) => props.doc.components.schemas[refName(s) ?? ''] ?? s;
  function type(s: DocSchema): string {
    if (s.items) return type(s.items) + '[]';
    return refName(s) ?? s.format ?? s.enum?.join(' / ') ?? s.type ?? 'object';
  }
  function download() {
    const url = URL.createObjectURL(new Blob([formatCode(props.doc)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = props.endpoint.key.replace(/[^a-zA-Z0-9_-]+/g, '-') + '.openapi.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>
<style scoped>
  article {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 390px;
    overflow-wrap: anywhere;
    padding: 0 16px 14px;
  }
  .toolbar,
  .route,
  .copies {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .toolbar {
    padding: 10px 0;
  }
  .toolbar strong {
    flex: 1;
  }
  .route {
    background: var(--di-muted);
    padding: 6px 9px;
    border-radius: 6px;
  }
  .route code {
    color: var(--di-text);
    font-size: 13px;
    flex: 1 1 190px;
    min-width: 0;
  }
  .route .ant-tag {
    margin: 0;
    font-weight: 600;
  }
  .copies {
    margin-left: auto;
    gap: 3px;
  }
  p,
  .notes {
    color: var(--di-secondary);
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
  }
  .meta {
    flex: none;
    margin-top: 7px;
  }
  .notes {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 6px 12px;
  }
  .notes dt {
    font-weight: 600;
    color: var(--di-text);
  }
  .notes dd {
    margin: 0;
  }
  .sections,
  .models,
  .choices {
    flex: none;
  }
  .choices {
    display: flex;
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .sections :deep(.ant-tabs-nav),
  .models :deep(.ant-tabs-nav) {
    margin-bottom: 0;
  }
  .pane,
  .media {
    min-height: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 9px;
    overflow: auto;
  }
  .pane {
    padding-top: 10px;
    min-height: 205px;
  }
  .media {
    min-height: 155px;
  }
  .fields {
    overflow: auto;
    min-height: 96px;
  }
  .prop {
    display: grid;
    grid-template-columns: minmax(110px, 25%) minmax(90px, 24%) 1fr;
    gap: 12px;
    padding: 9px 5px;
    border-bottom: 1px solid var(--di-line);
  }
  .prop code {
    font-weight: 600;
  }
  .prop span {
    color: var(--di-secondary);
  }
  @container (max-width: 740px) {
    article {
      padding-inline: 10px;
      min-height: 440px;
    }
    .toolbar {
      justify-content: space-between;
    }
    .toolbar strong {
      order: -1;
      flex-basis: 100%;
    }
    .sections :deep(.ant-tabs-nav-wrap) {
      flex-basis: 100%;
    }
    .sections :deep(.ant-tabs-nav-list) {
      width: 100%;
      flex-wrap: wrap;
      column-gap: 12px;
      transform: none !important;
    }
    .sections :deep(.ant-tabs-tab) {
      margin: 0 !important;
      padding-block: 6px;
    }
    /* 换行后用当前标签的底边标识选择，避免指示条落在另一行。 */
    .sections :deep(.ant-tabs-ink-bar) {
      display: none;
    }
    .sections :deep(.ant-tabs-tab-active) {
      box-shadow: inset 0 -2px var(--di-link);
    }
    .prop {
      grid-template-columns: 1fr 1fr;
      gap: 4px;
    }
    .prop span:last-child {
      grid-column: 1/-1;
    }
  }
</style>
