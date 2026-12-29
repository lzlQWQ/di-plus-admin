<template>
  <RecordPanel :open="visible" :dialog-width="620" :dirty="!!target.customerId || !!target.effectiveDate" title="批量换版" @close="close">
    <a-form v-if="visible" :model="target" layout="vertical" :disabled="saving">
      <p>将所选 {{ rows.length }} 个已发布检验方案复制为新草稿。每个适用范围只选一版，复制后须另行发布。</p>
      <a-form-item label="目标客户" required>
        <CommonSelect v-model:value="target.customerId" type="customer" placeholder="选择目标客户" :disabled="saving" />
      </a-form-item>
      <a-form-item label="新生效日期" required>
        <a-date-picker v-model:value="target.effectiveDate" value-format="YYYY-MM-DD" style="width: 100%" />
      </a-form-item>
    </a-form>
    <template #footer>
      <a-space>
        <a-button :disabled="saving" @click="close">取消</a-button>
        <a-button type="primary" :disabled="!target.customerId || !target.effectiveDate" :loading="saving" @click="copy">创建草稿</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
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

  const emit = defineEmits<{ saved: [] }>();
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
    rows.value = [];
    target.value = {};
  }
  function show(selected: QualityPlanVO[]) {
    if (!allowed() || visible.value || !selected.length || selected.length > 50 || selected.some((r) => !r.published || r.kind === 'AQL')) return;
    rows.value = selected.map(({ id, version }) => ({ id, version }));
    visible.value = true;
  }
  async function copy() {
    const { customerId, effectiveDate } = target.value;
    if (saving.value || !visible.value || !customerId || !effectiveDate || !allowed()) return;
    const session = captureSession();
    const valid = () => !disposed && isCurrentSession(session);
    saving.value = true;
    let refresh = false;
    try {
      const result = await api.copies({ customerId, effectiveDate, rows: rows.value });
      if (!valid()) return;
      message.success('已创建 ' + result.data.length + ' 个方案草稿');
      refresh = true;
    } catch (error) {
      if (!valid()) return;
      errorReporter.captureError(error);
      if (uncertain(error)) {
        message.warning('提交结果待核对，请刷新列表确认后再操作');
        refresh = true;
      }
    } finally {
      saving.value = false;
      if (refresh && valid()) {
        close();
        emit('saved');
      }
    }
  }
  onBeforeUnmount(() => {
    disposed = true;
  });
  defineExpose({ visible, show });
</script>
