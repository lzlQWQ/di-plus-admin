<!--  * 代码生成 预览代码  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel title="代码预览" :open="visibleFlag" @close="onClose" :dirty="false">
    <a-spin v-if="configState === 'loading'" tip="正在读取代码配置"><div class="config-loading"></div></a-spin>
    <a-empty v-else-if="configState === 'missing'" description="请先在「详情」中保存代码配置，再预览代码" />
    <a-empty v-else-if="configState === 'error'" description="代码配置读取失败，请关闭后重试" />
    <template v-else-if="configState === 'ready'">
      <a-row justify="space-between" class="margin-bottom10">
        <a-radio-group v-model:value="languageType" button-style="solid" @change="onChangeLanguageType">
          <a-radio-button v-if="frontLanguage === JS_FRONT_LANGUAGE" :value="JS_FRONT_LANGUAGE">JavaScript代码</a-radio-button>
          <a-radio-button v-else :value="TS_FRONT_LANGUAGE">TypeScript代码</a-radio-button>
          <a-radio-button :value="LANGUAGE_LIST[2]">Java代码</a-radio-button>
          <a-radio-button :value="LANGUAGE_LIST[3]">SQL代码</a-radio-button>
        </a-radio-group>
        <a-button v-privilege="'support:codeGenerator:manage'" type="primary" :loading="downloading" @click="download"><strong>下载代码</strong></a-button>
      </a-row>
      <a-tabs v-model:activeKey="fileKey" size="small" @change="onChangeTab"> <a-tab-pane v-for="item in tabList" :key="item" :tab="item" /> </a-tabs>
      <div v-if="resultCode" class="preview-title">
        <span>{{ getLanguage() }}</span>
        <CopyIcon :value="resultCode" label="复制代码" />
      </div>
      <pre><code ref="sourceBlock" :key="renderKey" :class="codeClass">{{ resultCode }}</code></pre>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { hasGeneratorConfig, useGeneratorAccess, type GeneratorTable } from '../../generator-model';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { computed, nextTick, ref } from 'vue';
  import { codeGeneratorApi } from '/@/api/support/code-generator-api';
  import { CODE_FRONT_LANGUAGE_ENUM } from '/@/constants/support/code-generator-const';
  import {
    isJsonDataType,
    JAVA_FILE_LIST,
    JSON_FIELD_SHAPE,
    JSON_OBJECT_SOURCE,
    LANGUAGE_LIST,
    JS_FILE_LIST,
    SQL_FILE_LIST,
    TS_FILE_LIST,
  } from '../../code-generator-util';
  import { convertUpperCamel } from '/@/utils/str-util';
  import { errorReporter } from '/@/lib/error-reporter';
  import { lineNumbersBlock } from '/@/lib/highlight-line-number';
  import hljs from 'highlight.js';
  import 'highlight.js/styles/github-dark.css';
  import javascript from 'highlight.js/lib/languages/javascript';
  import typescript from 'highlight.js/lib/languages/typescript';
  import java from 'highlight.js/lib/languages/java';
  import sql from 'highlight.js/lib/languages/sql';
  import CopyIcon from '/@/components/framework/copy-icon/index.vue';
  // 显示
  const visibleFlag = ref(false);
  const configState = ref<'loading' | 'missing' | 'error' | 'ready'>('loading');
  let previewRequestId = 0;
  const downloading = ref(false);
  const canManage = useGeneratorAccess(useUserStore(), onClose);
  const current = (id: number) => id === previewRequestId && visibleFlag.value && canManage();
  async function showModal(tableInfo: GeneratorTable) {
    if (!canManage()) return;
    const configRequestId = ++previewRequestId;
    tableName.value = tableInfo.tableName;
    jsonJavaFileList.value = [];
    configState.value = 'loading';
    frontLanguage.value = TS_FRONT_LANGUAGE;
    languageType.value = TS_FRONT_LANGUAGE;
    fileKey.value = TS_FILE_LIST[0];
    resultCode.value = '';
    visibleFlag.value = true;
    try {
      const configResult = await codeGeneratorApi.queryConfig(tableInfo.tableName);
      if (!current(configRequestId)) return;
      if (!hasGeneratorConfig(configResult.data)) {
        configState.value = 'missing';
        return;
      }
      jsonJavaFileList.value = collectJsonJavaFiles(configResult.data?.fields);
      frontLanguage.value = getFrontLanguage(configResult.data?.basic?.frontLanguage);
      languageType.value = frontLanguage.value;
      fileKey.value = getFrontFileList()[0];
      configState.value = 'ready';
      onChangeTab(fileKey.value);
    } catch (e) {
      if (!current(configRequestId)) return;
      configState.value = 'error';
      errorReporter.captureError(e);
    }
  } // 关闭
  function onClose() {
    ++previewRequestId;
    visibleFlag.value = false;
    configState.value = 'loading';
    tableName.value = '';
    resultCode.value = '';
    jsonJavaFileList.value = [];
  } // ------------------ 表------------------
  const tableName = ref('');
  // ------------------ 标签页 ------------------
  const JS_FRONT_LANGUAGE = CODE_FRONT_LANGUAGE_ENUM.JS.value;
  const TS_FRONT_LANGUAGE = CODE_FRONT_LANGUAGE_ENUM.TS.value;
  const frontLanguage = ref(TS_FRONT_LANGUAGE);
  const languageType = ref(TS_FRONT_LANGUAGE);
  const jsonJavaFileList = ref<string[]>([]);
  const tabList = computed(() => {
    if (languageType.value === JS_FRONT_LANGUAGE || languageType.value === TS_FRONT_LANGUAGE) {
      return getFrontFileList();
    } else if (languageType.value === LANGUAGE_LIST[3]) {
      return SQL_FILE_LIST;
    } else {
      return [...JAVA_FILE_LIST, ...jsonJavaFileList.value];
    }
  });

  function getFrontLanguage(frontLanguageValue?: string) {
    return frontLanguageValue === JS_FRONT_LANGUAGE ? JS_FRONT_LANGUAGE : TS_FRONT_LANGUAGE;
  }

  function getFrontFileList() {
    return frontLanguage.value === JS_FRONT_LANGUAGE ? JS_FILE_LIST : TS_FILE_LIST;
  }

  function collectJsonJavaFiles(fields: any[] | undefined) {
    const fileSet = new Set<string>();
    (fields ?? []).forEach((field) => {
      if (!isJsonDataType(field.dataType) || !field.jsonConfig) {
        return;
      }
      const jsonConfig = field.jsonConfig;
      if (jsonConfig.objectSource === JSON_OBJECT_SOURCE.GENERATED && jsonConfig.generatedType?.typeName) {
        fileSet.add(`java/domain/bo/${jsonConfig.generatedType.typeName}.java`);
      }
      if (jsonConfig.shape === JSON_FIELD_SHAPE.BASIC_ARRAY || jsonConfig.shape === JSON_FIELD_SHAPE.OBJECT_ARRAY) {
        fileSet.add(`java/dao/typehandler/${convertUpperCamel(field.fieldName)}JsonTypeHandler.java`);
      }
    });
    return Array.from(fileSet);
  }
  const fileKey = ref(TS_FILE_LIST[0]);
  function getLanguage() {
    if (languageType.value === LANGUAGE_LIST[3]) {
      return 'sql';
    }
    if (fileKey.value && fileKey.value.endsWith('.sql')) {
      return 'sql';
    }
    if (languageType.value === JS_FRONT_LANGUAGE) {
      return 'javascript';
    } else if (languageType.value === TS_FRONT_LANGUAGE) {
      return 'typescript';
    } else {
      return 'java';
    }
  }
  function onChangeLanguageType(e: { target: { value: string } }) {
    if (e.target.value === JS_FRONT_LANGUAGE || e.target.value === TS_FRONT_LANGUAGE) {
      fileKey.value = getFrontFileList()[0];
    } else if (e.target.value === LANGUAGE_LIST[3]) {
      fileKey.value = SQL_FILE_LIST[0];
    } else {
      fileKey.value = JAVA_FILE_LIST[0];
    }
    onChangeTab(fileKey.value);
  } // ------------------ 下载代码 ------------------
  async function download() {
    if (downloading.value || configState.value !== 'ready' || !visibleFlag.value || !canManage()) return;
    const table = tableName.value;
    downloading.value = true;
    try {
      await codeGeneratorApi.download(table);
    } catch (e) {
      if (visibleFlag.value && table === tableName.value && canManage()) errorReporter.captureError(e);
    } finally {
      downloading.value = false;
    }
  } // ------------------ 查询代码 ------------------
  const codeClass = ref('language-javascript');
  const languageModuleMap: Record<string, typeof javascript> = {
    javascript: javascript,
    typescript: typescript,
    java: java,
    sql: sql,
  };
  function onChangeTab(tab: string) {
    if (!visibleFlag.value || configState.value !== 'ready' || !canManage() || !tabList.value.includes(tab)) return;
    fileKey.value = tab;
    const language = getLanguage();
    hljs.registerLanguage(language, languageModuleMap[language] || javascript);
    codeClass.value = 'language-' + language;
    void generateCode(tab, tableName.value);
  }
  const sourceBlock = ref<HTMLElement>();
  const renderKey = ref(0);
  const resultCode = ref('');
  async function generateCode(templateFile: string, tableName: string) {
    const requestId = ++previewRequestId;
    resultCode.value = '';
    try {
      const result = await codeGeneratorApi.preview({ templateFile, tableName });
      if (!current(requestId)) return;
      resultCode.value = result.data;
      // 高亮库会改写代码节点。即使两个模板内容相同，也要从本次的原文重新渲染。
      renderKey.value = requestId;
      await nextTick();
      const block = sourceBlock.value;
      if (!current(requestId) || !block || !resultCode.value) return;
      hljs.highlightElement(block);
      lineNumbersBlock(block);
    } catch (e) {
      if (current(requestId)) errorReporter.captureError(e);
    }
  }
  defineExpose({ showModal });
</script>
<style lang="less" scoped>
  .config-loading {
    min-height: 120px;
  }
  .preview-title {
    font-weight: 600;
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin: 5px 0px;
  }
  .preview-block {
    font-size: 12px;
    padding: 10px 5px;
  }
  :deep(.hljs) {
    .hljs-ln-numbers {
      text-align: center;
      color: var(--di-subtle);
      border-right: 1px solid var(--di-border);
      vertical-align: top;
      padding-right: 5px !important;
    }
    .hljs-ln-code {
      padding-left: 5px !important;
    }
  }
</style>
