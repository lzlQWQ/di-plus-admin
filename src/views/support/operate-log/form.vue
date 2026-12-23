<!-- 操作记录详情 -->
<template>
  <RecordPanel :navigation="navigation" :open="visible" title="请求详情" @cancel="close" :dirty="false">
    <a-spin v-if="loading" />
    <template v-else
      ><div class="info-box">
        <a-row class="margin-top10">
          <a-col :span="16">
            <a-row class="detail-info">
              <a-col v-if="useUserStore().administratorFlag && detail.detailUserId" :span="12">用户 ID {{ detail.detailUserId }}</a-col>
              <a-col :span="12"> 用户名称： {{ detail.operateUserName || '-' }}</a-col>
            </a-row>
            <a-row class="detail-info">
              <a-col :span="24"> 请求日期： {{ detail.createTime || '-' }}</a-col>
            </a-row>
            <a-row class="detail-info">
              <a-col :span="12"> 请求IP： {{ detail.ip || '-' }}</a-col>
              <a-col :span="12"> IP地区： {{ detail.ipRegion || '-' }}</a-col>
            </a-row>
            <a-row class="detail-info">
              <a-col :span="12"> 请求url： {{ detail.url || '-' }}</a-col>
              <a-col :span="12"> 客户端： {{ detail.os }} / {{ detail.browser }} {{ detail.device ? '/' + detail.device : detail.device }}</a-col>
            </a-row>
          </a-col>
          <a-col :span="8">
            <p class="detail-right-title">请求状态</p>
            <a-typography-text class="detail-right" :type="detail.successFlag ? 'success' : 'danger'">
              {{ detail.successFlag ? '成功' : '失败' }}
            </a-typography-text>
          </a-col>
        </a-row>
        <a-row class="detail-info">
          <a-col :span="24"> 方法： {{ detail.method || '-' }}</a-col>
        </a-row>
        <a-row class="detail-info">
          <a-col :span="24"> 说明： {{ detail.module }} - {{ detail.content }}</a-col>
        </a-row>
      </div>
      <div class="info-box">
        <h4>请求参数：</h4>
        <JsonViewer :value="detail.param ? jsonValue(detail.param) : ''" :expanded="true" :expand-depth="10" copyable boxed sort theme="light" />
      </div>
      <div v-if="detail.successFlag" class="info-box">
        <h4>返回结果：</h4>
        <JsonViewer
          :value="detail.response ? jsonValue(detail.response) : ''"
          :expanded="true"
          :expand-depth="10"
          copyable
          boxed
          sort
          theme="light"
        />
      </div>
      <div v-if="detail.failReason" class="info-box">
        <h4>请求失败原因：</h4>
        <a-card> {{ detail.failReason }} </a-card>
      </div>
    </template></RecordPanel
  >
</template>
<script setup lang="ts">
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  defineProps<{ navigation?: RecordNavigation }>();
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { reactive, ref } from 'vue';
  import { JsonViewer } from 'vue3-json-viewer';
  import uaparser from 'ua-parser-js';

  import { errorReporter } from '/@/lib/error-reporter';
  import { operateLogApi } from '/@/api/support/operate-log-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  interface OperateLogDetail {
    detailUserId?: string;
    operateUserName?: string;
    url: string;
    createTime?: string;
    ip?: string;
    ipRegion?: string;
    os?: string;
    browser?: string;
    device?: string;
    successFlag?: boolean;
    method?: string;
    module?: string;
    content?: string;
    param: string;
    response?: string;
    failReason?: string;
  }

  const createDefaultDetail = (): OperateLogDetail => ({
    detailUserId: '',
    operateUserName: '',
    url: '',
    createTime: '',
    ip: '',
    ipRegion: '',
    os: '',
    browser: '',
    device: '',
    successFlag: false,
    method: '',
    module: '',
    content: '',
    param: '',
    response: '',
    failReason: '',
  });

  const visible = ref(false);
  const detail = reactive<OperateLogDetail>(createDefaultDetail());

  let sequence = 0;
  const loading = ref(false);
  function jsonValue(value: string) {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  function show(operateLogId: Id) {
    if (!useUserStore().hasPermission('support:operateLog:detail')) return;
    visible.value = true;
    Object.assign(detail, createDefaultDetail());
    void getDetail(operateLogId);
  }

  function close() {
    sequence++;
    loading.value = false;
    visible.value = false;
  }

  async function getDetail(operateLogId: Id) {
    if (!useUserStore().hasPermission('support:operateLog:detail')) return;
    const seq = ++sequence;
    const session = captureSession();
    loading.value = true;
    try {
      const res = await operateLogApi.queryDetail(operateLogId);
      if (seq !== sequence || !isCurrentSession(session) || !useUserStore().hasPermission('support:operateLog:detail')) return;
      if (res.data?.id != null && res.data.id !== operateLogId) {
        close();
        return;
      }
      Object.assign(detail, createDefaultDetail(), res.data);
      const ua = uaparser(res.data?.userAgent || '');
      detail.browser = ua.browser.name || '';
      detail.os = ua.os.name || '';
      detail.device = ua.device.vendor ? ua.device.vendor + (ua.device.model || '') : '';
    } catch (e) {
      if (seq !== sequence) return;
      close();
      errorReporter.captureError(e);
    } finally {
      if (seq === sequence) loading.value = false;
    }
  }

  defineExpose({ show, visible, close });
</script>
<style scoped lang="less">
  .detail-title {
    display: flex;
    align-items: center;
    font-size: 20px;
    font-weight: bold;
  }
  .info-box {
    padding: 10px 8px;
  }
  .detail-info {
    .ant-col {
      line-height: 1.46;
      margin-bottom: 12px;
      padding-right: 5px;
    }
  }
  .detail-right-title {
    text-align: right;
    color: grey;
  }
  :deep(.ant-modal-body) {
    padding: 10px !important;
  }
  .detail-right {
    padding-left: 5px;
    font-size: 20px;
    font-weight: bold;
    text-align: right;
    float: right;
  }
</style>
