<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="title"
    :dialog-width="960"
    :draft="tracked"
    :change-labels="labels"
    :tracking-ready="!loading"
    :dirty="dirty"
    :busy="saving || loading"
    :navigation="mode === 'normal' && original?.id ? navigation : undefined"
    :save-changes="readOnly ? undefined : save"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="readbackIssue" type="warning" show-icon :message="readbackIssue" />
      <template v-else-if="open && !loading">
        <a-alert v-if="mode === 'periods'" message="按起始月逐月生成。同一工厂和生产线每月只能有一张计划，有重复时整批取消。" type="info" show-icon />
        <a-alert v-if="mode === 'copy'" message="已复制可填写的条款和往来方，请指定新协议名称、合同主体和有效期。" type="info" show-icon />
        <a-alert v-if="mode === 'share'" message="仅允许本系统的公司使用该主体。清空所有选项后保存可撤销共享。" type="info" show-icon />
        <a-form :model="draft" layout="vertical" :disabled="saving || readOnly">
          <div class="contract-grid" :inert="saving || undefined">
            <a-form-item v-if="mode === 'periods'" label="连续月份数" required>
              <a-input-number v-model:value="months" :min="2" :max="24" :precision="0" />
            </a-form-item>
            <a-form-item v-if="mode === 'share'" label="共享公司" class="wide">
              <a-select
                mode="multiple"
                :value="draft.sharedIds || []"
                :options="companyOptions"
                allow-clear
                show-search
                option-filter-prop="label"
                placeholder="请选择公司"
                @change="draft.sharedIds = $event"
              >
                <template #option="{ label, value }">
                  {{ label }} <ReferenceLabel :detail="companyInfo(value)" />
                </template>
              </a-select>
              <div v-for="item in sharedCompanies" :key="item.value" class="company-info">
                <strong>{{ item.label }}</strong>
                <span v-for="column in sharedFields" :key="column.dataIndex">{{ column.title }} {{ column.companyDisplay(item) }}</span>
              </div>
            </a-form-item>
            <template v-else>
              <a-form-item
                v-for="f in visible"
                :key="f.key"
                :label="f.label"
                :required="required(f) && writable(f)"
                :data-change-field="f.key"
                :class="{ wide: (f.max ?? 0) >= 240 }"
              >
                <a-input v-if="!writable(f)" disabled :value="shown(f)" />
                <PartnerSelect
                  v-else-if="f.key === 'supplierId' || f.key === 'factoryId'"
                  :kind="f.key === 'supplierId' ? 'supplier' : 'factory'"
                  :label="f.key === 'factoryId' ? draft.factoryName : draft.supplierName"
                  :placeholder="'选择' + f.label"
                  :value="draft[f.key]"
                  @pick="partner(f, $event)"
                />
                <CommonSelect
                  v-else-if="f.key === 'companyId'"
                  type="basicCompany"
                  :value="draft.companyId ?? undefined"
                  :historical-label="draft.companyName"
                  @update:value="set(f, $event)"
                />
                <a-select
                  v-else-if="f.key === 'partyId'"
                  :options="parties"
                  :value="draft.partyId ?? undefined"
                  show-search
                  option-filter-prop="label"
                  placeholder="选择合同主体"
                  @change="set(f, $event)"
                >
                  <template #option="{ label, value }">
                    {{ label }} <ReferenceLabel :detail="partyInfo(value)" />
                  </template>
                </a-select>
                <a-select
                  v-else-if="f.key === 'lineId'"
                  :value="lineOptions.some((o: Option) => o.value === draft.lineId) ? draft.lineId : undefined"
                  :options="lineOptions"
                  show-search
                  :disabled="saving || !draft.factoryId || lineLoading"
                  :loading="lineLoading"
                  option-filter-prop="label"
                  placeholder="选择加工厂生产线"
                  @change="chooseLine"
                />
                <a-switch v-else-if="f.kind === 'switch'" :checked="draft.disabledFlag ?? false" @change="set(f, $event)" />
                <a-date-picker
                  v-else-if="f.key === 'periodStart'"
                  :value="draft.periodStart?.slice(0, 7)"
                  picker="month"
                  value-format="YYYY-MM"
                  @change="set(f, $event ? $event + '-01' : null)"
                />
                <a-date-picker v-else-if="f.kind === 'date'" :value="text(f)" value-format="YYYY-MM-DD" @change="set(f, $event)" />
                <DecimalNumber v-else-if="f.kind === 'decimal'" :value="text(f)" :min="0" @update:value="set(f, $event)" />
                <a-input-number
                  v-else-if="f.kind === 'integer'"
                  :value="draft.peopleQty ?? undefined"
                  :min="1"
                  :precision="0"
                  @change="set(f, $event)"
                />
                <a-textarea
                  v-else-if="(f.max ?? 0) >= 240"
                  :value="text(f)"
                  :maxlength="f.max"
                  :auto-size="{ minRows: f.key === 'terms' ? 6 : 2, maxRows: 10 }"
                  @update:value="set(f, $event)"
                />
                <a-input v-else :value="text(f)" :maxlength="f.max" allow-clear @update:value="set(f, $event)" />
                <ReferenceValues
                  v-if="hasContractSource(f.key) && (f.key === 'partyId' || !writable(f))"
                  v-bind="contractSources[f.key]"
                  :id="draft[f.key]"
                  :enabled="can('query') && view(f.key) && canReadContractSource(f.key)"
                />
              </a-form-item>
            </template>
          </div>
        </a-form>
        <InlineFields v-if="mode !== 'share'" :disabled="saving || readOnly" :unsaved="dirty" />
        <ArchiveSummary v-if="summary.length" :fields="summary" />
      </template>
    </a-spin>
    <template #footer="{ close: dismiss }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving || loading" @click="dismiss()">{{ dirty ? '取消' : '关闭' }}</a-button>
        <a-button v-if="!readOnly" type="primary" data-design-button="保存" :loading="saving" :disabled="loading || lineLoading || !dirty" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, nextTick, onScopeDispose, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { canReference } from '/@/components/business/partner/reference';
  import { contractSources, hasContractSource, canReadContractSource } from './references';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { useFinanceColumns } from '/@/components/business/finance/reference-columns';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { factoryApi } from '/@/api/business/partner/factory/factory-api';
  import type { PartnerFactoryLineVO } from '/@/api/business/partner/factory/factory-model';
  import { basicCompanyApi } from '/@/api/business/basic/company/company-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import { contractApi } from '/@/api/business/basic/contract/contract-api';
  import {
    contractPatch,
    type ContractField,
    type ContractInput,
    type ContractRow,
    type ContractResource,
  } from '/@/api/business/basic/contract/contract-model';
  import { contracts } from '/@/constants/business/basic/contract/contract-const';
  type Mode = 'normal' | 'copy' | 'periods' | 'share';
  type Option = { value: Id; label: string };
  const { resource, navigation } = defineProps<{ resource: ContractResource; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const session = captureSession();
  const meta = contracts[resource];
  const extra = useInlineFields(resource);
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const open = ref(false);
  const mode = ref<Mode>('normal');
  const loading = ref(false);
  const saving = ref(false);
  const readbackIssue = ref('');
  const lineLoading = ref(false);
  const original = ref<ContractRow>();
  const draft = ref<ContractInput>({});
  const months = ref(2);
  const parties = ref<Option[]>([]);
  const companyOptions = ref<Option[]>([]);
  const lines = ref<PartnerFactoryLineVO[]>([]);
  const can = (action: string) => user.hasPermission(meta.permission + ':' + action);
  const view = (key: string) => user.canViewField(resource, key);
  const sharing = computed(() => mode.value === 'share');
  const readOnly = computed(
    () =>
      !!readbackIssue.value || !can('query') ||
      (sharing.value
        ? !can('share') || !view('companyId') || !view('sharedIds') || !user.canEditField(resource, 'sharedIds') || !canCompany()
        : original.value
        ? !can('update') || (resource === 'basicAgreement' && original.value.approved !== false)
        : !can('add') || (mode.value === 'copy' && !can('copy')) || (mode.value === 'periods' && !can('generate')))
  );
  const title = computed(
    () => (sharing.value ? '共享公司 · ' : mode.value === 'periods' ? '生成分期 · ' : original.value || readbackIssue.value ? '' : '新建') + meta.title
  );
  const labels = Object.fromEntries(meta.fields.map((f) => [f.key, f.label]));
  const required = (f: ContractField) => f.required || !!extra.design.schema.value?.appearance.requiredFields?.includes(f.key);
  const visible = computed(() => meta.fields.filter((f) => f.kind !== 'readonly' && view(f.key) && (required(f) || extra.design.shown(f.key))));
  const reading = () => open.value && !loading.value && !readbackIssue.value && can('query') && isCurrentSession(session);
  const shareVisible = () => reading() && sharing.value && view('companyId') && view('sharedIds') && canCompany() && can('share');
  const partyInfo = useReferenceOptions({
    ...contractSources.partyId,
    rows: () => parties.value,
    enabled: () => reading() && !sharing.value && visible.value.some((field) => field.key === 'partyId' && writable(field)),
  });
  const companyInfo = useReferenceOptions({
    source: 'basicCompany', label: '共享公司', rows: () => companyOptions.value, enabled: shareVisible,
  });
  const selectedCompanies = computed(() => companyOptions.value.filter((item) => draft.value.sharedIds?.includes(item.value)));
  const sharedFields = useFinanceColumns<Option>({
    source: 'basicCompany', label: '共享公司', slot: 'sharedCompany', view: 'detail',
    rows: () => selectedCompanies.value, id: (item) => item.value, enabled: shareVisible,
  });
  const sharedCompanies = computed(() => sharedFields.value.length ? selectedCompanies.value : []);
  const summary = computed(() =>
    !original.value
      ? []
      : meta.fields
          .filter((f) => f.kind === 'readonly' && view(f.key) && f.key !== 'sharedIds')
          .map((f) => ({ key: f.key, title: f.label, text: shown(f) }))
  );
  function canCompany() {
    return user.hasPermission('basic:company:query') && user.canViewField('basicCompany', 'name');
  }
  function writable(f: ContractField) {
    if (
      readOnly.value ||
      sharing.value ||
      f.kind === 'readonly' ||
      !view(f.key) ||
      !user.canEditField(resource + (original.value ? '' : 'Create'), f.key)
    )
      return false;
    switch (f.key) {
      case 'companyId':
        return !original.value && canCompany();
      case 'partyId':
        return (
          (!original.value || resource === 'basicAgreement') &&
          user.hasPermission('basic:contractParty:query') &&
          user.canViewField('basicContractParty', 'name')
        );
      case 'factoryId':
        return canReference('factory');
      case 'supplierId':
        return canReference('supplier');
      case 'lineId':
        return (
          view('factoryId') &&
          canReference('factory') &&
          user.hasPermission('partner:factory:lineQuery') &&
          user.canViewField('partnerFactoryLine', 'groupName')
        );
      default:
        return true;
    }
  }
  function text(f: ContractField) {
    const v = draft.value[f.key];
    return typeof v === 'string' ? v : undefined;
  }
  function shown(f: ContractField) {
    if (f.kind === 'ref') return Reflect.get(draft.value, f.key.replace(/Id$/, 'Name')) || '—';
    const v = draft.value[f.key];
    return typeof v === 'boolean' ? (v ? '是' : '否') : String(v ?? '—');
  }
  function set(f: ContractField, value: unknown) {
    if (!saving.value && writable(f)) Object.assign(draft.value, { [f.key]: value ?? null });
  }
  const changes = computed(() => contractPatch(meta.fields, draft.value, original.value ?? {}, writable));
  const dirty = computed(
    () =>
      open.value &&
      !loading.value &&
      !readOnly.value &&
      (sharing.value
        ? JSON.stringify([...(draft.value.sharedIds ?? [])].sort()) !== JSON.stringify([...(original.value?.sharedIds ?? [])].sort())
        : !!Object.keys(changes.value).length || extra.dirty.value || (mode.value === 'periods' && months.value !== 2))
  );
  const tracked = computed(() => ({ ...draft.value, months: months.value, extensions: extra.patch.value }));
  let sequence = 0;
  let lineSeq = 0;
  const lineOptions = computed(() => lines.value.filter((l) => l.groupName).map((l) => ({ value: l.id, label: l.groupName! })));
  async function loadLines(id?: Id | null) {
    const version = ++lineSeq;
    lines.value = [];
    lineLoading.value = false;
    if (!id || !meta.fields.some((f) => f.key === 'lineId' && writable(f))) return;
    lineLoading.value = true;
    try {
      const { data } = await factoryApi.queryLines(id);
      if (version === lineSeq && isCurrentSession(session)) lines.value = data;
    } catch (e) {
      report(e);
    } finally {
      if (version === lineSeq) lineLoading.value = false;
    }
  }
  function partner(field: ContractField, value?: { id: Id; name: string }) {
    if (saving.value || !writable(field)) return;
    set(field, value?.id);
    if (field.key === 'factoryId') {
      draft.value.factoryName = value?.name;
      if (resource === 'basicCapacity') {
        draft.value.lineId = null;
        draft.value.lineName = undefined;
        void loadLines(value?.id);
      }
    } else draft.value.supplierName = value?.name;
  }
  function chooseLine(id: Id) {
    if (saving.value) return;
    const line = lines.value.find((v) => v.id === id);
    if (!line) return;
    const values: ContractInput = {
      lineId: id,
      peopleQty: line.peopleQty,
      hours: line.defaultWorkingHours,
      days: line.defaultDays,
      attendance: line.defaultAttendanceRate,
      efficiency: line.averageEfficiency,
    };
    for (const f of visible.value) if (Object.hasOwn(values, f.key)) set(f, values[f.key]);
    draft.value.lineName = line.groupName ?? undefined;
  }
  function report(e: unknown) {
    if (isCurrentSession(session) && !isStaleSessionError(e)) errorReporter.captureError(e);
  }
  async function showModal(row?: ContractRow, action: Mode = 'normal') {
    if (!isCurrentSession(session) || !can('query') || saving.value || loading.value) return;
    const token = ++sequence;
    const current = () => isCurrentSession(session) && token === sequence;
    readbackIssue.value = '';
    mode.value = action;
    draft.value = {};
    original.value = undefined;
    months.value = 2;
    parties.value = [];
    companyOptions.value = [];
    lines.value = [];
    loading.value = true;
    open.value = true;
    try {
      const source = row ? (await contractApi[resource].detail(row.id)).data : undefined;
      if (!current()) return;
      if (!can('query') || (row && (source?.id !== row.id || source.version == null))) {
        message.warning('档案或查看权限已变化，请刷新列表');
        close();
        return;
      }
      if (source && action !== 'copy') {
        original.value = source;
        draft.value = { ...source, sharedIds: source.sharedIds?.slice() };
      }
      if (action === 'copy' && source) {
        const { data } = await contractApi.copy(source.id);
        if (!current()) return;
        if (data.version !== source.version) {
          message.warning('原协议已修改，请重新复制');
          close();
          return;
        }
        draft.value = { ...data };
      }
      if (!original.value) {
        const missing = meta.fields.filter((f) => f.required && !writable(f)).map((f) => f.label);
        if (resource === 'basicAgreement' && !meta.fields.some((f) => ['factoryId', 'supplierId'].includes(f.key) && writable(f)))
          missing.push('往来方');
        if (missing.length) {
          message.warning('请检查新增和来源权限 ' + missing.join('、'));
          close();
          return;
        }
      }
      if (action === 'share' && (readOnly.value || !source)) {
        message.warning('请检查共享、所属公司及公司查询权');
        close();
        return;
      }
      await loadOptions(source, current);
    } catch (e) {
      if (current()) {
        report(e);
        close();
      }
    } finally {
      if (current()) loading.value = false;
    }
  }
  async function loadOptions(source: ContractRow | undefined, current: () => boolean) {
      if (sharing.value && source) {
        const { data } = await basicCompanyApi.queryOptions();
        if (!current()) return;
        companyOptions.value = data.flatMap((o) =>
          typeof o.value === 'string' && o.value !== source.companyId ? [{ value: o.value, label: o.label }] : []
        );
        if (source.sharedIds?.some((id) => !companyOptions.value.some((o) => o.value === id))) {
          // 不用主键代替历史名称，允许用户撤掉已失效的共享目标。
          for (const id of source.sharedIds) {
            if (!companyOptions.value.some((o) => o.value === id)) companyOptions.value.push({ value: id, label: '已失效的公司（请移除）' });
          }
          message.warning('请先移除已失效的共享公司');
        }
      } else {
        if (meta.fields.some((f) => f.key === 'partyId' && writable(f))) {
          const { data } = await contractApi.parties();
          if (!current()) return;
          parties.value = data;
          if (source?.partyId && source.partyName && !data.some((o) => o.value === source.partyId))
            parties.value.unshift({ value: source.partyId, label: source.partyName });
        }
        await loadLines(draft.value.factoryId);
        if (!current()) return;
        await extra.load(source?.id, source?.version, mode.value === 'copy', source, !readOnly.value);
      }
  }
  function close() {
    sequence++;
    lineSeq++;
    open.value = false;
    saving.value = false;
    loading.value = false;
    lineLoading.value = false;
    original.value = undefined;
    draft.value = {};
    companyOptions.value = [];
    parties.value = [];
    lines.value = [];
  }
  watch([() => user.loginStamp, () => user.permissionVersion], close);
  onScopeDispose(close);
  async function requestClose() {
    return !open.value || !!(await panel.value?.requestClose());
  }
  async function save() {
    if (!open.value || saving.value || loading.value || lineLoading.value || readOnly.value || !isCurrentSession(session)) return false;
    if (mode.value === 'periods' && (!Number.isInteger(months.value) || months.value < 2 || months.value > 24)) {
      message.warning('请填写 2 至 24 个月');
      return false;
    }
    if (resource === 'basicAgreement' && !original.value && !!draft.value.supplierId === !!draft.value.factoryId) {
      message.warning('供应商和加工厂必须二选一');
      return false;
    }
    if (!dirty.value) {
      message.info('没有需要保存的修改');
      return false;
    }
    const row = original.value;
    if (!sharing.value) {
      const missing = visible.value.find(
        (f) => required(f) && writable(f) && (!row || f.required || row[f.key] != null) && (draft.value[f.key] == null || text(f)?.trim() === '')
      );
      if (missing) {
        message.warning('请填写' + missing.label);
        return false;
      }
      const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, original.value, (key) =>
        visible.value.some((f) => f.key === key && writable(f))
      );
      if (issue) {
        message.warning((labels[issue.key] || '') + issue.message);
        return false;
      }
      if (!extra.validate()) return false;
    }
    const token = sequence;
    const current = () => token === sequence && open.value && isCurrentSession(session);
    const restore = panel.value?.captureScroll?.();
    saving.value = true;
    try {
      let id = row?.id;
      const periods = mode.value === 'periods' ? months.value : 0;
      if (sharing.value && row) {
        await contractApi.share({ id: row.id, version: row.version, sharedIds: draft.value.sharedIds ?? [] });
      } else {
        const payload = extra.attach(changes.value);
        if (row) await contractApi[resource].update({ ...payload, id: row.id, version: row.version });
        else if (periods) {
          // 服务端按起始月逐月返回主键。留在用户填写的首月，后续按单月修改。
          const ids = (await contractApi.generate(payload, periods))?.data;
          if (Array.isArray(ids) && ids.length === periods && new Set(ids).size === periods) id = ids[0];
        } else id = (await contractApi[resource].add(payload))?.data;
      }
      if (!current()) return false;
      emit('reloadList', id);
      try {
        if (!id || !can('query') || (sharing.value && readOnly.value)) throw new Error('无法确认保存的档案');
        const { data } = await contractApi[resource].detail(id);
        if (!current()) return false;
        if (!can('query') || data?.id !== id || data.version == null || (row && data.version < row.version)) {
          throw new Error('无法确认档案版本');
        }
        if (!sharing.value) mode.value = 'normal';
        original.value = data;
        draft.value = { ...data, sharedIds: data.sharedIds?.slice() };
        await loadOptions(data, current);
        if (!current()) return false;
        if (!can('query') || (sharing.value ? readOnly.value : !extra.ready.value)) throw new Error('无法核对最新档案权限或扩展资料');
        await nextTick();
        if (!current()) return false;
        panel.value?.resetChanges?.();
        await restore?.();
        if (!current()) return false;
        message.success(periods ? '已生成 ' + periods + ' 个月的计划，当前为起始月' : '已保存');
        return true;
      } catch (error) {
        if (current()) {
          readbackIssue.value = '已保存，但无法读取最新档案。请关闭后从列表重新打开。';
          mode.value = 'normal';
          original.value = undefined;
          draft.value = {};
          parties.value = [];
          lines.value = [];
          companyOptions.value = [];
          report(error);
        }
        return false;
      }
    } catch (e) {
      if (current()) {
        report(e);
        const { code } = readSaveFailure(e);
        if (!code || code === 30004 || code === 30038) {
          readbackIssue.value = code === 30038 ? '档案已变化，请关闭后重新打开。' : '请求结果未知，请关闭后核对档案，避免重复提交。';
          emit('reloadList', row?.id);
        }
      }
      return false;
    } finally {
      if (token === sequence) saving.value = false;
    }
  }
  defineExpose({ showModal, requestClose, open, saving, loading, dirty });
</script>
<style scoped>
  .company-info {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin-top: 6px;
    overflow-wrap: anywhere;
  }
  .contract-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr));
    gap: 0 16px;
  }
  .wide {
    grid-column: 1/-1;
  }
  .contract-grid :deep(.ant-input-number),
  .contract-grid :deep(.ant-picker) {
    width: 100%;
  }
</style>
