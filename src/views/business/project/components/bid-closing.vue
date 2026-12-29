<template>
  <a-modal
    :open="!!operation"
    :title="operations[operation]"
    :width="contract ? 'min(860px, 94vw)' : 'min(580px, 94vw)'"
    :closable="!busy && !uploading"
    :mask-closable="false"
    @cancel="close"
  >
    <template v-if="project">
      <p>{{ project.number }} {{ project.name }}</p>
      <a-form layout="vertical" :disabled="busy">
        <template v-if="contract">
          <a-row :gutter="16">
            <a-col :xs="24" :md="12">
              <a-form-item label="合同编号" required>
                <a-input v-model:value="contractNo" :maxlength="100" placeholder="填写中标合同编号" />
              </a-form-item>
            </a-col>
            <a-col :xs="24" :md="12">
              <a-form-item label="合同交货日" required>
                <a-date-picker v-model:value="date" value-format="YYYY-MM-DD" />
              </a-form-item>
            </a-col>
          </a-row>
          <a-form-item label="中标标段" required>
            <RecordTable
              row-key="id"
              :data-source="rows"
              :columns="columns"
              size="small"
              bordered
              :scroll="{ x: 'max-content', y: 'min(42vh, 400px)' }"
              :pagination="false"
            >
              <template #bodyCell="{ column, record }">
                <a-input-number
                  v-if="column.dataIndex === 'orderPrice'"
                  v-model:value="record.orderPrice"
                  :string-mode="true"
                  :precision="6"
                  :min="0"
                  placeholder="成交单价"
                />
              </template>
            </RecordTable>
          </a-form-item>
          <p>仅列出中标标段。保存后可在详情核对按件数和单价计算的合同金额。</p>
        </template>
        <template v-else>
          <p>
            保证金 {{ displayDecimal(project.depositAmount) }}
            <span v-if="view('returnedAmount')"> · 已退 {{ displayDecimal(project.returnedAmount) }}</span>
          </p>
          <template v-if="operation === 'deposit'">
            <a-form-item label="本次退回金额" required>
              <a-input-number v-model:value="amount" :string-mode="true" :min="0" :precision="2" />
            </a-form-item>
            <a-form-item label="退回日期" required>
              <a-date-picker v-model:value="date" value-format="YYYY-MM-DD" />
            </a-form-item>
            <a-form-item label="退回凭据" required>
              <FileUpload
                :key="generation"
                :max-upload-size="1"
                :multiple="false"
                :disabled="busy"
                @change="changeFile"
                @pending="(value: boolean) => (uploading = value)"
              />
            </a-form-item>
            <p>仅登记已退回的款项，不发起收付款。</p>
          </template>
          <a-form-item v-else label="选择要撤销的退回记录" required>
            <a-radio-group v-model:value="position">
              <a-space direction="vertical">
                <a-radio v-for="entry in entries" :key="entry.position" :value="entry.position">
                  第 {{ entry.position }} 笔 · {{ entry.returnDate }} · {{ displayDecimal(entry.amount) }} {{ entry.attachment?.fileName }}
                </a-radio>
              </a-space>
            </a-radio-group>
          </a-form-item>
        </template>
      </a-form>
    </template>
    <template #footer>
      <div class="actions">
        <a-space>
          <a-button :disabled="busy || uploading" @click="close">取消</a-button>
          <a-button type="primary" :loading="busy" :disabled="!ready" @click="save">{{
            operation === 'reverseDeposit' ? '确认撤销' : '保存'
          }}</a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { projectApi } from '/@/api/business/project/project-api';
  import { contractLines, operations, type Project } from '/@/api/business/project/project-model';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ allowed: string[] }>();
  const emit = defineEmits(['reloadList']);
  const api = projectApi('bid');
  const user = useUserStore();
  const view = (key: string) => user.canViewField('bidProject', key);
  const operation = ref('');
  const project = ref<Project>();
  const generation = ref(0);
  const busy = ref(false);
  const uploading = ref(false);
  const contract = computed(() => operation.value === 'contract');
  const contractNo = ref('');
  const date = ref<string | null>();
  const amount = ref<string>();
  const fileId = ref<string>();
  const position = ref<number>();
  const entries = computed(() => project.value?.depositReturns?.filter((entry) => !entry.reversed) ?? []);
  const rows = computed(() => contractLines(project.value ?? {}));
  const columns = computed(() => [
    ...(view('itemName') ? [{ title: '款名', dataIndex: 'itemName', width: 196 }] : []),
    { title: '款号', dataIndex: 'styleIdLabel', width: 220 },
    { title: '件数', dataIndex: 'quantity', width: 100 },
    { title: '合同单价 *', dataIndex: 'orderPrice', width: 200, headerQuery: false },
  ]);
  const positive = (value?: string) => !!value && /[1-9]/.test(value);
  const ready = computed(() => {
    if (!props.allowed.includes(operation.value) || busy.value || uploading.value) return false;
    if (contract.value)
      return !!contractNo.value.trim() && !!date.value && rows.value.length > 0 && rows.value.every((row) => positive(row.orderPrice));
    if (operation.value === 'deposit') return !!date.value && !!fileId.value && positive(amount.value);
    return !!position.value;
  });
  function changeFile(files: UploadPreviewFile[]) {
    fileId.value = files[0]?.id;
  }
  function close() {
    if (busy.value || uploading.value) return;
    operation.value = '';
    project.value = undefined;
  }
  function showModal(action: string, detail: Project) {
    if (!props.allowed.includes(action) || busy.value || uploading.value) return;
    if (action === 'contract' && !contractLines(detail).length) return message.warning('当前项目没有可登记合同的中标标段');
    if (action === 'deposit' && !positive(detail.depositAmount)) return message.warning('当前项目没有登记保证金');
    if (action === 'reverseDeposit' && !detail.depositReturns?.some((entry) => !entry.reversed)) return message.warning('没有可撤销的退回记录');
    generation.value++;
    operation.value = action;
    project.value = detail;
    contractNo.value = detail.contractNo ?? '';
    date.value = action === 'contract' ? detail.deliveryDate : undefined;
    amount.value = undefined;
    position.value = undefined;
    fileId.value = undefined;
  }
  async function save() {
    if (!ready.value || !project.value) return;
    const { id, version } = project.value;
    const session = captureSession();
    const payload = contract.value
      ? {
          contractNo: contractNo.value.trim(),
          deliveryDate: date.value!,
          lines: rows.value.map((row) => ({ id: row.id, orderPrice: row.orderPrice })),
        }
      : operation.value === 'deposit'
      ? { amount: amount.value, returnDate: date.value, fileId: fileId.value }
      : { position: position.value };
    busy.value = true;
    try {
      await api.transition(operation.value, { id, version, ...payload });
      if (!isCurrentSession(session)) return;
      operation.value = '';
      project.value = undefined;
      message.success('操作成功');
      emit('reloadList');
    } finally {
      busy.value = false;
    }
  }
  defineExpose({ showModal });
</script>
<style scoped>
  .actions {
    display: flex;
    justify-content: flex-start;
  }
</style>
