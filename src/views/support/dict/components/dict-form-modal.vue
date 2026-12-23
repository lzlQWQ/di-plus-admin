<!--  * 字典表单 弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :navigation="form.id && !createdHere ? navigation : undefined"
    :draft="form"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting || childBusy"
    :open="visible"
    :title="form.id ? '字典详情' : '新建字典'"
    @cancel="onClose"
  >
    <RecordSection title="基本信息">
      <template #meta>
        <a-tag v-if="metadata?.disabledFlag != null" :color="metadata.disabledFlag ? 'error' : 'processing'">
          {{ metadata.disabledFlag ? '停用' : '启用' }}
        </a-tag>
        <span v-if="form.id">ID {{ form.id }}</span>
        <span v-if="metadata?.updateTime">更新于 {{ metadata.updateTime }}</span>
      </template>
      <a-form ref="formRef" :disabled="!writable || submitting || childBusy" :model="form" :rules="rules" :label-col="{ style: { width: '88px' } }">
        <a-row :gutter="16">
          <a-col :xs="24" :md="12">
            <a-form-item label="字典编码" name="dictCode"><a-input v-model:value="form.dictCode" placeholder="请输入编码" /></a-form-item>
          </a-col>
          <a-col :xs="24" :md="12">
            <a-form-item label="字典名称" name="dictName"><a-input v-model:value="form.dictName" placeholder="请输入名称" /></a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="备注" name="remark" class="dict-remark">
          <a-textarea v-model:value="form.remark" :auto-size="{ minRows: 1, maxRows: 4 }" />
        </a-form-item>
      </a-form>
    </RecordSection>
    <RecordSection v-if="canListValues" class="dict-values" child title="字典值" :hint="form.id ? '字典值单独保存' : '保存字典后即可维护字典值'">
      <DictDataList v-if="form.id && visible" :key="form.id" ref="values" :dict-id="form.id" :dict-code="metadata?.dictCode" :locked="submitting" />
    </RecordSection>
    <template #footer="{ close: requestClose }">
      <a-space wrap>
        <a-button :disabled="submitting || childBusy" @click="requestClose">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="writable"
          :disabled="childBusy || (!!form.id && panel?.dirty === false)"
          :type="canContinue ? 'default' : 'primary'"
          :loading="submitting"
          @click="submitOnce()"
          >保存</a-button
        >
        <a-button v-if="canContinue" type="primary" :loading="submitting" @click="submitOnce(true)">保存并维护字典值</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import DictDataList from './dict-data-list.vue';
  import { useDictStore } from '/@/store/modules/system/dict';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { computed, ref, reactive } from 'vue';
  import { message } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { dictApi } from '/@/api/support/dict-api';
  import { errorReporter } from '/@/lib/error-reporter'; // emit
  const emit = defineEmits(['reloadList']); //  组件
  const formRef = ref();
  const formDefault = { id: undefined as Id | undefined, dictCode: '', dictName: '', remark: '' };
  const form = reactive({ ...formDefault });
  const rules = { dictCode: [{ required: true, message: '请输入编码' }], dictName: [{ required: true, message: '请输入名称' }] }; // 是否展示
  const visible = ref(false);
  const values = ref<InstanceType<typeof DictDataList>>();
  const childBusy = computed(() => !!values.value?.busy);
  const canListValues = computed(() => user.hasPermission('support:dict:query') && user.hasPermission('support:dictData:query'));
  const canContinue = computed(() => !form.id && writable.value && canListValues.value && user.hasPermission('support:dictData:add'));
  const createdHere = ref(false);
  const metadata = ref<{ dictCode?: string; updateTime?: string; createTime?: string; disabledFlag?: boolean }>();
  async function showModal(rowData?: Record<string, unknown>) {
    if (visible.value && !(await requestClose())) return;
    if (!user.hasPermission(rowData?.id ? 'support:dict:query' : 'support:dict:add')) return;
    createdHere.value = false;
    metadata.value = rowData;
    Object.assign(form, formDefault);
    if (rowData) {
      Object.assign(form, Object.fromEntries(Object.keys(formDefault).map((key) => [key, rowData[key]])));
    }
    visible.value = true;
  }
  function onClose() {
    Object.assign(form, formDefault);
    visible.value = false;
  }
  defineProps<{ navigation?: RecordNavigation }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  const writable = computed(() =>
    form.id ? user.hasPermission('support:dict:query') && user.hasPermission('support:dict:update') : user.hasPermission('support:dict:add')
  );
  function requestClose() {
    return !visible.value || panel.value?.requestClose() || false;
  }
  defineExpose({ childBusy, showModal, visible, requestClose, editing: computed(() => !!form.id) });
  const submitting = ref(false);
  async function submitOnce(keepOpen = false) {
    if (submitting.value || childBusy.value || !visible.value || !writable.value || (form.id && panel.value?.dirty === false)) return;
    submitting.value = true;
    try {
      if (
        !(await formRef.value.validate().then(
          () => true,
          () => false
        )) ||
        !writable.value
      )
        return;
      const creating = !form.id;
      Loading.show();
      try {
        const result = creating ? await dictApi.create(form) : await dictApi.update(form);
        message.success(creating ? '添加成功' : '修改成功');
        emit('reloadList');
        void useDictStore().refreshData();
        if (keepOpen && canContinue.value && result.data) {
          createdHere.value = true;
          metadata.value = { dictCode: form.dictCode };
          form.id = String(result.data);
          panel.value?.resetChanges();
        } else onClose();
      } finally {
        Loading.hide();
      }
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      submitting.value = false;
    }
  }
</script>
<style scoped lang="less">
  .dict-remark {
    margin-bottom: 0;
  }
  @container (max-width: 620px) {
    .ant-col {
      flex: 0 0 100%;
      max-width: 100%;
    }
  }
</style>
