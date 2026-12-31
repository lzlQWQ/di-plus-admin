<template>
  <a-modal
    v-if="open && row"
    :open="true"
    :title="title"
    :width="640"
    :mask-closable="false"
    :keyboard="!working"
    :closable="!working"
    destroy-on-close
    @cancel="cancel"
  >
    <p v-if="mode !== 'merge'">{{ label(row) }}</p>
    <ReferenceValues v-if="mode !== 'merge'" :source="resource" :label="referenceLabel" :id="row.id"
      :enabled="open && can('query') && (view('code') || view('name')) && (mode === 'change' ? view('changeState') : readableCodes)" />
    <template v-if="mode === 'barcodes' && readableCodes">
      <a-alert message="按档案色号与规格组合补发缺少的条码。已发码的色号和规格不能移除或改名。" type="info" show-icon />
      <a-alert v-if="colorIssue" :message="colorIssue" type="warning" show-icon />
      <a-input v-model:value.trim="search" allow-clear placeholder="搜索条码、色号或规格" class="code-search" />
      <a-list :data-source="matching" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }" :locale="{ emptyText: '没有匹配的条码' }">
        <template #renderItem="{ item }">
          <a-list-item>
            <a-typography-text copyable>{{ item.barcode }}</a-typography-text>
            <span>颜色及色号 {{ colorLabels.get(item.colorCode) || item.colorCode || '—' }} · 规格 {{ item.spec || '—' }}</span>
          </a-list-item>
        </template>
      </a-list>
    </template>
    <template v-if="mode === 'merge' && mergeAllowed">
      <a-alert :message="mergeIssue || '选择保留的档案。其余档案将永久停用，可变款号用料将转到保留档案。其余档案有不可转移的业务引用时无法合并。'" type="warning" show-icon />
      <a-radio-group v-if="!mergeIssue" v-model:value="keep" :disabled="working" class="merge-options">
        <a-radio v-for="item in pair" :key="item.id" :value="item.id">
          {{ label(item) }}
          <div v-for="field in mergeFields.columns.value" :key="field.dataIndex">{{ field.title }} · {{ field.companyDisplay(item) }}</div>
        </a-radio>
      </a-radio-group>
    </template>
    <template v-if="mode === 'change' && view('changeState')">
      <a-alert v-if="view('mergedIntoId') && view('name') && row.mergedIntoName" type="info" :message="'此档案已合并至 ' + row.mergedIntoName" />
      <ReferenceValues v-if="row.mergedIntoId" :source="resource" label="合并后物料档案" :id="row.mergedIntoId"
        :enabled="can('query') && view('mergedIntoId') && view('name')" />
      <a-descriptions bordered size="small" :column="1" v-if="row.changeState">
        <a-descriptions-item label="最近申请">{{ changeLabel(row.changeState) }}</a-descriptions-item>
        <a-descriptions-item v-if="view('changeName') && view('name') && row.changeName" label="申请名称">{{ row.changeName }}</a-descriptions-item>
        <a-descriptions-item v-if="view('changeCategoryId') && categoryVisible && row.changeCategoryId" label="申请分类">
          {{ props.names.get(row.changeCategoryId) || '—' }}
          <ReferenceValues source="materialCategory" label="申请分类当前资料" :id="row.changeCategoryId"
            :enabled="can('query') && categoryVisible && view('changeCategoryId')" />
        </a-descriptions-item>
        <a-descriptions-item v-if="view('changeReason')" label="变更原因">{{ row.changeReason }}</a-descriptions-item>
      </a-descriptions>
      <a-form v-if="applyAllowed" layout="vertical" :disabled="working" class="application">
        <a-form-item label="新名称" v-if="writeName">
          <a-input v-model:value.trim="draft.changeName" :maxlength="160" allow-clear placeholder="留空保留原名" />
        </a-form-item>
        <a-form-item label="新分类" v-if="writeCategory">
          <CategoryTreeSelect v-model:value="draft.changeCategoryId" :archive="props.resource" material placeholder="留空保留原分类" />
        </a-form-item>
        <a-form-item label="变更原因" required>
          <a-textarea v-model:value.trim="draft.changeReason" :maxlength="500" :rows="3" show-count />
        </a-form-item>
      </a-form>
      <a-alert v-else-if="!row.changeState" type="info" message="暂无变更申请" />
    </template>
    <template #footer>
      <a-space style="display: flex" wrap>
        <a-button :disabled="working" @click="cancel">取消</a-button>
        <a-button v-if="mode === 'merge' && mergeAllowed" type="primary" danger :disabled="!keep || !!mergeIssue" :loading="working" @click="submit('merge')">确认合并</a-button>
        <a-button v-if="mode === 'barcodes' && readableCodes && can('barcode')" :disabled="!!colorIssue" type="primary" :loading="working" @click="submit('barcode')">补齐条码</a-button>
        <template v-if="mode === 'change' && view('changeState')">
          <a-button v-if="revokeAllowed && !amending" danger :disabled="working" @click="submit('revoke')">{{ pending ? '撤销申请' : '撤审并恢复原值' }}</a-button>
          <a-button v-if="canAmend && !amending" :disabled="working" @click="amend">修改申请</a-button>
          <a-button v-if="approveAllowed && !amending" type="primary" :loading="working" @click="submit('approve')">审核并生效</a-button>
          <a-button v-if="applyAllowed" type="primary" :loading="working" :disabled="!ready" @click="submit('apply')">{{ amending ? '更新申请' : '提交申请' }}</a-button>
        </template>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { computed, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
  import { materialColorOptions, type MaterialItemVO, type MaterialBarcode, type MaterialChange } from '/@/api/business/material/item/item-model';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { changeLabel } from '/@/constants/business/material/item/item-const';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import type { Id } from '/@/types/id';
  import { materialMergeIssue } from './merge-selection';

  const props = defineProps<{
    resource: 'materialItem' | 'materialAccessory'; names: Map<Id, string>; selected: readonly MaterialItemVO[];
  }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const session = captureSession();
  const api = props.resource === 'materialItem' ? materialItemApi : materialAccessoryApi;
  const can = (key: string) => user.hasPermission((props.resource === 'materialItem' ? 'material:item:' : 'material:accessory:') + key);
  const view = (key: string) => user.canViewField(props.resource, key);
  const edit = (key: string) => view(key) && user.canEditField(props.resource, key);
  const create = (key: string) => view(key) && user.canEditField(props.resource + 'Create', key);
  const label = (value: MaterialItemVO) => [view('code') && value.code, view('name') && value.name].filter(Boolean).join(' · ') || '当前物料';
  type Mode = 'barcodes' | 'change' | 'merge';
  const mode = ref<Mode>('change');
  const title = computed(() => ({ barcodes: '规格条码', change: '物料变更申请', merge: '合并物料' })[mode.value]);
  const row = ref<MaterialItemVO>();
  const pair = ref<MaterialItemVO[]>([]);
  const referenceLabel = props.resource === 'materialAccessory' ? '当前辅料档案' : '当前面料档案';
  const keep = ref<Id>();
  const draft = ref<Partial<MaterialChange>>({});
  const codes = ref<MaterialBarcode[]>([]);
  const search = ref('');
  const options = computed(() => materialColorOptions(row.value?.colors));
  const colorLabels = computed(() => new Map(options.value.map((o) => [o.value, o.label])));
  const colorIssue = computed(() => {
    if (options.value.some((o) => o.disabled)) return '同一色号对应多种颜色，请核对物料档案后再补齐条码';
    if (row.value?.colors?.some((o) => !o.code.trim())) return '部分颜色未填色号，请补充色号后再补齐条码';
    return '';
  });
  const matching = computed(() => codes.value.filter((item) => [item.barcode, colorLabels.value.get(item.colorCode) || item.colorCode, item.spec].some((s) => s.includes(search.value))));
  const open = ref(false);
  const working = ref(false);
  const pending = computed(() => row.value?.changeState === 'PENDING');
  const amending = ref(false);
  const readableCodes = computed(() => ['barcodes', 'colors', 'specifications'].every(view));
  const categoryVisible = computed(() => view('categoryId') && user.hasPermission('material:category:query')
    && ['name', 'code'].some((key) => user.canViewField('materialCategory', key)));
  const writeName = computed(() => edit('name') && (amending.value ? edit('changeName') : create('changeName')));
  const writeCategory = computed(() => categoryVisible.value && can('move') && edit('categoryId')
    && (amending.value ? edit('changeCategoryId') : create('changeCategoryId')));
  const reviewAllowed = computed(() => can('update') && view('changeReason')
    && (!row.value?.changeName || (view('changeName') && edit('name')))
    && (!row.value?.changeCategoryId || (view('changeCategoryId') && categoryVisible.value && can('move') && edit('categoryId'))));
  const approveAllowed = computed(() => pending.value && can('approve') && reviewAllowed.value);
  const canAmend = computed(() => pending.value && can('apply') && edit('changeReason') && reviewAllowed.value);
  const applyAllowed = computed(() => !row.value?.disabledFlag && !row.value?.mergedIntoId && (amending.value ? canAmend.value :
    !pending.value && can('apply') && create('changeReason') && (writeName.value || writeCategory.value)));
  const revokeAllowed = computed(() => (pending.value || row.value?.changeState === 'APPROVED') && can('revoke') && reviewAllowed.value);
  const mergeAllowed = computed(() => can('merge') && can('update') && can('disabled') && edit('disabledFlag') && view('name') && view('mergedIntoId')
    && canQueryItem(user) && user.hasPermission('product:item:update') && user.canEditField('productItem', 'materials'));
  const currentMergeIssue = () => materialMergeIssue(props.selected, view('disabledFlag'), pair.value);
  const mergeIssue = computed(() => open.value && mode.value === 'merge' ? currentMergeIssue() : '');
  watch(mergeIssue, (issue) => { if (issue) keep.value = undefined; });
  const ready = computed(() => !!draft.value.changeReason?.trim() && (amending.value || (writeName.value && !!draft.value.changeName?.trim())
    || (writeCategory.value && !!draft.value.changeCategoryId)));

  function amend() {
    if (!canAmend.value || !row.value) return;
    amending.value = true;
    draft.value = { changeReason: row.value.changeReason || '' };
  }

  const mergeFields = useReferenceFields<MaterialItemVO>({
    source: props.resource, label: referenceLabel, slot: 'materialMerge', view: 'list',
    rows: () => pair.value, id: (item) => item.id,
    enabled: () => open.value && mode.value === 'merge' && can('query') && mergeAllowed.value && !mergeIssue.value,
  });
  function clear() {
    open.value = false;
    amending.value = false;
    codes.value = [];
    draft.value = {};
    pair.value = [];
    keep.value = undefined;
    search.value = '';
    row.value = undefined;
  }
  function cancel() {
    if (working.value) return;
    if (Object.values(draft.value).some(Boolean)) Modal.confirm({ title: '放弃未提交的申请？', onOk: clear });
    else clear();
  }
  watch(() => user.permissionsReady && can('query') && (mode.value !== 'merge' || mergeAllowed.value), (ok) => { if (!ok) clear(); });
  async function showModal(type: Mode, records: MaterialItemVO[]) {
    clear();
    const first = records[0];
    if (!first || !can('query')) return;
    mode.value = type;
    row.value = first;
    if (type === 'barcodes') {
      if (!readableCodes.value) return;
      const [result, detail] = await Promise.all([api.barcodes(first.id), api.queryDetail(first.id)]);
      if (!isCurrentSession(session) || !readableCodes.value) return;
      row.value = detail.data;
      codes.value = result.data;
    }
    if (type === 'merge') {
      if (!mergeAllowed.value || materialMergeIssue(props.selected, view('disabledFlag'), records)) return;
      // 只保留本次选项的键、版本和已授权标签，提交时重新核对当前勾选。
      pair.value = records.map((item) => ({
        id: item.id, version: item.version, name: item.name, ...(view('code') ? { code: item.code } : {}),
      }));
    }
    open.value = isCurrentSession(session) && can('query');
  }
  async function submit(action: 'apply' | 'approve' | 'revoke' | 'merge' | 'barcode') {
    if (!row.value || working.value || !isCurrentSession(session) || !can('query') || !can(action)) return;
    const { id, version } = row.value;
    working.value = true;
    try {
      if (action === 'apply' && ready.value && applyAllowed.value) {
        await api.applyChange({
          id, version, changeReason: draft.value.changeReason!.trim(),
          ...(writeName.value && draft.value.changeName ? { changeName: draft.value.changeName } : {}),
          ...(writeCategory.value && draft.value.changeCategoryId ? { changeCategoryId: draft.value.changeCategoryId } : {}),
        });
      } else if (action === 'approve' && approveAllowed.value) await api.approveChange({ id, version });
      else if (action === 'revoke' && revokeAllowed.value) await api.revokeChange({ id, version });
      else if (action === 'barcode' && readableCodes.value && !colorIssue.value) await api.generateBarcodes({ id, version });
      else if (action === 'merge' && mode.value === 'merge' && mergeAllowed.value && !currentMergeIssue()) {
        const target = pair.value.find((item) => item.id === keep.value);
        const [source, ...others] = pair.value.filter((item) => item.id !== keep.value);
        if (!target || !source) return;
        await api.mergeMaterial({
          id: source.id, version: source.version, targetId: target.id, targetVersion: target.version,
          additionalSources: others.map(({ id, version }) => ({ id, version })),
        });
      } else return;
      if (!isCurrentSession(session)) return;
      message.success('操作成功');
      emit('reloadList', keep.value ?? id);
      if (action === 'barcode' && readableCodes.value) {
        const result = await api.barcodes(id);
        if (isCurrentSession(session) && readableCodes.value) codes.value = result.data;
        if (row.value) row.value = (await api.queryDetail(id)).data;
      } else clear();
    } catch (error) {
      if (isCurrentSession(session)) {
        errorReporter.captureError(error);
        clear();
        emit('reloadList', id);
      }
    } finally {
      working.value = false;
    }
  }
  defineExpose({ showModal });
</script>
<style scoped>
  .merge-options, .application, .code-search { margin-block: 16px; }
  .merge-options { display: grid; gap: 12px; max-height: 45vh; overflow: auto; }
</style>
