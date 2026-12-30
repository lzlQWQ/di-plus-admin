<!--  * 字典 数据 表单 弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :navigation="form.id && !createdHere ? navigation : undefined"
    :draft="form"
    :tracking-ready="!notice || uncertain"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting"
    :open="visible"
    :title="(form.id || createdHere || (notice && !uncertain) ? '字典值详情' : '新建字典值') + (form.dictCode ? ' · ' + form.dictCode : '')"
    @cancel="onClose"
  >
    <a-alert v-if="notice" :message="notice" type="warning" show-icon />
    <a-descriptions v-if="form.id" size="small" :column="2">
      <a-descriptions-item label="ID">{{ form.id }}</a-descriptions-item>
      <a-descriptions-item label="更新时间">{{ metadata?.updateTime }}</a-descriptions-item>
      <a-descriptions-item label="状态">{{ metadata?.disabledFlag == null ? '—' : metadata.disabledFlag ? '停用' : '启用' }}</a-descriptions-item>
    </a-descriptions>
    <a-form :disabled="!writable || submitting" ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }" :wrapper-col="{ span: 16 }">
      <a-form-item label="字典项名称" name="dataLabel"> <a-input v-model:value="form.dataLabel" placeholder="请输入字典项名称" /> </a-form-item>
      <a-form-item label="字典项值" name="dataValue"> <a-input v-model:value="form.dataValue" placeholder="请输入字典项值" /> </a-form-item>
      <a-form-item label="显示样式" name="dataStyle">
        <a-select ref="dataStyleSelect" v-model:value="form.dataStyle" :allowClear="true">
          <template v-for="item in DICT_DATA_STYLE_ENUM" :key="item.value">
            <a-select-option :value="item.value">
              <div :style="{ color: String(token[item.color as keyof typeof token]) }">{{ item.desc }}({{ item.value }})</div>
            </a-select-option>
          </template>
        </a-select>
      </a-form-item>
      <a-form-item label="排序" name="sortOrder" help="值越大越靠前">
        <a-input-number style="width: 100%" v-model:value="form.sortOrder" :min="0" :max="1000" />
      </a-form-item>
      <a-form-item label="备注" name="remark">
        <a-textarea v-model:value="form.remark" style="width: 100%; height: 100px; outline: none" />
      </a-form-item>
    </a-form>

    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button :disabled="submitting" @click="requestClose">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writable" :disabled="!!form.id && panel?.dirty === false" type="primary" :loading="submitting" @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { computed, reactive } from 'vue';
  import { theme } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { useDictEditor } from './use-dict-editor';
  import { DICT_DATA_STYLE_ENUM } from '/@/constants/support/dict-const';
  const { useToken } = theme;
  const { token } = useToken(); // emit
  const emit = defineEmits(['reloadList']); //  组件
  defineProps<{ navigation?: RecordNavigation }>();
  const formDefault = {
    dictId: undefined as string | undefined,
    dictCode: undefined as string | undefined,
    id: undefined as Id | undefined,
    sortOrder: 0,
    dataValue: '',
    dataLabel: '',
    dataStyle: DICT_DATA_STYLE_ENUM.DEFAULT.value,
    remark: '',
  };
  const form = reactive({ ...formDefault });
  const rules = {
    dataValue: [{ required: true, message: '请输入字典项值' }],
    dataLabel: [{ required: true, message: '请输入字典项名称' }],
    sortOrder: [{ required: true, message: '请输入排序' }],
  };
  const { panel, formRef, visible, submitting, createdHere, notice, uncertain, metadata, writable, showModal, requestClose, onClose, submitOnce } =
    useDictEditor(form, formDefault, { item: true, refresh: (items) => emit('reloadList', items) });
  defineExpose({ showModal, visible, requestClose, submitting, editing: computed(() => !!form.id) });
</script>
