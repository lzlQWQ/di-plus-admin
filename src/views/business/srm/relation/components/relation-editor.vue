<template>
  <RecordPanel
    ref="panel"
    v-model:open="open"
    :title="title"
    :dialog-width="840"
    :navigation="action ? undefined : navigation"
    :draft="tracked"
    :change-labels="labels"
    :busy="saving || uploading"
    :tracking-ready="!loading && !failed"
    :save-label="saveLabel"
    :save-changes="!action && mode !== 'CHANGE' && (canSave && !uploading) ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading" :tip="loading ? '正在加载' + title : undefined">
      <div v-if="loading" class="relation-loading" role="status" :aria-label="'正在加载' + title" />
      <a-alert v-else-if="failed" type="error" :message="failed" show-icon />
      <div v-else class="basic-form">
        <div v-if="(change || row) && linkedColumns.length" class="reference">{{ referenceText(linkedColumns, (change || row)!) }}</div>
        <a-descriptions v-if="row" bordered size="small" :column="{ xs: 1, sm: 1, md: 2 }">
          <a-descriptions-item v-if="view('archiveId')" label="供方">{{
            [canReference(user, archiveType, true) && row.archiveCode, row.archiveName].filter(Boolean).join(' · ') || '—'
          }}</a-descriptions-item>
          <template v-if="action !== 'ADD'">
            <a-descriptions-item v-if="view('categoryId')" label="分类路径">{{ row.categoryPath || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('primaryFlag')" label="分类属性">{{
              row.primaryFlag == null ? '—' : row.primaryFlag ? '主要分类' : '其他分类'
            }}</a-descriptions-item>
            <a-descriptions-item v-if="view('enabled')" label="关联状态">{{
              row.enabled == null ? '—' : row.enabled ? '有效' : '已解除'
            }}</a-descriptions-item>
            <a-descriptions-item v-if="view('cooperationState')" label="合作状态">
              <EnumTag v-if="row.cooperationState" enum-name="SRM_RELATION_STATE_ENUM" :value="row.cooperationState" />
              <span v-else>状态缺失，请发起状态变更核实</span>
            </a-descriptions-item>
            <a-descriptions-item v-if="view('effectiveGrade')" label="生效等级">{{ row.effectiveGrade || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('ownerId') && names" label="维护人">{{ row.ownerName || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('stateTime')" label="状态生效时间">{{ row.stateTime || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('formalRound')" label="正式合作次数">{{ row.formalRound ?? '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('formalTime')" label="本次正式合作起始">{{ row.formalTime || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('removedTime') && row.removedTime" label="解除时间">{{ row.removedTime }}</a-descriptions-item>
          </template>
          <a-descriptions-item v-if="changeView('impact') && impact" label="未结业务影响">{{ impact }}</a-descriptions-item>
        </a-descriptions>

        <a-descriptions v-if="change" bordered size="small" :column="{ xs: 1, sm: 1, md: 2 }">
          <a-descriptions-item v-if="changeView('number')" label="申请单号">{{ change.number || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('archiveId')" label="供方">{{ change.archiveName || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('categoryIds')" label="申请分类" :span="2">{{ change.categoryPath || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('action')" label="变更类型"
            ><EnumTag enum-name="SRM_RELATION_ACTION_ENUM" :value="change.action"
          /></a-descriptions-item>
          <a-descriptions-item v-if="changeView('status')" label="审批状态"
            ><EnumTag enum-name="SRM_RELATION_STATUS_ENUM" :value="change.status"
          /></a-descriptions-item>
          <a-descriptions-item v-if="changeView('previousState') && change.previousState" label="原合作状态"
            ><EnumTag enum-name="SRM_RELATION_STATE_ENUM" :value="change.previousState"
          /></a-descriptions-item>
          <a-descriptions-item v-if="changeView('targetState') && change.targetState" label="目标状态"
            ><EnumTag enum-name="SRM_RELATION_STATE_ENUM" :value="change.targetState"
          /></a-descriptions-item>
          <a-descriptions-item v-if="changeView('previousOwnerId') && names && change.previousOwnerName" label="原维护人">{{
            change.previousOwnerName
          }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('targetOwnerId') && names && change.targetOwnerName" label="接手人">{{
            change.targetOwnerName
          }}</a-descriptions-item>
          <a-descriptions-item
            v-if="changeView('replacementId') && change.action === 'STATE' && change.replacementPath && changeView('categoryIds') && change.replacementPath === change.categoryPath"
            label="供货属性"
          >
            <a-tag color="processing">本申请分类转为主要分类</a-tag>
          </a-descriptions-item>
          <a-descriptions-item
            v-else-if="changeView('replacementId') && change.replacementPath"
            :span="2"
            :label="change.action === 'STATE' ? '申请转主分类' : '替代主要分类'"
          >
            {{ change.replacementPath }}
          </a-descriptions-item>
          <a-descriptions-item v-if="changeView('approverId') && names" label="处理人">{{ change.approverName || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('impact')" label="业务影响" :span="2">{{ change.impact || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('reason')" label="申请原因" :span="2">{{ change.reason || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('attachmentId') && change.attachment" label="附件"
            ><FilePreview :file-list="[change.attachment]" :content-reader="readAttachment"
          /></a-descriptions-item>
          <a-descriptions-item v-if="changeView('opinion') && change.opinion" label="审批意见" :span="2">{{ change.opinion }}</a-descriptions-item>
        </a-descriptions>
        <a-alert v-if="hint" show-icon :message="hint" :type="warning ? 'warning' : 'info'" />
        <a-form v-if="action && row" layout="vertical" :model="draft" :disabled="saving" :class="{ 'with-promotion': action === 'STATE' && canPromote(user, row) }">
          <a-form-item v-if="action === 'ADD'" label="追加分类" name="categoryIds" required>
            <CategorySelect
              v-model:value="draft.categoryIds"
              multiple
              :reference-enabled="changeView('categoryIds')"
              :exclude-ids="excluded"
              :main-name="archiveType === 'FACTORY' ? '加工厂' : archiveType === 'SUPPLIER' ? '原料厂' : undefined"
              :disabled="saving"
            />
          </a-form-item>
          <a-form-item v-if="action === 'STATE'" label="目标状态" name="targetState" :required="!draft.promotePrimary || !row.cooperationState">
            <EnumSelect
              v-model:value="draft.targetState"
              enum-name="SRM_RELATION_STATE_ENUM"
              :disabled-option="draft.promotePrimary ? [] : [row.cooperationState]"
              :placeholder="draft.promotePrimary && row.cooperationState ? '留空保持当前合作状态' : '请选择目标状态'"
              :disabled="saving"
            />
          </a-form-item>
          <a-form-item v-if="action === 'STATE' && canPromote(user, row)" label="供货属性" name="promotePrimary">
            <a-checkbox v-model:checked="draft.promotePrimary">同时设为主要分类</a-checkbox>
            <div v-if="draft.promotePrimary" class="promotion-hint">目标状态可保持不变。审批通过后，原主要分类转为其他分类。仅切换主次时保留各分类评分。</div>
          </a-form-item>
          <a-form-item v-if="action === 'TRANSFER'" label="接手人" name="targetOwnerId" required>
            <CommonSelect
              v-model:value="draft.targetOwnerId"
              type="user"
              :exclude-values="excludedOwners"
              :disabled="saving"
            />
          </a-form-item>
          <a-form-item v-if="action === 'REMOVE' && row.primaryFlag" label="替代主要分类" name="replacementId" required>
            <a-radio-group v-model:value="draft.replacementId">
              <a-radio v-for="item in candidates" :key="item.id" :value="item.id">
                {{ item.categoryPath }}
                <span v-if="candidateValues(item.id)" class="reference">{{ candidateValues(item.id) }}</span>
                <span v-if="categoryValues(item.categoryId)" class="reference">{{ categoryValues(item.categoryId) }}</span>
              </a-radio>
            </a-radio-group>
            <a-alert v-if="!candidates.length" type="warning" message="没有可替代的有效分类。不能解除最后一个分类，请先追加其他分类或核对权限。" />
          </a-form-item>
          <a-form-item v-if="action === 'RESTORE'" name="confirmed">
            <a-checkbox v-model:checked="draft.confirmed">已核对历史信息，确认重新关联并按当前规则复核</a-checkbox>
          </a-form-item>
          <a-form-item label="申请原因" name="reason" required>
            <a-textarea
              v-model:value="draft.reason"
              :rows="3"
              :maxlength="500"
              show-count
              :placeholder="delegated ? '请说明原维护人离职情况和代发原因' : '请说明变更原因'"
            />
          </a-form-item>
          <a-form-item v-if="user.canViewField('srmRelationChangeCreate', 'attachmentId')" label="申请附件" name="attachmentId">
            <FileUpload
              v-if="canUpload"
              :disabled="saving"
              list-type="text"
              :folder="FILE_FOLDER_TYPE_ENUM.PARTNER_ARCHIVE.value"
              :default-file-list="files"
              :max-size="10"
              :max-upload-size="1"
              accept=".pdf,.jpg,.jpeg,.png"
              @pending="uploading = $event"
              @change="setFiles"
            />
            <a-typography-text v-else type="danger">【无修改权限】请检查附件填写或上传权限</a-typography-text>
          </a-form-item>
        </a-form>
        <InlineFields :disabled="saving || !editable" :unsaved="!!panel?.dirty" />
        <a-descriptions v-if="audit.length" size="small" :column="{ xs: 1, sm: 1, md: 2 }">
          <a-descriptions-item v-for="entry in audit" :key="entry.key" :label="entry.label">{{ entry.value || '—' }}</a-descriptions-item>
        </a-descriptions>
        <a-form v-if="mayDecide" layout="vertical" :model="draft" :disabled="saving">
          <a-form-item label="处理结果" name="decision" required>
            <a-radio-group v-model:value="draft.decision">
              <a-radio value="APPROVED" :disabled="supplyBlocked">{{ change?.action === 'TRANSFER' ? (change.adminTrial ? '确认移交' : '同意接手') : '批准' }}</a-radio>
              <a-radio value="RETURNED">退回</a-radio>
              <a-radio value="REJECTED">驳回</a-radio>
            </a-radio-group>
          </a-form-item>
          <a-form-item label="审批意见" name="opinion" required><a-textarea v-model:value="draft.opinion" :rows="3" :maxlength="500" /></a-form-item>
        </a-form>
      </div>
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="saving || uploading" @click="requestClose">{{ canSave ? '取消' : '关闭' }}</a-button>
        <a-button v-if="canSave" type="primary" :loading="saving" :disabled="uploading || noReplacement" @click="save">{{ saveLabel }}</a-button>
        <template v-if="!failed && row && mode === 'DETAIL' && allowActions">
          <a-button
            v-for="item in actions"
            :key="item.value"
            :danger="item.value === 'REMOVE'"
            :disabled="saving || loading || !!item.issue"
            :title="item.issue"
            @click="row && !actionIssue(user, item.value, row) && emit('startAction', row, item.value)"
            >{{ item.desc }}</a-button
          >
        </template>
        <a-popconfirm v-if="!failed && mayWithdraw" title="确认撤回本次申请？" ok-text="撤回" cancel-text="取消" @confirm="withdraw">
          <a-button danger :disabled="saving">撤回申请</a-button>
        </a-popconfirm>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { SRM_RELATION_ACTION_ENUM } from '/@/constants/business/srm/relation/relation-const';
  import CategorySelect from '/@/views/business/srm/directory/components/category-select.vue';
  import { relationApi } from '/@/api/business/srm/relation/relation-api';
  import type { Decision, RelationAction, RelationMode, RelationVO, RelationChangeVO } from '/@/api/business/srm/relation/relation-model';
  import { referenceText, useIdReferences } from '/@/components/business/srm/references';
  import { useRelationReferences } from '../references';
  import {
    actionIssue,
    buildChange,
    relationActions,
    canDecide,
    canPromote,
    canReference,
    canSeePath,
    canSeeGrade,
    type ChangeDraft,
  } from '/@/views/business/srm/relation/change';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { readSaved, useSaveReceipt } from '../../retained';
  import '/@/components/business/product/catalog.less';

  const props = defineProps<{ id: Id; mode: RelationMode; archiveType?: 'SUPPLIER' | 'FACTORY'; navigation?: RecordNavigation; allowActions?: boolean;
    supplyBlocked?: boolean }>();
  const emit = defineEmits<{ close: []; reloadList: []; startAction: [row: RelationVO, action: RelationAction] }>();
  const user = useUserStore();
  const action = props.mode === 'DETAIL' || props.mode === 'CHANGE' ? undefined : props.mode;
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const session = captureSession();
  const config = { sessionSnapshot: session };
  let active = true;
  onBeforeUnmount(() => {
    active = false;
  });
  const current = () => active && isCurrentSession(session) && user.permissionsReady && user.hasPermission('srm:relation:query');
  const view = (key: string) =>
    user.canViewField('srmRelation', key) && (key !== 'categoryId' || canSeePath(user)) && (key !== 'effectiveGrade' || canSeeGrade(user));
  const changeView = (key: string) =>
    user.canViewField('srmRelationChange', key) && (!['categoryIds', 'replacementId'].includes(key) || canSeePath(user));
  const names = computed(() => user.canViewField('systemUser', 'realName'));
  const open = ref(true);
  async function close() {
    open.value = false;
    await nextTick();
    emit('close');
  }
  const loading = ref(true);
  const saving = ref(false);
  const uploading = ref(false);
  const failed = ref('');
  const { capture } = useSaveReceipt(panel, failed);
  const row = shallowRef<RelationVO>();
  const actions = computed(() => relationActions(user, row.value));
  const change = shallowRef<RelationChangeVO>();
  const title = computed(() => change.value || props.mode === 'CHANGE' ? '变更与审批' : action ? SRM_RELATION_ACTION_ENUM[action].desc : '供货组合详情');
  const siblings = shallowRef<RelationVO[]>([]);
  const impact = ref('');
  const files = shallowRef<UploadPreviewFile[]>([]);
  async function readAttachment() {
    if (!current() || !changeView('attachmentId') || !change.value?.attachment) throw new Error('请刷新后核对附件权限');
    return relationApi.attachment(change.value.id, config);
  }
  const draft = ref<ChangeDraft & { opinion?: string; decision?: Decision }>({});
  const labels = {
    categoryIds: '追加分类',
    replacementId: '替代主要分类',
    targetState: '目标状态',
    promotePrimary: '同时设为主要分类',
    targetOwnerId: '接手人',
    reason: '申请原因',
    confirmed: '恢复确认',
    attachmentId: '申请附件',
    decision: '处理结果',
    opinion: '审批意见',
    extensions: '动态字段',
  };
  const extra = useInlineFields(props.mode === 'DETAIL' ? 'srmRelation' : 'srmRelationChange');
  const tracked = computed(() => ({ ...draft.value, extensions: extra.patch.value }));
  // 退回、驳回、撤回都不改变供货组合，仍核验申请节点及各操作权。
  const mayDecide = computed(() => !!change.value && canDecide(user, change.value));
  const mayWithdraw = computed(
    () =>
      change.value?.canWithdraw === true && change.value.status === 'PENDING' && changeView('status') && user.hasPermission('srm:relation:withdraw')
  );
  const editable = computed(
    () => !props.supplyBlocked && !!row.value && (action ? !actionIssue(user, action, row.value) : user.hasPermission('srm:relation:update') && row.value.enabled === true)
  );
  const canSave = computed(() => !loading.value && !failed.value && (mayDecide.value || (editable.value && (!!action || extra.writable.value))));
  const immediate = action && !['STATE', 'TRANSFER'].includes(action);
  const saveLabel = computed(() => change.value ? '提交处理结果' : action ? (immediate ? '确认变更' : '提交申请') : '保存');
  const canUpload = computed(() => user.hasPermission('support:file:upload') && user.canEditField('srmRelationChangeCreate', 'attachmentId'));
  function setFiles(next: UploadPreviewFile[]) {
    if (!current() || !canUpload.value) return;
    files.value = [...next];
    draft.value.attachmentId = next[0]?.id;
  }
  const audit = computed(() => {
    const detail = change.value ?? row.value;
    if (!detail || (action && !change.value)) return [];
    const allow = change.value ? changeView : view;
    return [
      { key: 'createBy', label: '创建人', value: detail.createByName },
      { key: 'createTime', label: '创建时间', value: detail.createTime },
      { key: 'updateBy', label: '更新人', value: detail.updateByName },
      { key: 'updateTime', label: '更新时间', value: detail.updateTime },
    ].filter((entry) => allow(entry.key));
  });
  const excluded = computed(() => siblings.value.flatMap((s) => (s.categoryId ? [s.categoryId] : [])));
  const candidates = computed(() =>
    view('categoryId') ? siblings.value.filter((s) => s.id !== props.id && s.enabled && s.primaryFlag === false && s.categoryPath) : []
  );
  const noReplacement = computed(() => action === 'REMOVE' && row.value?.primaryFlag && !candidates.value.length);
  const mayRead = () => current() && open.value && !loading.value && !failed.value;
  const linkedColumns = useRelationReferences({
    rows: () => (change.value ? [change.value] : row.value ? [row.value] : []),
    changes: () => !!change.value, type: () => props.archiveType, view: 'detail', enabled: mayRead,
    field: (key) => change.value ? changeView(key) : view(key) && (key !== 'categoryId' || action !== 'ADD'),
  });
  const mayReplace = () => mayRead() && action === 'REMOVE' && !!row.value?.primaryFlag && changeView('replacementId') && view('categoryId');
  const candidateValues = useIdReferences({
    source: 'srmRelation', slot: 'replacement', label: '供货组合', enabled: mayReplace, ids: () => candidates.value.map((item) => item.id),
  });
  const categoryValues = useIdReferences({
    source: 'srmDirectory', slot: 'replacementCategory', label: '供货分类', enabled: mayReplace,
    ids: () => candidates.value.flatMap((item) => item.categoryId ? [item.categoryId] : []),
  });
  const delegated = computed(() => action === 'TRANSFER' && row.value?.ownerId !== user.id);
  const excludedOwners = computed(() => {
    const ids: Id[] = row.value?.ownerId ? [row.value.ownerId] : [];
    if (!row.value?.adminTrial) ids.push(user.id);
    return ids;
  });
  const stateImpact = {
    ELIMINATED: '已淘汰的组合不能新增选用，十项评分将归零，未决改分终止。其他分类不受影响。',
    PAUSED: '暂停后不能新增选用，冻结未结评估并保留已有分数。旧单履约另行核对。',
    LIMITED: '限制合作仍可选用，候选置底，选用须记录原因。',
    FORMAL: '进入正式合作后，将重新记录本次合作的起始时间。尚无人工评分时进入首次评估。',
  };
  const state = computed(() => draft.value.targetState ?? change.value?.targetState);
  const warning = computed(() => action === 'REMOVE' || action === 'RESTORE' || ['ELIMINATED', 'PAUSED', 'LIMITED'].includes(state.value ?? ''));
  const hint = computed(() => {
    if (props.supplyBlocked && mayDecide.value) return '当前供方暂不能变更组合，可退回或驳回申请。';
    if (props.supplyBlocked && row.value) return '当前供方暂不能变更组合。';
    const prior = row.value?.cooperationState ?? change.value?.previousState;
    const target = prior === state.value ? undefined : state.value;
    const impact = target && Object.hasOwn(stateImpact, target) ? stateImpact[target as keyof typeof stateImpact] : '';
    if (mayDecide.value && change.value?.action === 'TRANSFER') {
      return change.value.adminTrial
        ? '开发环境演练。确认后，该分类和未完成的评估任务将实际转给所选接手人。'
        : '同意后，你将成为该分类的维护人，并接手未完成的评估任务。';
    }
    switch (change.value ? undefined : action) {
      case 'ADD':
        return '确认后立即追加为其他分类，每次最多 50 个。已解除的分类请从历史组合恢复。';
      case 'PRIMARY':
        return '确认后立即切换主要分类。原主要分类转为其他分类，各分类保留自己的评分与等级。';
      case 'REMOVE':
        return '确认后立即停止该分类的新关联，保留历史。请检查在途、未结审批和物料引用。';
      case 'RESTORE':
        return '确认后立即恢复该分类的历史组合和评分，等级按当前规则重新计算。';
      case 'TRANSFER':
        if (row.value?.adminTrial) return '开发环境演练。提交后由你在「变更与审批」确认接手，确认后将实际更换维护人并移交未完成的评估任务。';
        return delegated.value
          ? '仅原维护人离职时可代为发起。接手人在「供应商待办」同意后，该分类及未完成的评估任务一并移交。'
          : '接手人在「供应商待办」同意后，该分类及未完成的评估任务一并移交。';
      case 'STATE':
        return (row.value?.adminTrial ? '开发环境演练。提交后由你在「变更与审批」办理审批。' : '由发起人所在部门的负责人审批。两中心指定审批人发起时，由本人审批。') + impact;
      default:
        if (
          change.value?.action === 'STATE' &&
          change.value.replacementPath &&
          !target &&
          changeView('replacementId') &&
          changeView('previousState') &&
          changeView('targetState')
        ) {
          return '本次仅切换主要分类，保留各分类原评分和合作状态。';
        }
        return (mayDecide.value && change.value?.adminTrial ? '开发环境演练。批准后将实际更新该分类的合作状态。' : '') + impact;
    }
  });
  async function load() {
    if (!current()) return;
    try {
      if (props.mode === 'CHANGE') {
        const { data } = await relationApi.change(props.id);
        if (!current()) return;
        change.value = data;
        await extra.load(data.id, data.version, false, data, false);
      } else {
        const { data } = await relationApi.queryDetail(props.id);
        if (!current()) return;
        row.value = data;
        if (action) {
          const issue = actionIssue(user, action, data);
          if (issue) {
            failed.value = issue;
            return;
          }
          // 本次动作的来源权限已核验，同档候选、业务影响和扩展字段可以并行读取。
          const [archive, usage] = await Promise.all([
            data.archiveId && (action === 'ADD' || (action === 'REMOVE' && data.primaryFlag)) ? relationApi.archive(data.archiveId) : undefined,
            changeView('impact') && ['STATE', 'REMOVE', 'RESTORE'].includes(action) ? relationApi.impact(data.id) : undefined,
            extra.load(undefined, undefined, false, undefined, editable.value),
          ]);
          if (!current()) return;
          if (archive) siblings.value = archive.data.filter((s) => s.archiveId === data.archiveId);
          impact.value = usage?.data.impact || '';
        } else await extra.load(data.id, data.version, false, data, editable.value);
      }
    } catch (error) {
      if (current() && !isStaleSessionError(error)) {
        failed.value = '详情加载失败，请关闭后重新核对';
        errorReporter.captureError(error);
      }
    } finally {
      if (active) loading.value = false;
    }
  }
  function save() {
    return submit(false);
  }
  function withdraw() {
    return submit(true);
  }
  async function refreshSaved(item: RelationVO, id?: Id) {
    const valid = () => current() && open.value && row.value === item;
    if (!valid()) return false;
    if (action) {
      const submitted = await readSaved(id, relationApi.change);
      if (!submitted || !valid() || (submitted.action && submitted.action !== action) ||
          (submitted.archiveId && item.archiveId && submitted.archiveId !== item.archiveId) ||
          (action !== 'ADD' && submitted.relationId && submitted.relationId !== item.id)) return false;
      await extra.load(submitted.id, submitted.version, false, submitted, false, true);
      if (!valid() || !extra.ready.value || extra.problem.value) return false;
      change.value = submitted;
      row.value = undefined;
      files.value = [];
      draft.value = {};
    } else {
      const detail = await readSaved(item.id, relationApi.queryDetail, item.version);
      if (!detail || !valid() || (detail.archiveId && item.archiveId && detail.archiveId !== item.archiveId)) return false;
      row.value = detail;
      await extra.load(detail.id, detail.version, false, detail, editable.value, true);
      if (!current() || !open.value || row.value !== detail || !extra.ready.value || extra.problem.value) return false;
    }
    return true;
  }
  async function submit(withdrawing: boolean) {
    if (saving.value || uploading.value || failed.value || !open.value || !current() || (withdrawing ? !mayWithdraw.value : !canSave.value)) return;
    saving.value = true;
    try {
      const item = row.value;
      const request = change.value;
      const retain = capture(() => active && open.value && isCurrentSession(session));
      let id: Id | undefined;
      if (request) {
        const position = { id: request.id, version: request.version };
        if (withdrawing) await relationApi.withdraw(position, config);
        else {
          const decision = draft.value.decision;
          const opinion = draft.value.opinion?.trim();
          if (!decision || !opinion) return message.warning('请选择处理结果并填写审批意见');
          if (decision === 'APPROVED' && props.supplyBlocked) return message.warning('当前供方暂不能变更组合，请核对供货资格');
          const operation = request.action === 'TRANSFER' ? relationApi.accept : relationApi.decide;
          await operation({ ...position, decision, opinion }, config);
        }
      } else if (item) {
        if (!extra.validate()) return;
        if (action) {
          const body = buildChange(user, action, item, draft.value, siblings.value);
          if (typeof body === 'string') return message.warning(body);
          id = (await relationApi.apply(extra.attach(body), config))?.data;
        } else {
          if (!extra.dirty.value) return message.info('没有需要保存的修改');
          await relationApi.update(extra.attach({ id: item.id, version: item.version }), config);
        }
      } else return;
      if (!active || !open.value || !isCurrentSession(session)) return false;
      const label = request ? (withdrawing ? '已撤回' : '已处理') : immediate ? '分类变更已生效' : action ? '申请已提交' : '已保存';
      message.success(label);
      // close 会卸载当前编辑器，卸载之后发出的重载事件不会再送到父表。
      emit('reloadList');
      if (item && !request) return await retain(() => refreshSaved(item, id), label);
      await close();
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (code == null || code === 30004 || code === 30038 || code === 30039) {
        message.warning('处理结果待核实，请刷新「变更与审批」确认后再操作');
        emit('reloadList');
        failed.value = '处理结果待核实，请关闭后从列表核对。';
      }
    } finally {
      saving.value = false;
    }
  }
  async function requestClose() {
    return panel.value?.requestClose() ?? false;
  }
  defineExpose({ load, requestClose, saving });
</script>

<style scoped lang="less">
  .reference {
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  .relation-loading {
    min-height: 160px;
  }
  .promotion-hint {
    margin-top: 4px;
    color: var(--ant-color-text-secondary);
  }
  .basic-form {
    overflow-wrap: anywhere;
    :deep(.ant-descriptions-bordered .ant-descriptions-item-label) {
      width: 9em;
    }
    :deep(.ant-form-item:last-child) {
      margin-bottom: 0;
    }
  }
  @container record-window (min-width: 740px) {
    .basic-form :deep(.ant-descriptions-bordered table) {
      table-layout: fixed;
    }
    .basic-form :deep(.ant-descriptions-bordered .ant-descriptions-item-label) {
      width: 10.5em;
    }
    .with-promotion {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: 16px;
      > :nth-child(n+3) {
        grid-column: 1 / -1;
      }
    }
  }
  .basic-form :deep(.ant-radio-wrapper) {
    margin-bottom: 8px;
  }
</style>
