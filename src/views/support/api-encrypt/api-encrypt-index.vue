<!-- 接口加密、解密 · lzl · 2026-08-19 -->
<template>
  <section class="demo-page">
    <a-alert
      type="info"
      show-icon
      closable
      message="接口加解密测试"
      description="使用示例数据核对请求参数和返回结果。请勿输入真实个人信息或密钥。"
    />
    <div v-if="canManage" class="demo-grid">
      <a-card v-for="demo in demos" :key="demo.kind" :title="demo.title" size="small" class="demo-card">
        <a-form class="demo-form" layout="vertical" :name="demo.kind" :model="demo" @submit.prevent="run(demo)">
          <template v-if="demo.kind !== 'array'">
            <a-form-item
              name="name"
              label="姓名"
              required
              :validate-status="demo.attempted && !demo.name.trim() ? 'error' : undefined"
              :help="demo.attempted && !demo.name.trim() ? '请填写姓名' : undefined"
            >
              <a-input v-model:value="demo.name" placeholder="姓名" allow-clear :disabled="demo.busy" @update:value="clearResult(demo)" />
            </a-form-item>
            <a-form-item
              name="age"
              label="年龄"
              required
              :validate-status="demo.attempted && !validAge(demo.age) ? 'error' : undefined"
              :help="demo.attempted && !validAge(demo.age) ? '请填写正整数年龄' : undefined"
            >
              <a-input-number v-model:value="demo.age" placeholder="年龄" :disabled="demo.busy" @update:value="clearResult(demo)" />
            </a-form-item>
          </template>
          <span v-else class="sample-note">使用 {{ sampleRows.length }} 条内置示例数据</span>
          <div class="demo-actions">
            <a-button v-privilege="'support:apiEncrypt:manage'" html-type="submit" type="primary" :loading="demo.busy">
              测试：{{ demo.action }}
            </a-button>
            <a-button :disabled="demo.busy || (!demo.results.length && !demo.failed)" @click="clearResult(demo)">清空结果</a-button>
            <a-button v-if="demo.kind !== 'array'" :disabled="demo.busy" type="link" @click="reset(demo)">恢复示例</a-button>
          </div>
        </a-form>
        <div role="status" class="demo-status">
          <span v-if="demo.busy">正在测试，等待接口返回…</span>
          <a-alert v-else-if="demo.failed" type="error" show-icon message="测试未完成，请检查输入或稍后再试。" />
          <span v-else-if="demo.results.length">已收到返回结果</span>
        </div>
        <dl v-if="demo.results.length" class="demo-results">
          <div v-for="line in demo.results" :key="line.label" class="demo-line">
            <dt>{{ line.label }}</dt>
            <dd>{{ line.value }}</dd>
          </div>
        </dl>
      </a-card>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { encryptApi } from '/@/api/support/api-encrypt-api';
  import { encryptData } from '/@/lib/encrypt';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';

  const user = useUserStore();
  const canManage = computed(() => user.hasPermission('support:apiEncrypt:manage'));
  const sampleRows = [
    { age: 1, name: '卓1' },
    { age: 2, name: '卓2' },
    { age: 3, name: '卓3' },
  ];
  const examples = [
    { kind: 'request', title: '一、请求加密 Demo', action: '请求加密', send: encryptApi.testRequestEncrypt },
    { kind: 'response', title: '二、返回加密 Demo', action: '返回加密', send: encryptApi.testResponseEncrypt },
    { kind: 'both', title: '三、请求和返回都加密 Demo', action: '请求和返回都加密', send: encryptApi.testDecryptAndEncrypt },
    { kind: 'array', title: '四、测试数组 Demo', action: '数组加解密', send: encryptApi.testArray },
  ] as const;

  type Demo = (typeof examples)[number] & {
    name: string;
    age: number | null;
    busy: boolean;
    attempted: boolean;
    failed: boolean;
    results: { label: string; value: string }[];
  };
  const defaults = () => ({ age: 100, name: 'lzl', attempted: false, failed: false, results: [] });
  const demos = ref<Demo[]>([]);
  watch(
    [canManage, () => user.sessionGeneration],
    ([allowed]) => {
      demos.value = allowed ? examples.map((item) => ({ ...item, ...defaults(), busy: false })) : [];
    },
    { immediate: true }
  );

  function validAge(age: number | null) {
    return age != null && Number.isInteger(age) && age >= 1 && age <= 2147483647;
  }

  function clearResult(demo: Demo) {
    demo.results = [];
    demo.failed = false;
  }

  function reset(demo: Demo) {
    if (!demo.busy) Object.assign(demo, defaults());
  }

  async function run(demo: Demo) {
    if (!canManage.value || demo.busy || !demos.value.includes(demo)) return;
    const session = captureSession(user.getToken);
    demo.busy = true;
    try {
      clearResult(demo);
      demo.attempted = true;
      if (demo.kind !== 'array' && (!demo.name.trim() || !validAge(demo.age))) return;

      const payload = demo.kind === 'array' ? sampleRows : { age: demo.age, name: demo.name };
      const lines = [{ label: '请求参数', value: JSON.stringify(payload) }];
      if (demo.kind !== 'response') lines.push({ label: '请求参数加密', value: encryptData(payload) ?? '' });

      const result = await demo.send(payload);
      if (!canManage.value || !isCurrentSession(session, user.getToken)) return;
      if (demo.kind !== 'request') lines.push({ label: '返回结果', value: result.encryptData ?? '' });
      lines.push({ label: demo.kind === 'request' ? '返回结果（不加密）' : '返回结果（解密）', value: JSON.stringify(result.data) });
      demo.results = lines;
    } catch (error) {
      if (!canManage.value || !isCurrentSession(session, user.getToken)) return;
      demo.failed = true;
      errorReporter.captureError(error);
    } finally {
      demo.busy = false;
    }
  }
</script>

<style scoped>
  .demo-page {
    container-type: inline-size;
    min-width: 0;
  }

  .demo-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 700px), 1fr));
    align-items: start;
    gap: 12px;
    margin-top: 12px;
  }

  .demo-card {
    min-width: 0;
    container-type: inline-size;
  }

  .demo-form {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 12px;
  }

  .demo-form .ant-form-item {
    flex: 0 1 180px;
    min-width: 0;
    margin-bottom: 0;
  }

  .demo-form .ant-form-item:nth-child(2) {
    flex-basis: 140px;
  }

  .demo-form .ant-input-number {
    width: 100%;
  }

  .sample-note {
    align-self: center;
    color: var(--di-secondary);
  }

  .demo-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .ant-form-item + .demo-actions {
    margin-top: 30px;
  }

  .demo-status:not(:empty) {
    margin-top: 12px;
    color: var(--di-secondary);
  }

  .demo-results {
    margin: 8px 0 0;
    border-top: 1px solid var(--di-line);
  }

  .demo-line {
    display: grid;
    grid-template-columns: 9em minmax(0, 1fr);
    gap: 8px;
    padding: 10px 0;
  }

  .demo-line + .demo-line {
    border-top: 1px solid var(--di-line);
  }

  .demo-line dt {
    color: var(--di-secondary);
  }

  .demo-line dd {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-family: monospace;
  }

  @container (max-width: 760px) {
    .demo-form .ant-form-item {
      flex: 1 1 120px;
    }

    .demo-form .ant-form-item:nth-child(2) {
      flex-basis: 110px;
    }

    .ant-form-item + .demo-actions {
      width: 100%;
      margin-top: 0;
    }
  }

  @container (max-width: 520px) {
    .demo-line {
      grid-template-columns: minmax(0, 1fr);
      gap: 4px;
    }
  }

  @container (max-width: 440px) {
    .demo-actions,
    .demo-actions .ant-btn-primary {
      width: 100%;
    }

    .demo-actions .ant-btn:not(.ant-btn-primary) {
      flex: 1;
    }
  }
</style>
