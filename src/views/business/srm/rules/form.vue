<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="title"
    :busy="busy"
    :draft="tracked"
    :tracking-ready="!loading"
    :change-labels="{ ...ruleLabels, extensions: '动态字段', reason: '操作依据' }"
    :save-changes="editable ? save : undefined"
    :navigation="creating || warning ? undefined : navigation"
    @close="close"
  >
    <template #sections><ArchiveTabBar v-if="!loading && !warning" v-model="tab" :tabs="tabs" /></template>
    <a-alert v-if="warning" type="warning" show-icon :message="warning" />
    <a-spin v-else :spinning="loading">
      <div v-if="open && !loading" class="rule-sections">
        <template v-if="tab === '规则版本'">
          <RecordSection title="适用范围" hint="依次匹配主分类、工厂角色、公司通用规则。已保存版本只能复制修订。">
            <a-form layout="vertical" class="rule-grid" :model="draft" :disabled="!editable || saving">
              <a-form-item v-if="view('name')" label="规则名称" name="name" required>
                <a-input v-model:value="draft.name" :maxlength="100" placeholder="输入规则名称" />
              </a-form-item>
              <a-form-item v-if="view('scope')" label="适用范围" name="scope" required>
                <EnumSelect v-model:value="draft.scope" enum-name="SRM_RULE_SCOPE_ENUM" :disabled="!editable || saving" />
              </a-form-item>
              <a-form-item v-if="view('effectiveDate')" label="生效日期" name="effectiveDate" required>
                <a-date-picker v-model:value="draft.effectiveDate" value-format="YYYY-MM-DD" placeholder="选择生效日期" />
              </a-form-item>
              <a-form-item v-for="key in weightKeys.filter(view)" :key="key" :label="ruleLabels[key] + '（%）'" :name="key" required>
                <DecimalNumber v-model:value="draft[key]" placeholder="0 至 100" :disabled="!editable || saving" />
              </a-form-item>
            </a-form>
            <a-alert v-if="creating" type="info" show-icon message="请核实两中心和各项权重，明确最低覆盖率。保存仅创建待发布版本。" />
          </RecordSection>
          <InlineFields :disabled="!editable || saving" :projection-only="readonly" :unsaved="creating && panel?.dirty" />
          <ArchiveSummary v-if="!creating" :fields="summary" />
        </template>
        <RecordSection v-else-if="tab === '评分项目' && showItems" title="评分项目" :hint="totals" data-change-field="items">
          <RecordTable
            :table-id="TABLE_ID_CONST.SRM.RULES_ITEMS"
            :columns="itemColumns"
            :data-source="draft.items"
            :row-key="itemKey"
            bordered
            size="small"
            :pagination="false"
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record, text }">
              <template v-if="column.dataIndex === 'center'">{{ text === 'DEV' ? '开发' : text === 'SUPPLY' ? '供应链' : '—' }}</template>
              <template v-else-if="column.dataIndex === 'weight'">
                <DecimalNumber v-if="editable" v-model:value="record.weight" :aria-label="record.code + ' 权重'" :disabled="saving" />
                <span v-else>{{ text == null ? '—' : displayDecimal(text) + '%' }}</span>
              </template>
              <template v-else-if="column.dataIndex === 'required'">
                <BooleanSelect
                  v-if="editable"
                  v-model:value="record.required"
                  :disabled="saving || record.center === 'DEV'"
                  :aria-label="record.code + ' 必填'"
                />
                <span v-else>{{ text == null ? '—' : text ? '是' : '否' }}</span>
              </template>
              <a-input
                v-else-if="editable && column.dataIndex === 'name'"
                v-model:value="record.name"
                :maxlength="60"
                :aria-label="record.code + ' 名称'"
                :disabled="saving"
              />
              <a-textarea
                v-else-if="editable && column.dataIndex === 'description'"
                v-model:value="record.description"
                :maxlength="500"
                :auto-size="{ minRows: 2, maxRows: 6 }"
                :aria-label="record.code + ' 评分标准'"
                :disabled="saving"
              />
              <a-input-number
                v-else-if="editable && column.dataIndex === 'sort'"
                v-model:value="record.sort"
                :aria-label="record.code + ' 排序'"
                :disabled="saving"
              />
            </template>
          </RecordTable>
        </RecordSection>
        <RecordSection
          v-else-if="tab === '等级门槛' && showGrades"
          title="等级门槛"
          hint="从 S 到 E 依次判定，综合和两个中心同时达标才晋级。E 级三个下限固定为 0。"
          data-change-field="grades"
        >
          <RecordTable
            :table-id="TABLE_ID_CONST.SRM.RULES_GRADES"
            :columns="gradeColumns"
            :data-source="draft.grades"
            :row-key="gradeKey"
            bordered
            size="small"
            :pagination="false"
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record, text }">
              <template v-if="column.dataIndex !== 'grade'">
                <DecimalNumber
                  v-if="editable && record.grade !== 'E'"
                  v-model:value="record[column.dataIndex]"
                  :disabled="saving"
                  :aria-label="record.grade + ' ' + column.title"
                />
                <span v-else>{{ displayDecimal(text) }}</span>
              </template>
            </template>
          </RecordTable>
        </RecordSection>
        <template v-else-if="tab === operations && !creating && !readonly">
          <RecordSection title="操作依据" hint="试算不改动现有等级。发布和重算将更新适用的有效组合，历史单据保持不变。">
            <a-textarea
              v-model:value="reason"
              aria-label="操作依据"
              placeholder="请填写试算说明、发布审批依据或重算原因"
              :disabled="saving"
              :maxlength="500"
              :auto-size="{ minRows: 2, maxRows: 6 }"
              show-count
              data-change-field="reason"
            />
          </RecordSection>
          <RecordSection v-if="canSimulate" title="指定分值试算" hint="样例假定可开票，单项填 0 至 10 分，最多一位小数。全部留空时仅查看公司影响。">
            <template #meta>
              <a-button :disabled="saving" @click="example(false)">部分覆盖样例</a-button>
              <a-button :disabled="saving" @click="example(true)">等级门槛样例</a-button>
              <a-button :disabled="saving" @click="scores = {}">清空</a-button>
            </template>
            <div class="score-grid">
              <label v-for="item in scoreItems" :key="item.code">
                {{ item.caption }}
                <DecimalNumber v-model:value="scores[item.code]" :disabled="saving" placeholder="未验证" />
              </label>
            </div>
          </RecordSection>
          <RecordSection v-if="result" title="试算结果" hint="仅展示本次试算可见的结果，正式发布时将重新校验。">
            <ArchiveSummary :fields="impact" />
            <a-alert v-if="!impact.length && !view('samples')" type="info" message="试算已完成，暂无可查看的统计项" />
          </RecordSection>
          <RecordSection v-if="view('samples') && result?.samples" title="组合差异抽样">
            <RecordTable
              @column-visibility="sampleAnchors.changed"
              :table-id="TABLE_ID_CONST.SRM.RULES_SAMPLES"
              row-key="relationId"
              :columns="[...sampleColumns, ...relationColumns]"
              :data-source="result.samples"
              bordered
              size="small"
              :pagination="false"
              :scroll="{ x: 'max-content' }"
            />
          </RecordSection>
        </template>
      </div>
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" :loading="saving" :disabled="loading || !extra.ready.value || !!extra.problem.value" type="primary" @click="save"
          >保存</a-button
        >
        <template v-if="!loading && tabs.includes(operations)">
          <a-button v-if="tab !== operations" type="primary" @click="tab = operations">{{ operations }}</a-button>
          <template v-else>
            <a-button v-if="canRun('trial')" type="primary" :loading="saving" @click="run('trial')">试算</a-button>
            <a-button v-if="canRun('publish')" :disabled="saving" @click="run('publish')">发布版本</a-button>
            <a-button v-if="canRun('rerun')" :disabled="saving" @click="run('rerun')">重算有效组合</a-button>
          </template>
        </template>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { readSaved, useSaveReceipt } from '../retained';
  import { Modal, message } from 'ant-design-vue';
  import { rulesApi } from '/@/api/business/srm/rules/rules-api';
  import {
    gradeLabels,
    itemLabels,
    missingRuleFields,
    ruleIssue,
    ruleLabels,
    rulePayload,
    scoreIssue,
    suggestedRule,
    weightSum,
    type RuleGrade,
    type RuleInput,
    type RuleItem,
    type RuleVO,
  } from '/@/api/business/srm/rules/rules-model';
  import { SRM_RULE_STATUS_ENUM } from '/@/constants/business/srm/rules/rules-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useSrmReference } from '/@/components/business/srm/references';
  import type { Id } from '/@/types/id';

  type Action = 'trial' | 'publish' | 'rerun';
  const props = defineProps<{ navigation?: RecordNavigation; readonly?: boolean }>();
  const emit = defineEmits(['reloadList']);
  const user = useUserStore();
  const extra = useInlineFields('srmRules');
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const { warning, capture } = useSaveReceipt(panel);
  const open = ref(false),
    loading = ref(false),
    saving = ref(false),
    creating = ref(false);
  const busy = computed(() => loading.value || saving.value);
  const current = shallowRef<RuleVO>();
  const draft = ref<RuleInput>({});
  const tab = ref('规则版本'),
    reason = ref('');
  const scores = ref<Record<string, string | null>>({});
  const result = shallowRef<RuleVO>();
  const can = (action: string) => user.permissionsReady && user.hasPermission('srm:rules:' + action);
  const view = (key: string) => user.canViewField('srmRules', key);
  const itemView = (key: string) => view('items') && user.canViewField('srmRuleItem', key);
  const gradeView = (key: string) => view('grades') && user.canViewField('srmRuleGrade', key);
  const missing = computed(() =>
    missingRuleFields((resource, key) => user.canViewField(resource, key) && user.canEditField(resource + 'Create', key))
  );
  const editable = computed(() => !warning.value && !props.readonly && creating.value && can('create') && can('query') && !missing.value.length);
  const tracked = computed(() => (creating.value ? { ...draft.value, extensions: extra.patch.value } : { reason: reason.value }));
  const weightKeys = ['devWeight', 'supplyWeight', 'minCoverage'] as const;
  const title = computed(() => (warning.value ? '评分规则' : creating.value ? '新建评分规则版本' : (view('name') && current.value?.name) || '评分规则详情'));
  const itemColumns = computed(() =>
    Object.entries(itemLabels)
      .filter(([key]) => itemView(key))
      .map(([key, label]) => ({
        dataIndex: key,
        title: key === 'weight' ? label + '（%）' : label,
        width: key === 'description' ? 316 : key === 'name' ? 172 : 126,
      }))
  );
  const gradeColumns = computed(() =>
    Object.entries(gradeLabels)
      .filter(([key]) => gradeView(key))
      .map(([dataIndex, title]) => ({ dataIndex, title, width: 148 }))
  );
  const showItems = computed(() => !!itemColumns.value.length);
  const showGrades = computed(() => !!gradeColumns.value.length);
  const itemKey = (item: RuleItem) => item.code ?? draft.value.items?.indexOf(item);
  const gradeKey = (grade: RuleGrade) => grade.grade ?? draft.value.grades?.indexOf(grade);
  const sampleAnchors = useReferenceAnchors();
  const relationColumns = useSrmReference<NonNullable<RuleVO['samples']>[number]>({
    source: 'srmRelation', slot: 'sampleRelation', label: '当前供货组合', view: 'detail',
    rows: () => result.value?.samples ?? [], id: (row) => row.relationId,
    enabled: () => open.value && !loading.value && !creating.value && !props.readonly && tab.value === operations &&
      can('query') && view('samples') && !!result.value?.samples && sampleAnchors.visible('oldGrade', 'newGrade', 'reason'),
  });
  const sampleColumns = [
    { title: '原等级', dataIndex: 'oldGrade', width: 112 },
    { title: '新等级', dataIndex: 'newGrade', width: 112 },
    { title: '判定依据', dataIndex: 'reason', width: 360 },
  ];
  const totals = computed(() => {
    if (!itemView('weight') || !itemView('center')) return '';
    const sum = (center: string) => weightSum((draft.value.items ?? []).filter((item) => item.center === center).map((item) => item.weight)) ?? '—';
    return '开发 ' + sum('DEV') + '% · 供应链 ' + sum('SUPPLY') + '%，两组各须合计 100%';
  });
  const summary = computed(() => {
    const row = current.value;
    if (!row) return [];
    const labels = { versionNo: '版本号', status: '版本状态', createTime: '创建时间', publishedTime: '发布时间', reason: '操作依据' };
    return (Object.keys(labels) as (keyof typeof labels)[]).filter(view).map((key) => ({
      key,
      title: labels[key],
      text: key === 'status' ? Object.values(SRM_RULE_STATUS_ENUM).find((item) => item.value === row.status)?.desc ?? '—' : String(row[key] ?? '—'),
    }));
  });
  function canRun(action: Action) {
    if (warning.value) return false;
    if (!current.value || props.readonly || creating.value || !can('query') || !can(action) || !user.canEditField('srmRules', 'reason')) return false;
    return action === 'trial' || (view('status') && current.value.status === (action === 'publish' ? 'DRAFT' : 'ACTIVE'));
  }
  const operations = '试算与发布';
  const tabs = computed(() => {
    const names = ['规则版本'];
    if (showItems.value) names.push('评分项目');
    if (showGrades.value) names.push('等级门槛');
    if (canRun('trial') || canRun('publish') || canRun('rerun')) names.push(operations);
    return names;
  });
  const canSimulate = computed(() => canRun('trial') && view('simulation') && itemView('code') && itemView('name'));
  const scoreItems = computed(() =>
    canSimulate.value ? (draft.value.items ?? []).flatMap((item) => (item.code ? [{ code: item.code, caption: item.name ?? item.code }] : [])) : []
  );
  const impact = computed(() => {
    const row = result.value;
    if (!row) return [];
    const labels = { affected: '影响组合', upgraded: '升级', downgraded: '降级', suspended: '暂停定级' };
    const fields = (Object.keys(labels) as (keyof typeof labels)[])
      .filter(view)
      .map((key) => ({ key: key as string, title: labels[key], text: String(row[key] ?? '—') }));
    const sim = canSimulate.value && row.simulation;
    if (sim) {
      const names = {
        devScore: '开发得分',
        supplyScore: '供应链得分',
        devCoverage: '开发覆盖率',
        supplyCoverage: '供应链覆盖率',
        totalScore: '综合得分',
        autoGrade: '自动等级',
        effectiveGrade: '生效等级',
        reason: '判定依据',
      };
      for (const key of Object.keys(names) as (keyof typeof names)[]) {
        const value = sim[key];
        fields.push({
          key,
          title: names[key],
          text: value == null ? '—' : key.endsWith('Score') ? displayDecimal(value) : key.endsWith('Coverage') ? displayDecimal(value) + '%' : value,
        });
      }
    }
    return fields;
  });
  function example(full: boolean) {
    if (!canSimulate.value || saving.value) return;
    scores.value = full
      ? Object.fromEntries(scoreItems.value.map(({ code }) => [code, ['ypjq', 'sjjg', 'pz', 'kfnl'].includes(code) ? '9' : '7.4']))
      : { ypjq: '9', sjjg: '8', pz: '9', kfnl: '8', zl: '8', jq: '7' };
  }
  watch(
    scores,
    () => {
      result.value = undefined;
    },
    { deep: true }
  );
  let sequence = 0;
  let session = captureSession();
  const active = (ticket: number) => ticket === sequence && isCurrentSession(session) && can('query');
  function close() {
    sequence++;
    open.value = loading.value = false;
    warning.value = '';
    current.value = result.value = undefined;
    draft.value = {};
    reason.value = '';
    scores.value = {};
  }
  onBeforeUnmount(close);
  watch([() => user.fieldPermissionMap, () => user.permissionVersion, () => user.loginStamp], close);
  const requestClose = async () => !open.value || ((await panel.value?.requestClose()) ?? false);
  async function showModal(id?: Id, mode: 'detail' | 'create' | 'trial' = 'detail') {
    if (busy.value || !can('query') || !(await requestClose())) return;
    const create = mode === 'create';
    if (create && (props.readonly || !can('create'))) return;
    if (create && missing.value.length) {
      message.warning('缺少以下字段的新增填写权限：' + missing.value.join('、'));
      return;
    }
    if (!create && !id) return;
    session = captureSession();
    const ticket = ++sequence;
    creating.value = create;
    tab.value = '规则版本';
    loading.value = open.value = true;
    try {
      const data = id ? (await rulesApi.detail(id)).data : undefined;
      if (!active(ticket) || data?.id !== id || (create && !editable.value)) {
        if (ticket === sequence) close();
        return;
      }
      current.value = create ? undefined : data;
      draft.value = data ? rulePayload(data) : suggestedRule();
      if (data && create) draft.value.effectiveDate = undefined;
      await extra.load(data?.id, data?.version, !!data && create, data, editable.value);
      if (!active(ticket)) return;
      if (mode === 'trial' && canRun('trial')) tab.value = operations;
      return true;
    } catch (error) {
      if (!active(ticket)) return;
      close();
      errorReporter.captureError(error);
    } finally {
      if (ticket === sequence) loading.value = false;
    }
  }
  function failWrite(error: unknown) {
    const { code } = readSaveFailure(error);
    if (code == null || code === 30004 || code === 30038) {
      warning.value = code == null || code === 30004 ? '未能确认保存结果，请关闭后从列表核对。' : '资料或权限已变化，请关闭后从列表重新打开。';
      emit('reloadList');
    }
    errorReporter.captureError(error);
  }
  async function refreshVersion(ticket: number, id: Id, outcome?: RuleVO) {
    if (!active(ticket)) return false;
    const detail = await readSaved(id, rulesApi.detail, current.value?.version);
    if (!detail || !active(ticket) || (current.value && current.value.version === detail.version)) return false;
    await extra.load(id, detail.version, false, detail, false, true);
    if (!active(ticket) || !extra.ready.value || extra.problem.value) return false;
    current.value = detail;
    draft.value = rulePayload(detail);
    creating.value = false;
    reason.value = '';
    result.value = outcome;
    if (!tabs.value.includes(tab.value)) tab.value = '规则版本';
    return true;
  }
  async function save() {
    if (busy.value || !editable.value || !open.value || !active(sequence)) return;
    saving.value = true;
    const ticket = sequence;
    try {
      const body = rulePayload(draft.value);
      const issue = ruleIssue(body);
      if (issue) {
        tab.value = issue[0];
        message.warning(issue[1]);
        return;
      }
      if (!extra.validate()) {
        tab.value = '规则版本';
        return;
      }
      if (!active(ticket) || !editable.value) return;
      const retain = capture(() => ticket === sequence && isCurrentSession(session) && open.value);
      const id = (await rulesApi.create(extra.attach(body), { sessionSnapshot: session }))?.data;
      if (ticket !== sequence || !isCurrentSession(session)) return false;
      message.success('新版本已保存，请试算后再发布');
      emit('reloadList', id);
      return await retain(() => refreshVersion(ticket, id));
    } catch (error) {
      if (active(ticket)) failWrite(error);
    } finally {
      saving.value = false;
    }
  }
  async function run(action: Action) {
    const row = current.value;
    if (!row || busy.value || !active(sequence) || !canRun(action)) return;
    saving.value = true;
    const ticket = sequence;
    try {
      const note = reason.value.trim();
      if (!note) return message.warning('请填写操作依据');
      const simulate = action === 'trial' && canSimulate.value;
      if (simulate && scoreIssue(scores.value)) return message.warning('试算分值须在 0 至 10 之间，最多一位小数');
      const values = simulate ? Object.fromEntries(Object.entries(scores.value).filter((pair): pair is [string, string] => !!pair[1])) : {};
      if (action !== 'trial') {
        const confirmed = await new Promise<boolean>((resolve) => {
          Modal.confirm({
            title: action === 'publish' ? '确认发布此版本？' : '确认按当前版本重算？',
            content: '本操作将重新计算适用组合的等级，历史单据不变。请确认已复核试算结果和审批依据。',
            okText: action === 'publish' ? '发布' : '重算',
            cancelText: '取消',
            onOk: () => {
              resolve(true);
            },
            onCancel: () => {
              resolve(false);
            },
            afterClose: () => resolve(false),
          });
        });
        if (!confirmed) return;
      }
      if (!active(ticket) || !canRun(action) || current.value !== row) return;
      const retain = capture(() => ticket === sequence && isCurrentSession(session) && open.value);
      const { data } = await rulesApi[action](
        { id: row.id, version: row.version, reason: note, ...(Object.keys(values).length ? { scores: values } : {}) },
        { sessionSnapshot: session }
      );
      if (ticket !== sequence || !isCurrentSession(session)) return;
      if (action === 'trial') {
        if (!active(ticket)) return;
        result.value = data;
        await nextTick();
        panel.value?.resetChanges();
      } else {
        const label = action === 'publish' ? '版本已发布' : '重算完成';
        message.success(label);
        emit('reloadList', row.id);
        await retain(() => refreshVersion(ticket, row.id, data), label);
      }
    } catch (error) {
      if (!active(ticket)) return;
      if (action === 'trial') errorReporter.captureError(error);
      else failWrite(error);
    } finally {
      saving.value = false;
    }
  }
  defineExpose({ showModal, requestClose, open, busy });
</script>
<style scoped>
  .rule-sections {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap);
    min-width: 0;
  }
  .rule-grid,
  .score-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(212px, 100%), 1fr));
    gap: 0 16px;
  }
  .score-grid {
    grid-template-columns: repeat(auto-fit, minmax(min(144px, 100%), 1fr));
    row-gap: 12px;
  }
  .rule-grid :deep(.ant-input-number),
  .rule-grid :deep(.ant-picker),
  .score-grid :deep(.ant-input-number) {
    width: 100%;
  }
  .score-grid label {
    display: grid;
    gap: 6px;
    overflow-wrap: anywhere;
  }
  .rule-sections :deep(.ant-table-cell) {
    overflow-wrap: anywhere;
  }
</style>
