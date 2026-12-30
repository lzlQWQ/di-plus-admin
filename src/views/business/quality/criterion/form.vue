<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :dialog-width="740"
    :busy="busy"
    :navigation="original && (navigation?.recordKey == null || navigation.recordKey === original.id) ? navigation : undefined"
    :title="title"
    :draft="draft"
    :change-labels="labels"
    :dirty="!savedIssue && dirty"
    :tracking-ready="!savedIssue && !loading"
    :save-changes="editableDraft ? save : undefined"
    @close="close"
  >
    <template v-if="original && historyAllowed" #extra>
      <a-button :disabled="busy" @click="showHistory">变更记录</a-button>
    </template>
    <a-spin :spinning="loading">
      <a-alert v-if="savedIssue" type="warning" show-icon :message="savedIssue" />
      <a-alert v-else-if="failed" type="error" show-icon message="检验参数加载失败，请关闭后重试" />
      <a-form v-else-if="isOpen && !loading" layout="vertical" :model="draft" class="criterion-form" :disabled="busy" @finish="save">
        <a-alert v-if="original?.disabledFlag" type="info" show-icon message="已停用，请启用后再修改。" />
        <a-row :gutter="16">
          <a-col v-for="key in visibleFields" :key="key" :xs="24" :sm="key === 'remark' || key === 'extraParentIds' ? 24 : 12">
            <a-form-item :name="key" :data-change-field="key" :required="mandatory(draft.kind).includes(key)">
              <template #label
                >{{ labels[key] }}<span v-if="editableDraft && !writable(key) && key !== 'kind'" class="no-edit">【无修改权限】</span></template
              >
              <EnumSelect
                v-if="key === 'kind'"
                v-model:value="draft.kind"
                :options="kindOptions"
                :disabled="busy || !writable(key)"
                @change="changeKind"
              />
              <a-space v-else-if="key === 'parentId'">
                <a-input :value="parentName" readonly placeholder="请选择上级" />
                <ReferenceValues inline source="qualityCriterion" label="上级" :id="draft.parentId" :enabled="view('parentId')" />
                <CriterionPicker
                  v-if="writable(key) && draft.kind && parents[draft.kind]"
                  :kind="parents[draft.kind]!"
                  :disabled="busy"
                  @pick="pickParent"
                />
              </a-space>
              <a-space v-else-if="key === 'extraParentIds'" wrap>
                <a-tag v-for="id in draft.extraParentIds" :key="id" :closable="!busy && writable(key)" @close.prevent="removeParent(id)">{{
                  extraNames.get(id) || '已失效'
                }}<ReferenceValues inline source="qualityCriterion" label="其他上级" :id="id" :enabled="view('extraParentIds')" /></a-tag>
                <CriterionPicker
                  v-if="writable(key) && draft.kind && parents[draft.kind]"
                  :kind="parents[draft.kind]!"
                  :disabled="busy || (draft.extraParentIds?.length ?? 0) >= 50"
                  @pick="addParent"
                />
                <span v-else-if="!draft.extraParentIds?.length">—</span>
              </a-space>
              <a-input-number
                v-else-if="key === 'sortOrder'"
                v-model:value="draft.sortOrder"
                :min="0"
                :max="999999"
                :precision="0"
                :disabled="!writable(key)"
              />
              <BooleanSelect
                v-else-if="key === 'accepted'"
                v-model:value="draft.accepted"
                true-label="是"
                false-label="否"
                :disabled="busy || !writable(key)"
              />
              <EnumSelect
                v-else-if="key === 'physicalType'"
                v-model:value="draft.physicalType"
                :options="physicalOptions"
                placeholder="不带入物测单"
                :disabled="busy || !writable(key)"
              />
              <DecimalNumber
                v-else-if="key === 'physicalMin' || key === 'physicalMax'"
                v-model:value="draft[key]"
                placeholder="含边界，最多 6 位小数"
                :disabled="busy || !writable(key)"
                style="width: 100%"
              />
              <a-textarea
                v-else-if="key === 'remark'"
                v-model:value="draft.remark"
                :rows="3"
                :maxlength="500"
                show-count
                :disabled="!writable(key)"
              />
              <a-input
                v-else
                v-model:value="draft[key]"
                :maxlength="key === 'nameEn' ? 100 : draft.kind === 'LEVEL' ? 32 : 64"
                :disabled="!writable(key)"
              />
            </a-form-item>
          </a-col>
        </a-row>
        <a-typography-paragraph v-if="draft.kind === 'ITEM' && view('physicalType')" type="secondary">
          选定类别后至少填写一个界限。公司开启「转物测时带入默认项目」后，转物测时会自动填入该类别的项目和界限。
        </a-typography-paragraph>
        <InlineFields :unsaved="dirty" :disabled="!editableDraft || busy" />
        <ArchiveSummary v-if="summary.length" :fields="summary" />
      </a-form>
    </a-spin>
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editableDraft ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editableDraft"
          data-design-button="保存"
          type="primary"
          :loading="saving"
          :disabled="loading || !extra.ready.value"
          @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
  <RecordPanel v-if="original && historyAllowed" :open="logOpen" :dialog-width="550" title="检验参数变更记录" :dirty="false" @close="hideHistory">
    <a-spin :spinning="logLoading">
      <a-alert v-if="logFailed" type="error" message="变更记录加载失败，请关闭后重试" show-icon />
      <a-empty v-else-if="!logLoading && !logs.length" description="暂无变更记录" />
      <a-list v-else :data-source="logs" size="small">
        <template #renderItem="{ item }"
          ><a-list-item
            ><a-space
              >{{ item.time?.replace('T', ' ') }} <strong>{{ item.action }}</strong></a-space
            ></a-list-item
          ></template
        >
      </a-list>
    </a-spin>
    <template #footer><a-button @click="hideHistory">关闭</a-button></template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { ref, computed, nextTick, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import CriterionPicker from '/@/views/business/quality/criterion/components/criterion-picker.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { qualityCriterionApi as api } from '/@/api/business/quality/criterion/criterion-api';
  import type { CriterionFields, QualityCriterionVO } from '/@/api/business/quality/criterion/criterion-model';
  import {
    resource,
    criterionAccess,
    labels,
    kindOptions,
    physicalOptions,
    parents,
    mandatory,
    applies,
    audit,
    display,
    editable,
    changes,
    issue,
    uncertain,
    type Field,
  } from '/@/constants/business/quality/criterion/criterion-const';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ saved: [id?: Id] }>();
  const { can, view, write } = criterionAccess(useUserStore());
  const historyAllowed = computed(() => can('history') && view('disabledFlag'));
  const extra = useInlineFields(resource);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const isOpen = ref(false),
    loading = ref(false),
    saving = ref(false),
    savedIssue = ref(''),
    failed = ref(false),
    copying = ref(false);
  const original = ref<QualityCriterionVO>(),
    draft = ref<CriterionFields>({});
  const parentName = ref('');
  const extraNames = ref(new Map<Id, string>());
  function changeKind() {
    if (original.value) return;
    parentName.value = '';
    draft.value.parentId = undefined;
    draft.value.extraParentIds = undefined;
    extraNames.value.clear();
    draft.value.physicalType = undefined;
    draft.value.physicalMin = undefined;
    draft.value.physicalMax = undefined;
    draft.value.accepted = draft.value.kind === 'LEVEL' && write('accepted', true) ? false : undefined;
  }
  function pickParent(row: QualityCriterionVO) {
    if (!writable('parentId') || !draft.value.kind || row.kind !== parents[draft.value.kind]) return;
    if (draft.value.extraParentIds?.includes(row.id)) return message.warning('请先从其他上级移除此项，再改为主上级');
    draft.value.parentId = row.id;
    parentName.value = row.name || '';
  }
  function addParent(row: QualityCriterionVO) {
    if (!writable('extraParentIds') || !draft.value.kind || row.kind !== parents[draft.value.kind] || !row.name) return;
    const ids = draft.value.extraParentIds ?? [];
    if (ids.length >= 50 || ids.includes(row.id) || draft.value.parentId === row.id) return message.warning('请选用未关联的其他上级，最多 50 项');
    draft.value.extraParentIds = [...ids, row.id];
    extraNames.value.set(row.id, row.name);
  }
  function removeParent(id: Id) {
    if (busy.value || !writable('extraParentIds')) return;
    draft.value.extraParentIds = draft.value.extraParentIds?.filter((key) => key !== id);
    extraNames.value.delete(id);
  }
  const busy = computed(() => loading.value || saving.value);
  const editableDraft = computed(
    () =>
      !failed.value &&
      !loading.value &&
      (original.value
        ? can('update') && view('disabledFlag') && original.value.disabledFlag === false && view('kind') && !!original.value.kind
        : can('add'))
  );
  const writable = (key: Field) => editableDraft.value && write(key, !original.value);
  const title = computed(() =>
    loading.value || failed.value
      ? '检验参数'
      : original.value
      ? editableDraft.value
        ? '编辑检验参数'
        : '检验参数详情'
      : copying.value
      ? '复制新增'
      : '新建检验参数'
  );
  const patch = computed(() => changes(draft.value, original.value, writable));
  const dirty = computed(() => editableDraft.value && (!!Object.keys(patch.value).length || extra.dirty.value));
  const visibleFields = computed(() => editable.filter((key) => view(key) && applies(key, draft.value.kind)));
  const summary = computed(() =>
    original.value ? audit.filter(view).map((key) => ({ key, title: labels[key], text: display(original.value!, key) })) : []
  );
  let sequence = 0;
  const logOpen = ref(false),
    logLoading = ref(false),
    logFailed = ref(false);
  const logs = ref<{ time: string; action: string }[]>([]);
  let logSequence = 0;
  function hideHistory() {
    ++logSequence;
    logOpen.value = false;
    logs.value = [];
  }
  async function showHistory() {
    if (!original.value || !historyAllowed.value || busy.value || logOpen.value) return;
    const token = ++logSequence,
      session = captureSession();
    logOpen.value = true;
    logLoading.value = true;
    logFailed.value = false;
    try {
      const { data } = await api.history(original.value.id);
      if (token === logSequence && isCurrentSession(session) && historyAllowed.value) logs.value = data;
    } catch (error) {
      if (token !== logSequence || !isCurrentSession(session)) return;
      logFailed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (token === logSequence) logLoading.value = false;
    }
  }
  function close() {
    sequence++;
    hideHistory();
    isOpen.value = false;
    draft.value = {};
    original.value = undefined;
    extraNames.value.clear();
    parentName.value = '';
  }
  async function requestClose() {
    if (!isOpen.value) return true;
    if (busy.value) return false;
    return panel.value?.requestClose() ?? false;
  }
  async function fill(row: QualityCriterionVO | undefined, adding: boolean, copy: boolean, afterSave = false) {
    const source = row;
    original.value = adding ? undefined : row;
    draft.value = {};
    if (source) {
      for (const key of editable) {
        if (!view(key) || (adding && !write(key, true))) continue;
        if (source[key] != null) Object.assign(draft.value, { [key]: source[key] });
      }
    }
    parentName.value = view('parentId') ? row?.parentName || '' : '';
    extraNames.value = new Map((draft.value.extraParentIds ?? []).map((id, index) => [id, row?.extraParentNames?.[index] ?? '已失效']));
    const mayEdit = adding ? can('add') : can('update') && view('disabledFlag') && row?.disabledFlag === false && view('kind');
    await extra.load(row?.id, row?.version, copy && !!row, row, mayEdit, afterSave);
  }
  async function showModal(id?: Id, copy = false) {
    if (busy.value || isOpen.value || !can('query')) return;
    const adding = !id || copy;
    if (adding && !can('add')) return;
    const seq = ++sequence,
      session = captureSession();
    const valid = () => seq === sequence && isCurrentSession(session);
    savedIssue.value = '';
    failed.value = false;
    copying.value = copy;
    loading.value = true;
    isOpen.value = true;
    try {
      const row = id ? (await api.detail(id)).data : undefined;
      if (!valid()) return;
      if (id && (!row || row.id !== id || row.version == null)) throw new Error('检验参数版本不可用');
      const source = row;
      if (adding) {
        const missing = mandatory(source?.kind).filter((key) => !write(key, true));
        if (missing.length) {
          message.warning('缺少必填字段的新增权限，请联系管理员开通「' + missing.map((k) => labels[k]).join('、') + '」');
          close();
          return;
        }
      }
      await fill(row, adding, copy);
      if (!valid()) return;
      loading.value = false;
      await nextTick();
      if (valid()) panel.value?.resetChanges();
    } catch (error) {
      if (!valid()) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (seq === sequence || !isOpen.value) loading.value = false;
    }
  }
  async function save() {
    if (busy.value || !editableDraft.value || !isOpen.value) return false;
    saving.value = true;
    const session = captureSession(),
      seq = sequence;
    try {
      const row = original.value;
      const problem = issue(draft.value, row, view, writable);
      if (problem) {
        message.warning(problem);
        return false;
      }
      if (!extra.validate()) return false;
      const values = patch.value;

      const restore = panel.value?.captureScroll?.();
      let id = row?.id;
      if (!row) id = (await api.create(extra.attach(values))).data;
      else if (Object.keys(values).length || extra.dirty.value) await api.update(extra.attach({ ...values, id: row.id, version: row.version }));
      else {
        message.info('没有需要保存的修改');
        return true;
      }
      const current = () => seq === sequence && isOpen.value && isCurrentSession(session);
      if (!current()) return false;
      message.success('检验参数已保存');
      try {
        if (!id || !can('query')) throw new Error('无法读取最新记录');
        const record = (await api.detail(id)).data;
        if (!current()) return false;
        if (record?.id !== id || record.version == null || !can('query')) throw new Error('记录已不可用');
        copying.value = false;
        await fill(record, false, false, true);
        if (!current()) return false;
        if (!extra.ready.value || extra.problem.value) throw new Error('扩展资料不可用');
        await nextTick();
        if (!current()) return false;
        panel.value?.resetChanges?.();
        await restore?.();
        return current();
      } catch {
        if (current()) {
          failed.value = true;
          savedIssue.value = '已保存，暂时无法读取最新记录。请关闭后从列表重新打开。';
          original.value = undefined;
          draft.value = {};
        }
        return false;
      } finally {
        if (current()) emit('saved', id);
      }
    } catch (error) {
      if (seq !== sequence || !isCurrentSession(session)) return false;
      errorReporter.captureError(error);
      if (uncertain(error)) {
        message.warning('保存结果或版本已变化，请刷新核对后再操作');
        failed.value = true;
        savedIssue.value = '保存结果或版本待核对。请关闭后从列表重新打开，确认后再操作。';
        emit('saved');
      }
      return false;
    } finally {
      saving.value = false;
    }
  }
  onBeforeUnmount(() => {
    sequence++;
    logSequence++;
  });
  defineExpose({ showModal, requestClose, isOpen, busy, dirty });
</script>
<style scoped>
  .criterion-form {
    display: grid;
    gap: 14px;
    min-width: 0;
  }
  .no-edit {
    color: var(--record-danger, #cf1322);
    font-size: 12px;
  }
  .criterion-form :deep(.ant-form-item) {
    margin-bottom: 14px;
  }
</style>
