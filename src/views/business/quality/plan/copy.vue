<template>
  <RecordPanel :open="visible" :dialog-width="620" :busy="saving" :dirty="!result && (!!target.customerId || !!target.effectiveDate)" title="批量换版" @close="close">
    <template v-if="result">
      <a-alert :type="result.ids.length ? 'success' : 'warning'" show-icon :message="result.message" />
      <a-space v-if="allowed()" wrap>
        <div v-for="(id, index) in result.ids" :key="id">
          <a-button type="link" @click="openDraft(id)">打开第 {{ index + 1 }} 份草稿</a-button>
          <ReferenceValues inline source="qualityPlan" label="新方案" :id="id" :enabled="visible && allowed()" />
        </div>
      </a-space>
    </template>
    <a-form v-else-if="visible" :model="target" layout="vertical" :disabled="saving">
      <p>将所选 {{ rows.length }} 个已发布检验方案复制为新草稿。每个适用范围只选一版，复制后须另行发布。</p>
      <ReferenceValues v-for="(row, index) in rows" :key="row.id" source="qualityPlan" :label="'原方案 ' + (index + 1)" :id="row.id" :enabled="visible && allowed()" />
      <a-form-item label="目标客户" required>
        <CommonSelect v-model:value="target.customerId" type="customer" placeholder="选择目标客户" :disabled="saving" />
      </a-form-item>
      <a-form-item label="新生效日期" required>
        <a-date-picker v-model:value="target.effectiveDate" value-format="YYYY-MM-DD" style="width: 100%" />
      </a-form-item>
    </a-form>
    <template #footer>
      <a-space>
        <a-button :disabled="saving" @click="close">{{ result ? '关闭' : '取消' }}</a-button>
        <a-button v-if="!result" type="primary" :disabled="!target.customerId || !target.effectiveDate" :loading="saving" @click="copy">创建草稿</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { ref, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { qualityPlanApi as api } from '/@/api/business/quality/plan/plan-api';
  import type { PlanVersion, QualityPlanVO } from '/@/api/business/quality/plan/plan-model';
  import type { Id } from '/@/types/id';
  import { planAccess, uncertain } from './plan';

  const emit = defineEmits<{ saved: []; openDraft: [id: Id] }>();
  const result = ref<{ ids: Id[]; message: string }>();
  const { write, view } = planAccess(useUserStore());
  const visible = ref(false);
  const saving = ref(false);
  const rows = ref<PlanVersion[]>([]);
  const target = ref<{ customerId?: Id; effectiveDate?: string }>({});
  let disposed = false;
  const allowed = () => write('customerId', true) && write('effectiveDate', true) && view('kind') && view('published');
  function close() {
    if (saving.value) return;
    visible.value = false;
    result.value = undefined;
    rows.value = [];
    target.value = {};
  }
  function show(selected: QualityPlanVO[]) {
    if (!allowed() || visible.value || !selected.length || selected.length > 50 || selected.some((r) => !r.published || r.kind === 'AQL')) return;
    rows.value = selected.map(({ id, version }) => ({ id, version }));
    visible.value = true;
  }
  function openDraft(id: Id) {
    if (saving.value || !allowed() || !result.value?.ids.includes(id)) return;
    close();
    emit('openDraft', id);
  }
  async function copy() {
    const { customerId, effectiveDate } = target.value;
    if (result.value || saving.value || !visible.value || !customerId || !effectiveDate || !allowed()) return;
    const session = captureSession();
    const valid = () => !disposed && isCurrentSession(session);
    saving.value = true;
    let refresh = false;
    try {
      const { data } = await api.copies({ customerId, effectiveDate, rows: rows.value });
      if (!valid()) return;
      const complete = allowed() && Array.isArray(data) && data.length === rows.value.length && data.every(Boolean) && new Set(data).size === data.length;
      result.value = complete
        ? { ids: data, message: '已创建 ' + data.length + ' 个方案草稿，请核对后再发布。' }
        : { ids: [], message: '已创建草稿，返回的记录信息不完整，请从列表核对。' };
      if (complete) message.success(result.value.message);
      refresh = true;
    } catch (error) {
      if (!valid()) return;
      errorReporter.captureError(error);
      if (uncertain(error)) {
        message.warning('提交结果待核对，请刷新列表确认后再操作');
        result.value = { ids: [], message: '提交结果待核对，请关闭后从列表确认。' };
        refresh = true;
      }
    } finally {
      saving.value = false;
      if (refresh && valid()) {
        emit('saved');
      }
    }
  }
  onBeforeUnmount(() => {
    disposed = true;
  });
  defineExpose({ visible, show });
</script>
