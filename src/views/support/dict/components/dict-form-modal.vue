<!--  * 字典表单 弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :navigation="form.id && !createdHere ? navigation : undefined"
    :draft="form"
    :tracking-ready="!notice || uncertain"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting || childBusy"
    :open="visible"
    :title="form.id || createdHere || (notice && !uncertain) ? '字典详情' : '新建字典'"
    @cancel="onClose"
  >
    <a-alert v-if="notice" :message="notice" type="warning" show-icon />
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
    <RecordSection v-if="canListValues && !notice" ref="valueSection" class="dict-values" child title="字典值" :hint="form.id ? '字典值单独保存' : '保存字典后即可维护字典值'">
      <DictDataList v-if="form.id && metadata?.dictCode && visible" :key="form.id" ref="values" :dict-id="form.id" :dict-code="metadata?.dictCode" :locked="submitting" />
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
        <a-button v-if="canContinue" type="primary" :loading="submitting" @click="saveAndMaintain">保存并维护字典值</a-button>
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
  import { useDictEditor } from './use-dict-editor';
  const emit = defineEmits(['reloadList']);
  defineProps<{ navigation?: RecordNavigation }>();
  const user = useUserStore();
  const formDefault = { id: undefined as Id | undefined, dictCode: '', dictName: '', remark: '' };
  const form = reactive({ ...formDefault });
  const rules = { dictCode: [{ required: true, message: '请输入编码' }], dictName: [{ required: true, message: '请输入名称' }] };
  const values = ref<InstanceType<typeof DictDataList>>();
  const valueSection = ref<InstanceType<typeof RecordSection>>();
  const childBusy = computed(() => !!values.value?.busy);
  const canListValues = computed(() => user.hasPermission('support:dict:query') && user.hasPermission('support:dictData:query'));
  const { panel, formRef, visible, submitting, createdHere, notice, uncertain, metadata, writable, showModal, requestClose, onClose, submitOnce } =
    useDictEditor(form, formDefault, {
      busy: () => childBusy.value,
      refresh() {
        emit('reloadList');
        if (user.hasPermission('support:dict:query')) void useDictStore().refreshData();
      },
    });
  const canContinue = computed(() => !form.id && writable.value && canListValues.value && user.hasPermission('support:dictData:add'));

  async function saveAndMaintain() {
    if (canContinue.value && (await submitOnce())) valueSection.value?.$el?.scrollIntoView?.({ block: 'nearest' });
  }
  defineExpose({
    childBusy, showModal, visible, requestClose, submitting,
    editing: computed(() => !!form.id),
    editingId: computed(() => form.id),
  });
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
