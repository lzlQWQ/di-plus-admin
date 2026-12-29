<template>
  <RecordPanel
    :open="open"
    title="供货分类导入预检"
    :dialog-width="800"
    :busy="busy"
    :draft="{ input }"
    :change-labels="{ input: '预检数据' }"
    @close="close"
  >
    <div class="check" v-if="open">
      <a-alert show-icon type="info" message="仅检查，不保存。请从表格复制下列顺序的列，去掉表头，每次最多 200 行。" />
      <div>
        <strong>{{ labels.join(' ｜ ') }}</strong>
        <CopyIcon :value="labels.join('\t')" label="复制表头" />
      </div>
      <div>空列请保留制表符，多项用顿号分隔。编码与来源 ID 请使用文本格式。</div>
      <a-textarea
        v-model:value="input"
        aria-label="预检数据"
        data-change-field="input"
        :rows="7"
        :disabled="busy"
        placeholder="在此粘贴表格数据"
        @change="results = []"
      />
      <template v-if="results.length">
        <strong>通过 {{ results.length - errors.length }} 行，需核对 {{ errors.length }} 行</strong>
        <div class="errors">
          <p v-for="item in errors" :key="item.rowNumber">第 {{ item.rowNumber }} 行，{{ item.message }}</p>
        </div>
      </template>
    </div>
    <template #footer="{ close: leave }">
      <a-space style="margin-right: auto">
        <a-button :disabled="busy" @click="leave()">取消</a-button>
        <a-button type="primary" :loading="busy" :disabled="busy || !input.trim() || !allowed" @click="run">开始预检</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import CopyIcon from '/@/components/framework/copy-icon/index.vue';
  import { directoryApi } from '/@/api/business/srm/directory/directory-api';
  import type { DirectoryCheck, DirectoryInput } from '/@/api/business/srm/directory/directory-model';
  import { allowInput, checkInput, fields, required, textLabels } from '/@/constants/business/srm/directory/directory-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  const user = useUserStore();
  const allowed = computed(
    () => user.hasPermission('srm:directory:query') && user.hasPermission('srm:directory:precheck') && user.hasPermission('srm:directory:add')
  );
  const keys = computed(() => fields.filter((field) => allowInput(user, field, true)));
  const labels = computed(() => keys.value.map((field) => textLabels[field] + (field.endsWith('Ids') ? ' ID' : '')));
  const input = ref('');
  const busy = ref(false);
  const open = ref(false);
  const results = ref<DirectoryCheck[]>([]);
  const errors = computed(() => results.value.filter((row) => row.message));
  function showModal() {
    if (!allowed.value) return;
    const missing = required.filter((key) => !allowInput(user, key, true));
    if (missing.length) return message.warning('缺少新增权限：' + missing.map((key) => textLabels[key]).join('、'));
    open.value = true;
  }
  function close() {
    results.value = [];
    input.value = '';
    open.value = false;
  }
  async function run() {
    if (busy.value || !allowed.value || !open.value) return;
    const session = captureSession();
    busy.value = true;
    results.value = [];
    try {
      let rows: DirectoryInput[];
      try {
        rows = checkInput(input.value, keys.value);
      } catch (error) {
        message.warning(error instanceof Error ? error.message : '请检查输入格式');
        return;
      }
      const { data } = await directoryApi.precheck(rows);
      if (isCurrentSession(session) && open.value && allowed.value) results.value = data;
    } catch (error) {
      if (isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      busy.value = false;
    }
  }
  watch([allowed, () => user.permissionVersion, () => user.loginStamp], close);
  defineExpose({ showModal });
</script>
<style scoped>
  .check {
    display: grid;
    gap: 12px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .errors {
    max-height: 30vh;
    overflow: auto;
    color: var(--di-danger);
  }
</style>
