<!--  * 帮助文档表单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :tracking-ready="!loading"
    :change-labels="{ relateHomeFlag: '首页显示', relationIdList: '关联菜单', attachment: '附件', contentHtml: '文档内容' }"
    :navigation="formData.id ? navigation : undefined"
    :draft="draft"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting || loading"
    :title="formData.id ? '帮助文档详情' : '新建帮助文档'"
    :open="visibleFlag"
    @close="onClose"
  >
    <a-descriptions v-if="metadata" size="small" :column="2">
      <a-descriptions-item label="页面浏览量">{{ metadata.pageViewCount }}</a-descriptions-item>
      <a-descriptions-item label="用户浏览量">{{ metadata.userViewCount }}</a-descriptions-item>
      <a-descriptions-item label="创建时间">{{ metadata.createTime }}</a-descriptions-item>
    </a-descriptions>
    <a-form
      v-if="!loading"
      :disabled="!writable || submitting"
      ref="formRef"
      :model="formData"
      :rules="formRules"
      :label-col="{ span: 3 }"
      :wrapper-col="{ span: 20 }"
    >
      <a-form-item label="标题" name="title"> <a-input v-model:value="formData.title" placeholder="请输入标题" /> </a-form-item>
      <a-form-item label="目录" name="helpDocCatalogId">
        <span v-if="!fullDetail">{{ metadata?.helpDocCatalogName }}</span
        ><HelpDocCatalogTreeSelect v-else :disabled="!writable || submitting" v-model:value="formData.helpDocCatalogId" style="width: 100%" />
      </a-form-item>
      <a-form-item label="作者" name="author"> <a-input v-model:value="formData.author" placeholder="请输入作者" /> </a-form-item>
      <a-form-item label="排序" name="sort">
        <a-input-number v-model:value="formData.sort" placeholder="值越小越靠前" />（值越小越靠前）
      </a-form-item>
      <template v-if="fullDetail"
        ><a-form-item label="是否首页显示" data-change-field="relateHomeFlag">
          <a-radio-group v-model:value="relateHomeFlag" button-style="solid">
            <a-radio-button :value="true">首页显示</a-radio-button> <a-radio-button :value="false">首页不用显示</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item name="relationIdList" label="关联菜单" v-if="!relateHomeFlag">
          <MenuTreeSelect :disabled="!writable || submitting" v-model:value="formData.relationIdList" ref="menuTreeSelect" />
        </a-form-item>
        <a-form-item label="文档内容" name="contentHtml">
          <Wangeditor ref="contentRef" v-model="formData.contentHtml" :disabled="!writable || submitting" :height="300" />
        </a-form-item>
        <a-form-item label="附件" name="attachment">
          <Upload
            :disabled="!writable || submitting"
            :show-upload-btn="$privilege('support:file:upload')"
            :defaultFileList="defaultFileList"
            :maxUploadSize="10"
            :folder="FILE_FOLDER_TYPE_ENUM.HELP_DOC.value"
            buttonText="上传附件"
            listType="text"
            extraMsg="最多上传10个附件"
            @change="changeAttachment"
          />
        </a-form-item> </template
    ></a-form>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writable" :disabled="!!formData.id && panel?.dirty === false" type="primary" :loading="submitting" @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { computed, nextTick, reactive, ref } from 'vue';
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
  import { ROOT_ID, type Id } from '/@/types/id';
  const emits = defineEmits(['reloadList']); // ------------------ 显示，关闭 ------------------
  // 显示
  const visibleFlag = ref(false);
  const metadata = ref<Record<string, any>>();
  const fullDetail = ref(false);
  const loading = ref(false);
  const originalMenus = new Map<Id, string>();
  async function showModal(row?: Record<string, any>) {
    if (visibleFlag.value && !(await requestClose())) return;
    if (!user.hasPermission(row?.id ? 'support:helpDoc:query' : 'support:helpDoc:add')) return;
    relateHomeFlag.value = false;
    originalMenus.clear();
    Object.assign(formData, defaultFormData);
    defaultFileList.value = [];
    metadata.value = row;
    fullDetail.value = !row?.id;
    if (row?.id) Object.assign(formData, { id: row.id, title: row.title, author: row.author, sort: row.sort });
    visibleFlag.value = true;
    if (row?.id && user.hasPermission('support:helpDoc:update')) await getDetail(row.id);
    await nextTick();
    formRef.value?.clearValidate();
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
    attachment: [] as UploadPreviewFile[], // 附件
    relationIdList: [] as string[], //关联id集合
    contentHtml: '', // html内容
    contentText: '', // 纯文本内容
  };
  const formData = reactive({ ...defaultFormData });
  const draft = computed(() => ({ ...formData, relateHomeFlag: relateHomeFlag.value }));
  const formRules = {
    title: [{ required: true, message: '请输入' }],
    helpDocCatalogId: [{ required: true, message: '请选择目录' }],
    author: [{ required: true, message: '请输入作者' }],
    sort: [{ required: true, message: '请输入排序' }],
    contentHtml: [{ required: true, message: '请输入内容' }],
  }; // 查询详情
  async function getDetail(helpDocId: string) {
    loading.value = true;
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
      Object.assign(formData, Object.fromEntries(Object.keys(defaultFormData).map((key) => [key, result.data[key]])));
      fullDetail.value = true;
      formData.id = result.data.id;
      formData.helpDocCatalogId = result.data.helpDocCatalogId ?? ROOT_ID;
      const relations = result.data.relationList ?? [];
      relateHomeFlag.value = relations.length === 1 && relations[0].relationId === ROOT_ID;
      for (const { relationId, relationName } of relations) {
        if (relationId !== ROOT_ID) originalMenus.set(relationId, relationName);
      }
      formData.relationIdList = [...originalMenus.keys()];
    } catch (err) {
      onClose();
      errorReporter.captureError(err);
    } finally {
      loading.value = false;
      Loading.hide();
    }
  } // 点击确定，验证表单
  async function onSubmit() {
    if (!useUserStore().hasPermission(formData.id ? 'support:helpDoc:update' : 'support:helpDoc:add')) return;
    try {
      formData.contentHtml = contentRef.value.getHtml();

      await formRef.value.validateFields();
      await save();
    } catch {
      message.error('参数验证错误，请仔细填写表单数据!');
    }
  } // 新建、编辑API
  const menuTreeSelect = ref<InstanceType<typeof MenuTreeSelect>>();
  async function save() {
    if (!useUserStore().hasPermission(formData.id ? 'support:helpDoc:update' : 'support:helpDoc:add')) return;
    try {
      Loading.show();
      let param = {
        ..._.cloneDeep(formData),
        contentText: contentRef.value.getText(),
        relationList: [] as { relationName: string; relationId: string }[],
      }; // 首页显示的话，为根节点
      if (relateHomeFlag.value) {
        param.relationList = [{ relationName: '首页', relationId: ROOT_ID }];
      } else {
        // 更新会整组替换关联。不可见的原菜单沿用详情快照，不能因异步加载或选项变化被删除。
        const names = new Map(originalMenus);
        for (const menu of menuTreeSelect.value?.getMenuListByIdList(formData.relationIdList) ?? []) names.set(menu.id, menu.menuName);
        for (const relationId of formData.relationIdList) {
          const relationName = names.get(relationId);
          if (!relationName) {
            message.warning('关联菜单尚未加载完整，请重新核对后保存');
            return;
          }
          param.relationList.push({ relationId, relationName });
        }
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
  const defaultFileList = ref<UploadPreviewFile[]>([]);
  function changeAttachment(fileList: UploadPreviewFile[]) {
    defaultFileList.value = fileList;
    formData.attachment = _.isEmpty(fileList) ? [] : fileList;
  } // ----------------------- 以下是暴露的方法内容 ------------------------
  defineProps<{ navigation?: RecordNavigation }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  const writable = computed(
    () =>
      fullDetail.value &&
      !loading.value &&
      (formData.id
        ? user.hasPermission('support:helpDoc:query') && user.hasPermission('support:helpDoc:update')
        : user.hasPermission('support:helpDoc:add'))
  );
  function requestClose() {
    return !visibleFlag.value || panel.value?.requestClose() || false;
  }
  defineExpose({ showModal, visible: visibleFlag, requestClose, editing: computed(() => !!formData.id) });
  const submitting = ref(false);
  async function submitOnce() {
    if (submitting.value || !visibleFlag.value || !writable.value || (formData.id && panel.value?.dirty === false)) return;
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
