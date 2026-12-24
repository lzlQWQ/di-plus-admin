<!-- 操作记录详情 -->
<template>
  <RecordPanel :navigation="navigation" :open="visible" title="请求详情" @cancel="close" :dirty="false">
    <a-spin v-if="loading" />
    <template v-else>
      <section class="info-box" aria-label="请求信息">
        <div class="request-heading">
          <strong>{{ [detail.module, detail.content].filter(Boolean).join(' · ') || '请求信息' }}</strong>
          <a-tag :color="detail.successFlag ? 'success' : 'error'">{{ detail.successFlag ? '请求成功' : '请求失败' }}</a-tag>
        </div>
        <dl class="request-fields">
          <div>
            <dt>用户名称</dt>
            <dd>{{ detail.operateUserName || '-' }}</dd>
          </div>
          <div v-if="useUserStore().administratorFlag && detail.detailUserId">
            <dt>用户 ID</dt>
            <dd>{{ detail.detailUserId }}</dd>
          </div>
          <div>
            <dt>请求日期</dt>
            <dd>{{ detail.createTime || '-' }}</dd>
          </div>
          <div>
            <dt>请求 IP</dt>
            <dd>{{ detail.ip || '-' }}</dd>
          </div>
          <div>
            <dt>IP 地区</dt>
            <dd>{{ detail.ipRegion || '-' }}</dd>
          </div>
          <div>
            <dt>客户端</dt>
            <dd>{{ [detail.os, detail.browser, detail.device].filter(Boolean).join(' / ') || '-' }}</dd>
          </div>
          <div class="endpoint">
            <dt>请求地址</dt>
            <dd>
              <code>{{ detail.method }} {{ detail.url || '-' }}</code>
            </dd>
          </div>
        </dl>
      </section>
      <div class="info-box">
        <h4>请求参数：</h4>
        <JsonViewer
          :value="detail.param ? jsonValue(detail.param) : ''"
          :expanded="true"
          :expand-depth="10"
          copyable
          boxed
          sort
          :theme="config.appearanceMode"
        />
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
          :theme="config.appearanceMode"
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
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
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
  const config = useAppConfigStore();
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
  .info-box {
    overflow-wrap: anywhere;
    min-width: 0;
    + .info-box {
      margin-top: 20px;
    }
    :deep(.jv-container) {
      max-width: 100%;
      overflow: auto;
    }
  }
  .request-heading {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--record-border);
  }
  .request-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 218px), 1fr));
    gap: 12px 20px;
    margin: 14px 0 0;
    dt {
      color: var(--di-secondary);
      font-size: 13px;
    }
    dd {
      margin: 3px 0 0;
    }
    .endpoint {
      grid-column: 1 / -1;
    }
  }
</style>
