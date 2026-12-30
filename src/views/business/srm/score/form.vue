<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :title="title"
    :navigation="blocked ? undefined : navigation"
    :tracking-ready="!loading"
    :busy="busy || confirming"
    :draft="draft"
    :save-changes="canSubmit && preview ? submit : undefined"
    save-label="提交评估"
    :change-labels="{ items: '项目分值及说明', remark: '评价备注', extensions: '动态字段', opinion: '办理意见' }"
    @close="close"
  >
    <a-skeleton v-if="loading" active />
    <a-alert v-else-if="blocked" type="warning" show-icon :message="blocked" />
    <div v-else-if="record" ref="sheet" class="score-sheet">
      <a-card size="small" :bordered="false">
        <a-collapse v-model:active-key="expanded" ghost>
          <a-collapse-panel key="info">
            <template #header>
              <a-space wrap>
                <strong v-if="view('archiveName')">{{ record.archiveName }}</strong>
                <span v-if="view('categoryName')">{{ record.categoryName }}</span>
                <a-tag v-if="result && view('effectiveGrade') && result.effectiveGrade" color="blue">{{ result.effectiveGrade }} 级</a-tag>
                <a-tag v-if="application && view('status') && application.status">{{ statuses[application.status]?.desc }}</a-tag>
              </a-space>
            </template>
            <div v-if="linkedColumns.length" class="facts">
              <span v-for="column in linkedColumns" :key="column.key">{{ column.title }} <b>{{ column.companyDisplay(record) }}</b></span>
            </div>
            <div class="facts">
              <span v-for="field in facts" :key="field.key"
                >{{ field.label }} <b>{{ field.text }}</b></span
              >
            </div>
            <a-space wrap>
              <a-button v-if="view('ruleId') && record.ruleId && canRules" @click="openRule(record.ruleId)">查看规则</a-button>
              <template v-if="result && can('submit')">
                <a-button
                  v-for="c in authorized"
                  :key="c"
                  :type="center === c ? 'primary' : 'default'"
                  :disabled="busy || !!unavailable(c)"
                  :title="unavailable(c)"
                  @click="begin(c)"
                >
                  {{ centers[c].desc }}{{ result.pendingCenters?.includes(c) ? '审批中' : '评分' }}
                </a-button>
              </template>
            </a-space>
            <a-alert v-if="result && notice" type="info" show-icon :message="notice" />
            <p v-else-if="result && !center && authorized.length > 1" class="muted">
              选择本次评分中心。开发中心和供应链中心分别提交，由各自的指定审批人办理。
            </p>
            <a-alert
              v-if="restartStatus"
              type="warning"
              show-icon
              :message="'评分' + statuses[restartStatus].desc + '，原评分仍然有效。' + (canRestart ? '重新评分将读取最新档案，另建申请。' : '')"
              :description="view('opinion') && application?.opinion ? '办理意见 ' + application.opinion : undefined"
            />
          </a-collapse-panel>
        </a-collapse>
      </a-card>
      <a-card size="small" :bordered="false">
        <a-tabs v-model:active-key="tab" @change="switchTab">
          <a-tab-pane v-if="result" key="result" tab="当前评分">
            <RecordSection title="生效结果" :hint="view('gradeSource') && result.gradeSource ? gradeSources[result.gradeSource] : undefined">
              <div class="facts">
                <span v-if="view('totalScore')"
                  >综合分 <b>{{ displayDecimal(result.totalScore) }}</b></span
                >
                <span v-if="view('autoGrade')"
                  >自动等级 <b>{{ result.autoGrade || '—' }}</b></span
                >
                <span v-if="view('effectiveGrade')"
                  >生效等级 <b>{{ result.effectiveGrade || '—' }}</b></span
                >
                <span v-if="view('effectiveTime')">生效时间 {{ result.effectiveTime || '—' }}</span>
              </div>
              <a-alert v-if="view('gradeReason') && result.gradeReason" type="info" show-icon :message="result.gradeReason" />
              <ScoreBreakdown :row="result" />
            </RecordSection>
          </a-tab-pane>
          <a-tab-pane v-if="center || application" key="score" :tab="application ? '评分申请' : '本次评分'">
            <RecordSection
              v-if="view('items')"
              :title="lineTitle"
              :hint="lineHint"
            >
              <template #meta><RowSettings group="items" :disabled="busy || dirty" /></template>
              <a-alert v-if="center && !manual" type="info" message="首次评分须重新核实每一项，原分仅供参考。" show-icon />
              <p v-if="center" class="muted">已填写 {{ filled }} / {{ lines.length }} 项，试算后请核对结果和审批去向。</p>
              <div v-for="(item, index) in lines" :key="item.id ?? item.code ?? index" class="score-line" :data-line="index" data-change-field="items">
                <div>
                  <a-space wrap>
                    <strong v-if="view('name')">{{ item.name }}</strong>
                    <span v-if="view('code')" class="muted">{{ item.code }}</span>
                    <a-tag v-if="view('required') && item.required" color="orange">必评</a-tag>
                  </a-space>
                  <p v-if="view('description')">{{ item.description }}</p>
                  <a-space wrap>
                    <span v-if="view('weight') && item.weight != null">权重 {{ displayDecimal(item.weight) }}%</span>
                    <span v-if="view('oldScore')">原分 {{ displayDecimal(item.oldScore) }}</span>
                    <span v-if="view('weight') && view('score')">贡献 {{ contributions[index] }}</span>
                    <ScoreEvidence
                      v-if="user.hasPermission('srm:evidence:query') && view('relationId') && view('code')"
                      :relation-id="record.relationId"
                      :archive-name="view('archiveName') ? record.archiveName : undefined"
                      :category-name="view('categoryName') ? record.categoryName : undefined"
                      :item-code="item.code"
                      :item-name="view('name') ? item.name : undefined"
                    />
                  </a-space>
                </div>
                <div v-if="center" class="entry">
                  <a-input
                    v-if="view('score')"
                    v-model:value="item.score"
                    inputmode="decimal"
                    placeholder="0 至 10 分"
                    :aria-label="label(item, index) + '本次分值'"
                    :disabled="busy || !canSubmit"
                  />
                  <template v-if="createView('reason')">
                    <a-textarea
                      v-model:value="item.reason"
                      :maxlength="500"
                      :auto-size="{ minRows: 1, maxRows: 4 }"
                      :aria-label="label(item, index) + '评分说明'"
                      placeholder="评分说明，改分必填"
                      :disabled="busy || !canSubmit || !write('reason')"
                    />
                    <span v-if="!write('reason')" class="error">【无修改权限】</span>
                  </template>
                  <span v-if="(validated || item.score) && scoreError(item, manual)" class="error">{{ scoreError(item, manual) }}</span>
                </div>
                <div v-else>
                  <b v-if="view('score')">申请分 {{ displayDecimal(item.score) }}</b>
                  <p v-if="view('reason') && item.reason">说明 {{ item.reason }}</p>
                </div>
                <RowFields group="items" :row="item" :editable="canSubmit && !busy" />
              </div>
            </RecordSection>
            <div v-if="center && createView('remark')" data-change-field="remark">
              <label
                >本中心评价备注
                <a-textarea v-model:value="remark" :maxlength="1000" :rows="2" :disabled="!write('remark') || busy || !canSubmit" />
              </label>
              <span v-if="!write('remark')" class="error">【无修改权限】</span>
            </div>
            <p v-if="view('remark') && application?.remark">本中心评价备注 {{ application.remark }}</p>
            <InlineFields :unsaved="dirty" :disabled="busy || !canSubmit" />
            <div v-if="estimate" ref="estimateBlock">
              <RecordSection child :title="application ? '申请时试算' : '本次试算'">
                <a-alert v-if="routing" type="info" show-icon :message="routing" />
                <div class="facts">
                  <span v-for="field in differences" :key="field.label"
                    >{{ field.label }} <b>{{ field.before }}</b></span
                  >
                </div>
                <template v-if="application?.needConfirm && canApprove && !supplyBlocked">
                  <a-alert type="warning" message="另一中心已更新，请核对最新试算后再批准。" show-icon />
                  <div class="facts">
                    <span v-for="field in differences" :key="field.label"
                      >{{ field.label }} {{ field.before }} → <b>{{ field.after }}</b></span
                    >
                  </div>
                </template>
              </RecordSection>
            </div>
          </a-tab-pane>
          <a-tab-pane v-if="result && can('history')" key="history" tab="评分历史">
            <a-skeleton v-if="historyLoading" active />
            <a-alert v-else-if="historyError" message="评分历史加载失败，请重新打开核对" type="error" />
            <a-empty v-else-if="!history?.length" description="暂无评分历史" />
            <a-collapse v-else accordion>
              <a-collapse-panel v-for="entry in history" :key="entry.id">
                <template #header>
                  <a-space wrap>
                    <span>版本 {{ entry.version }}</span>
                    <span v-if="view('operation') && entry.operation">{{ scoreOperations[entry.operation] ?? entry.operation }}</span>
                    <span v-if="view('effectiveTime')">{{ entry.effectiveTime }}</span>
                    <span v-if="view('totalScore')">综合 {{ displayDecimal(entry.totalScore) }}</span>
                    <a-tag v-if="view('effectiveGrade')">{{ entry.effectiveGrade || '—' }}</a-tag>
                  </a-space>
                </template>
                <p v-if="view('categoryName')">{{ entry.categoryName }}</p>
                <p v-if="historyColumns.length">{{ referenceText(historyColumns, entry) }}</p>
                <p v-if="view('gradeReason')">{{ entry.gradeReason }}</p>
                <ScoreBreakdown :row="entry" />
                <a-space wrap>
                  <a-button v-if="view('applicationId') && entry.applicationId" @click="showApplication(entry.applicationId)">查看来源申请</a-button>
                  <a-button v-if="view('ruleId') && entry.ruleId && canRules" @click="openRule(entry.ruleId)">查看当时规则</a-button>
                </a-space>
              </a-collapse-panel>
            </a-collapse>
          </a-tab-pane>
        </a-tabs>
      </a-card>
      <a-card v-if="application && !restartStatus && view('opinion') && (application.opinion || canAct)" size="small" :bordered="false">
        <a-alert
          v-if="canAct && editOpinion && canReturnOrReject && !canApprove"
          type="info"
          show-icon
          message="当前申请不能批准，仍可退回或驳回。已生效的评分保持不变。"
        />
        <label v-if="canAct" data-change-field="opinion"
          >办理意见
          <a-textarea
            v-model:value="opinion"
            :maxlength="500"
            :rows="2"
            :disabled="busy || !editOpinion"
            placeholder="请填写审批意见、退回修改要求、撤回或改派原因"
          />
          <span v-if="!editOpinion" class="error">【无修改权限】</span>
        </label>
        <p v-else>办理意见 {{ application.opinion }}</p>
      </a-card>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy || confirming" @click="requestClose">{{ blocked || (!center && !canAct) ? '关闭' : '取消' }}</a-button>
        <a-button v-if="canRestart && !blocked" type="primary" :disabled="busy" @click="restart">按最新档案重新评分</a-button>
        <template v-if="canSubmit">
          <a-button :loading="previewing" :disabled="busy" @click="calculate">试算</a-button>
          <a-button type="primary" :disabled="busy || !preview" :title="preview ? '' : '请先试算并核对预计等级'" :loading="saving" @click="submit"
            >提交评估</a-button
          >
          <span v-if="preview">{{ summary }}</span>
        </template>
        <template v-if="canAct && editOpinion">
          <a-button v-if="canWithdraw" danger :disabled="busy" @click="ask('WITHDRAWN')">撤回</a-button>
          <a-button v-if="canReassign" :disabled="busy" @click="ask('REASSIGN')">改派审批人</a-button>
          <template v-if="canReturnOrReject">
            <a-button :disabled="busy" @click="ask('RETURNED')">退回</a-button>
            <a-button danger :disabled="busy" @click="ask('REJECTED')">驳回</a-button>
          </template>
          <a-button v-if="canApprove" type="primary" :disabled="busy || !canConfirm" :title="approvalIssue" @click="ask('APPROVED')">批准</a-button>
        </template>
      </a-space>
    </template>
  </RecordPanel>
  <a-modal :open="confirming" :title="actionTitle" :closable="!busy" :mask-closable="false" @cancel="!busy && (decision = undefined)">
    <template v-if="decision === 'APPROVED' && application?.needConfirm">
      <a-alert type="warning" show-icon message="另一中心版本已变化，批准将按最新试算生效。" />
      <p v-for="field in differences" :key="field.label">
        {{ field.label }} {{ field.before }} → <b>{{ field.after }}</b>
      </p>
      <a-checkbox v-model:checked="confirmed" :disabled="busy">我已核对试算差异</a-checkbox>
    </template>
    <p v-else-if="decision === 'REASSIGN'">将待审申请改派给本评分中心当前指定的审批人，并记录本次改派原因。</p>
    <p v-else-if="decision === 'RETURNED'">退回后保留本次申请和修改意见，满足评分条件后可重新发起。当前生效评分不变。</p>
    <p v-else-if="decision === 'REJECTED' || decision === 'WITHDRAWN'">本次申请将结束，当前生效评分不变。</p>
    <p v-else-if="decision === 'APPROVED'">批准后，本中心分值将生效，并重新计算综合分和等级。</p>
    <p v-else>确认后将记录本次办理意见。</p>
    <template #footer>
      <div style="text-align: left">
        <a-space>
          <a-button :disabled="busy" @click="decision = undefined">取消</a-button>
          <a-button type="primary" :disabled="!decision || !mayDecide(decision) || (needsCheck && !confirmed)" :loading="saving" @click="decide">确定</a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
  <RuleForm v-if="canRules && isOpen && view('ruleId')" ref="rules" readonly />
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { referenceText, useEvaluationReferences } from '/@/components/business/srm/references';
  import type { Id } from '/@/types/id';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import {
    SRM_SCORE_CENTER_ENUM as centers,
    SRM_SCORE_STATUS_ENUM as statuses,
    gradeSources,
    scoreOperations,
  } from '/@/constants/business/srm/score/score-const';
  import { SRM_RELATION_STATE_ENUM as states } from '/@/constants/business/srm/relation/relation-const';
  import { scoreApi } from '/@/api/business/srm/score/score-api';
  import {
    contribution,
    scoreDraftItems,
    scoreError,
    type Score,
    type Application,
    type Center,
    type Decision,
    type ScoreItem,
    type ScoreDraft,
  } from '/@/api/business/srm/score/score-model';
  import { scoreHintFor } from '/@/views/business/srm/score/score-hint';
  import ScoreBreakdown from '/@/views/business/srm/score/components/score-breakdown.vue';
  import ScoreEvidence from '/@/views/business/srm/evidence/form.vue';
  import { readSaved, useSaveReceipt } from '../retained';
  const RuleForm = defineAsyncComponent(() => import('/@/views/business/srm/rules/form.vue'));
  const props = defineProps<{ navigation?: RecordNavigation; supplyBlocked?: boolean }>();
  const emit = defineEmits(['reloadList']);
  const panel = shallowRef<InstanceType<typeof RecordPanel>>(),
    rules = shallowRef<InstanceType<typeof RuleForm>>();
  const user = useUserStore(),
    extra = useInlineFields('srmScore'),
    columns = useRowColumns(extra.design);
  // 新评和批准会改变评分。既有申请的其他办理动作继续核对节点、意见字段和真实操作权。
  const can = (action: string) => (!props.supplyBlocked || action !== 'submit') &&
    user.permissionsReady && user.hasPermission('srm:score:' + action);
  const view = (k: string) =>
    user.canViewField('srmScore', k) && (!['applicantName', 'approverName'].includes(k) || user.canViewField('systemUser', 'realName'));
  const write = (k: string) => user.canEditField('srmScoreCreate', k);
  const createView = (k: string) => user.canViewField('srmScoreCreate', k);
  const canRules = computed(() => user.hasPermission('srm:rules:query'));
  function openRule(id: Id) {
    if (canRules.value && view('ruleId')) rules.value?.showModal(id);
  }
  const isOpen = ref(false),
    loading = ref(false),
    saving = ref(false),
    previewing = ref(false);
  const result = shallowRef<Score>(),
    application = shallowRef<Application>(),
    preview = shallowRef<Application>();
  const history = shallowRef<Score[]>(),
    historyLoading = ref(false),
    historyError = ref(false);
  const lines = ref<ScoreItem[]>([]),
    remark = ref(''),
    center = ref<Center>(),
    opinion = ref(''),
    blocked = ref(''),
    validated = ref(false);
  type Action = Decision | 'WITHDRAWN' | 'REASSIGN';
  const { capture } = useSaveReceipt(panel, blocked);
  const decision = ref<Action>(),
    confirmed = ref(false);
  const tab = ref('result'),
    expanded = ref(['info']);
  const estimate = computed(() => preview.value ?? application.value);
  const record = computed(() => result.value ?? application.value);
  const showReferences = () => isOpen.value && !blocked.value && !loading.value && can('query');
  const linkedColumns = useEvaluationReferences<Score | Application>({
    rows: () => record.value ? [record.value] : [], view: 'detail',
    mode: () => application.value ? 'application' : 'score', field: view,
    enabled: () => showReferences() && !!record.value && expanded.value.includes('info'),
  });
  const historyColumns = useEvaluationReferences<Score>({
    rows: () => history.value ?? [], view: 'detail', mode: 'score', field: view,
    enabled: () => showReferences() && !!result.value && can('history') && tab.value === 'history' && !historyLoading.value && !historyError.value,
  });
  const sheet = shallowRef<HTMLElement>();
  const restartStatus = computed(() => {
    const status = view('status') ? application.value?.status : undefined;
    return status === 'RETURNED' || status === 'REJECTED' || status === 'WITHDRAWN' ? status : undefined;
  });
  const canRestart = computed(
    () =>
      !!restartStatus.value &&
      can('submit') &&
      can('query') &&
      view('center') &&
      view('relationId') &&
      !!application.value?.relationId &&
      !!application.value.center
  );
  const lineTitle = computed(() => {
    const branch = center.value ?? application.value?.center;
    return view('center') && branch ? centers[branch].desc + '评分明细' : '评分明细';
  });
  const filled = computed(() => lines.value.filter((item) => item.score?.trim()).length);
  const contributions = computed(() => {
    // 审批快照的 7.20 和录入值 7.2 等价。只读试算去除尾零，不改变用户输入和提交时的精度校验。
    const items = application.value
      ? lines.value.map((line) => ({ ...line, score: line.score == null ? line.score : displayDecimal(line.score) }))
      : lines.value;
    return items.map((item) => contribution(item, items));
  });
  const lineHint = computed(() => {
    if (!center.value) return;
    const rule = center.value === 'DEV' ? '开发中心四项均须填写。' : '必评项须填写，其他未验证项请留空。';
    return rule + '明确评为零请填写 0。贡献按本中心已评分项目的权重归一。';
  });
  const routing = computed(() => {
    const draft = preview.value;
    if (!draft || !center.value || !view('center')) return '';
    const branch = centers[center.value].desc;
    const target = (view('approverName') && draft.approverName) || '指定审批人';
    const next = draft.canApprove && can('approve') && view('status') ? '提交后可在「待我审批」继续办理。' : '审批通过后生效。';
    return branch + '评分 → ' + target + '。' + next;
  });
  const busy = computed(() => loading.value || saving.value || previewing.value);
  const title = computed(() => (application.value ? '评分申请与审批' : center.value ? centers[center.value].desc + '评分' : '分类评分档案'));
  const authorized = computed(() => (view('center') ? result.value?.allowedCenters ?? [] : []));
  const manual = computed(() => (center.value === 'DEV' ? result.value?.devManual : result.value?.supplyManual) === true);
  const notice = computed(() => {
    const row = result.value;
    if (!row) return '';
    if (props.supplyBlocked) return '当前供方暂不能发起评分。';
    if (!can('submit')) return '当前账号没有发起评分权限，仅可查阅评分档案。';
    const required = { relationId: '供货组合', center: '评分中心', items: '评分项目', score: '分值' };
    const missing = Object.entries(required)
      .filter(([k]) => !write(k) || !view(k))
      .map(([, v]) => v);
    if (!view('code')) missing.push('项目编码');
    if (!view('ruleId')) missing.push('规则版本');
    if (missing.length) return '缺少查看或新增权限，请核对' + missing.join('、');
    return scoreHintFor(row, view);
  });
  function unavailable(c: Center) {
    if (notice.value) return notice.value;
    if (result.value?.pendingCenters?.includes(c)) return '该中心已有在审评分申请';
    if (!authorized.value.includes(c)) return '未获本中心评分授权';
    if (!view(c === 'DEV' ? 'devManual' : 'supplyManual')) return '缺少本中心评分进度查看权';
    return '';
  }
  const canSubmit = computed(() => !!center.value && can('submit') && can('query') && !blocked.value && !unavailable(center.value));
  const label = (item: ScoreItem, index: number) => (view('name') && item.name) || '第 ' + (index + 1) + ' 项';
  const draft = computed(() => ({
    items: lines.value,
    remark: remark.value,
    extensions: center.value ? extra.patch.value : undefined,
    opinion: opinion.value,
  }));
  const dirty = computed(() => !!panel.value?.dirty);
  const editOpinion = computed(() => view('opinion') && user.canEditField('srmScore', 'opinion'));
  const canApprove = computed(() => can('approve') && application.value?.canApprove === true);
  const canReturnOrReject = computed(() => can('approve') && application.value?.canReturnOrReject === true);
  const approvalIssue = computed(() => {
    if (props.supplyBlocked) return '当前供方暂不能批准评分，请核对供货资格';
    return ['items', 'code', 'score', 'oldScore', 'devScore', 'supplyScore', 'totalScore', 'effectiveGrade', 'ruleId', 'center'].every(view)
      ? '' : '缺少核对分值或等级的查看权';
  });
  const canConfirm = computed(() => !approvalIssue.value);
  const canWithdraw = computed(() => can('withdraw') && !!application.value?.canWithdraw);
  const canReassign = computed(() => can('reassign') && !!application.value?.canReassign);
  const canAct = computed(() =>
    can('query') && !blocked.value && (canApprove.value || canReturnOrReject.value || canWithdraw.value || canReassign.value)
  );
  const confirming = computed(() => !!decision.value);
  const needsCheck = computed(() => decision.value === 'APPROVED' && !!application.value?.needConfirm);
  const actions = { APPROVED: '批准', REJECTED: '驳回', RETURNED: '退回', WITHDRAWN: '撤回', REASSIGN: '改派' };
  const actionTitle = computed(() => (decision.value ? '确认' + actions[decision.value] + '评分申请？' : ''));
  const facts = computed(() => {
    const row = result.value,
      app = estimate.value;
    const data: [string, string, string | number | undefined][] = [
      ['cooperationState', '合作状态', states[row?.cooperationState as keyof typeof states]?.desc],
      ['primaryFlag', '供货属性', row?.primaryFlag == null ? undefined : row.primaryFlag ? '主要分类' : '其他分类'],
      ['ruleId', '规则版本', record.value?.ruleId],
      ['applicationNo', '申请编号', app?.applicationNo],
      ['applicationType', '申请类型', app?.applicationType === 'FIRST' ? '首次评分' : app?.applicationType === 'REVIEW' ? '复评' : undefined],
      ['center', '评分中心', app?.center ? centers[app.center]?.desc : undefined],
      ['applicantName', '申请人', app?.applicantName],
      ['departmentName', '申请部门', app?.departmentName],
      ['createTime', '申请时间', app?.createTime],
      ['approverName', '审批人', app?.approverName],
      ['centerVersion', '本中心原版本', app?.centerVersion],
      ['decisionTime', '办理时间', app?.decisionTime],
    ];
    return data.filter(([k, , v]) => view(k) && v != null).map(([key, label, text]) => ({ key, label, text }));
  });
  const differences = computed(() => {
    const a = estimate.value;
    const data: [string, string, unknown, unknown][] = [
      ['devScore', '开发分', a?.devScore, a?.currentDevScore],
      ['supplyScore', '供应链分', a?.supplyScore, a?.currentSupplyScore],
      ['totalScore', '综合分', a?.totalScore, a?.currentTotalScore],
      ['effectiveGrade', '预计等级', a?.effectiveGrade, a?.currentGrade],
      ['otherVersion', '另一中心版本', a?.otherVersion, a?.currentOtherVersion],
    ];
    return data.filter(([k]) => view(k)).map(([, label, before, after]) => ({ label, before: displayDecimal(before), after: displayDecimal(after) }));
  });
  const summary = computed(() =>
    differences.value
      .filter((x) => ['综合分', '预计等级'].includes(x.label))
      .map((x) => x.label + ' ' + x.before)
      .join(' · ')
  );
  watch(
    draft,
    () => {
      preview.value = undefined;
    },
    { deep: true, flush: 'sync' }
  );
  let generation = 0;
  let openedSession = captureSession();
  const requestClose = () => panel.value?.requestClose() ?? true;
  function close() {
    ++generation;
    isOpen.value = loading.value = saving.value = previewing.value = historyLoading.value = historyError.value = validated.value = false;
    decision.value = center.value = undefined;
    result.value = application.value = preview.value = undefined;
    history.value = undefined;
    lines.value = [];
    opinion.value = remark.value = blocked.value = '';
    expanded.value = ['info'];
  }
  async function open(id: Id, kind: 'score' | 'application', target?: Center) {
    if (!id || busy.value || !can('query') || (isOpen.value && !(await requestClose()))) return;
    const key = ++generation,
      session = captureSession();
    openedSession = session;
    isOpen.value = loading.value = true;
    const active = () => key === generation && isCurrentSession(session) && can('query');
    try {
      if (kind === 'score') {
        const { data } = await scoreApi.queryDetail(id);
        if (!active()) return;
        if (data.relationId !== id) throw new Error('无法定位供货组合，请核对组合查看权限');
        result.value = data;
        tab.value = 'result';
        if (target) await begin(target);
      } else {
        const { data } = await scoreApi.application(id);
        if (!active()) return;
        if (data.id !== id) throw new Error('申请已变化，请重新查询');
        await fillApplication(data);
      }
    } catch (e) {
      if (!active()) return;
      close();
      errorReporter.captureError(e);
    } finally {
      if (key === generation) loading.value = false;
    }
  }
  const showModal = (relationId: Id, target?: Center) => open(relationId, 'score', target);
  const showApplication = (id: Id) => open(id, 'application');
  async function fillApplication(data: Application, keepDesigner = false) {
    center.value = decision.value = undefined;
    opinion.value = remark.value = '';
    preview.value = result.value = undefined;
    confirmed.value = validated.value = false;
    application.value = data;
    tab.value = 'score';
    lines.value = view('items') ? data.items ?? [] : [];
    await extra.load(data.id, data.version, false, data, false, keepDesigner);
  }
  async function restart() {
    const row = application.value;
    if (!canRestart.value || !row?.relationId || !row.center || busy.value) return;
    await showModal(row.relationId, row.center);
  }
  async function begin(c: Center) {
    const row = result.value;
    if (!row || !can('submit') || !can('query') || saving.value || previewing.value) return;
    const reason = unavailable(c);
    if (reason) {
      message.warning(reason);
      return;
    }
    if (center.value === c) {
      tab.value = 'score';
      return;
    }
    if (center.value) return showModal(row.relationId, c);
    const items = scoreDraftItems(row, c);
    if (items.length !== (c === 'DEV' ? 4 : 6) || items.some((i) => !i.code)) {
      message.warning('评分项目不完整，请核对规则与字段权限');
      return;
    }
    const key = generation;
    loading.value = true;
    try {
      center.value = c;
      lines.value = items;
      tab.value = 'score';
      await extra.load(undefined, undefined, false, undefined, true);
    } finally {
      if (key === generation) {
        loading.value = false;
        await nextTick();
        panel.value?.resetChanges();
      }
    }
  }
  async function switchTab(name: string | number) {
    const row = result.value;
    if (name !== 'history' || !row || history.value || historyLoading.value || !can('history') || !can('query')) return;
    const key = generation,
      session = captureSession();
    historyLoading.value = true;
    historyError.value = false;
    try {
      const { data } = await scoreApi.history(row.relationId);
      if (generation === key && isCurrentSession(session) && can('history')) history.value = data;
    } catch (e) {
      if (generation === key && isCurrentSession(session)) {
        historyError.value = true;
        errorReporter.captureError(e);
      }
    } finally {
      if (key === generation) historyLoading.value = false;
    }
  }

  function locateIssue(selector: string) {
    const key = generation;
    void nextTick(() => {
      if (key !== generation || busy.value) return;
      const input = sheet.value?.querySelector?.<HTMLElement>(selector);
      input?.scrollIntoView({ block: 'center' });
      input?.focus({ preventScroll: true });
    });
  }
  function payload(): ScoreDraft | undefined {
    const row = result.value,
      c = center.value;
    if (!canSubmit.value || !row?.ruleId || !c) return;
    validated.value = true;
    tab.value = 'score';
    for (const [index, item] of lines.value.entries()) {
      const issue = scoreError(item, manual.value);
      if (issue) {
        const control = scoreError(item, false) ? 'input' : 'textarea';
        locateIssue(`[data-line="${index}"] .entry ${control}`);
        message.warning(label(item, index) + '，' + issue);
        return;
      }
    }
    if (!extra.validate()) return;
    const missing = columns.missing({ items: lines.value }, undefined, (g) => g === 'items');
    if (missing) {
      message.warning(missing.message);
      return;
    }
    const items = lines.value.map((item) => {
      const entry: ScoreDraft['items'][number] = { code: item.code!, score: item.score?.trim() || null };
      if (write('reason') && item.reason?.trim()) entry.reason = item.reason.trim();
      columns.patch('items', item, undefined, entry);
      return entry;
    });
    const input: ScoreDraft = { relationId: row.relationId, ruleId: row.ruleId, version: row.version, center: c, items };
    if (write('remark') && remark.value.trim()) input.remark = remark.value.trim();
    return extra.attach(input);
  }
  async function calculate() {
    if (busy.value || !canSubmit.value) return;
    previewing.value = true;
    preview.value = undefined;
    const key = generation,
      session = captureSession();
    try {
      const input = payload();
      if (!input) return;
      const { data } = await scoreApi.preview(input);
      if (key !== generation || !isCurrentSession(session) || !canSubmit.value) return;
      preview.value = data;
      expanded.value = ['info'];
      await nextTick();
      estimateBlock.value?.scrollIntoView?.({ block: 'nearest' });
    } catch (e) {
      if (key === generation && isCurrentSession(session)) errorReporter.captureError(e);
    } finally {
      if (key === generation) previewing.value = false;
    }
  }
  const estimateBlock = ref<HTMLElement>();
  function mayDecide(action: Action) {
    if (!canAct.value || !editOpinion.value) return false;
    if (action === 'WITHDRAWN') return canWithdraw.value;
    if (action === 'REASSIGN') return canReassign.value;
    if (action === 'APPROVED') return canApprove.value && canConfirm.value;
    return (action === 'RETURNED' || action === 'REJECTED') && canReturnOrReject.value;
  }
  function ask(action: Action) {
    if (busy.value || !mayDecide(action)) return;
    if (!opinion.value.trim()) {
      locateIssue('[data-change-field="opinion"] textarea');
      message.warning('请填写办理意见');
      return;
    }
    confirmed.value = false;
    decision.value = action;
  }
  async function submit() {
    if (!preview.value || !canSubmit.value || busy.value) return;
    return save('submit');
  }
  async function decide() {
    if (!decision.value || busy.value || !mayDecide(decision.value) || (needsCheck.value && !confirmed.value)) return;
    await save(decision.value);
  }
  async function save(action: Action | 'submit') {
    if (!isOpen.value || !can('query') || !isCurrentSession(openedSession)) return false;
    saving.value = true;
    const key = generation,
      session = openedSession;
    let sent = false;
    try {
      let success = '';
      if (action === 'submit') {
        const input = payload();
        if (!input || !preview.value) return;
        const mine = preview.value.canApprove && can('approve') && view('status');
        const active = () => key === generation && isOpen.value && isCurrentSession(session);
        const retain = capture(active);
        sent = true;
        const id = (await scoreApi.submit(input))?.data;
        if (!active()) return false;
        message.success(mine ? '评分已提交，可在分类评分的「待我审批」继续办理' : '评分已提交审批');
        emit('reloadList', id);
        return await retain(async () => {
          if (!can('query')) return false;
          const data = await readSaved(id, scoreApi.application);
          if (!data || !active() || !can('query') || (data.relationId && data.relationId !== input.relationId) ||
              (data.center && data.center !== input.center)) return false;
          await fillApplication(data, true);
          return active() && can('query') && extra.ready.value && !extra.problem.value;
        }, '评分已提交');
      } else {
        const row = application.value;
        if (!row || !opinion.value.trim() || !mayDecide(action)) return;
        const data = { id: row.id, version: row.version, opinion: opinion.value.trim() };
        let response;
        if (action === 'REASSIGN') {
          sent = true;
          await scoreApi.reassign(data);
          success = '已改派至本评分中心指定的审批人';
        } else if (action === 'WITHDRAWN') {
          sent = true;
          response = await scoreApi.withdraw(data);
        } else {
          if (action === 'APPROVED' && (row.currentVersion == null || (row.needConfirm && !confirmed.value))) {
            message.warning('请重新打开申请并核对最新试算');
            return;
          }
          sent = true;
          response = await scoreApi.approve({ ...data, decision: action, confirmVersion: row.currentVersion });
        }
        if (response) success = '评分申请' + (statuses[response.data]?.desc ?? '已处理');
      }
      if (key !== generation || !isCurrentSession(session)) return;
      message.success(success);
      close();
      emit('reloadList');
    } catch (e) {
      if (key !== generation || !isCurrentSession(session)) return;
      errorReporter.captureError(e);
      decision.value = undefined;
      const { code } = readSaveFailure(e);
      if (sent && (!code || code === 30004)) blocked.value = '请求结果未知，请关闭窗口并刷新核对后再操作';
      else if ([30002, 30005, 30038].includes(code ?? 0)) blocked.value = '数据或权限已变化，请关闭后重新查询';
    } finally {
      if (key === generation) saving.value = false;
    }
  }
  watch(() => [user.loginStamp, user.permissionsReady, user.permissionVersion, user.fieldPermissionMap], close);
  onBeforeUnmount(close);
  defineExpose({ showModal, showApplication, requestClose, isOpen, busy, dirty });
</script>
<style scoped>
  .score-sheet {
    display: grid;
    min-width: 0;
    gap: var(--record-section-gap);
    background: var(--di-canvas);
    overflow-wrap: anywhere;
  }
  .facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
    gap: 10px 16px;
    margin: 0 0 12px;
  }
  .muted {
    color: var(--di-secondary);
  }
  .score-line {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(220px, 36%);
    gap: 12px;
    align-items: start;
    padding: 14px 0;
    border-bottom: 1px solid var(--di-line);
  }
  .score-line p {
    margin: 4px 0;
  }
  .entry {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  .error {
    color: var(--record-danger);
  }
  .score-sheet :deep(.ant-alert) {
    margin-block: 8px;
  }
  @container (max-width:580px) {
    .score-line {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
