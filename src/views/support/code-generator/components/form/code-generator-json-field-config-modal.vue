<!--
  * JSON 字段配置
  *
  * @author lzl
  * @date 2026-09-02
-->
<template>
  <RecordPanel
    ref="panel"
    :draft="draft"
    :save-changes="save"
    :busy="saving"
    :change-labels="{ properties: '对象属性' }"
    :open="visibleFlag"
    title="JSON 字段配置"
    @cancel="close"
    ok-text="保存配置"
    cancel-text="取消"
    @ok="save"
    :show-ok="true"
  >
    <a-form ref="formRef" :label-col="{ span: 5 }" :wrapper-col="{ span: 17 }">
      <a-form-item label="JSON 结构" data-change-field="shape">
        <a-radio-group v-model:value="formData.shape" button-style="solid">
          <a-radio-button :value="JSON_FIELD_SHAPE.BASIC_ARRAY">基础类型数组</a-radio-button>
          <a-radio-button :value="JSON_FIELD_SHAPE.OBJECT">对象</a-radio-button>
          <a-radio-button :value="JSON_FIELD_SHAPE.OBJECT_ARRAY">对象数组</a-radio-button>
        </a-radio-group>
      </a-form-item>

      <a-form-item v-if="formData.shape === JSON_FIELD_SHAPE.BASIC_ARRAY" label="数组元素类型" data-change-field="scalarType">
        <a-select v-model:value="formData.scalarType" placeholder="请选择数组元素类型">
          <a-select-option v-for="type in JSON_SCALAR_TYPE_LIST" :key="type" :value="type">{{ type }}</a-select-option>
        </a-select>
      </a-form-item>

      <template v-else>
        <a-form-item label="对象来源" data-change-field="objectSource">
          <a-radio-group v-model:value="formData.objectSource" button-style="solid">
            <a-radio-button :value="JSON_OBJECT_SOURCE.GENERATED">生成对象</a-radio-button>
            <a-radio-button :value="JSON_OBJECT_SOURCE.REFERENCED">引用已有对象</a-radio-button>
          </a-radio-group>
        </a-form-item>

        <template v-if="formData.objectSource === JSON_OBJECT_SOURCE.GENERATED">
          <a-form-item label="对象类型名" data-change-field="typeName">
            <a-input v-model:value="formData.generatedType.typeName" placeholder="例如 AliceInfo" />
          </a-form-item>
          <a-form-item label="对象属性" data-change-field="properties">
            <a-row class="table-btn-block"
              ><div class="table-operate-block">
                <a-button :disabled="!list.single" @click="list.single && list.open(list.single)">详情</a-button
                ><a-button type="dashed" @click="addProperty">添加属性</a-button>
                <a-button danger :disabled="!list.targets.length" @click="removeProperty">删除</a-button>
              </div></a-row
            >
            <RecordTable
              ref="propertyTable"
              v-bind="list.table"
              @rows-change="displayedRows = $event"
              :columns="propertyColumns"
              :data-source="formData.generatedType.properties"
              :pagination="false"
              :row-key="propertyKey"
              bordered
              size="small"
              class="margin-top10"
            >
              <template #bodyCell="{ record, column }">
                <template v-if="column.dataIndex === 'fieldName'">
                  <a-input v-model:value="record.fieldName" placeholder="字段名，例如 name" />
                </template>
                <template v-else-if="column.dataIndex === 'label'">
                  <a-input v-model:value="record.label" placeholder="字段说明，例如 姓名" />
                </template>
                <template v-else-if="column.dataIndex === 'scalarType'">
                  <a-select v-model:value="record.scalarType">
                    <a-select-option v-for="type in JSON_SCALAR_TYPE_LIST" :key="type" :value="type">{{ type }}</a-select-option>
                  </a-select>
                </template>
              </template>
            </RecordTable>
            <div class="query-table-page">
              <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
            </div>
            <RecordPreview :list="list" :columns="propertyColumns" title="字段详情" />
            <div class="form-item-help">生成对象仅支持一层标量属性；嵌套对象请先建模并选择“引用已有对象”。</div>
          </a-form-item>
        </template>

        <template v-else>
          <a-form-item label="Java 全限定名" data-change-field="javaQualifiedName">
            <a-input
              v-model:value="formData.referencedType.javaQualifiedName"
              placeholder="例如 com.diluxue.diplus.boot.module.user.domain.UserInfo"
            />
          </a-form-item>
          <a-form-item label="TypeScript 类型名" data-change-field="typescriptTypeName">
            <a-input v-model:value="formData.referencedType.typescriptTypeName" placeholder="例如 UserInfo" />
          </a-form-item>
          <a-form-item label="TypeScript 导入路径" data-change-field="typescriptImportPath">
            <a-input v-model:value="formData.referencedType.typescriptImportPath" placeholder="例如 /@/types/user" />
          </a-form-item>
        </template>
      </template>
    </a-form>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useGeneratorAccess } from '../../generator-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useRecordList, type RecordTableHandle } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { message } from 'ant-design-vue';
  import cloneDeep from 'lodash/cloneDeep';
  import { computed, nextTick, reactive, ref } from 'vue';
  import {
    JSON_FIELD_SHAPE,
    JSON_OBJECT_SOURCE,
    JSON_SCALAR_TYPE_LIST,
    type JsonFieldConfig,
    type JsonGeneratedProperty,
    type JsonScalarType,
  } from '../../code-generator-util';

  const emits = defineEmits<{
    save: [jsonConfig: JsonFieldConfig];
  }>();

  const visibleFlag = ref(false);
  const saving = ref(false);
  const canManage = useGeneratorAccess(useUserStore(), close);
  const formRef = ref();
  const propertyColumns = [
    { title: '字段名', dataIndex: 'fieldName', width: 200 },
    { title: '字段说明', dataIndex: 'label', width: 220 },
    { title: '标量类型', dataIndex: 'scalarType', width: 180 },
  ];

  type EditorConfig = JsonFieldConfig & Required<Pick<JsonFieldConfig, 'generatedType' | 'referencedType'>>;
  function createDefaultConfig(): EditorConfig {
    return {
      shape: JSON_FIELD_SHAPE.BASIC_ARRAY,
      scalarType: 'String',
      objectSource: JSON_OBJECT_SOURCE.GENERATED,
      generatedType: { typeName: '', properties: [] },
      referencedType: { javaQualifiedName: '', typescriptTypeName: '', typescriptImportPath: '' },
    };
  }

  const formData = reactive(createDefaultConfig());
  const isGeneratedObject = computed(() => formData.shape !== JSON_FIELD_SHAPE.BASIC_ARRAY && formData.objectSource === JSON_OBJECT_SOURCE.GENERATED);

  function ensureConfigShape() {
    formData.generatedType ??= { typeName: '', properties: [] };
    formData.referencedType ??= { javaQualifiedName: '', typescriptTypeName: '', typescriptImportPath: '' };
  }

  function showModal(jsonConfig?: JsonFieldConfig | null) {
    if (!canManage() || saving.value || visibleFlag.value) return;
    list.closePreview();
    list.clear();
    list.locate(undefined);
    propertyTable.value?.reset();
    Object.assign(formData, createDefaultConfig(), cloneDeep(jsonConfig ?? {}));
    ensureConfigShape();
    visibleFlag.value = true;
  }

  function close() {
    visibleFlag.value = false;
  }

  const propertyTable = ref<RecordTableHandle>();
  async function addProperty() {
    const rows = formData.generatedType.properties;
    rows.push({ fieldName: '', label: '', scalarType: 'String' });
    const row = rows[rows.length - 1];
    list.closePreview();
    list.clear();
    propertyTable.value?.reset();
    await nextTick();
    if (!visibleFlag.value || !displayedRows.value.includes(row)) return;
    const key = propertyKey(row);
    list.locate(key);
    await propertyTable.value?.focusRow(key);
  }

  const propertyKeys = new WeakMap<JsonGeneratedProperty, number>();
  let nextPropertyKey = 1;
  function propertyKey(row: JsonGeneratedProperty) {
    if (!propertyKeys.has(row)) propertyKeys.set(row, nextPropertyKey++);
    return propertyKeys.get(row)!;
  }

  function removeProperty() {
    const generated = formData.generatedType;
    if (!generated) return;
    const removed = new Set(list.targets);
    generated.properties = generated.properties.filter((row) => !removed.has(row));
  }

  function hasValidProperties(properties: JsonGeneratedProperty[]) {
    const fieldNames = new Set<string>();
    return (
      properties.length > 0 &&
      properties.every((property) => {
        if (
          !property.fieldName ||
          !property.label ||
          !JSON_SCALAR_TYPE_LIST.includes(property.scalarType as JsonScalarType) ||
          fieldNames.has(property.fieldName)
        ) {
          return false;
        }
        fieldNames.add(property.fieldName);
        return true;
      })
    );
  }

  function validateConfig() {
    if (formData.shape === JSON_FIELD_SHAPE.BASIC_ARRAY) {
      return Boolean(formData.scalarType);
    }
    if (!formData.objectSource) {
      return false;
    }
    if (isGeneratedObject.value) {
      return (
        /^[A-Z][A-Za-z0-9]*$/.test(formData.generatedType?.typeName?.trim() ?? '') && hasValidProperties(formData.generatedType?.properties ?? [])
      );
    }
    return Boolean(
      formData.referencedType?.javaQualifiedName?.trim() &&
        formData.referencedType.typescriptTypeName?.trim() &&
        formData.referencedType.typescriptImportPath?.trim()
    );
  }

  async function save() {
    if (saving.value || !visibleFlag.value || !canManage()) return false;
    if (!validateConfig()) {
      message.error('请完整填写 JSON 配置；生成对象的属性名不可重复，且只能使用一层标量属性。');
      return false;
    }
    saving.value = true;
    try {
      emits('save', buildNormalizedConfig());
      await nextTick();
      if (!visibleFlag.value || !canManage()) return false;
      panel.value?.resetChanges();
      message.success('JSON 配置已应用到字段，请在代码配置中保存。');
      return true;
    } finally {
      saving.value = false;
    }
  }

  function buildNormalizedConfig(): JsonFieldConfig {
    if (formData.shape === JSON_FIELD_SHAPE.BASIC_ARRAY) {
      return {
        shape: formData.shape,
        scalarType: formData.scalarType,
      };
    }
    if (formData.objectSource === JSON_OBJECT_SOURCE.GENERATED) {
      return {
        shape: formData.shape,
        objectSource: formData.objectSource,
        generatedType: cloneDeep(formData.generatedType),
      };
    }
    return {
      shape: formData.shape,
      objectSource: JSON_OBJECT_SOURCE.REFERENCED,
      referencedType: cloneDeep(formData.referencedType),
    };
  }

  const panel = ref<InstanceType<typeof RecordPanel>>();
  const draft = computed(() => ({
    shape: formData.shape,
    scalarType: formData.scalarType,
    objectSource: formData.objectSource,
    ...formData.generatedType,
    ...formData.referencedType,
  }));
  defineExpose({ showModal, visible: visibleFlag, requestClose: () => panel.value?.requestClose() });
  const displayedRows = ref<JsonGeneratedProperty[]>([]);
  const list = useRecordList(() => displayedRows.value, { key: propertyKey });
</script>

<style lang="less" scoped>
  .form-item-help {
    margin-top: 4px;
    color: var(--di-subtle);
    line-height: 20px;
  }
</style>
