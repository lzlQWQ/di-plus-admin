<!--  * 代码生成 删除  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-form ref="formRef" :model="formData" :rules="formRules" :label-col="{ span: 6 }" style="width: 600px">
    <a-form-item label="数据库表名词"> {{ tableInfo.tableName }} </a-form-item>
    <a-form-item label="数据库表备注"> {{ tableInfo.tableComment }} </a-form-item>
    <a-form-item label="是否允许删除" name="isSupportDelete">
      <a-radio-group v-model:value="formData.isSupportDelete" button-style="solid">
        <a-radio-button :value="true">支持删除</a-radio-button> <a-radio-button :value="false">不允许删除</a-radio-button>
      </a-radio-group>
    </a-form-item>
    <a-form-item label="是否为物理删除" name="isPhysicallyDeleted" v-if="formData.isSupportDelete">
      <a-radio-group v-model:value="formData.isPhysicallyDeleted" button-style="solid">
        <a-radio-button :value="true">物理删除</a-radio-button> <a-radio-button :value="false">逻辑删除</a-radio-button>
      </a-radio-group>
    </a-form-item>
    <a-form-item label="删除类型" name="deleteEnum" v-if="formData.isSupportDelete">
      <EnumSelect enumName="CODE_DELETE_ENUM" v-model:value="formData.deleteEnum" width="200px" />
    </a-form-item>
  </a-form>
</template>
<script setup lang="ts">
  import { type GeneratorConfig, type GeneratorColumn, useGeneratorTable } from '../../generator-model';
  import { message } from 'ant-design-vue';
  import { reactive, ref } from 'vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { CODE_DELETE_ENUM } from '/@/constants/support/code-generator-const';
  const tableInfo = useGeneratorTable(); // ------------- 表单 -------------
const formRef = ref();
const defaultFormData = {    isSupportDelete: true, // 是否支持删除
    isPhysicallyDeleted: undefined as boolean | undefined, // 是否为物理删除
    deleteEnum: undefined as string | undefined, // 删除类型
  };
  const formData = reactive({ ...defaultFormData });
const formRules = {    isSupportDelete: [{ required: true, message: '请输入 isSupportDelete' }],    isPhysicallyDeleted: [{ required: true, message: '请输入 是否为物理删除' }],    deleteEnum: [{ required: true, message: '请输入 删除类型' }],  };  //初始化设置数据
  function setData(tableColumns: GeneratorColumn[], config: GeneratorConfig) {    //删除字段
    let deletedColumn = tableColumns && tableColumns.find((e) => e.columnName === 'deleted');    //表单
    let deleteInfo = config.deleteInfo;    formData.isSupportDelete = deleteInfo ? deleteInfo.isSupportDelete : true;    formData.isPhysicallyDeleted = deleteInfo && deleteInfo.isPhysicallyDeleted !== undefined ? deleteInfo.isPhysicallyDeleted : !deletedColumn;    formData.deleteEnum = deleteInfo && deleteInfo.deleteEnum ? deleteInfo.deleteEnum : CODE_DELETE_ENUM.SINGLE_AND_BATCH.value;  }  // 获取表单数据
  function getForm() {    return Object.assign({}, formData);  }  // 校验表单
  function validateForm() {    return new Promise((resolve, reject) => {      formRef.value        .validate()        .then(() => {          resolve(true);        })        .catch((error: unknown) => {          message.error(' 请检查【4.删除】表单，有参数验证错误');          reject(error);        });    });  }
defineExpose({    setData,    getForm,    validateForm,  });
</script>
<style lang="less" scoped>
  .preview-title {
    font-weight: 600;
    margin: 5px 0px;
  }
  .preview-block {
    font-size: 14px;
    padding: 10px 5px;
  }
</style>
