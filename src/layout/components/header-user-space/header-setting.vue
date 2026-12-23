<!--  * 设置模块  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :title="$t('setting.title')" :open="visible" :dirty="false" @close="close">
    <a-form layout="horizontal" :label-col="{ span: 8 }">
      <a-form-item label="语言/Language">
        <a-select v-model:value="formState.language" @change="locale = formState.language" style="width: 120px">
          <a-select-option v-for="item in i18nList" :key="item.value" :value="item.value">{{ item.text }} </a-select-option>
        </a-select>
      </a-form-item>
      <a-form-item :label="$t('setting.darkmode')">
        <a-radio-group v-model:value="formState.appearance" button-style="solid">
          <a-radio-button value="system">{{ $t('setting.system') }}</a-radio-button>
          <a-radio-button value="light">{{ $t('setting.light') }}</a-radio-button>
          <a-radio-button value="dark">{{ $t('setting.dark') }}</a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item :label="$t('setting.border.radius')">
        <a-slider v-model:value="formState.borderRadius" :min="0" :max="6" />
      </a-form-item>
      <a-form-item :label="$t('setting.menu.width')" v-if="formState.layout === LAYOUT_ENUM.SIDE.value">
        <a-input-number v-model:value="formState.sideMenuWidth" :min="1" /> 像素（px）
      </a-form-item>
      <a-form-item :label="$t('setting.page.width')" v-if="formState.layout === LAYOUT_ENUM.TOP.value">
        <a-input v-model:value="formState.pageWidth" /> 像素（px）或者 百分比
      </a-form-item>
      <a-form-item :label="$t('setting.menu.layout')">
        <a-radio-group button-style="solid" v-model:value="formState.layout">
          <a-radio-button v-for="item in $enumPlugin.getValueDescList('LAYOUT_ENUM')" :key="item.value" :value="item.value">
            {{ item.desc }}
          </a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item :label="$t('setting.menu.theme')">
        <a-radio-group v-model:value="formState.menuMode" button-style="solid">
          <a-radio-button value="auto">{{ $t('setting.autoMenu') }}</a-radio-button>
          <a-radio-button value="dark">{{ $t('setting.dark') }}</a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item :label="$t('setting.compact')">
        <a-radio-group v-model:value="formState.compactFlag" button-style="solid">
          <a-radio-button :value="false">默认</a-radio-button> <a-radio-button :value="true">紧凑</a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item :label="$t('setting.pagetag.location')">
        <a-radio-group v-model:value="formState.pageTagLocation" button-style="solid">
          <a-radio-button value="top">顶部</a-radio-button> <a-radio-button value="center">中部</a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item :label="$t('setting.pagetag.style')">
        <a-radio-group v-model:value="formState.pageTagStyle" button-style="solid">
          <a-radio-button value="default">默认</a-radio-button> <a-radio-button value="antd">Ant</a-radio-button>
          <a-radio-button value="chrome">Chrome</a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item :label="$t('setting.menu.expand')" v-if="formState.layout === LAYOUT_ENUM.SIDE.value">
        <a-switch v-model:checked="formState.menuSingleExpandFlag" checked-children="单个" un-checked-children="多个" />
      </a-form-item>
      <a-form-item :label="$t('setting.pagetag')">
        <a-switch v-model:checked="formState.pageTagFlag" checked-children="显示" un-checked-children="隐藏" />
      </a-form-item>
      <a-form-item :label="$t('setting.bread')">
        <a-switch v-model:checked="formState.breadCrumbFlag" checked-children="显示" un-checked-children="隐藏" />
      </a-form-item>
      <a-form-item :label="$t('setting.footer')">
        <a-switch v-model:checked="formState.footerFlag" checked-children="显示" un-checked-children="隐藏" />
      </a-form-item>
      <a-form-item :label="$t('setting.watermark')">
        <a-switch v-model:checked="formState.watermarkFlag" checked-children="显示" un-checked-children="隐藏" />
      </a-form-item>
      <a-form-item :label="$t('setting.helpdoc')">
        <a-switch v-model:checked="formState.helpDocFlag" checked-children="显示" un-checked-children="隐藏" />
      </a-form-item>
      <a-form-item :label="$t('setting.helpdoc.expand')" v-if="formState.helpDocFlag">
        <a-switch v-model:checked="formState.helpDocExpandFlag" checked-children="默认展开" un-checked-children="默认不展开" />
      </a-form-item>
    </a-form>
    <template #footer>
      <a-space wrap>
        <a-button @click="copy">复制配置信息</a-button>
        <a-button danger @click="reset">恢复默认配置</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { h, ref } from 'vue';
  import { i18nList } from '/@/i18n/index';
  import { useI18n } from 'vue-i18n';
  import localStorageKeyConst from '/@/constants/local-storage-key-const';
  import { LAYOUT_ENUM } from '/@/constants/layout-const';
  import { localSave } from '/@/utils/local-util';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { Modal } from 'ant-design-vue';
  const visible = ref(false);
  defineExpose({ show });
  function close() {
    visible.value = false;
  }
  function show() {
    visible.value = true;
  } // ----------------- 配置信息操作 -----------------
  function copy() {
    let content = JSON.stringify(formState.$state, null, 2); // 创建元素用于复制
    const aux = document.createElement('input'); // 设置元素内容
    aux.setAttribute('value', content); // 将元素插入页面进行调用
    document.body.appendChild(aux); // 复制内容
    aux.select(); // 将内容复制到剪贴板
    document.execCommand('copy'); // 删除创建元素
    document.body.removeChild(aux);
    Modal.success({ title: '复制成功', content: h('div', {}, [h('p', '可以直接修改 /@/config/app-config.ts 文件保存此配置')]) });
  }
  function reset() {
    formState.reset();
    locale.value = formState.language;
  }
  const { locale } = useI18n();
  const formState = useAppConfigStore();
  formState.$subscribe(
    (_, state) => {
      localSave(localStorageKeyConst.APP_CONFIG, JSON.stringify(state));
    },
    { flush: 'sync' }
  );
</script>
