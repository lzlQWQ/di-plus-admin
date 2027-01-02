<!--  * 帮助文档表单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :dirty="saved ? false : undefined"
    :tracking-ready="!loading"
    :change-labels="{ relateHomeFlag: '首页显示', relationIdList: '关联菜单', attachment: '附件', contentHtml: '文档内容' }"
    :navigation="formData.id && navigation?.recordKey === formData.id ? navigation : undefined"
    :draft="draft"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting || loading || uploading"
    :title="saved ? '帮助文档已保存' : formData.id ? '帮助文档详情' : '新建帮助文档'"
    :open="visibleFlag"
    @close="onClose"
  >
    <template #sections>
      <ArchiveTabBar v-if="recordId" v-model="tab" :tabs="['基本信息', '阅读记录']" label="帮助文档分区" />
    </template>
    <a-descriptions v-if="metadata" size="small" :column="2">
      <a-descriptions-item label="页面浏览量">{{ metadata.pageViewCount }}</a-descriptions-item>
      <a-descriptions-item label="用户浏览量">{{ metadata.userViewCount }}</a-descriptions-item>
      <a-descriptions-item label="创建时间">{{ metadata.createTime }}</a-descriptions-item>
    </a-descriptions>
    <a-alert v-if="notice" type="warning" show-icon :message="notice" />
    <HelpDocViewRecordList v-if="recordId && tab === '阅读记录'" :key="recordId" :help-doc-id="recordId" embedded />
    <a-form
      v-if="!loading"
      v-show="tab === '基本信息'"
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
            @pending="uploading = $event"
          />
        </a-form-item> </template
    ></a-form>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writable && tab === '基本信息'" :disabled="uploading || (!!formData.id && panel?.dirty === false)" type="primary" :loading="submitting" @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { useRetainedSave } from '/@/views/support/retained-save';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import HelpDocViewRecordList from '/@/views/support/help-doc/user-view/components/help-doc-view-record-list.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { computed, nextTick, onBeforeUnmount, reactive, ref } from 'vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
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
  const tab = ref('基本信息');
  const metadata = ref<Record<string, any>>();
  const fullDetail = ref(false);
  const loading = ref(false);
  const uploading = ref(false);
  let detailSequence = 0;
  onBeforeUnmount(() => { detailSequence++; });
  const originalMenus = new Map<Id, string>();
  async function showModal(row?: Record<string, any>) {
    if (submitting.value || loading.value || uploading.value) return;
    if (visibleFlag.value && !(await requestClose())) return;
    if (!user.hasPermission(row?.id ? 'support:helpDoc:query' : 'support:helpDoc:add')) return;
    clearDetail();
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
    clearDetail();
  } // ------------------ 表单 ------------------
  const formRef = ref();
  const contentRef = ref();
  const relateHomeFlag = ref(false);
  const defaultFormData = {
    id: undefined as Id | undefined,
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
  function clearDetail() {
    detailSequence++;
    tab.value = '基本信息';
    metadata.value = undefined;
    fullDetail.value = false;
    originalMenus.clear();
    relateHomeFlag.value = false;
    defaultFileList.value = [];
    Object.assign(formData, defaultFormData, { relationIdList: [], attachment: [] });
  }

  type HelpDetail = Record<string, any> & { id: Id };
  function applyDetail(row: HelpDetail) {
    const files: UploadPreviewFile[] = Array.isArray(row.attachment) ? row.attachment : [];
    const relations: { relationId: Id; relationName: string }[] = row.relationList ?? [];
    // 旧版详情未带排序，保留原行或刚提交的排序。
    const sort = row.sort ?? formData.sort;
    metadata.value = row;
    defaultFileList.value = files;
    Object.assign(formData, Object.fromEntries(Object.keys(defaultFormData).map((key) => [key, row[key]])), {
      sort, attachment: files, contentHtml: row.contentHtml ?? '', contentText: row.contentText ?? '',
      helpDocCatalogId: row.helpDocCatalogId ?? ROOT_ID,
    });
    fullDetail.value = true;
    relateHomeFlag.value = relations.length === 1 && relations[0].relationId === ROOT_ID;
    originalMenus.clear();
    for (const { relationId, relationName } of relations) {
      if (relationId !== ROOT_ID) originalMenus.set(relationId, relationName);
    }
    formData.relationIdList = [...originalMenus.keys()];
    formRef.value?.clearValidate();
  }

  function canReadDetail() {
    return user.hasPermission('support:helpDoc:query') && user.hasPermission('support:helpDoc:update');
  }

  async function getDetail(helpDocId: Id) {
    const session = captureSession();
    const ticket = ++detailSequence;
    loading.value = true;
    try {
      Loading.show();
      const result = await helpDocApi.queryDetail(helpDocId);
      if (!isCurrentSession(session) || ticket !== detailSequence || !visibleFlag.value || formData.id !== helpDocId) return;
      if (result.data?.id !== helpDocId || !canReadDetail()) {
        onClose();
        return;
      }
      applyDetail(result.data);
    } catch (err) {
      if (ticket === detailSequence && isCurrentSession(session)) {
        onClose();
        errorReporter.captureError(err);
      }
    } finally {
      loading.value = false;
      Loading.hide();
    }
  }

  const menuTreeSelect = ref<InstanceType<typeof MenuTreeSelect>>();
  async function save() {
    const param = {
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
          return false;
        }
        param.relationList.push({ relationId, relationName });
      }
    }
    if (param.id) {
      await helpDocApi.update(param);
      return param.id;
    }
    return (await helpDocApi.add(param)).data;
  }
  // 已上传的附件列表
  const defaultFileList = ref<UploadPreviewFile[]>([]);
  function changeAttachment(fileList: UploadPreviewFile[]) {
    if (!visibleFlag.value || !writable.value || submitting.value) return;
    defaultFileList.value = fileList;
    formData.attachment = _.isEmpty(fileList) ? [] : fileList;
  } // ----------------------- 以下是暴露的方法内容 ------------------------
  defineProps<{ navigation?: RecordNavigation }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  // 只读统计绑定已载入的文档，不走会增加阅读量的原文接口。
  const recordId = computed(() => visibleFlag.value && !loading.value && user.hasPermission('support:helpDoc:query')
    && metadata.value?.id === formData.id ? formData.id : undefined);
  const { submitting, notice, saved, writable, submitOnce: submitReady } = useRetainedSave({
    visible: visibleFlag,
    panel: () => panel.value,
    id: () => formData.id,
    setId: (id) => { formData.id = id; },
    permissions: () => ['query', 'add', 'update'].map((action) => user.hasPermission('support:helpDoc:' + action)).join(),
    canWrite: () => fullDetail.value && !loading.value &&
      (formData.id ? canReadDetail() : user.hasPermission('support:helpDoc:add')),
    canRead: canReadDetail,
    clear: clearDetail,
    validate: async () => {
      formData.contentHtml = contentRef.value.getHtml();
      await formRef.value.validateFields();
    },
    write: save,
    read: async (id) => (await helpDocApi.queryDetail(id)).data,
    apply: applyDetail,
    refresh: (id) => emits('reloadList', id),
  });
  function submitOnce() {
    if (uploading.value) return false;
    tab.value = '基本信息';
    return submitReady();
  }
  function requestClose() {
    return !visibleFlag.value || panel.value?.requestClose() || false;
  }
  defineExpose({ showModal, visible: visibleFlag, requestClose, editing: computed(() => !!formData.id), recordId: computed(() => formData.id) });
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
