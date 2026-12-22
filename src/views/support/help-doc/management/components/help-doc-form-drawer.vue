<!--  * 帮助文档表单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :busy="submitting" :title="formData.id ? '编辑系统手册' : '新建系统手册'" :open="visibleFlag" @close="onClose">
    <a-form ref="formRef" :model="formData" :rules="formRules" :label-col="{ span: 3 }" :wrapper-col="{ span: 20 }">
      <a-form-item label="标题" name="title"> <a-input v-model:value="formData.title" placeholder="请输入标题" /> </a-form-item>
      <a-form-item label="目录" name="helpDocCatalogId">
        <HelpDocCatalogTreeSelect v-model:value="formData.helpDocCatalogId" style="width: 100%" />
      </a-form-item>
      <a-form-item label="作者" name="author"> <a-input v-model:value="formData.author" placeholder="请输入作者" /> </a-form-item>
      <a-form-item label="排序" name="sort">
        <a-input-number v-model:value="formData.sort" placeholder="值越小越靠前" />（值越小越靠前）
      </a-form-item>
      <a-form-item label="是否首页显示">
        <a-radio-group v-model:value="relateHomeFlag" button-style="solid">
          <a-radio-button :value="true">首页显示</a-radio-button> <a-radio-button :value="false">首页不用显示</a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item label="关联菜单" v-if="!relateHomeFlag">
        <MenuTreeSelect v-model:value="formData.relationIdList" ref="menuTreeSelect" />
      </a-form-item>
      <a-form-item label="公告内容" name="contentHtml">
        <Wangeditor ref="contentRef" :modelValue="formData.contentHtml" :height="300" />
      </a-form-item>
      <a-form-item label="附件">
        <Upload
          :show-upload-btn="$privilege('support:file:upload')"
          :defaultFileList="defaultFileList"
          :maxUploadSize="10"
          :folder="FILE_FOLDER_TYPE_ENUM.HELP_DOC.value"
          buttonText="上传附件"
          listType="text"
          extraMsg="最多上传10个附件"
          @change="changeAttachment"
        />
      </a-form-item>
    </a-form>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">取消</a-button>
        <a-button
          v-if="$privilege(formData.id ? 'support:helpDoc:update' : 'support:helpDoc:add')"
          type="primary"
          :loading="submitting"
          @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { nextTick, reactive, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import _ from 'lodash';
  import { Loading } from '/@/components/framework/loading';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import Wangeditor from '/@/components/framework/wangeditor/index.vue';
  import Upload from '/@/components/support/file-upload/index.vue';
  import HelpDocCatalogTreeSelect from './help-doc-catalog-tree-select.vue';
  import MenuTreeSelect from '/@/components/system/menu-tree-select/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { ROOT_ID } from '/@/types/id';
  const emits = defineEmits(['reloadList']); // ------------------ 显示，关闭 ------------------
  // 显示
  const visibleFlag = ref(false);
  function showModal(helpDocId) {
    if (visibleFlag.value) {
      message.warning('请先完成或关闭当前表单');
      return;
    }
    relateHomeFlag.value = false;
    Object.assign(formData, defaultFormData);
    defaultFileList.value = [];
    if (helpDocId) {
      getDetail(helpDocId);
    }
    visibleFlag.value = true;
    nextTick(() => {
      formRef.value.clearValidate();
    });
  } // 关闭
  function onClose() {
    visibleFlag.value = false;
  } // ------------------ 表单 ------------------
  const formRef = ref();
  const contentRef = ref();
  const relateHomeFlag = ref(false);
  const defaultFormData = {
    id: undefined,
    helpDocCatalogId: undefined,
    title: undefined, // 标题
    author: undefined, // 作者
    sort: 0, // 排序
    attachment: [], // 附件
    relationIdList: [], //关联id集合
    contentHtml: '', // html内容
    contentText: '', // 纯文本内容
  };
  const formData = reactive({ ...defaultFormData });
  const formRules = {
    title: [{ required: true, message: '请输入' }],
    helpDocCatalogId: [{ required: true, message: '请选择目录' }],
    author: [{ required: true, message: '请输入作者' }],
    sort: [{ required: true, message: '请输入排序' }],
    contentHtml: [{ required: true, message: '请输入内容' }],
  }; // 查询详情
  async function getDetail(helpDocId) {
    submitting.value = true;
    try {
      Loading.show();
      const result = await helpDocApi.queryDetail(helpDocId);
      if (result.data?.id !== helpDocId || !useUserStore().hasPermission('support:helpDoc:update')) {
        onClose();
        return;
      }
      const attachment = result.data.attachment;
      if (!_.isEmpty(attachment)) {
        defaultFileList.value = attachment;
      } else {
        defaultFileList.value = [];
      }
      Object.assign(formData, result.data);
      formData.id = result.data.id;
      formData.helpDocCatalogId = result.data.helpDocCatalogId ?? ROOT_ID;
      formData.relationIdList = result.data.relationList ? result.data.relationList.map((e) => e.relationId) : [];
      relateHomeFlag.value = formData.relationIdList.length === 1 && formData.relationIdList[0] === ROOT_ID;
    } catch (err) {
      onClose();
      errorReporter.captureError(err);
    } finally {
      submitting.value = false;
      Loading.hide();
    }
  } // 点击确定，验证表单
  async function onSubmit() {
    if (!useUserStore().hasPermission(formData.id ? 'support:helpDoc:update' : 'support:helpDoc:add')) return;
    try {
      formData.contentHtml = contentRef.value.getHtml();
      formData.contentText = contentRef.value.getText();
      await formRef.value.validateFields();
      await save();
    } catch {
      message.error('参数验证错误，请仔细填写表单数据!');
    }
  } // 新建、编辑API
  const menuTreeSelect = ref();
  async function save() {
    if (!useUserStore().hasPermission(formData.id ? 'support:helpDoc:update' : 'support:helpDoc:add')) return;
    try {
      Loading.show();
      let param = _.cloneDeep(formData); // 首页显示的话，为根节点
      if (relateHomeFlag.value) {
        param.relationList = [{ relationName: '首页', relationId: ROOT_ID }];
      } else {
        let relationList = menuTreeSelect.value.getMenuListByIdList(formData.relationIdList);
        param.relationList = relationList.map((e) => Object.assign({}, { relationId: e.id, relationName: e.menuName }));
      }
      if (param.id) {
        await helpDocApi.update(param);
      } else {
        await helpDocApi.add(param);
      }
      message.success('保存成功');
      emits('reloadList');
      onClose();
    } catch (err) {
      errorReporter.captureError(err);
    } finally {
      Loading.hide();
    }
  } // ----------------------- 上传附件 ----------------------------
  // 已上传的附件列表
  const defaultFileList = ref([]);
  function changeAttachment(fileList) {
    defaultFileList.value = fileList;
    formData.attachment = _.isEmpty(fileList) ? [] : fileList;
  } // ----------------------- 以下是暴露的方法内容 ------------------------
  defineExpose({ showModal });
  const submitting = ref(false);
  async function submitOnce() {
    if (submitting.value || !visibleFlag.value) return;
    submitting.value = true;
    try {
      await onSubmit();
    } finally {
      submitting.value = false;
    }
  }
</script>
<style lang="less" scoped>
  .visible-list {
    display: flex;
    flex-wrap: wrap;
    .visible-item {
      padding-top: 8px;
    }
  }
</style>
