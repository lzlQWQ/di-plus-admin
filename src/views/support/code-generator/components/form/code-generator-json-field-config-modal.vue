<!--
  * JSON 字段配置
  *
  * @author lzl
  * @date 2026-09-02
-->
<template>
  <a-modal :open="visibleFlag" title="JSON 字段配置" width="880px" ok-text="保存配置" cancel-text="取消" @ok="save" @cancel="close">
    <a-form ref="formRef" :label-col="{ span: 5 }" :wrapper-col="{ span: 17 }">
      <a-form-item label="JSON 结构">
        <a-radio-group v-model:value="formData.shape" button-style="solid">
          <a-radio-button :value="JSON_FIELD_SHAPE.BASIC_ARRAY">基础类型数组</a-radio-button>
          <a-radio-button :value="JSON_FIELD_SHAPE.OBJECT">对象</a-radio-button>
          <a-radio-button :value="JSON_FIELD_SHAPE.OBJECT_ARRAY">对象数组</a-radio-button>
        </a-radio-group>
      </a-form-item>

      <a-form-item v-if="formData.shape === JSON_FIELD_SHAPE.BASIC_ARRAY" label="数组元素类型">
        <a-select v-model:value="formData.scalarType" placeholder="请选择数组元素类型">
          <a-select-option v-for="type in JSON_SCALAR_TYPE_LIST" :key="type" :value="type">{{ type }}</a-select-option>
        </a-select>
      </a-form-item>

      <template v-else>
        <a-form-item label="对象来源">
          <a-radio-group v-model:value="formData.objectSource" button-style="solid">
            <a-radio-button :value="JSON_OBJECT_SOURCE.GENERATED">生成对象</a-radio-button>
            <a-radio-button :value="JSON_OBJECT_SOURCE.REFERENCED">引用已有对象</a-radio-button>
          </a-radio-group>
        </a-form-item>

        <template v-if="formData.objectSource === JSON_OBJECT_SOURCE.GENERATED">
          <a-form-item label="对象类型名">
            <a-input v-model:value="formData.generatedType.typeName" placeholder="例如 AliceInfo" />
          </a-form-item>
          <a-form-item label="对象属性">
            <a-button type="dashed" block @click="addProperty">添加属性</a-button>
            <a-table
              :columns="propertyColumns"
              :data-source="formData.generatedType.properties"
              :pagination="false"
              row-key="fieldName"
              size="small"
              class="margin-top10"
            >
              <template #bodyCell="{ record, index, column }">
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
                <template v-else-if="column.dataIndex === 'operate'">
                  <a-button type="link" danger @click="removeProperty(index)">删除</a-button>
                </template>
              </template>
            </a-table>
            <div class="form-item-help">生成对象仅支持一层标量属性；嵌套对象请先建模并选择“引用已有对象”。</div>
          </a-form-item>
        </template>

        <template v-else>
          <a-form-item label="Java 全限定名">
            <a-input v-model:value="formData.referencedType.javaQualifiedName" placeholder="例如 com.diluxue.diplus.boot.module.user.domain.UserInfo" />
          </a-form-item>
          <a-form-item label="TypeScript 类型名">
            <a-input v-model:value="formData.referencedType.typescriptTypeName" placeholder="例如 UserInfo" />
          </a-form-item>
          <a-form-item label="TypeScript 导入路径">
            <a-input v-model:value="formData.referencedType.typescriptImportPath" placeholder="例如 /@/types/user" />
          </a-form-item>
        </template>
      </template>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
  import { message } from 'ant-design-vue';
  import cloneDeep from 'lodash/cloneDeep';
  import { computed, reactive, ref } from 'vue';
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
  const formRef = ref();
  const propertyColumns = [
    { title: '字段名', dataIndex: 'fieldName', width: 200 },
    { title: '字段说明', dataIndex: 'label', width: 220 },
    { title: '标量类型', dataIndex: 'scalarType', width: 180 },
    { title: '操作', dataIndex: 'operate', width: 80 },
  ];

  function createDefaultConfig(): JsonFieldConfig {
    return {
      shape: JSON_FIELD_SHAPE.BASIC_ARRAY,
      scalarType: 'String',
      objectSource: JSON_OBJECT_SOURCE.GENERATED,
      generatedType: { typeName: '', properties: [] },
      referencedType: { javaQualifiedName: '', typescriptTypeName: '', typescriptImportPath: '' },
    };
  }

  const formData = reactive<JsonFieldConfig>(createDefaultConfig());
  const isGeneratedObject = computed(() => formData.shape !== JSON_FIELD_SHAPE.BASIC_ARRAY && formData.objectSource === JSON_OBJECT_SOURCE.GENERATED);

  function ensureConfigShape() {
    formData.generatedType ??= { typeName: '', properties: [] };
    formData.referencedType ??= { javaQualifiedName: '', typescriptTypeName: '', typescriptImportPath: '' };
  }

  function showModal(jsonConfig?: JsonFieldConfig | null) {
    Object.assign(formData, createDefaultConfig(), cloneDeep(jsonConfig ?? {}));
    ensureConfigShape();
    visibleFlag.value = true;
  }

  function close() {
    visibleFlag.value = false;
  }

  function addProperty() {
    formData.generatedType?.properties.push({ fieldName: '', label: '', scalarType: 'String' });
  }

  function removeProperty(index: number) {
    formData.generatedType?.properties.splice(index, 1);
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

  function save() {
    if (!validateConfig()) {
      message.error('请完整填写 JSON 配置；生成对象的属性名不可重复，且只能使用一层标量属性。');
      return;
    }
    emits('save', buildNormalizedConfig());
    close();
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

  defineExpose({ showModal });
</script>

<style lang="less" scoped>
  .form-item-help {
    margin-top: 4px;
    color: #8c8c8c;
    line-height: 20px;
  }
</style>
