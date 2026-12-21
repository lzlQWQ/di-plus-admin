<!--  * 代码生成 预览代码  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-drawer
    title="代码预览"
    :open="visibleFlag"
    :width="1200"
    :footerStyle="{ textAlign: 'right' }"
    :bodyStyle="{ padding: '8px 24px' }"
    @close="onClose"
    :maskClosable="false"
    :destroyOnClose="true"
  >
    <template v-if="configLoaded">
      <a-row justify="space-between" class="margin-bottom10">
        <a-radio-group v-model:value="languageType" button-style="solid" @change="onChangeLanguageType">
          <a-radio-button v-if="frontLanguage === JS_FRONT_LANGUAGE" :value="JS_FRONT_LANGUAGE">JavaScript代码</a-radio-button>
          <a-radio-button v-else :value="TS_FRONT_LANGUAGE">TypeScript代码</a-radio-button> <a-radio-button :value="LANGUAGE_LIST[2]">Java代码</a-radio-button>
          <a-radio-button :value="LANGUAGE_LIST[3]">SQL代码</a-radio-button>
        </a-radio-group>
        <a-button v-privilege="'support:codeGenerator:manage'" type="link" @click="download" danger size="small"><strong>下载代码</strong></a-button>
      </a-row>
      <a-tabs v-model:activeKey="fileKey" size="small" @change="onChangeTab"> <a-tab-pane v-for="item in tabList" :key="item" :tab="item" /> </a-tabs>
      <div>
        <pre><code :class="codeClass">{{resultCode}}</code></pre>
      </div>
    </template>
  </a-drawer>
</template>
<script setup lang="ts">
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
  import { message } from 'ant-design-vue'; // ------------------ 显示，关闭 ------------------
  // 显示
  const visibleFlag = ref(false);
  const configLoaded = ref(false);
  let previewRequestId = 0;
  async function showModal(tableInfo) {
    if (!useUserStore().hasPermission('support:codeGenerator:manage')) return;
    const configRequestId = ++previewRequestId;
    tableName.value = tableInfo.tableName;
    tableComment.value = tableInfo.tableComment;
    jsonJavaFileList.value = [];
    configLoaded.value = false;
    frontLanguage.value = TS_FRONT_LANGUAGE;
    languageType.value = TS_FRONT_LANGUAGE;
    fileKey.value = TS_FILE_LIST[0];
    resultCode.value = '';
    visibleFlag.value = true;
    try {
      const configResult = await codeGeneratorApi.queryConfig(tableInfo.tableName);
      if (!visibleFlag.value || configRequestId !== previewRequestId) {
        return;
      }
      jsonJavaFileList.value = collectJsonJavaFiles(configResult.data?.fields);
      frontLanguage.value = getFrontLanguage(configResult.data?.basic?.frontLanguage);
      languageType.value = frontLanguage.value;
      fileKey.value = getFrontFileList()[0];
      configLoaded.value = true;
      nextTick(() => {
        onChangeTab(fileKey.value);
      });
    } catch (e) {
      errorReporter.captureError(e);
    }
  } // 关闭
  function onClose() {
    ++previewRequestId;
    configLoaded.value = false;
    visibleFlag.value = false;
  } // ------------------ 表------------------
  const tableName = ref('');
  const tableComment = ref(''); // ------------------ 标签页 ------------------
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
  function onChangeLanguageType(e) {
    if (e.target.value === JS_FRONT_LANGUAGE || e.target.value === TS_FRONT_LANGUAGE) {
      fileKey.value = getFrontFileList()[0];
    } else if (e.target.value === LANGUAGE_LIST[3]) {
      fileKey.value = SQL_FILE_LIST[0];
    } else {
      fileKey.value = JAVA_FILE_LIST[0];
    }
    onChangeTab(fileKey.value);
  } // ------------------ 下载代码 ------------------
  function download(rowData) {
    if (!useUserStore().hasPermission('support:codeGenerator:manage')) return;
    codeGeneratorApi.download(tableName.value);
  } // ------------------ 查询代码 ------------------
  const codeClass = ref('language-javascript');
  const languageModuleMap = {
    javascript: javascript,
    typescript: typescript,
    java: java,
    sql: sql,
  };
  function onChangeTab(tab) {
    if (!configLoaded.value) {
      return;
    }
    let templateFile = tab;
    let language = getLanguage();
    hljs.registerLanguage(language, languageModuleMap[language] || javascript);
    codeClass.value = 'language-' + language;
    nextTick(() => {
      generateCode(templateFile, tableName.value);
    });
  }
  const resultCode = ref('');
  async function generateCode(templateFile, tableName) {
    if (!useUserStore().hasPermission('support:codeGenerator:manage')) return;
    const requestId = ++previewRequestId;
    try {
      let result = await codeGeneratorApi.preview({ templateFile, tableName });
      if (!visibleFlag.value || requestId !== previewRequestId) {
        return;
      }
      resultCode.value = result.data;
      nextTick(() => {
        document.querySelectorAll('pre code').forEach((block) => {
          block.setAttribute('highlighted', 'true');
          hljs.highlightElement(block);
          lineNumbersBlock(block);
          block.innerHTML =
            "<div><div style='padding: 5px 0px 10px 20px;float:right'><span style='margin-right: 10px;padding: 5px;border: white solid 1px;color:white;border-radius: 2px'>" +
            block.className.match(/(?<=language-).*(?= hljs)/).toString() +
            "</span><button class='ant-btn ant-btn-sm' >复制代码</button></div>" +
            block.innerHTML +
            '</div>';
          let copyButton = block.querySelector('button');
          if (copyButton != null) {
            copyButton.onclick = function () {
              copy(resultCode.value);
              message.success('复制成功！');
            };
          }
        });
      });
    } catch (e) {
      errorReporter.captureError(e);
    }
  }
  function copy(value) {
    let textarea = document.createElement('textarea');
    document.body.appendChild(textarea);
    textarea.value = value;
    textarea.select();
    document.execCommand('Copy');
    document.body.removeChild(textarea);
  }
  defineExpose({ showModal });
</script>
<style lang="less" scoped>
  .preview-title {
    font-weight: 600;
    margin: 5px 0px;
  }
  .preview-block {
    font-size: 12px;
    padding: 10px 5px;
  }
  :deep(.hljs) {
    .hljs-ln-numbers {
      text-align: center;
      color: #ccc;
      border-right: 1px solid #ccc;
      vertical-align: top;
      padding-right: 5px !important;
    }
    .hljs-ln-code {
      padding-left: 5px !important;
    }
  }
</style>
