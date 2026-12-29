<!--  * 接口加密、解密  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-alert
    type="info"
    show-icon
    closable
    message="接口加解密测试"
    description="使用示例数据核对请求参数和返回结果。请勿输入真实个人信息或密钥。"
  />
  <br />
  <!---------- 请求参数加密 begin ----------->
  <a-card title="一、请求加密 Demo">
    <a-form class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="姓名" class="query-form-item"> <a-input v-model:value="requestEncryptForm.name" placeholder="姓名" /> </a-form-item>
        <a-form-item label="年龄" class="query-form-item">
          <a-input-number v-model:value="requestEncryptForm.age" placeholder="年龄" />
        </a-form-item>
        <a-form-item class="query-form-item"> <a-button v-privilege="'support:apiEncrypt:manage'" type="primary" @click="testRequestEncrypt"> 测试：请求加密</a-button> </a-form-item>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="requestEncryptFormStr">请求参数：{{ requestEncryptFormStr }}</div>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="requestEncryptFormEncryptStr">请求参数加密：{{ requestEncryptFormEncryptStr }}</div>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="requestEncryptResponse">返回结果（不加密）：{{ requestEncryptResponse }}</div>
      </a-row>
    </a-form>
  </a-card>
  <!---------- 请求参数加密 end ----------->
  <br />
  <!---------- 返回结果解密 begin ----------->
  <a-card title="二、返回加密 Demo">
    <a-form class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="姓名" class="query-form-item">
          <a-input v-model:value="responseEncryptForm.name" placeholder="姓名" />
        </a-form-item>
        <a-form-item label="年龄" class="query-form-item">
          <a-input-number v-model:value="responseEncryptForm.age" placeholder="年龄" />
        </a-form-item>
        <a-form-item class="query-form-item"> <a-button v-privilege="'support:apiEncrypt:manage'" type="primary" @click="testResponseEncrypt"> 测试：返回加密 </a-button> </a-form-item>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="responseEncryptFormStr">请求参数： {{ responseEncryptFormStr }}</div>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="responseEncryptStr">返回结果：{{ responseEncryptStr }}</div>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="responseStr">返回结果 解密：{{ responseStr }}</div>
      </a-row>
    </a-form>
  </a-card>
  <!---------- 返回结果解密 end ----------->
  <br />
  <!---------- 请求和返回都加密 begin ----------->
  <a-card title="三、请求和返回都加密 Demo">
    <a-form class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="姓名" class="query-form-item"> <a-input v-model:value="form.name" placeholder="姓名" /> </a-form-item>
        <a-form-item label="年龄" class="query-form-item"> <a-input-number v-model:value="form.age" placeholder="年龄" /> </a-form-item>
        <a-form-item class="query-form-item"> <a-button v-privilege="'support:apiEncrypt:manage'" type="primary" @click="testBoth"> 测试：请求和返回都加密 </a-button> </a-form-item>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="formStr">请求参数： {{ formStr }}</div>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="formEncryptStr">请求参数加密： {{ formEncryptStr }}</div>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="responseEncrypt">返回结果：{{ responseEncrypt }}</div>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="responseDecryptStr">返回结果 解密：{{ responseDecryptStr }}</div>
      </a-row>
    </a-form>
  </a-card>
  <!---------- 返回结果解密 end ----------->
  <br />
  <!---------- 测试数组 begin ----------->
  <a-card title="四、测试数组 Demo">
    <a-form class="query-form">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item"> <a-button v-privilege="'support:apiEncrypt:manage'" type="primary" @click="testArray"> 测试：数组加解密 </a-button> </a-form-item>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="arrayFormStr">请求参数： {{ arrayFormStr }}</div>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="arrayFormEncryptStr">请求参数加密： {{ arrayFormEncryptStr }}</div>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="arrayFormResponseEncrypt">返回结果：{{ arrayFormResponseEncrypt }}</div>
      </a-row>
      <a-row class="query-form-row">
        <div v-if="arrayFormResponseDecryptStr">返回结果 解密：{{ arrayFormResponseDecryptStr }}</div>
      </a-row>
    </a-form>
  </a-card>
  <!---------- 返回结果解密 end ----------->
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import { reactive, ref } from 'vue';
  import { encryptApi } from '/@/api/support/api-encrypt-api';
  import { encryptData } from '/@/lib/encrypt'; // ---------------------------- 第一种：请求参数加密 ----------------------------
  //请求参数加密
  const requestEncryptForm = reactive({    age: 100, // 年龄
    name: 'lzl', //姓名
  });
  // 参数字符串
  const requestEncryptFormStr = ref('');  // 参数字符串 加密
  const requestEncryptFormEncryptStr = ref('');  // 返回结果
  const requestEncryptResponse = ref('');
async function testRequestEncrypt() {
    if (!useUserStore().hasPermission('support:apiEncrypt:manage')) return;
    // 参数加密
    requestEncryptFormStr.value = JSON.stringify(requestEncryptForm);    requestEncryptFormEncryptStr.value = encryptData(requestEncryptForm) ?? '';    // 发送请求
    const result = await encryptApi.testRequestEncrypt(requestEncryptForm);    requestEncryptResponse.value = JSON.stringify(result.data);  }  // ---------------------------- 第二种：返回结果解密 ----------------------------
const responseEncryptForm = reactive({    age: 100, // 年龄
    name: 'lzl', //姓名
  });
const responseEncryptFormStr = ref('');
const responseEncryptStr = ref('');
const responseStr = ref('');
async function testResponseEncrypt() {
    if (!useUserStore().hasPermission('support:apiEncrypt:manage')) return;
    responseEncryptFormStr.value = JSON.stringify(responseEncryptForm);
const result = await encryptApi.testResponseEncrypt(responseEncryptForm);    responseEncryptStr.value = result.encryptData ?? '';    responseStr.value = JSON.stringify(result.data);  }  // ---------------------------- 第三种：请求加密、返回解密 ----------------------------
const form = reactive({    age: 100, // 年龄
    name: 'lzl', //姓名
  });
const formStr = ref('');
const formEncryptStr = ref('');
const responseEncrypt = ref('');
const responseDecryptStr = ref('');
async function testBoth() {
    if (!useUserStore().hasPermission('support:apiEncrypt:manage')) return;
    formStr.value = JSON.stringify(form);    formEncryptStr.value = encryptData(form) ?? '';
const result = await encryptApi.testDecryptAndEncrypt(form);    responseEncrypt.value = result.encryptData ?? '';    responseDecryptStr.value = JSON.stringify(result.data);  }  // ---------------------------- 第四种：测试数组 ----------------------------
const arrayForm = reactive([    {      age: 1, // 年龄
      name: '卓1', //姓名
    },
    {      age: 2, // 年龄
      name: '卓2', //姓名
    },
    {      age: 3, // 年龄
      name: '卓3', //姓名
    },  ]);
const arrayFormStr = ref('');
const arrayFormEncryptStr = ref('');
const arrayFormResponseEncrypt = ref('');
const arrayFormResponseDecryptStr = ref('');
async function testArray() {
    if (!useUserStore().hasPermission('support:apiEncrypt:manage')) return;
    arrayFormStr.value = JSON.stringify(arrayForm);    arrayFormEncryptStr.value = encryptData(arrayForm) ?? '';
const result = await encryptApi.testArray(arrayForm);    arrayFormResponseEncrypt.value = result.encryptData ?? '';    arrayFormResponseDecryptStr.value = JSON.stringify(result.data);  }
</script>
