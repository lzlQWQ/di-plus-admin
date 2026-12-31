<template>
  <a-modal
    :open="visible"
    :title="combining ? '跨计划合箱过账' : '解除合箱并冲销'"
    :width="820"
    :closable="!saving"
    :mask-closable="false"
    :keyboard="!saving"
    @cancel="requestClose"
  >
    <a-space direction="vertical" class="bundle" :size="14">
      <a-alert
        show-icon
        type="warning"
        :message="combining ? '核对内箱后，所选计划将一起过账并生成一张外箱贴。' : '本箱全部计划将一起冲销库存，原内箱及单件码保留。'"
        :description="combining ? '原单须已审核，仓库、往来单位和计量单位须一致。合箱总件数不能超过任一计划的每箱上限。' : '请先解除预装柜引用，并确保本箱的计划已全部勾选。'"
      />
      <div>{{ plans.length }} 份计划，共 {{ plans.reduce((sum, plan) => sum + (plan.quantity ?? 0), 0) }} 件</div>
      <RecordTable
        row-key="id"
        size="small"
        bordered
        :data-source="plans"
        :table-id="TABLE_ID_CONST.EMBEDDED.STOCK_PACKING_BUNDLE"
        @column-visibility="rowAnchors.changed"
        :columns="columns"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'min(30dvh, 240px)' }"
      />
      <a-textarea
        v-model:value="scans"
        :disabled="saving || uncertain"
        :rows="combining ? 6 : 2"
        :placeholder="combining ? '逐一扫描所有内箱贴，每行一个' : '扫描外箱贴'"
      />
      <span>已扫 {{ codes.length }} 个{{ combining ? '内箱码' : '外箱码' }}</span>
      <a-alert v-if="uncertain" type="warning" message="提交结果未确认，请关闭窗口，刷新后核对各计划状态和外箱码。" />
    </a-space>
    <template #footer>
      <a-space class="actions">
        <a-button :disabled="saving" @click="requestClose">{{ uncertain ? '关闭' : '取消' }}</a-button>
        <a-button type="primary" :danger="!combining" :disabled="!codes.length || uncertain" :loading="saving" @click="submit">
          {{ combining ? '确认合箱并过账' : '确认解除并冲销' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { computed, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { packingApi } from '/@/api/business/stock/packing/packing-api';
  import { bundleEligible, scanList, type BundleAction, type Plan } from '/@/api/business/stock/packing/packing-model';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { usePackingDocuments } from '../references';

  const emit = defineEmits(['reloadList']);
  const user = useUserStore();
  const visible = ref(false);
  const saving = ref(false);
  const uncertain = ref(false);
  const plans = ref<Plan[]>([]);
  const view = (key: string) => user.canViewField('stockPacking', key);
  const reading = () => visible.value && user.hasPermission('stock:packing:query');
  const rowAnchors = useReferenceAnchors();
  const planFields = useReferenceFields<Plan>({
    source: 'stockPacking', label: '计划', slot: 'plan', view: 'detail',
    rows: () => plans.value, id: row => row.id, enabled: () => reading() && view('number') && rowAnchors.visible('number'),
  });
  const documentColumns = usePackingDocuments(
    () => plans.value,
    () => reading() && view('kind') && view('documentNumber') && rowAnchors.visible('documentNumber'),
    'detail'
  );
  const columns = computed(() => [
    ...(view('number') ? [{ title: '计划单号', dataIndex: 'number', width: 208 }] : []),
    ...(view('documentNumber') ? [{ title: '来源单号', dataIndex: 'documentNumber', width: 208 }] : []),
    ...(view('quantity') ? [{ title: '件数', dataIndex: 'quantity', width: 100 }] : []),
    ...planFields.columns.value,
    ...documentColumns.value,
  ]);
  const operation = ref<BundleAction>('combine');
  const combining = computed(() => operation.value === 'combine');
  const scans = ref('');
  const codes = computed(() => scanList(scans.value));
  let generation = 0;
  function requestClose() {
    if (saving.value) return;
    if (uncertain.value || !codes.value.length) return close();
    const token = generation;
    Modal.confirm({
      title: '放弃本次扫码？',
      content: '已扫 ' + codes.value.length + ' 个' + (combining.value ? '内箱码' : '外箱码') + '，放弃后需要重新扫码。',
      cancelText: '继续扫码',
      okText: '放弃扫码',
      okType: 'danger',
      autoFocusButton: 'cancel',
      onOk: () => {
        if (token === generation && !saving.value) close();
      },
    });
  }
  function close() {
    generation++;
    plans.value = [];
    visible.value = false;
    scans.value = '';
    uncertain.value = false;
    saving.value = false;
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], close);
  function open(action: BundleAction, selected: Plan[]) {
    if (visible.value || !bundleEligible(selected, action)) return;
    operation.value = action;
    plans.value = selected.map(({ id, version, number, kind, documentId, documentNumber, quantity }) => ({
      id, version, number, kind, documentId, documentNumber, quantity,
    }));
    visible.value = true;
  }
  async function submit() {
    if (saving.value || uncertain.value || !visible.value || !codes.value.length) return;
    saving.value = true;
    const session = captureSession();
    const token = generation;
    try {
      if ((!combining.value && codes.value.length !== 1) || new Set(codes.value).size !== codes.value.length) {
        message.warning(combining.value ? '内箱码有重复，请核对' : '请只扫描本次要解除的一个外箱码');
        return;
      }
      const { data } = await packingApi.bundle(operation.value, plans.value, codes.value);
      if (token !== generation || !isCurrentSession(session)) return;
      message.success(combining.value ? '合箱已过账，外箱码为 ' + data : '已解除合箱并冲销');
      close();
      emit('reloadList');
    } catch (error) {
      const replied = error && typeof error === 'object' && (('status' in error && 'data' in error) || ('response' in error && error.response));
      if (token === generation && !replied) {
        uncertain.value = true;
        emit('reloadList');
      }
      throw error;
    } finally {
      if (token === generation) saving.value = false;
    }
  }
  defineExpose({ open, visible });
</script>
<style scoped>
  .bundle,
  .actions {
    width: 100%;
  }
  .actions {
    justify-content: flex-start;
  }
  .bundle :deep(.ant-space-item) {
    min-width: 0;
    max-width: 100%;
  }
</style>
