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
        <a-space v-if="original" wrap>
          <strong v-if="shown('number')">{{ display(draft, 'number') }}</strong>
          <a-tag v-if="shown('status')">{{ display(draft, 'status') }}</a-tag>
          <span v-if="shown('hours')">已保存工时 {{ display(draft, 'hours') }} 小时</span>
          <span v-if="shown('amount')">已保存金额 ¥ {{ display(draft, 'amount') }}</span>
        </a-space>
        <a-row :gutter="16">
          <a-col v-if="shown('employeeId')" :xs="24" :sm="12">
            <a-form-item label="计时员工" name="employeeId" required data-change-field="employeeId">
              <CommonSelect v-if="writable('employeeId')" type="personnelEmployee" remote-search :value="draft.employeeId"
                :disabled="locked" placeholder="选择实际生产员工" @option-change="chooseEmployee" />
              <span v-else>{{ display(draft, 'employeeId') }}</span>
              <ReferenceValues v-if="original" source="personnelEmployee" label="员工" :id="draft.employeeId" :enabled="isOpen && can('query')" />
            </a-form-item>
          </a-col>
          <a-col v-if="shown('workDate')" :xs="24" :sm="12">
            <a-form-item label="计时日期" name="workDate" required data-change-field="workDate">
              <a-date-picker v-if="writable('workDate')" v-model:value="draft.workDate" value-format="YYYY-MM-DD" placeholder="选择归属日" />
              <span v-else>{{ display(draft, 'workDate') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="!original && originOptions.length > 1" :span="24">
            <a-form-item label="生产来源">
              <a-radio-group :value="origin" :options="originOptions" @update:value="changeOrigin" />
            </a-form-item>
          </a-col>
          <a-col v-if="!original && origin !== 'manual'" :xs="24" :sm="12">
            <a-form-item :label="origin === 'plan' ? '裁剪计划' : '来源派工'" required
              :data-change-field="origin === 'plan' ? 'planId' : 'dispatchId'">
              <a-select show-search allow-clear :filter-option="false" :loading="searching" :options="options"
                :value="origin === 'plan' ? draft.planId : draft.dispatchId"
                :placeholder="origin === 'plan' ? '搜索已审核的计划' : '搜索已签收的派工'"
                @focus="lookup()" @search="lookup" @popup-scroll="more" @change="selectSource" />
            </a-form-item>
          </a-col>
          <a-col v-if="!original && origin === 'plan'" :xs="24" :sm="12">
            <a-form-item label="生产工序" required name="operationId" data-change-field="operationId">
              <a-select v-model:value="draft.operationId" :loading="readingSteps" :options="operations" show-search
                option-filter-prop="label" placeholder="从原制单选择工序" :disabled="!draft.planId || readingSteps" />
            </a-form-item>
          </a-col>
          <a-col v-if="original && original.dispatchId && shown('dispatchId')" :xs="24" :sm="12">
            <a-form-item label="来源派工">{{ display(draft, 'dispatchId') }}</a-form-item>
          </a-col>
          <a-col v-if="original && original.planId && shown('planId')" :xs="24" :sm="12">
            <a-form-item label="裁剪计划">{{ display(draft, 'planId') }}</a-form-item>
          </a-col>
          <a-col v-if="origin !== 'manual' && shown('operationId') && (original || draft.operationName)" :xs="24" :sm="12">
            <a-form-item label="生产工序">{{ display(draft, 'operationId') }}</a-form-item>
          </a-col>
          <a-col v-if="origin === 'manual' && shown('taskName')" :span="24">
            <a-form-item label="计时事项" required name="taskName" data-change-field="taskName">
              <a-input v-if="writable('taskName')" v-model:value.trim="draft.taskName" :maxlength="180" placeholder="请输入实际工作内容" />
              <span v-else>{{ display(draft, 'taskName') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="origin !== 'manual' && shown('quantity')" :xs="24" :sm="12">
            <a-form-item label="完成件数" required name="quantity" data-change-field="quantity">
              <a-input-number v-if="writable('quantity')" v-model:value="draft.quantity" :precision="0" :min="1" :max="2147483647"
                placeholder="本次实际件数" :controls="false" />
              <span v-else>{{ display(draft, 'quantity') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="canSwitch" :span="24">
            <a-form-item label="计时方式">
              <a-radio-group :value="byClock" @update:value="switchClock">
                <a-radio-button :value="true">起止时间</a-radio-button>
                <a-radio-button :value="false">手填小时</a-radio-button>
              </a-radio-group>
            </a-form-item>
          </a-col>
          <template v-if="byClock">
            <a-col v-for="key in clocks" :key="key" :xs="24" :sm="12">
              <a-form-item :label="labels[key]" :name="key" required :data-change-field="key">
                <a-time-picker v-if="writable(key)" v-model:value="draft[key]" format="HH:mm" value-format="HH:mm" :placeholder="labels[key]" />
                <span v-else>{{ display(draft, key) }}</span>
              </a-form-item>
            </a-col>
          </template>
          <a-col v-else-if="shown('manualHours')" :xs="24" :sm="12">
            <a-form-item label="手填小时" required name="manualHours" data-change-field="manualHours">
              <a-input-number v-if="writable('manualHours')" v-model:value="draft.manualHours" string-mode :controls="false" :min="0"
                :max="24" placeholder="最多 24 小时" />
              <span v-else>{{ display(draft, 'manualHours') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="shown('price')" :xs="24" :sm="12">
            <a-form-item label="计时单价（元/小时）" required name="price" data-change-field="price">
              <a-input-number v-if="writable('price')" v-model:value="draft.price" string-mode :min="0" :controls="false" placeholder="每小时核准单价" />
              <span v-else>{{ display(draft, 'price') }}</span>
            </a-form-item>
          </a-col>
          <template v-if="showSplit">
            <a-col v-if="original && original.regularHours == null && original.overtimeHours == null" :span="24">
              <a-typography-paragraph type="secondary">原单仅保存合计，未登记正班与加班小时。</a-typography-paragraph>
            </a-col>
            <template v-if="maySplit || draft.regularHours != null || draft.overtimeHours != null">
              <a-col v-for="key in splitKeys" :key="key" :xs="24" :sm="12">
                <a-form-item :label="labels[key]" :name="key" :required="needed(key) || !!split.total || !!split.issue" :data-change-field="key">
                  <a-input-number v-if="maySplit" :value="draft[key] ?? undefined" string-mode :min="0" :max="24" :controls="false"
                    @update:value="setSplit(key, $event)"
                    placeholder="可选，未发生填 0" />
                  <span v-else>{{ display(draft, key) }}</span>
                </a-form-item>
              </a-col>
              <a-col v-if="maySplit" :span="24">
                <a-typography-paragraph>
                  <a-space wrap>
                    <a-typography-text v-if="split.issue" type="warning">{{ split.issue }}</a-typography-text>
                    <a-typography-text v-else-if="split.total">分项合计 {{ split.total }} 小时</a-typography-text>
                    <a-typography-text v-else type="secondary">两项均留空时只保存总工时。</a-typography-text>
                    <a-button v-if="!byClock && split.total && writable('manualHours')" size="small" @click="applySplit">
                      采用分项合计
                    </a-button>
                  </a-space>
                </a-typography-paragraph>
              </a-col>
            </template>
          </template>
          <a-col v-if="shown('remark')" :span="24">
            <a-form-item label="计时说明" name="remark" :required="needed('remark')" data-change-field="remark">
              <a-textarea v-if="writable('remark')" v-model:value="draft.remark" :maxlength="500" :auto-size="{ minRows: 2, maxRows: 5 }" />
              <span v-else class="readonly-text">{{ display(draft, 'remark') }}</span>
            </a-form-item>
          </a-col>
        </a-row>
        <ReferenceValues v-if="draft.planId && shown('planId')" source="cuttingPlan" label="裁剪计划" :id="draft.planId" :enabled="isOpen" />
        <ReferenceValues v-if="draft.operationId && shown('operationId')" source="processOperation" label="生产工序"
          :id="draft.operationId" :enabled="isOpen" />
        <ReferenceValues v-if="draft.dispatchId && shown('dispatchId')" source="dispatchJob" label="派工" :id="draft.dispatchId" :enabled="isOpen" />
        <InlineFields :unsaved="dirty" :disabled="!editableDraft || locked" />
        <ArchiveSummary :fields="summary" />
      </a-form>
    </a-spin>
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editableDraft && (!original || dirty) ? '取消' : '关闭' }}</a-button>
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
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { cuttingApi } from '/@/api/business/cutting/plan/plan-api';
  import { dispatchApi } from '/@/api/business/dispatch/dispatch-api';
  import { mpsApi } from '/@/api/business/mps/order/order-api';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { isRequired, missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { workHoursApi as api } from '/@/api/business/workpay/hours/hours-api';
  import type { Hours, HoursDraft } from '/@/api/business/workpay/hours/hours-model';
  import { access, labels, resource, title, audit, changes, display, type Field, required, fields, kindOf, type Origin,
    splitHours, splitIssue, splitKeys } from './rules';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ saved: [id?: Id] }>();
  const { can, view, write, choices, add, permitted } = access(useUserStore());
  const extra = useInlineFields(resource);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const draft = ref<HoursDraft>({});
  const original = ref<Hours>();
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const shown = (key: Field) => view(key) && extra.design.shown(key);
  const needed = (key: Field) => required.includes(key) || isRequired(appearance.value, key);
  const visible = computed(() => fields.filter(shown));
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
  const busy = computed(() => loading.value || saving.value);
  const locked = computed(() => busy.value || !!stale.value);
  const origin = ref<Origin>('manual');
  const byClock = ref(true);
  const clocks = computed(() => (['startTime', 'endTime'] as const).filter(shown));
  const originOptions = computed(() => choices().filter((item) => item.value === 'manual' || shown('quantity') &&
    (item.value === 'plan' ? shown('planId') && shown('operationId') : shown('dispatchId'))));
  const mayEdit = (row?: Hours) => row ? permitted('update', row) : add();
  const editableDraft = computed(() => isOpen.value && !loading.value && !failed.value && mayEdit(original.value) &&
    (extra.writable.value || visible.value.some((key) => write(key, original.value))));
  const writable = (key: Field) => editableDraft.value && shown(key) && write(key, original.value) &&
    (key !== 'price' || view('amount')) && (key !== 'taskName' || origin.value === 'manual') &&
    (key !== 'quantity' || origin.value !== 'manual');
  const showSplit = computed(() => splitKeys.every(shown));
  const maySplit = computed(() => splitKeys.every(writable));
  const split = computed(() => showSplit.value ? splitHours(draft.value) : { total: '', issue: '' });
  function setSplit(key: typeof splitKeys[number], value: string | number | null | undefined) {
    if (locked.value || !maySplit.value) return;
    draft.value[key] = value == null || value === '' ? null : String(value);
  }
  function applySplit() {
    if (locked.value || byClock.value || !maySplit.value || !writable('manualHours') || !split.value.total) return;
    draft.value.manualHours = split.value.total;
  }
  const canSwitch = computed(() => writable('startTime') && writable('endTime') && writable('manualHours'));
  const panelTitle = computed(() => (loading.value || failed.value ? '' : original.value ? (editableDraft.value ? '编辑' : '查看') : '新建') + title);
  const patch = computed(() => changes(draft.value, original.value, writable, origin.value));
  const dirty = computed(() => editableDraft.value && (extra.dirty.value || Object.keys(patch.value).length > 0));
  let sequence = 0;
  let session = captureSession();
  const current = (token: number) => token === sequence && isOpen.value && isCurrentSession(session) && can('query');
  function clearValues() {
    clearChoices();
    extra.discardLoad();
    original.value = undefined;
    draft.value = {};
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
  // 初次打开与保存后回读共用同一套权限、默认值和扩展字段基线。回读时不卸载原表单。
  async function load(token: number, id?: Id, previousVersion?: number) {
    const row = id ? (await api.queryDetail(id)).data : undefined;
    if (!current(token)) return false;
    if (id && (!row || row.id !== id || !Number.isSafeInteger(row.version) || row.version < (previousVersion ?? 0))) {
      throw new Error('计时工单或版本不可用');
    }
    await extra.load(row?.id, row?.version, false, row, mayEdit(row));
    if (!current(token)) return false;
    if (retryTarget.value && (!extra.ready.value || extra.problem.value)) throw new Error('最新扩展字段未就绪');
    original.value = row;
    clearChoices();
    draft.value = row ? { ...row } : {};
    origin.value = row ? kindOf(row) : (originOptions.value[0]?.value as Origin | undefined) ?? 'manual';
    byClock.value = row ? row.manualHours == null : write('startTime') && write('endTime');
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
      failed.value = '计时工单加载失败，请关闭后重新查询';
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

  type Option = { value: Id; label: string; employeeId?: Id; employeeName?: string; operationName?: string; mpsId?: Id };
  const options = ref<Option[]>([]);
  const operations = ref<Option[]>([]);
  const searching = ref(false);
  const readingSteps = ref(false);
  let lookupVersion = 0;
  let stepVersion = 0;
  let lastPage = 0;
  let lastPageSize = PAGE_SIZE;
  let term = '';
  let hasNext = false;

  function clearChoices() {
    lookupVersion++;
    stepVersion++;
    options.value = [];
    operations.value = [];
    searching.value = false;
    readingSteps.value = false;
    lastPage = 0;
    term = '';
    hasNext = false;
  }
  function resetSource() {
    draft.value.planId = undefined;
    draft.value.operationId = undefined;
    draft.value.dispatchId = undefined;
    draft.value.operationName = undefined;
    draft.value.quantity = undefined;
    operations.value = [];
    stepVersion++;
    readingSteps.value = false;
  }
  function chooseEmployee(value?: Id, name?: string) {
    if (!writable('employeeId') || locked.value) return;
    if (origin.value === 'dispatch' && draft.value.employeeId !== value) resetSource();
    draft.value.employeeId = value;
    draft.value.employeeName = name;
  }
  function changeOrigin(value: Origin) {
    if (locked.value || original.value || !originOptions.value.some((item) => item.value === value)) return;
    clearChoices();
    resetSource();
    origin.value = value;
    draft.value.taskName = undefined;
  }
  function switchClock(value: boolean) {
    if (!canSwitch.value || locked.value || byClock.value === value) return;
    draft.value.startTime = draft.value.endTime = draft.value.manualHours = undefined;
    byClock.value = value;
  }
  // 工票按签收状态、计划按审核状态分页。关键词切换时保留当前选项文字，不把主键当作单号。
  async function lookup(keyword = '', append = false) {
    if (original.value || !editableDraft.value || locked.value || origin.value === 'manual' || (append && (!hasNext || searching.value))) return;
    const token = sequence, request = ++lookupVersion, byPlan = origin.value === 'plan';
    const pageNum = append ? lastPage + 1 : 1;
    // 工票与计划的滚动续页沿用首次查询的页长。
    const query = { keyword: keyword.trim() || undefined, pageNum, pageSize: append ? lastPageSize : PAGE_SIZE };
    const active = () => current(token) && request === lookupVersion && !original.value;
    term = keyword;
    searching.value = true;
    if (!append) {
      hasNext = false;
      options.value = options.value.filter((entry) => entry.value === (byPlan ? draft.value.planId : draft.value.dispatchId));
    }
    try {
      const result = byPlan ? (await cuttingApi.page({ ...query, status: 'APPROVED' })).data
        : (await dispatchApi.page({ ...query, status: 'RECEIVED' })).data;
      if (!active()) return;
      const map = new Map<Id, Option>(options.value.map((entry) => [entry.value, entry]));
      for (const line of result.list) {
        if (!line.number || !line.id) continue;
        if (byPlan && line.status === 'APPROVED') {
          map.set(line.id, { value: line.id, label: line.number, mpsId: line.mpsId });
        } else if ('processName' in line && line.status === 'RECEIVED' && line.processName && line.employeeId && line.employeeName) {
          map.set(line.id, { value: line.id, label: [line.number, line.processName, line.employeeName].join(' · '),
            employeeId: line.employeeId, employeeName: line.employeeName, operationName: line.processName });
        }
      }
      options.value = [...map.values()];
      lastPage = pageNum;
      lastPageSize = query.pageSize;
      hasNext = result.list.length > 0 && pageNum * query.pageSize < Number(result.total);
    } catch (error) {
      if (active()) errorReporter.captureError(error);
    } finally {
      if (active()) searching.value = false;
    }
  }
  function more(event: Event) {
    const target = event.target as HTMLElement;
    if (target && target.scrollTop + target.clientHeight + 32 >= target.scrollHeight) void lookup(term, true);
  }
  async function selectSource(value?: Id) {
    if (original.value || !editableDraft.value || locked.value) return;
    const chosen = options.value.find((item) => item.value === value);
    resetSource();
    if (!chosen) return;
    if (origin.value === 'dispatch') {
      if (!chosen.employeeId || !writable('employeeId') || !writable('dispatchId')) return;
      if (draft.value.employeeId && chosen.employeeId !== draft.value.employeeId) {
        message.warning('所选派工属于其他员工，请重新选择');
        return;
      }
      draft.value.dispatchId = chosen.value;
      draft.value.employeeId = chosen.employeeId;
      draft.value.employeeName = chosen.employeeName;
      draft.value.operationName = chosen.operationName;
      return;
    }
    if (origin.value !== 'plan' || !writable('planId') || !writable('operationId')) return;
    const token = sequence, request = ++stepVersion;
    const active = () => current(token) && request === stepVersion && !original.value;
    draft.value.planId = chosen.value;
    readingSteps.value = true;
    try {
      const mpsId = chosen.mpsId ?? (await cuttingApi.detail(chosen.value)).data.mpsId;
      if (!active()) return;
      if (!mpsId) {
        message.warning('当前计划未提供可见制单，请核对来源权限');
        return;
      }
      const source = (await mpsApi.detail(mpsId)).data;
      if (!active() || source.id !== mpsId) return;
      const unique = new Map<Id, string>();
      const duplicate = new Set<Id>();
      for (const step of source.steps ?? []) {
        if (!step.operationId || !step.operationName) continue;
        if (unique.has(step.operationId) && unique.get(step.operationId) !== step.operationName) duplicate.add(step.operationId);
        unique.set(step.operationId, step.operationName);
      }
      operations.value = [...unique].filter(([id]) => !duplicate.has(id)).map(([value, label]) => ({ value, label }));
      if (!operations.value.length) message.warning('原制单没有可选的生产工序');
    } catch (error) {
      if (active()) errorReporter.captureError(error);
    } finally {
      if (active()) readingSteps.value = false;
    }
  }

  async function save() {
    const token = sequence;
    if (locked.value || !editableDraft.value || !current(token) || !mayEdit(original.value)) return false;
    const row = original.value,
      values = patch.value;
    const next = draft.value;
    if (!row && (!values.employeeId || !values.workDate || !values.price ||
      (origin.value === 'plan' && (!values.planId || !values.operationId)) ||
      (origin.value === 'dispatch' && !values.dispatchId))) {
      message.warning('请核对计时员工、归属日期、单价和生产来源');
      return false;
    }
    if ((origin.value === 'manual' && writable('taskName') && !next.taskName?.trim()) ||
      (origin.value !== 'manual' && writable('quantity') && !next.quantity)) {
      message.warning(origin.value === 'manual' ? '请填写计时事项' : '请填写本次完成件数');
      return false;
    }
    if (byClock.value && writable('startTime') && writable('endTime') && (!next.startTime || !next.endTime || next.endTime <= next.startTime)) {
      message.warning('请在同一天内填写有效起止时间');
      return false;
    }
    if (!byClock.value && writable('manualHours') && !next.manualHours) {
      message.warning('请填写计时小时数');
      return false;
    }
    const splitMessage = maySplit.value ? splitIssue(next, byClock.value) : '';
    if (splitMessage) {
      message.warning(splitMessage);
      return false;
    }
    const allowed = (key: string) => visible.value.some((item) => item === key && writable(item));
    const issue = mainViolation(appearance.value, draft.value, row, allowed);
    const missing = missingRequired(appearance.value, draft.value, row, allowed);
    if (issue || missing) {
      message.warning(issue?.message || '请填写' + labels[missing as Field]);
      return false;
    }
    if (!extra.validate()) return false;
    if (row && !Object.keys(values).length && !extra.dirty.value) {
      message.info('没有需要保存的修改');
      return true;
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
      else id = (await api.add(input, config))?.data;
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
        else if (code === 30038) stale.value = '工单或权限已变化，请关闭后重新查询。';
      }
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === sequence) saving.value = false;
      if (saved && current(token)) emit('saved', id);
    }
  }
  onBeforeUnmount(() => {
    sequence++;
  });
  const recordId = computed(() => original.value?.id ?? retryTarget.value?.id);
  defineExpose({ open, isOpen, busy, dirty, recordId, requestClose });
</script>

<style scoped>
  .readonly-text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
