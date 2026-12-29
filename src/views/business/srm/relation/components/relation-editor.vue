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
    :save-changes="canSave && !uploading ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="failed" type="error" :message="failed" show-icon />
      <div v-else-if="!loading" class="basic-form">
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

        <a-descriptions v-if="change" bordered size="small" :column="1">
          <a-descriptions-item v-if="changeView('number')" label="申请单号">{{ change.number || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('archiveId')" label="供方">{{ change.archiveName || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('categoryIds')" label="申请分类">{{ change.categoryPath || '—' }}</a-descriptions-item>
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
          <a-descriptions-item v-if="changeView('replacementId') && change.replacementPath" label="替代主要分类">{{
            change.replacementPath
          }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('approverId') && names" label="处理人">{{ change.approverName || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('impact')" label="业务影响">{{ change.impact || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('reason')" label="申请原因">{{ change.reason || '—' }}</a-descriptions-item>
          <a-descriptions-item v-if="changeView('attachmentId') && change.attachment" label="附件"
            ><FilePreview :file-list="[change.attachment]" :content-reader="readAttachment"
          /></a-descriptions-item>
          <a-descriptions-item v-if="changeView('opinion') && change.opinion" label="审批意见">{{ change.opinion }}</a-descriptions-item>
        </a-descriptions>
        <a-alert v-if="hint" show-icon :message="hint" :type="warning ? 'warning' : 'info'" />
        <a-form v-if="action && row" layout="vertical" :model="draft" :disabled="saving">
          <a-form-item v-if="action === 'ADD'" label="追加分类" name="categoryIds" required>
            <CategorySelect
              v-model:value="draft.categoryIds"
              multiple
              :exclude-ids="excluded"
              :main-name="archiveType === 'FACTORY' ? '加工厂' : archiveType === 'SUPPLIER' ? '原料厂' : undefined"
              :disabled="saving"
            />
          </a-form-item>
          <a-form-item v-if="action === 'STATE'" label="目标状态" name="targetState" required>
            <EnumSelect
              v-model:value="draft.targetState"
              enum-name="SRM_RELATION_STATE_ENUM"
              :disabled-option="[row.cooperationState]"
              :disabled="saving"
            />
          </a-form-item>
          <a-form-item v-if="action === 'TRANSFER'" label="接手人" name="targetOwnerId" required>
            <CommonSelect
              v-model:value="draft.targetOwnerId"
              type="user"
              :exclude-values="row.ownerId ? [row.ownerId, user.id] : [user.id]"
              :disabled="saving"
            />
          </a-form-item>
          <a-form-item v-if="action === 'REMOVE' && row.primaryFlag" label="替代主要分类" name="replacementId" required>
            <a-radio-group v-model:value="draft.replacementId">
              <a-radio v-for="item in candidates" :key="item.id" :value="item.id">{{ item.categoryPath }}</a-radio>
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
              <a-radio value="APPROVED">{{ change?.action === 'TRANSFER' ? '同意接手' : '批准' }}</a-radio>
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
        <a-popconfirm v-if="mayWithdraw" title="确认撤回本次申请？" ok-text="撤回" cancel-text="取消" @confirm="withdraw">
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
  import type { Decision, RelationMode, RelationVO, RelationChangeVO } from '/@/api/business/srm/relation/relation-model';
  import {
    actionIssue,
    buildChange,
    canDecide,
    canReference,
    canSeePath,
    canSeeGrade,
    type ChangeDraft,
  } from '/@/views/business/srm/relation/change';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import '/@/components/business/product/catalog.less';

  const props = defineProps<{ id: Id; mode: RelationMode; archiveType?: 'SUPPLIER' | 'FACTORY'; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ close: []; reloadList: [] }>();
  const user = useUserStore();
  const action = props.mode === 'DETAIL' || props.mode === 'CHANGE' ? undefined : props.mode;
  const title = action ? SRM_RELATION_ACTION_ENUM[action].desc : props.mode === 'CHANGE' ? '变更与审批' : '供货组合详情';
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
  const row = shallowRef<RelationVO>();
  const change = shallowRef<RelationChangeVO>();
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
  const mayDecide = computed(() => !!change.value && canDecide(user, change.value));
  const mayWithdraw = computed(
    () =>
      change.value?.canWithdraw === true && change.value.status === 'PENDING' && changeView('status') && user.hasPermission('srm:relation:withdraw')
  );
  const editable = computed(
    () => !!row.value && (action ? !actionIssue(user, action, row.value) : user.hasPermission('srm:relation:update') && row.value.enabled === true)
  );
  const canSave = computed(() => !loading.value && !failed.value && (mayDecide.value || (editable.value && (!!action || extra.writable.value))));
  const saveLabel = action ? '提交申请' : props.mode === 'CHANGE' ? '提交处理结果' : '保存';
  const canUpload = computed(() => user.hasPermission('support:file:upload') && user.canEditField('srmRelationChangeCreate', 'attachmentId'));
  function setFiles(next: UploadPreviewFile[]) {
    if (!current() || !canUpload.value) return;
    files.value = [...next];
    draft.value.attachmentId = next[0]?.id;
  }
  const audit = computed(() => {
    const detail = change.value ?? row.value;
    if (!detail || action) return [];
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
  const delegated = computed(() => action === 'TRANSFER' && row.value?.ownerId !== user.id);
  const stateImpact = {
    ELIMINATED: '已淘汰的组合不能新增选用，十项评分将归零，未决改分终止。其他分类不受影响。',
    PAUSED: '暂停后不能新增选用，冻结未结评估并保留已有分数。旧单履约另行核对。',
    LIMITED: '限制合作仍可选用，候选置底，选用须记录原因。',
    FORMAL: '进入正式合作后，将重新记录本次合作的起始时间。尚无人工评分时进入首次评估。',
  };
  const state = computed(() => draft.value.targetState ?? change.value?.targetState);
  const warning = computed(() => action === 'REMOVE' || action === 'RESTORE' || ['ELIMINATED', 'PAUSED', 'LIMITED'].includes(state.value ?? ''));
  const hint = computed(() => {
    const target = state.value;
    if (target && Object.hasOwn(stateImpact, target)) return stateImpact[target as keyof typeof stateImpact];
    if (mayDecide.value && change.value?.action === 'TRANSFER') return '同意后，你将成为该分类的维护人，并接手未完成的评估任务。';
    switch (action) {
      case 'ADD':
        return '一次最多追加 50 个分类，审批通过后列为其他分类。已解除的分类请从历史组合恢复。';
      case 'PRIMARY':
        return '原主要分类将自动转为其他分类，各分类保留自己的评分与等级。';
      case 'REMOVE':
        return '审批通过后停止该分类的新关联，保留历史。请检查在途、未结审批和物料引用。';
      case 'RESTORE':
        return '请核对解除前的合作状态与等级，重新关联须按当前规则复核。';
      case 'TRANSFER':
        return delegated.value
          ? '仅原维护人离职时可代为发起。接手人在「供应商待办」同意后，该分类及未完成的评估任务一并移交。'
          : '接手人在「供应商待办」同意后，该分类及未完成的评估任务一并移交。';
      case 'STATE':
        return '正式合作或限制、暂停、淘汰及其恢复需要负责人审批，其他授权变更提交后可能立即生效。';
      default:
        return '';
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
          if (data.archiveId && (action === 'ADD' || (action === 'REMOVE' && data.primaryFlag))) {
            const result = await relationApi.archive(data.archiveId);
            if (!current()) return;
            siblings.value = result.data.filter((s) => s.archiveId === data.archiveId);
          }
          if (changeView('impact') && ['STATE', 'REMOVE', 'RESTORE'].includes(action)) {
            const result = await relationApi.impact(data.id);
            if (!current()) return;
            impact.value = result.data.impact || '';
          }
          await extra.load(undefined, undefined, false, undefined, editable.value);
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
  async function submit(withdrawing: boolean) {
    if (saving.value || uploading.value || !current() || (withdrawing ? !mayWithdraw.value : !canSave.value)) return;
    saving.value = true;
    try {
      const item = row.value;
      const request = change.value;
      if (request) {
        const position = { id: request.id, version: request.version };
        if (withdrawing) await relationApi.withdraw(position, config);
        else {
          const decision = draft.value.decision;
          const opinion = draft.value.opinion?.trim();
          if (!decision || !opinion) return message.warning('请选择处理结果并填写审批意见');
          const operation = request.action === 'TRANSFER' ? relationApi.accept : relationApi.decide;
          await operation({ ...position, decision, opinion }, config);
        }
      } else if (item) {
        if (!extra.validate()) return;
        if (action) {
          const body = buildChange(user, action, item, draft.value, siblings.value);
          if (typeof body === 'string') return message.warning(body);
          await relationApi.apply(extra.attach(body), config);
        } else {
          if (!extra.dirty.value) return message.info('没有需要保存的修改');
          await relationApi.update(extra.attach({ id: item.id, version: item.version }), config);
        }
      } else return;
      if (!current()) return;
      message.success(withdrawing ? '已撤回' : action ? '已提交，请在变更与审批中查看结果' : request ? '已处理' : '已保存');
      await close();
      emit('reloadList');
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (code == null || code === 30004 || code === 30038 || code === 30039) {
        await close();
        emit('reloadList');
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
  .basic-form {
    overflow-wrap: anywhere;
  }
  .basic-form :deep(.ant-radio-wrapper) {
    margin-bottom: 8px;
  }
</style>
