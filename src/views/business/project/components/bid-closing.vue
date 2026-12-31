<template>
  <a-modal
    :open="!!operation"
    :title="operations[operation]"
    :width="contract ? 'min(860px, 94vw)' : 'min(580px, 94vw)'"
    :closable="!busy && !uploading"
    :mask-closable="false"
    @cancel="close"
  >
    <a-alert v-if="blocked" type="warning" :message="blocked" />
    <template v-if="project">
      <p>{{ project.number }} {{ project.name }}</p>
      <a-form layout="vertical" :disabled="busy || !writable">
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
              ref="table"
              row-key="id"
              :data-source="rows"
              :table-id="TABLE_ID_CONST.EMBEDDED.PROJECT_BID_CLOSING"
              @column-visibility="rowAnchors.changed"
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
            <a-alert
              v-if="registered"
              type="success"
              :message="proof ? '本笔退回已登记。' : '本笔退回已登记，当前无法查看该笔凭据，请在项目详情核对。'"
            />
            <template v-if="!registered || proof">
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
                  :default-file-list="proof ? [proof] : []"
                  :disabled="busy || !writable"
                  @change="changeFile"
                  @pending="(value: boolean) => (uploading = value)"
                />
              </a-form-item>
            </template>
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
          <a-button :disabled="busy || uploading" @click="close">{{ !writable || (contract && !changed) ? '关闭' : '取消' }}</a-button>
          <a-button v-if="registered && allowed" type="primary" :disabled="busy" @click="nextDeposit">登记下一笔</a-button>
          <a-button v-else-if="writable" type="primary" :loading="busy" :disabled="!ready" @click="save">{{
            operation === 'reverseDeposit' ? '确认撤销' : operations[operation]
          }}</a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { computed, ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { useProjectSave } from '/@/views/business/project/use-project-save';
  import { useProjectReference } from '/@/views/business/project/use-project-reference';
  import { contractLines, operations, type Project } from '/@/api/business/project/project-model';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { RecordTableHandle } from '/@/components/framework/record-list';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ allowed: string[]; targetId?: string }>();
  const emit = defineEmits(['reloadList']);
  const user = useUserStore();
  const view = (key: string) => user.canViewField('bidProject', key);
  const operation = ref('');
  const project = ref<Project>();
  const table = ref<RecordTableHandle>();
  const generation = ref(0);
  const uploading = ref(false);
  const contract = computed(() => operation.value === 'contract');
  const contractNo = ref('');
  const date = ref<string | null>();
  const amount = ref<string>();
  const proof = ref<UploadPreviewFile>();
  const registered = ref(false);
  const position = ref<number>();
  const entries = computed(() => project.value?.depositReturns?.filter((entry) => !entry.reversed) ?? []);
  const rows = computed(() => contractLines(project.value ?? {}));
  const readable = () => {
    if (!user.hasPermission('project:bid:query') || !['status', 'passed', 'lines'].every(view)) return false;
    if (contract.value) return ['styleId', 'quantity', 'contractNo', 'deliveryDate', 'orderPrice'].every(view);
    return !operation.value || (view('depositAmount') && view('depositReturns') && (operation.value !== 'deposit' || view('fileId')));
  };
  const { api, busy, blocked, begin, end, persist } = useProjectSave('bid', readable, clear, (id) => emit('reloadList', id));
  let active = () => false;
  const allowed = computed(() => {
    if (!readable() || blocked.value || project.value?.status !== 'AWARDED' || (props.targetId && props.targetId !== project.value.id)) return false;
    if (!props.allowed.includes(operation.value) || !user.hasPermission('project:bid:' + operation.value)) return false;
    if (contract.value)
      return project.value.passed === true && ['lines', 'contractNo', 'deliveryDate', 'orderPrice'].every((key) => user.canEditField('bidProject', key));
    return user.canEditField('bidProject', 'depositReturns') && (operation.value !== 'deposit' || user.hasPermission('support:file:upload'));
  });
  const writable = computed(() => allowed.value && !registered.value);
  const before = ref('');
  const contractValue = computed(() =>
    draftValue({
      contractNo: contractNo.value.trim(),
      deliveryDate: date.value,
      lines: rows.value.map(({ id, orderPrice }) => ({ id, orderPrice })),
    })
  );
  const changed = computed(() => before.value !== contractValue.value);
  const rowAnchors = useReferenceAnchors();
  const styleFields = useProjectReference('bid', 'style', () => rows.value, () => !!project.value && contract.value && !blocked.value &&
    readable() && rowAnchors.visible('styleIdLabel'));
  const columns = computed(() => [
    ...(view('itemName') ? [{ title: '款名', dataIndex: 'itemName', width: 196 }] : []),
    { title: '款号', dataIndex: 'styleIdLabel', width: 220 },
    ...styleFields.value,
    { title: '件数', dataIndex: 'quantity', width: 100 },
    { title: '合同单价 *', dataIndex: 'orderPrice', width: 200, headerQuery: false },
  ]);
  const positive = (value?: string) => !!value && /[1-9]/.test(value);
  const ready = computed(() => {
    if (!writable.value || busy.value || uploading.value) return false;
    if (contract.value)
      return changed.value && !!contractNo.value.trim() && !!date.value && rows.value.length > 0 && rows.value.every((row) => positive(row.orderPrice));
    if (operation.value === 'deposit')
      return !!date.value && !!proof.value?.id && positive(amount.value) && !entries.value.some((entry) => entry.attachment?.id === proof.value?.id);
    return !!position.value;
  });
  function changeFile(files: UploadPreviewFile[]) {
    if (!busy.value && writable.value) proof.value = files[0];
  }
  function resetDeposit() {
    generation.value++;
    registered.value = false;
    date.value = undefined;
    amount.value = undefined;
    proof.value = undefined;
    position.value = undefined;
  }
  function nextDeposit() {
    if (registered.value && allowed.value && !busy.value && active()) resetDeposit();
  }
  function clear() {
    project.value = undefined;
    before.value = '';
    contractNo.value = '';
    resetDeposit();
  }
  function reset() {
    if (busy.value || uploading.value) return;
    end();
    operation.value = '';
    clear();
  }
  function fill(detail: Project) {
    project.value = { ...detail, lines: detail.lines?.map((row) => ({ ...row })) };
    if (contract.value) {
      contractNo.value = detail.contractNo ?? '';
      date.value = detail.deliveryDate;
      before.value = contractValue.value;
    }
  }
  function refresh(detail: Project) {
    fill(detail);
    if (operation.value === 'deposit') {
      // 新增接口只返回项目主键，不能靠列表顺序猜测是哪一笔退回。凭据不可见时只显示登记结果。
      const entry = entries.value.find((row) => row.attachment?.id === proof.value?.id);
      proof.value = entry?.attachment;
      amount.value = entry?.amount;
      date.value = entry?.returnDate;
      registered.value = true;
    }
    return true;
  }
  function close() {
    if (busy.value || uploading.value) return;
    const dirty = contract.value ? changed.value : operation.value === 'deposit' && (amount.value || date.value || proof.value);
    if (!writable.value || !dirty) return reset();
    const token = generation.value;
    Modal.confirm({
      title: '放弃本次填写的内容？',
      content: contract.value ? '关闭后，本次修改的合同信息将丢失。' : '关闭后，需要重新填写退回信息并选择凭证。',
      cancelText: '继续填写',
      okText: '放弃填写',
      okType: 'danger',
      autoFocusButton: 'cancel',
      onOk: () => {
        if (token === generation.value && !busy.value && !uploading.value) reset();
      },
    });
  }
  function showModal(action: string, detail: Project) {
    if (!props.allowed.includes(action) || busy.value || uploading.value) return;
    if (action === 'contract' && !contractLines(detail).length) return message.warning('当前项目没有可登记合同的中标标段');
    if (action === 'deposit' && !positive(detail.depositAmount)) return message.warning('当前项目没有登记保证金');
    if (action === 'reverseDeposit' && !detail.depositReturns?.some((entry) => !entry.reversed)) return message.warning('没有可撤销的退回记录');
    clear();
    operation.value = action;
    if (!readable()) return reset();
    active = begin();
    fill(detail);
  }
  async function save() {
    if (!active() || !ready.value || !project.value) return;
    const { id, version } = project.value;
    const action = operation.value;
    const payload = contract.value
      ? {
          contractNo: contractNo.value.trim(),
          deliveryDate: date.value!,
          lines: rows.value.map((row) => ({ id: row.id, orderPrice: row.orderPrice })),
        }
      : action === 'deposit'
      ? { amount: amount.value, returnDate: date.value, fileId: proof.value?.id }
      : { position: position.value };
    const submit = () => api.transition(action, { id, version, ...payload });
    if (action !== 'reverseDeposit') {
      const restore = table.value?.captureScroll?.();
      const saved = await persist(project.value, submit, refresh, contract.value ? '合同已保存' : '退回已登记');
      if (saved) await restore?.();
      return saved;
    }
    busy.value = true;
    try {
      await submit();
      if (!active()) return;
      message.success('操作成功');
    } finally {
      busy.value = false;
    }
    close();
    emit('reloadList', id);
  }
  defineExpose({ showModal });
</script>
<style scoped>
  .actions {
    display: flex;
    justify-content: flex-start;
  }
</style>
