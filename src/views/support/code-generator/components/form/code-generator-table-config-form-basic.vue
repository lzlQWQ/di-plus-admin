<!--  * 代码生成 配置信息  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-row type="flex" class="margin-top10">
    <a-col flex="350px">
      <a-form ref="formRef" :model="formData" :rules="formRules" :label-col="{ span: 7 }" :wrapper-col="{ span: 14 }">
        <a-form-item label="表"> {{ tableInfo.tableName }} </a-form-item> <a-form-item label="表备注"> {{ tableInfo.tableComment }} </a-form-item>
        <a-form-item label="模块名" name="moduleName"> <a-input v-model:value="formData.moduleName" placeholder="请输入 模块名，如 test " /> </a-form-item>
        <a-form-item label="上级菜单编码" name="parentMenuNo">
          <a-input v-model:value="formData.parentMenuNo" :maxlength="50" placeholder="可选，留空生成顶级菜单" />
        </a-form-item>
        <a-form-item label="Java类名" name="javaClassName"> <a-input v-model:value="formData.javaClassName" placeholder="请输入 Java类名，如 Goods " /> </a-form-item>
        <a-form-item label="Java包名" name="javaPackageName">
          <a-input v-model:value="formData.javaPackageName" placeholder="请输入 Java包名 " />
        </a-form-item>
        <a-form-item label="注释信息" name="description">
          <a-input v-model:value="formData.description" placeholder="请输入 注释信息 " />
        </a-form-item>
        <a-form-item label="前端作者" name="frontAuthor">
          <a-input v-model:value="formData.frontAuthor" placeholder="请输入 前端作者" />
        </a-form-item>
        <a-form-item label="前端语言" name="frontLanguage">
          <a-radio-group v-model:value="formData.frontLanguage" button-style="solid">
            <a-radio-button :value="CODE_FRONT_LANGUAGE_ENUM.JS.value">JavaScript</a-radio-button>
            <a-radio-button :value="CODE_FRONT_LANGUAGE_ENUM.TS.value">TypeScript</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="前端时间" name="frontDate">
          <a-date-picker
            style="width: 100%"
            show-time
            format="YYYY-MM-DD HH:mm:ss"
            v-model:value="formData.frontDate"
            placeholder="请输入 前端时间"
          />
        </a-form-item>
        <a-form-item label="后端作者" name="backendAuthor">
          <a-input v-model:value="formData.backendAuthor" placeholder="请输入 后端作者" />
        </a-form-item>
        <a-form-item label="后端时间" name="backendDate">
          <a-date-picker
            style="width: 100%"
            show-time
            format="YYYY-MM-DD HH:mm:ss"
            v-model:value="formData.backendDate"
            placeholder="请输入 后端时间"
          />
        </a-form-item>
      </a-form>
    </a-col>
    <a-col flex="auto" style="height: 100vh; overflow-y: scroll">
      <a-tabs v-model:activeKey="activeKey" size="small">
        <a-tab-pane key="1" tab="前端文件命名">
          <div class="preview-title">前端文件名</div>
          <div class="preview-block">
            <div v-for="item in frontNameList" :key="item">{{ item }}</div>
          </div>
          <div class="preview-title">前端Vue文件注释</div>
          <div>
            <pre class="preview-block">&lt;!--  * {{ formData.description }}  *  * @author lzl  * @date 2026-08-19--&gt;</pre>
          </div>
          <div class="preview-title">前端Js文件注释</div>
          <div>
            <pre class="preview-block">/* * {{ formData.description }} * * @author lzl * @date 2026-08-19 */              </pre>
          </div>
        </a-tab-pane>
        <a-tab-pane key="2" tab="后端文件命名">
          <div>
            <div class="preview-title">后端分层代码：</div>
            <div class="preview-block">
              <div v-for="item in backendMvcNameList" :key="item">{{ item }}</div>
            </div>
            <div class="preview-title">JavaBean代码：</div>
            <div class="preview-block">
              <div v-for="item in backendJavaBeanNameList" :key="item">{{ item }}</div>
            </div>
            <div class="preview-title">常量代码：</div>
            <div class="preview-block">
              <div v-for="item in backendConstNameList" :key="item">{{ item }}</div>
            </div>
            <div class="preview-title">注释：</div>
            <pre class="preview-block">/** * {{ formData.description }} * * @author lzl * @date 2026-08-19 */              </pre>
          </div>
        </a-tab-pane>
      </a-tabs>
    </a-col>
  </a-row>
</template>
<script setup lang="ts">
  import { type GeneratorConfig, useGeneratorTable } from '../../generator-model';
  import { message, theme } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import { computed, reactive, ref } from 'vue';
  import { CODE_FRONT_LANGUAGE_ENUM } from '/@/constants/support/code-generator-const';
  import { convertLowerHyphen, convertUpperCamel } from '/@/utils/str-util';
  import { JS_FILE_LIST, TS_FILE_LIST } from '../../code-generator-util';
  const tableInfo = useGeneratorTable();
const activeKey = ref('1'); // ------------- 表单 -------------
const formRef = ref();
const defaultFormData = {    moduleName: undefined as string | undefined, // Java 包下的业务模块名
    parentMenuNo: '', // 上级菜单编码
    javaClassName: undefined as string | undefined, // Java 类名
    javaPackageName: 'com.diluxue.diplus.boot.module.business', // Java 基础包名
    description: undefined as string | undefined, // 注释信息
    frontAuthor: undefined as string | null | undefined, // 前端作者
    frontLanguage: CODE_FRONT_LANGUAGE_ENUM.TS.value, // 前端语言
    frontDate: undefined as dayjs.Dayjs | undefined, // 前端时间
    backendAuthor: undefined as string | null | undefined, // 后端作者
    backendDate: undefined as dayjs.Dayjs | undefined, // 后端时间
  };
const formData = reactive({ ...defaultFormData });
const formRules = {    moduleName: [{ required: true, message: '请输入 模块名' }],    parentMenuNo: [{ max: 50, message: '上级菜单编码不能大于50个字符', trigger: 'blur' }],    javaClassName: [{ required: true, message: '请输入 Java类名' }],    javaPackageName: [{ required: true, message: '请输入 java包名' }],    frontAuthor: [{ required: true, message: '请输入 前端作者' }],    frontLanguage: [{ required: true, message: '请选择 前端语言' }],    frontDate: [{ required: true, message: '请输入 前端时间' }],    backendAuthor: [{ required: true, message: '请输入 后端作者' }],    backendDate: [{ required: true, message: '请输入 后端时间' }],  };  //初始化设置数据
  function setData(config: GeneratorConfig) {    //基础信息
    Object.assign(formData, defaultFormData);
    let basic = config.basic;    //命名
    const hasJavaClassName = basic && basic.javaClassName;    formData.moduleName = hasJavaClassName ? basic.moduleName : undefined;    formData.javaClassName = hasJavaClassName ? basic.javaClassName : basic && basic.moduleName ? basic.moduleName : tableInfo.tableName;    formData.javaClassName = convertUpperCamel(formData.javaClassName ?? '');    //注释
    formData.parentMenuNo = basic?.parentMenuNo ?? '';
    formData.description = basic && basic.description ? basic.description : tableInfo.tableComment;    //时间
    formData.frontDate = dayjs(basic?.frontDate || tableInfo.createTime);    formData.backendDate = dayjs(basic?.backendDate || tableInfo.createTime);    //其他字段
    formData.frontAuthor = basic && basic.frontAuthor ? basic.frontAuthor : null;    formData.frontLanguage = basic && basic.frontLanguage === CODE_FRONT_LANGUAGE_ENUM.JS.value ? CODE_FRONT_LANGUAGE_ENUM.JS.value : CODE_FRONT_LANGUAGE_ENUM.TS.value;    formData.javaPackageName = basic && basic.javaPackageName ? basic.javaPackageName : 'com.diluxue.diplus.boot.module.business';    formData.backendAuthor = basic && basic.backendAuthor ? basic.backendAuthor : null;  }
// 获取表单数据
  const timeFormat = 'YYYY-MM-DD HH:mm:ss';  function getBasicForm() {    return Object.assign({}, formData, {      parentMenuNo: formData.parentMenuNo.trim(),      frontDate: dayjs(formData.frontDate).format(timeFormat),      backendDate: dayjs(formData.backendDate).format(timeFormat),    });  }  // 校验表单
  function validateForm() {    return new Promise((resolve, reject) => {      formRef.value        .validate()        .then(() => {          resolve(true);        })        .catch((error: unknown) => {          message.error(' 请检查【1.基础命名】表单，有参数验证错误');          reject(error);        });    });  }
defineExpose({    setData,    getBasicForm,    validateForm,  });  // ------------- 预览 -------------
const frontName = computed(() => convertLowerHyphen(formData.javaClassName ?? ''));
const frontFileLabelMap: Record<string, string> = { list: '列表', form: '表单', api: '请求', model: '模型', const: '常量' };
const frontNameList = computed(() => {
    const templateFiles = formData.frontLanguage === CODE_FRONT_LANGUAGE_ENUM.JS.value ? JS_FILE_LIST : TS_FILE_LIST;
    return templateFiles.map((templateFile) => {
      const fileName = templateFile.substring(templateFile.lastIndexOf('/') + 1);
      const fileType = fileName.substring(0, fileName.lastIndexOf('.'));
      const generatedFileName = fileType === 'list' || fileType === 'form' ? fileName : `${frontName.value}-${fileName}`;
      return `${frontFileLabelMap[fileType]}：${generatedFileName}`;
    });
  });
const backendMvcNameList = computed(() => {    return [      '控制层：' + formData.javaClassName + 'Controller.java', //
      '业务层：' + formData.javaClassName + 'Service.java', //
      '业务实现：' + formData.javaClassName + 'ServiceImpl.java', //
      '持久层：' + formData.javaClassName + 'Dao.java', //
      'SQL层： ' + formData.javaClassName + 'Dao.xml', //
    ];
  });
const backendJavaBeanNameList = computed(() => {    return [      '实体类：' + formData.javaClassName + 'Entity.java', //
      '表现类：' + formData.javaClassName + 'VO.java', //
      '新增类：' + formData.javaClassName + 'AddDTO.java', //
      '更新类：' + formData.javaClassName + 'UpdateDTO.java', //
      '查询类：' + formData.javaClassName + 'QueryDTO.java', //
    ];
  });
const backendConstNameList = computed(() => {    return [      //
      '枚举类：' + formData.javaClassName + 'Enum.java', //
      '常量类：' + formData.javaClassName + 'Const.java', //
    ];
  });
const { useToken } = theme;  const { token } = useToken();
</script>
<style lang="less" scoped>
  @color-fill-tertiary: v-bind('token.colorFillTertiary');
  .preview-title {
    font-weight: 600;
    margin: 5px 0px;
  }
  .preview-block {
    font-size: 14px;
    padding: 10px 5px;
    background-color: @color-fill-tertiary;
  }
</style>
