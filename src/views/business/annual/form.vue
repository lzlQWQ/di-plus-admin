<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :busy="busy"
    :navigation="original ? navigation : undefined"
    :title="panelTitle"
    :draft="draft"
    :change-labels="labels"
    :dirty="dirty"
    :tracking-ready="!loading"
    :save-changes="editableDraft && !stale ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="failed" type="warning" :message="failed" show-icon>
        <template #action v-if="retryTarget && can('query')">
          <a-button :loading="loading" :disabled="busy" @click="retryRead">重新读取</a-button>
        </template>
      </a-alert>
      <a-form v-else-if="isOpen && !loading" layout="vertical" :model="draft" :disabled="locked" @finish="save">
        <a-alert v-if="stale" type="warning" :message="stale" show-icon />
        <a-row :gutter="16">
          <a-col v-if="original && shown('number')" :xs="24" :sm="12">
            <a-form-item label="单号">{{ display(draft, 'number') }}</a-form-item>
          </a-col>
          <a-col v-if="original && shown('status')" :xs="24" :sm="12">
            <a-form-item label="状态">{{ display(draft, 'status') }}</a-form-item>
          </a-col>
          <a-col v-if="plan && shown('name')" :xs="24" :sm="12">
            <a-form-item label="企划名称" name="name" required data-change-field="name">
              <a-input v-if="writable('name')" v-model:value="draft.name" :maxlength="160" />
              <span v-else>{{ display(draft, 'name') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="plan && shown('productYear')" :xs="24" :sm="12">
            <a-form-item label="年度" name="productYear" required data-change-field="productYear">
              <CommonSelect v-if="writable('productYear')" type="annualSource" :params="{ annualSource: 'productYear' }"
                :value="draft.productYear ? String(draft.productYear) : undefined" placeholder="选择企划年度" allow-clear
                @option-change="selectYear" />
              <span v-else>{{ display(draft, 'productYear') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="plan && shown('seasonId')" :xs="24" :sm="12">
            <a-form-item label="季节" name="seasonId" required data-change-field="seasonId">
              <CommonSelect v-if="writable('seasonId')" v-model:value="draft.seasonId" type="annualSource"
                :params="{ annualSource: 'seasonId' }" placeholder="选择季节" allow-clear @option-change="selectSeason" />
              <span v-else>{{ display(draft, 'seasonId') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="plan && shown('brand')" :xs="24" :sm="12">
            <a-form-item label="品牌" name="brand" :required="writable('brand') && isRequired(appearance, 'brand')" data-change-field="brand">
              <a-input v-if="writable('brand')" v-model:value="draft.brand" :maxlength="100" />
              <span v-else>{{ display(draft, 'brand') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="!plan && shown('planId')" :span="24">
            <a-form-item label="年度企划" name="planId" required data-change-field="planId">
              <CommonSelect v-if="writable('planId')" type="annualSource" :value="draft.planId"
                :params="{ annualSource: 'planId' }" :disabled="locked || !!draft.lines?.length" remote-search allow-clear
                placeholder="输入已审企划单号" @option-change="selectPlan" />
              <span v-else>{{ display(draft, 'planId') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="shown('remark')" :span="24">
            <a-form-item label="备注" name="remark" :required="writable('remark') && isRequired(appearance, 'remark')" data-change-field="remark">
              <a-textarea v-if="writable('remark')" v-model:value="draft.remark" :maxlength="500" :auto-size="{ minRows: 2, maxRows: 5 }" />
              <span v-else class="readonly-text">{{ display(draft, 'remark') }}</span>
            </a-form-item>
          </a-col>
        </a-row>
        <ReferenceValues v-if="!plan && draft.planId && shown('planId')" source="annualPlan" label="年度企划"
          :id="draft.planId" :enabled="can('query')" />
        <a-card v-if="shown('lines')" :title="plan ? '企划额度' : '设计师分配'" size="small" class="notice">
          <div v-if="!plan && !draft.planId" class="hint">请先选择已审核的年度企划。</div>
          <a-alert v-if="sourceIssue" type="warning" :message="sourceIssue" show-icon class="notice" />
          <div v-if="plan && editableDraft" class="hint">选择系列与真实中小类，按款式数量填写额度。目标成本只供企划核对。</div>
          <div v-if="!plan && original?.status === 'APPROVED'" class="hint">
            整批生成后不能撤销分配审核。点击已生成款号，可继续完善设计款或按原权限转款。
          </div>
          <Lines :kind="kind" :draft="draft" :quotas="quotas" :previous="original?.lines" :busy="locked"
            :dirty="dirty" :shown="shown" :writable="writable" @product="openProduct" />
        </a-card>
        <InlineFields :unsaved="dirty" :disabled="!editableDraft || locked" />
        <ArchiveSummary :fields="summary" />
      </a-form>
    </a-spin>
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editableDraft && (!original || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button v-if="!plan && can('generate') && original?.status === 'APPROVED' && !hasItems"
          type="primary" :disabled="locked || !permitted('generate', original)" data-design-button="生成设计款" @click="generate">
          生成设计款
        </a-button>
        <a-button
          v-if="editableDraft"
          type="primary"
          data-design-button="保存"
          :loading="saving"
          :disabled="locked || (!!original && !dirty) || !extra.ready.value || !!extra.problem.value"
          @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
  <ProductForm v-if="!plan && productReady" ref="product" @reload-list="refreshProduct" />
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { isRequired, missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { provideSheetImports } from '/@/components/business/design/row-import';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { annualApi, generateItems } from '/@/api/business/annual/annual-api';
  import type { Draft, Kind, Plan, Line } from '/@/api/business/annual/annual-model';
  import { access, labels, audit, changes, display, type Field, header, validate, generation } from './rules';
  import Lines from './lines.vue';
  import ProductForm from '/@/views/business/product/item/form.vue';

  const props = defineProps<{ navigation?: RecordNavigation; kind: Kind }>();
  const kind = props.kind;
  const plan = kind === 'plan';
  const api = annualApi(kind);
  const emit = defineEmits<{ saved: [id?: Id] }>();
  const user = useUserStore();
  const { can, view, write, add, permitted, title, resource, canLoadQuotas } = access(user, kind);
  const product = ref<InstanceType<typeof ProductForm>>();
  const productReady = ref(false);
  const quotas = ref<Line[]>([]);
  const extra = useInlineFields(resource);
  const dynamic = useRowColumns(extra.design);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const draft = ref<Draft>({});
  const original = ref<Plan>();
  const hasItems = computed(() => !!original.value?.lines?.some((line) => line.styleId));
  const sourceIssue = ref('');
  const choosing = ref(false);
  const initial = ref('');
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const shown = (key: Field) => view(key) && (key === 'remark' || key === 'brand' ? extra.design.shown(key) : true);
  const summary = computed(() => {
    const row = original.value;
    return row ? audit.filter(shown).map((key) => ({ key, title: labels[key], text: display(row, key) })) : [];
  });
  const loading = ref(false),
    saving = ref(false),
    failed = ref(''),
    stale = ref(''),
    isOpen = ref(false);
  const retryTarget = ref<{ id: Id; version?: number }>();
  const busy = computed(() => loading.value || saving.value || choosing.value || !!product.value?.open || !!product.value?.busy);
  const locked = computed(() => busy.value || !!stale.value);
  const mayEdit = (row?: Plan) => row ? permitted('update', row) : add();
  const editableDraft = computed(() => isOpen.value && !loading.value && !failed.value && mayEdit(original.value) &&
    (!original.value || extra.writable.value || write('lines', original.value) || header(kind).some((key) => write(key, original.value))));
  const writable = (key: Field) => editableDraft.value && shown(key) && write(key, original.value);
  const panelTitle = computed(() => (loading.value || failed.value ? '' :
    original.value ? (editableDraft.value ? '编辑' : '查看') : '新建') + title);
  const lineChanges = computed(() => JSON.stringify(draft.value.lines ?? []) !== JSON.stringify(original.value?.lines ?? []));
  const dirty = computed(() => editableDraft.value && (extra.dirty.value || JSON.stringify(draft.value) !== initial.value));
  const sheetImports = provideSheetImports(() => draft.value);
  provideRowSheet(() => draft.value, (group) => group === 'lines' && writable('lines'), () => original.value);
  let sequence = 0;
  let session = captureSession();
  const current = (token: number) => token === sequence && isOpen.value && isCurrentSession(session) && can('query');
  function clearValues() {
    extra.discardLoad();
    original.value = undefined;
    draft.value = {};
    initial.value = '';
    quotas.value = [];
    productReady.value = false;
    sourceIssue.value = '';
  }
  function close() {
    if (busy.value) return;
    sequence++;
    isOpen.value = false;
    retryTarget.value = undefined;
    failed.value = '';
    stale.value = '';
    clearValues();
  }
  async function requestClose() {
    if (!isOpen.value) return true;
    if (busy.value) return false;
    return panel.value?.requestClose() ?? false;
  }

  function selectYear(value?: Id) {
    if (!locked.value && writable('productYear')) draft.value.productYear = value ? Number(value) : undefined;
  }
  function selectSeason(id?: Id, label?: string) {
    if (locked.value || !writable('seasonId')) return;
    draft.value.seasonId = id;
    draft.value.seasonIdLabel = label;
    draft.value.confirmed = true;
  }
  async function selectPlan(id?: Id) {
    if (locked.value || !writable('planId') || original.value || draft.value.lines?.length) return;
    const token = ++sequence;
    choosing.value = true;
    sourceIssue.value = '';
    draft.value.planId = undefined;
    draft.value.planIdLabel = undefined;
    draft.value.planVersion = undefined;
    quotas.value = [];
    try {
      if (!id) return;
      const source = (await annualApi('plan').queryDetail(id)).data;
      if (!current(token)) return;
      if (!source || source.id !== id || source.status !== 'APPROVED' || !source.lines?.length ||
          !Number.isSafeInteger(source.version)) throw new Error('企划状态或来源权限已变化');
      draft.value.planId = id;
      draft.value.planIdLabel = source.number;
      draft.value.planVersion = source.version;
      quotas.value = source.lines;
    } catch (error) {
      if (current(token)) {
        sourceIssue.value = '无法读取已审企划及额度，请重新选择并核对相关权限。';
        errorReporter.captureError(error);
      }
    } finally {
      if (token === sequence) choosing.value = false;
    }
  }

  async function load(token: number, id?: Id, previousVersion?: number) {
    const row = id ? (await api.queryDetail(id)).data : undefined;
    if (!current(token)) return false;
    if (id && (!row || row.id !== id || !Number.isSafeInteger(row.version) || row.version <= (previousVersion ?? -1))) {
      throw new Error('记录版本无效或回读没有取得最新版本');
    }
    sourceIssue.value = '';
    quotas.value = [];
    const values: Draft = row ? JSON.parse(JSON.stringify(row)) : { lines: [] };
    if (row?.planId && row.status !== 'VOID' && canLoadQuotas()) {
      try {
        const source = (await annualApi('plan').queryDetail(row.planId)).data;
        if (!current(token)) return false;
        if (source?.id !== row.planId || source.status !== 'APPROVED' || !source.lines?.length) throw new Error('来源已变化');
        quotas.value = source.lines;
      } catch (error) {
        if (!current(token)) return false;
        sourceIssue.value = '未能核对最新企划及额度，原明细仅供查看。';
        if (mayEdit(row)) stale.value = sourceIssue.value;
        errorReporter.captureError(error);
      }
    }
    await extra.load(row?.id, row?.version, false, row, mayEdit(row));
    if (!current(token)) return false;
    if (retryTarget.value && (!extra.ready.value || extra.problem.value)) throw new Error('最新扩展字段未就绪');
    original.value = row;
    draft.value = values;
    initial.value = JSON.stringify(values);
    retryTarget.value = undefined;
    failed.value = '';
    loading.value = false;
    await nextTick();
    if (!current(token)) return false;
    panel.value?.resetChanges();
    return true;
  }
  async function open(id?: Id) {
    if (busy.value || isOpen.value || !can('query') || (!id && !mayEdit())) return;
    const token = ++sequence;
    session = captureSession();
    isOpen.value = true;
    loading.value = true;
    try {
      await load(token, id);
    } catch (error) {
      if (!current(token)) return;
      failed.value = title + '加载失败，请关闭后重新查询';
      errorReporter.captureError(error);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function readSaved(token: number) {
    const target = retryTarget.value;
    if (!target || !current(token)) return false;
    try {
      return await load(token, target.id, target.version);
    } catch (error) {
      if (current(token)) {
        clearValues();
        if (readSaveFailure(error).code === 30005) {
          retryTarget.value = undefined;
          failed.value = title + '已保存，当前已无权查看该记录。';
        } else failed.value = title + '已保存，未能读取最新详情。请重新读取，无需再次保存。';
        errorReporter.captureError(error);
      }
      return false;
    }
  }
  async function retryRead() {
    if (busy.value || !retryTarget.value || !current(sequence)) return;
    const token = ++sequence;
    loading.value = true;
    try {
      await readSaved(token);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function save() {
    const token = sequence;
    if (locked.value || !editableDraft.value || !current(token) || !mayEdit(original.value)) return false;
    const row = original.value;
    if (row && !dirty.value) {
      message.info('没有需要保存的修改');
      return true;
    }
    const lineIssue = validate(kind, draft.value, row, quotas.value, writable);
    const dynamicIssue = dynamic.missing(draft.value, row, (group) => group === 'lines' && writable('lines'));
    const allowed = (key: string) => (key === 'remark' || key === 'brand') && writable(key);
    const issue = mainViolation(appearance.value, draft.value, row, allowed);
    const missing = missingRequired(appearance.value, draft.value, row, allowed);
    if (lineIssue || dynamicIssue || issue || missing) {
      message.warning(lineIssue || dynamicIssue?.message || issue?.message || '请填写' + labels[missing as Field]);
      return false;
    }
    if (!extra.validate()) return false;
    const values = changes(kind, draft.value, row, writable, lineChanges.value);
    if (values.lines) {
      dynamic.prepare('lines', draft.value, row, values.lines);
      // 导入后继续编辑仍以当前草稿为准，只为实际投递的导入列附带最初确认的发布版本。
      const revision = sheetImports.revisionFor(draft.value, values.lines);
      if (row && revision != null) values.rowImportRevision = revision;
    }
    saving.value = true;
    let started = false;
    let saved = false;
    let id = row?.id;
    try {
      const restore = panel.value?.captureScroll?.();
      const config = extra.design.actionConfig();
      const input = extra.attach(values);
      started = true;
      if (row) await api.update({ ...input, id: row.id, version: row.version }, config);
      else id = (await api.add(input, config)).data;
      if (!current(token)) return false;
      saved = true;
      if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) {
        id = undefined;
        clearValues();
        failed.value = title + '已保存，但未获得有效记录编号。请关闭后到列表核对，无需重新创建。';
        return false;
      }
      retryTarget.value = { id, version: row?.version };
      if (!(await readSaved(token)) || !current(token)) return false;
      message.success(title + '已保存');
      await restore?.();
      return current(token);
    } catch (error) {
      if (!current(token)) return false;
      if (started && !saved) {
        const { code } = readSaveFailure(error);
        if (code === 30005) {
          clearValues();
          failed.value = title + '操作权限已变化，请关闭后重新查询。';
        } else if (!code || code === 30004) stale.value = '保存结果未知。请关闭后在列表核对，避免重复提交。';
        else if (code === 30038) stale.value = '单据或权限已变化，请关闭后重新查询。';
      }
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === sequence) saving.value = false;
      if (saved && current(token)) emit('saved', id);
    }
  }

  function generate() {
    const row = original.value;
    if (plan || locked.value || !row || !permitted('generate', row)) return;
    const input = generation(row);
    if (!input) return;
    const token = sequence;
    saving.value = true;
    Modal.confirm({
      title: '生成本批全部 ' + input.lineIds.length + ' 个设计款？',
      content: '系统将按款号档案规则建档。生成后保留分配关系，本批不能撤审或作废。',
      okText: '生成设计款',
      cancelText: '取消',
      async onOk() {
        if (!current(token) || !permitted('generate', row) || original.value?.version !== input.version) return;
        try {
          await generateItems(input);
          if (!current(token)) return;
          retryTarget.value = { id: input.id, version: input.version };
          loading.value = true;
          emit('saved', input.id);
          if (await readSaved(token)) message.success('已生成本批设计款');
        } catch (error) {
          if (!current(token)) return;
          const { code } = readSaveFailure(error);
          if (!code || code === 30004) stale.value = '生成结果未知，请关闭后刷新核对，勿重复提交。';
          if (code === 30005) {
            clearValues();
            failed.value = '权限已变化，请关闭后重新查询。';
          }
          errorReporter.captureError(error);
        } finally {
          if (current(token)) loading.value = false;
        }
      },
      afterClose() {
        if (token === sequence) saving.value = false;
      },
    });
  }
  async function openProduct(id: Id) {
    if (locked.value || dirty.value || !view('styleId') || !user.hasPermission('product:item:query') ||
      !original.value?.lines?.some((row) => row.styleId === id && row.styleIdLabel)) return;
    const token = sequence;
    productReady.value = true;
    await nextTick();
    if (current(token)) await product.value?.showModal({ id });
  }
  async function refreshProduct() {
    const row = original.value;
    const token = sequence;
    if (row && current(token) && !dirty.value) {
      try {
        const result = (await api.queryDetail(row.id)).data;
        if (!current(token)) return;
        if (result?.id !== row.id || result.version !== row.version) throw new Error('分配档案版本已变更');
        original.value = result;
        draft.value = JSON.parse(JSON.stringify(result));
        initial.value = JSON.stringify(draft.value);
      } catch (error) {
        if (current(token)) {
          original.value = undefined;
          draft.value = {};
          failed.value = '款号已保存，当前分配详情需重新读取。请关闭后刷新。';
          errorReporter.captureError(error);
        }
      }
    }
  }
  onBeforeUnmount(() => {
    sequence++;
  });
  const recordId = computed(() => original.value?.id ?? retryTarget.value?.id);
  defineExpose({ open, isOpen, busy, dirty, recordId, requestClose });
</script>

<style scoped>
  .notice { margin-bottom: 14px; }
  .hint { margin-bottom: 10px; color: var(--ant-color-text-secondary); }
  .readonly-text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
