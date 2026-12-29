<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="title"
    :dialog-width="1040"
    :navigation="navigation"
    :busy="busy"
    :tracking-ready="!loading && !blocked"
    :draft="tracked"
    :change-labels="labels"
    :save-changes="isRequest && !blocked ? submit : undefined"
    save-label="提交申请"
    @close="close"
  >
    <a-spin :spinning="loading">
      <template v-if="blocked">
        <a-alert type="warning" :message="blocked" show-icon />
        <template v-if="results.length && targets.length > 1">
          <div v-for="(item, i) in targets" :key="item.id" class="impact">{{ i + 1 }}. {{ identity(item) }} · {{ results[i] || '未执行' }}</div>
        </template>
      </template>
      <template v-else-if="!loading && open">
        <a-alert v-if="approvalWarning" type="warning" show-icon :message="approvalWarning" />
        <a-alert v-if="archiveReadonly" type="info" show-icon message="当前档案仅供查阅。请到「供方准入与变更」或「供应商待办」办理申请。" />
        <template v-if="application">
          <a-descriptions size="small" bordered :column="{ xs: 1, sm: 2, lg: 3 }">
            <a-descriptions-item v-if="changeView('number')" label="申请单号">{{ application.number }}</a-descriptions-item>
            <a-descriptions-item v-if="changeView('action')" label="申请类型"
              ><EnumTag enum-name="SRM_PROFILE_ACTION_ENUM" :value="application.action"
            /></a-descriptions-item>
            <a-descriptions-item v-if="changeView('status')" label="审批状态"
              ><EnumTag enum-name="SRM_PROFILE_STATUS_ENUM" :value="application.status"
            /></a-descriptions-item>
            <a-descriptions-item v-if="changeView('stage')" label="审批节点"
              ><EnumTag enum-name="SRM_PROFILE_STAGE_ENUM" :value="application.stage"
            /></a-descriptions-item>
            <a-descriptions-item v-if="changeView('createByName')" label="申请人">{{ application.createByName || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="changeView('approverName')" label="当前审批人">{{ application.approverName || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="changeView('createTime')" label="申请时间">{{ application.createTime }}</a-descriptions-item>
            <a-descriptions-item v-if="changeView('reason')" label="原因">{{ application.reason }}</a-descriptions-item>
            <a-descriptions-item v-if="changeView('opinion')" label="审批意见">{{ application.opinion || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="application.attachment && changeView('attachmentId') && has('proof')" label="附件">
              <FilePreview :file-list="[application.attachment]" />
            </a-descriptions-item>
          </a-descriptions>
          <ProfileSnapshot :archive-type="kind" :previous="application.previous" :proposed="application.proposed" compare />
          <ProfileFields resource="srmProfileChange" :record="application" :editable="false" />
          <a-form v-if="canDecide" :model="formModel" layout="vertical">
            <a-form-item label="本次审批意见" required name="opinion">
              <a-textarea v-model:value="opinion" :maxlength="1000" :disabled="saving" :rows="2" />
            </a-form-item>
          </a-form>
        </template>
        <template v-else-if="mode === 'DETAIL'">
          <ProfileSnapshot :archive-type="kind" :proposed="current" />
          <ProfileFields
            v-if="current?.version"
            ref="profileExtra"
            resource="srmProfile"
            :record="current"
            :editable="canUpdate"
            :disabled="saving"
          />
          <a-descriptions v-if="current && (view('createTime') || view('updateTime'))" size="small" bordered :column="{ xs: 1, sm: 2 }">
            <a-descriptions-item v-if="view('createTime')" label="创建时间">{{ current.createTime || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('updateTime')" label="更新时间">{{ current.updateTime || '—' }}</a-descriptions-item>
          </a-descriptions>
        </template>
        <a-form v-else-if="!archiveReadonly" :model="formModel" layout="vertical" :disabled="saving" class="profile-request">
          <template v-if="statusMode">
            <a-alert
              type="warning"
              show-icon
              :message="'所选 ' + targets.length + ' 家将逐家提交整档申请。请核对未结采购、欠款及待审批事项，清退不会删除历史结算。'"
            />
            <div v-for="(row, i) in targets" :key="row.id" class="impact">
              <strong>{{ i + 1 }}. {{ identity(row) }}</strong>
              <EnumTag v-if="sourceView('status')" enum-name="PARTNER_SUPPLIER_STATUS_ENUM" :value="row.status" />
              <span v-if="view('transitCount') && kind === 1">未结采购单 {{ row.transitCount ?? '待核对' }}</span>
              <span v-if="view('openPayableCount')">近五年未结应付单 {{ row.openPayableCount ?? '待核对' }}</span>
              <span v-if="view('pendingChangeCount')">未结组合申请 {{ row.pendingChangeCount ?? '待核对' }}</span>
              <span v-if="view('relationCount')">受影响组合 {{ row.relationCount ?? '待核对' }}</span>
              <FileUpload
                v-if="canAttach && targets.length > 1"
                list-type="text"
                :folder="folder"
                accept=".png,.jpg,.jpeg,.pdf"
                :max-size="10"
                :max-upload-size="1"
                :disabled="saving"
                button-text="上传本档附件"
                @pending="setPending('archive:' + row.id, $event)"
                @change="batchFiles[row.id] = $event[0]?.id"
              />
              <span>{{ results[i] }}</span>
            </div>
          </template>
          <template v-else>
            <a-alert
              v-if="current"
              show-icon
              type="info"
              :message="
                identity(current) + (view('relationCount') && current.relationCount != null ? ' · 影响 ' + current.relationCount + ' 个组合' : '')
              "
              :description="
                mode === 'ADMIT'
                  ? '沿用已有档案。请核对开票资料和主要分类。准入依次由第一总监、第二总监、财务审核人审批。'
                  : '审批通过后变更生效。基本资料和联系人请到原档案维护，分类调整请到供货组合与交接办理。'
              "
            />
            <a-alert v-else type="info" show-icon message="填写全称后可查重，已有档案请在列表选中后点击「关联准入」。准入依次由第一总监、第二总监、财务审核人审批。" />
            <a-tabs v-if="groups.length" v-model:active-key="tab">
              <a-tab-pane v-for="group in groups" :key="group.key" :tab="group.title" force-render>
                <div class="profile-grid">
                  <div v-for="field in group.fields" :key="field" :class="{ wide: long(field) }">
                    <a-form-item :name="['draft', field]" :data-change-field="field" :label="fieldLabels[field]" :required="required.includes(field)">
                      <EnumSelect
                        v-if="enumFor[field]"
                        :value="draft[field] ?? undefined"
                        :enum-name="enumFor[field]"
                        :hidden-option="field === 'supplyType' && kind === 1 ? ['FACTORY'] : []"
                        :disabled="!editable(field) || saving"
                        @update:value="setEnum(field, $event)"
                      />
                      <DecimalNumber
                        v-else-if="field === 'invoiceRate' || field === 'actualRate'"
                        v-model:value="draft[field]"
                        :min="0"
                        :max="100"
                        :disabled="!editable(field) || saving"
                        style="width: 100%"
                      />
                      <CommonSelect
                        v-else-if="(field === 'ownerId' || field === 'introducerId') && editable(field)"
                        type="user"
                        :value="draft[field] ?? undefined"
                        :disabled="saving"
                        placeholder="留空采用系统默认"
                        @update:value="draft[field] = Array.isArray($event) ? undefined : $event"
                      />
                      <span v-else-if="field === 'ownerId' || field === 'introducerId'">{{
                        (field === 'ownerId' ? current?.ownerName : current?.introducerName) || '—'
                      }}</span>
                      <template v-else-if="field === 'licenseFileId' || field === 'invoiceFileId'">
                        <FileUpload
                          v-if="editable(field)"
                          :default-file-list="files[field]"
                          list-type="text"
                          :folder="folder"
                          accept=".png,.jpg,.jpeg,.pdf"
                          :max-size="10"
                          :max-upload-size="1"
                          :disabled="saving"
                          @pending="setPending(field, $event)"
                          @change="setFile(field, $event)"
                        />
                        <FilePreview v-else :file-list="files[field]" />
                      </template>
                      <a-textarea
                        v-else-if="long(field)"
                        v-model:value="draft[field]"
                        :disabled="!editable(field) || saving"
                        :maxlength="limits[field] ?? 500"
                        :rows="2"
                      />
                      <a-input
                        v-else
                        v-model:value="draft[field]"
                        :disabled="!editable(field) || saving"
                        :maxlength="field === 'code' ? undefined : limits[field] ?? 100"
                        :placeholder="field === 'code' ? '留空自动生成' : field === 'website' ? 'https://' : undefined"
                      />
                      <div v-if="!editable(field) && field !== 'supplyType'" class="field-readonly-tip">【无修改权限】</div>
                      <div v-if="mode === 'CHANGE' && edited(field)" class="previous">原值 {{ previousValue(field) }}</div>
                    </a-form-item>
                  </div>
                </div>
                <a-alert
                  v-if="group.key === 'billing' && invoiceConflict"
                  type="warning"
                  show-icon
                  message="开票能力和票种或税点存在冲突，请财务核实。"
                />
                <template v-if="group.key === 'data' && isNew">
                  <a-button :loading="checking" :disabled="saving" @click="checkExisting">检索已有档案</a-button>
                  <a-alert v-if="checked && !matches.length" type="success" show-icon message="在有权查看的档案内未查到匹配项" />
                  <template v-if="matches.length">
                    <a-alert show-icon type="warning" message="发现相似档案，请检查是否重复。仅展示各检索条件的首屏匹配项。" />
                    <div v-for="item in matches" :key="item.id" class="impact">
                      {{ identity(item) }} <span v-if="sourceView('creditCode')">{{ item.creditCode }}</span>
                    </div>
                    <a-checkbox v-model:checked="confirmed">已核对，确需新建</a-checkbox>
                  </template>
                </template>
              </a-tab-pane>
              <a-tab-pane v-if="mode === 'ADMIT'" key="categories" tab="供货分类" force-render>
                <a-button v-if="!draft.supplyType" type="link" @click="tab = 'data'">请先到「供方资料」选择供货类型</a-button>
                <a-form-item label="供货分类" name="categoryIds" :rules="[{ required: true, type: 'array', min: 1, message: '请选择供货分类' }]">
                  <CategorySelect
                    :value="categoryIds"
                    multiple
                    :placeholder="draft.supplyType ? '可选择多个二级分类' : '未选择供货类型'"
                    :main-name="mainName"
                    :disabled="saving || !draft.supplyType"
                    @change="selectCategories"
                  />
                </a-form-item>
                <a-form-item label="主要分类（仅选一项）" required name="primaryCategoryId">
                  <span v-if="!selected.length" class="previous">选择供货分类后，在此指定主要分类</span>
                  <a-radio-group v-model:value="primaryCategoryId" :disabled="saving" class="primary-options">
                    <a-radio v-for="item in selected" :key="item.id" :value="item.id">{{
                      [item.mainName, item.firstName, item.name].filter(Boolean).join(' / ')
                    }}</a-radio>
                  </a-radio-group>
                </a-form-item>
              </a-tab-pane>
            </a-tabs>
            <ProfileFields ref="profileExtra" resource="srmProfile" :record="mode === 'CHANGE' ? current : undefined" editable :disabled="saving" />
          </template>
          <a-form-item label="申请原因" name="reason" required
            ><a-textarea v-model:value="reason" :maxlength="1000" :rows="2" placeholder="请说明本次申请的原因，供审批人核对"
          /></a-form-item>
          <a-form-item v-if="canAttach && targets.length <= 1" label="申请附件" name="attachmentId">
            <FileUpload
              list-type="text"
              :folder="folder"
              accept=".png,.jpg,.jpeg,.pdf"
              :max-size="10"
              :max-upload-size="1"
              :disabled="saving"
              @pending="setPending('attachmentId', $event)"
              @change="attachmentId = $event[0]?.id"
            />
          </a-form-item>
          <ProfileFields ref="changeExtra" resource="srmProfileChange" editable :disabled="saving" />
        </a-form>
      </template>
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">取消</a-button>
        <template v-if="!blocked && !loading">
          <a-button v-if="isRequest" type="primary" :loading="saving" :disabled="busy" @click="submit()"
            >提交{{ targets.length > 1 ? ' ' + targets.length + ' 家' : '' }}申请</a-button
          >
          <span v-if="pendingUploads.size" role="status">正在上传 {{ pendingUploads.size }} 份附件，请稍候</span>
          <a-button v-if="canUpdate" type="primary" :loading="saving" :disabled="!profileExtra?.dirty" @click="submit()">保存</a-button>
          <a-popconfirm v-if="canWithdraw" title="确认撤回这份申请？" @confirm="submit('WITHDRAW')"
            ><a-button :disabled="saving">撤回</a-button></a-popconfirm
          >
          <template v-if="canDecide">
            <a-button :disabled="saving" @click="submit('RETURNED')">退回</a-button>
            <a-button danger :disabled="saving" @click="submit('REJECTED')">驳回</a-button>
            <a-button type="primary" :loading="saving" @click="submit('APPROVED')">批准</a-button>
          </template>
        </template>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, reactive, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { profileApi } from '/@/api/business/srm/profile/profile-api';
  import { rulesApi } from '/@/api/business/srm/rules/rules-api';
  import { canViewSetting, settingLabels } from '/@/api/business/srm/rules/rules-model';
  import {
    archiveLabels,
    fieldLabels,
    profilePatch,
    checkedWebsite,
    admissionIssue,
    type Profile,
    type Application,
    type ApplicationDTO,
    type ArchiveType,
    type Action,
    type Decision,
    type Fields,
    type Field,
  } from '/@/api/business/srm/profile/profile-model';
  import type { DirectoryVO } from '/@/api/business/srm/directory/directory-model';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import CategorySelect from '/@/views/business/srm/directory/components/category-select.vue';
  import ProfileFields from '/@/views/business/srm/profile/components/profile-fields.vue';
  import ProfileSnapshot from '/@/views/business/srm/profile/components/profile-snapshot.vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { SRM_PROFILE_ACTION_ENUM, SRM_PROFILE_ABILITY_ENUM, SRM_PROFILE_KIND_ENUM } from '/@/constants/business/srm/profile/profile-const';
  import { PARTNER_SUPPLIER_STATUS_ENUM } from '/@/constants/business/partner/supplier/supplier-const';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  type Mode = Action | 'DETAIL' | 'APPLICATION';
  const props = defineProps<{ navigation?: RecordNavigation; archiveId?: Id }>();
  // 从父档案查看时只投影当前记录，避免审批、整档状态或扩展写入使父表草稿失效。
  const archiveReadonly = computed(() => props.archiveId !== undefined);
  const emit = defineEmits(['reloadList']);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const profileExtra = ref<InstanceType<typeof ProfileFields>>();
  const changeExtra = ref<InstanceType<typeof ProfileFields>>();
  const folder = FILE_FOLDER_TYPE_ENUM.PARTNER_ARCHIVE.value;
  const user = useUserStore();
  const open = ref(false),
    loading = ref(false),
    saving = ref(false),
    checking = ref(false);
  const pendingUploads = reactive(new Set<string>());
  const busy = computed(() => loading.value || saving.value || checking.value || pendingUploads.size > 0);
  function setPending(key: string, pending: boolean) {
    if (pending) pendingUploads.add(key);
    else pendingUploads.delete(key);
  }
  const kind = ref<ArchiveType>(1),
    mode = ref<Mode>('DETAIL'),
    tab = ref('data');
  const blocked = ref(''),
    opinion = ref(''),
    reason = ref('');
  const attachmentId = ref<Id>();
  const batchFiles = ref<Record<Id, Id | undefined>>({});
  const application = shallowRef<Application>();
  const targets = shallowRef<Profile[]>([]);
  const results = ref<string[]>([]);
  const current = computed(() => targets.value[0]);
  const draft = ref<Fields>({});
  const original = shallowRef<Fields>({});
  const selected = shallowRef<DirectoryVO[]>([]);
  const categoryIds = computed(() => selected.value.map((item) => item.id));
  const primaryCategoryId = ref<Id>();
  // 控件更新后 FormItem 会在同一事件中取值校验，直接引用各字段，避免读到上一次渲染的快照。
  const formModel = reactive({ draft, reason, opinion, attachmentId, categoryIds, primaryCategoryId });
  const files = ref<Partial<Record<Field, UploadPreviewFile[]>>>({});
  const matches = shallowRef<Profile[]>([]);
  const checked = ref(false),
    confirmed = ref(false);
  const isRequest = computed(() => !archiveReadonly.value && mode.value !== 'APPLICATION' && mode.value !== 'DETAIL');
  const isNew = computed(() => mode.value === 'ADMIT' && !current.value);
  const statusMode = computed(() => ['ENABLE', 'DISABLE', 'EXIT'].includes(mode.value));
  const labels = {
    ...fieldLabels,
    opinion: '审批意见',
    reason: '申请原因',
    attachmentId: '申请附件',
    batchFiles: '分档附件',
    categoryIds: '供货分类',
    primaryCategoryId: '主要分类',
    profileFields: '档案扩展',
    changeFields: '申请扩展',
  };
  const tracked = computed(() => ({
    ...draft.value,
    opinion: opinion.value,
    reason: reason.value,
    attachmentId: attachmentId.value,
    batchFiles: batchFiles.value,
    categoryIds: categoryIds.value,
    primaryCategoryId: primaryCategoryId.value,
    profileFields: profileExtra.value?.dirty || false,
    changeFields: changeExtra.value?.dirty || false,
  }));
  const title = computed(() => {
    const subject = kind.value === 1 ? '供应商' : '加工厂';
    if (mode.value === 'APPLICATION')
      return subject + '申请详情' + (changeView('number') && application.value?.number ? ' · ' + application.value.number : '');
    if (mode.value === 'DETAIL') return subject + '供货资料' + (current.value ? ' · ' + identity(current.value) : '');
    if (mode.value === 'ADMIT') return subject + (current.value ? '关联准入' : '新建准入');
    return subject + SRM_PROFILE_ACTION_ENUM[mode.value].desc + '申请';
  });
  const source = computed(() => (kind.value === 1 ? 'partnerSupplier' : 'partnerFactory'));
  const partner = (action: string) => user.hasPermission((kind.value === 1 ? 'partner:supplier:' : 'partner:factory:') + action);
  const sourceView = (field: string) => user.canViewField(source.value, field);
  const has = (action: string) => user.hasPermission('srm:profile:' + action);
  const view = (field: string) => user.canViewField('srmProfile', field);
  const changeView = (field: string) => user.canViewField('srmProfileChange', field);
  const requestEdit = (field: string) => changeView(field) && user.canEditField('srmProfileChangeCreate', field);
  const createEdit = (field: string) => view(field) && user.canEditField('srmProfileCreate', field);
  const canAttach = computed(() => requestEdit('attachmentId') && has('proof') && user.hasPermission('support:file:upload'));
  const canUpdate = computed(() => !archiveReadonly.value && mode.value === 'DETAIL' && !!current.value?.version && has('change'));
  const canWithdraw = computed(() => !archiveReadonly.value && application.value?.canWithdraw === true && has('withdraw'));
  const canDecide = computed(
    () =>
      !archiveReadonly.value &&
      application.value?.canDecide === true &&
      ['action', 'reason', 'stage', 'status'].every(changeView) &&
      partner('detail') &&
      !!application.value.stage &&
      has(application.value.stage === 'FINANCE' ? 'finance' : 'approve') &&
      user.canEditField('srmProfileChange', 'opinion')
  );
  const mainName = computed(() =>
    kind.value === 2 ? '加工厂' : draft.value.supplyType === 'FABRIC' ? '面料' : draft.value.supplyType === 'TRIM' ? '辅料' : '原料厂'
  );
  const invoiceConflict = computed(
    () =>
      (draft.value.invoiceAbility === 'YES' && draft.value.invoiceKind === 'NONE') ||
      (draft.value.invoiceAbility === 'NO' &&
        ((!!draft.value.invoiceKind && draft.value.invoiceKind !== 'NONE') ||
          [draft.value.actualRate, draft.value.invoiceRate].some((rate) => rate && /[1-9]/.test(rate))))
  );
  const fields = computed(() =>
    (Object.keys(fieldLabels) as Field[]).filter((key) => {
      if (key in archiveLabels) return isNew.value && sourceView(key);
      if (key === 'supplyType' && kind.value === 1 && !sourceView('supplierType')) return false;
      if (kind.value === 1 && ['processType', 'processCraft'].includes(key)) return false;
      if (['introducerId', 'ownerId'].includes(key) && !user.canViewField('systemUser', 'realName')) return false;
      if (['licenseFileId', 'invoiceFileId'].includes(key) && !has('proof')) return false;
      return view(key);
    })
  );
  function groupOf(field: Field) {
    if (['enterpriseTaxNumber', 'invoiceAbility', 'invoiceKind', 'invoiceRate', 'actualRate', 'licenseFileId', 'invoiceFileId'].includes(field))
      return 'billing';
    if (['development', 'sourceProcess', 'externalId', 'introducerId', 'ownerId'].includes(field)) return 'cooperation';
    return 'data';
  }
  const groups = computed(() =>
    [
      { key: 'data', title: '供方资料' },
      { key: 'billing', title: '开票与资质' },
      { key: 'cooperation', title: '开发与维护' },
    ]
      .map((group) => ({ ...group, fields: fields.value.filter((field) => groupOf(field) === group.key) }))
      .filter((group) => group.fields.length)
  );
  const enumFor: Partial<Record<Field, string>> = {
    invoiceAbility: 'SRM_PROFILE_ABILITY_ENUM',
    invoiceKind: 'SRM_PROFILE_KIND_ENUM',
    supplyType: 'SRM_PROFILE_SUPPLY_ENUM',
  };
  const limits: Partial<Record<Field, number>> = {
    code: undefined,
    name: 160,
    email: 255,
    contactPhone: 64,
    creditCode: 64,
    website: 512,
    enterpriseTaxNumber: 64,
    development: 1000,
    sourceProcess: 120,
    externalId: 120,
    processType: 120,
  };
  const long = (field: Field) => ['address', 'remark', 'development', 'processCraft'].includes(field);
  function editable(field: Field) {
    if (!fields.value.includes(field)) return false;
    if (field in archiveLabels) return user.canEditField(source.value, field);
    if (['ownerId', 'introducerId'].includes(field) && !user.hasPermission('system:user:query')) return false;
    if (field === 'supplyType' && (!isNew.value || kind.value === 2)) return false;
    if (['licenseFileId', 'invoiceFileId'].includes(field) && !user.hasPermission('support:file:upload')) return false;
    return mode.value === 'ADMIT' ? createEdit(field) : mode.value === 'CHANGE' && user.canEditField('srmProfile', field);
  }
  const required = computed(() => {
    const keys: Field[] = ['invoiceAbility'];
    if (isNew.value) {
      keys.push('name');
      if (kind.value === 1) keys.push('supplyType');
      else keys.push('shortName', 'email', 'contactName', 'contactPhone', 'address');
    }
    if (kind.value === 2) keys.push('processType', 'processCraft');
    return keys.filter((key) => mode.value === 'ADMIT' || editable(key));
  });
  function permissionIssue(action: Mode, newRecord: boolean) {
    if (!has('query') || !partner('query')) return '缺少供方查询权限';
    if (archiveReadonly.value && action !== 'DETAIL' && action !== 'APPLICATION') return '档案内仅供查阅';
    if (!newRecord && !partner('detail')) return '缺少原档案详情权限';
    if (action === 'DETAIL' || action === 'APPLICATION') return '';
    if (!has(action === 'ADMIT' ? 'admit' : action === 'CHANGE' ? 'change' : 'status') || !requestEdit('action') || !requestEdit('reason'))
      return '缺少申请权限或申请类型、原因填写权';
    if (action === 'ADMIT') {
      if (newRecord && !['code', 'name', 'shortName'].every(sourceView)) return '准入查重需要原档编码、全称和简称查看权限';
      if (!view('supplyType') || (newRecord && !createEdit('supplyType')) || (kind.value === 1 && !sourceView('supplierType')))
        return '缺少供货类型权限';
      if (newRecord && (!partner('create') || (kind.value === 1 && !user.canEditField(source.value, 'supplierType'))))
        return '缺少原档案创建或供货类型填写权限';
      if (
        !createEdit('categoryIds') ||
        !createEdit('primaryCategoryId') ||
        !user.hasPermission('srm:directory:query') ||
        !['mainName', 'firstName', 'name', 'enabled'].every((k) => user.canViewField('srmDirectory', k))
      )
        return '请核对供货分类、主要分类填写权限和目录查询权限';
      const missing = required.value
        .filter((k) => (newRecord || (!(k in archiveLabels) && k !== 'supplyType')) && !editable(k))
        .map((k) => fieldLabels[k]);
      if (missing.length) return '缺少必填项填写权限：' + missing.join('、');
    }
    if (statusMode.value && (!partner(action === 'ENABLE' ? 'enable' : 'disable') || !user.canEditField(source.value, 'status')))
      return '缺少档案启停权限';
    return '';
  }
  function identity(record: Profile) {
    return [sourceView('code') && record.code, sourceView('name') && record.name].filter(Boolean).join(' · ') || '已选档案';
  }
  function setEnum(field: Field, value?: string) {
    if (field === 'supplyType' && value !== draft.value.supplyType) {
      selected.value = [];
      primaryCategoryId.value = undefined;
    }
    draft.value[field] = value;
  }
  function selectCategories(_value: unknown, items: DirectoryVO[]) {
    if (items.some((item) => (kind.value === 1 ? !['面料', '辅料'].includes(item.mainName ?? '') : item.mainName !== '加工厂'))) {
      message.warning('供货分类与档案身份不一致');
      return;
    }
    selected.value = items;
    if (!items.some((item) => item.id === primaryCategoryId.value)) primaryCategoryId.value = undefined;
  }
  function setFile(field: Field, list: UploadPreviewFile[]) {
    files.value[field] = list;
    draft.value[field] = list[0]?.id ?? null;
  }
  function edited(field: Field) {
    return editable(field) && (draft.value[field]?.trim() || null) !== (original.value[field]?.trim() || null);
  }
  function previousValue(field: Field) {
    const row = current.value;
    if (!row) return '—';
    if (field === 'ownerId') return row.ownerName || '—';
    if (field === 'introducerId') return row.introducerName || '—';
    if (field === 'licenseFileId') return row.licenseFile?.fileName || '—';
    if (field === 'invoiceFileId') return row.invoiceFile?.fileName || '—';
    if (enumFor[field])
      return (
        [...Object.values(SRM_PROFILE_ABILITY_ENUM), ...Object.values(SRM_PROFILE_KIND_ENUM)].find((item) => item.value === row[field])?.desc || '—'
      );
    return row[field] || '—';
  }
  let seq = 0,
    lookup = 0;
  let session = captureSession();
  const approvalWarning = ref('');
  // 只校验本人可见的设置。空值也可能来自人员范围裁剪，提交时由服务端按最新配置复核。
  async function checkAdmission(token: number) {
    const keys = ['firstDirectorId', 'secondDirectorId', 'financeId'] as const;
    if (!user.hasPermission('srm:rules:query') || !keys.every((key) => canViewSetting(user, key))) return;
    try {
      const { data } = await rulesApi.settings();
      if (!valid(token)) return;
      const missing = keys.filter((key) => !data[key]);
      const location = '请在「系统支撑 → 系统配置 → 供应商配置 → 组织与周期」核对';
      if (missing.length) {
        approvalWarning.value = '准入审批人未设置或不可见，' + location + missing.map((key) => settingLabels[key]).join('、') + '。';
      } else if (new Set(keys.map((key) => data[key])).size !== keys.length) {
        approvalWarning.value = '准入需要三位不同的审批人，' + location + '审批与交接。';
      } else if (keys.some((key) => data[key] === user.id)) {
        approvalWarning.value = '申请人不能审批自己的准入申请，请由其他经办人提交。';
      }
    } catch {
      if (valid(token)) approvalWarning.value = '未能提前核对准入审批人，提交时会再次校验。';
    }
  }
  function valid(token: number) {
    return token === seq && isCurrentSession(session) && open.value;
  }
  function close() {
    ++seq;
    ++lookup;
    open.value = false;
    loading.value = false;
    checking.value = false;
    saving.value = false;
    pendingUploads.clear();
    application.value = undefined;
    targets.value = [];
    draft.value = {};
    original.value = {};
    files.value = {};
    matches.value = [];
  }
  onBeforeUnmount(close);
  watch(() => props.archiveId, close, { flush: 'sync' });
  watch(
    () => [user.permissionsReady, user.permissionVersion, user.fieldPermissionMap],
    () => {
      if (open.value) close();
    }
  );
  async function requestClose() {
    return !open.value || (!busy.value && !!(await panel.value?.requestClose()));
  }
  async function showModal(type: ArchiveType, action: Mode, ids: Id[]) {
    if (archiveReadonly.value && (!props.archiveId || (action !== 'APPLICATION' && (action !== 'DETAIL' || ids[0] !== props.archiveId)))) return;
    if (!(await requestClose())) return;
    if (
      (ids.length !== 1 && action !== 'ADMIT' && !['ENABLE', 'DISABLE', 'EXIT'].includes(action)) ||
      (action === 'ADMIT' && ids.length > 1) ||
      (!ids.length && action !== 'ADMIT')
    )
      return;
    session = captureSession();
    const token = ++seq;
    kind.value = type;
    mode.value = action;
    approvalWarning.value = '';
    targets.value = [];
    application.value = undefined;
    blocked.value = '';
    reason.value = '';
    opinion.value = '';
    attachmentId.value = undefined;
    batchFiles.value = {};
    selected.value = [];
    primaryCategoryId.value = undefined;
    tab.value = 'data';
    results.value = [];
    checked.value = false;
    confirmed.value = false;
    const issue = permissionIssue(action, !ids.length);
    if (issue) {
      message.warning(issue);
      return;
    }
    loading.value = true;
    open.value = true;
    if (action === 'ADMIT') void checkAdmission(token);
    try {
      if (action === 'APPLICATION') {
        const result = await profileApi.change(ids[0]);
        if (!valid(token)) return;
        if ((archiveReadonly.value && result.data.archiveId !== props.archiveId) || (result.data.archiveType && result.data.archiveType !== type)) {
          blocked.value = '档案身份不符，请刷新后核对';
          return;
        }
        application.value = result.data;
      } else {
        const records: Profile[] = [];
        // 批量启停时限制同时读取的档案数，并按用户选择顺序回填。
        const batchSize = 4;
        for (let i = 0; i < ids.length; i += batchSize) {
          const batch = ids.slice(i, i + batchSize);
          const responses = await Promise.all(batch.map((id) => profileApi.detail(id, type)));
          if (!valid(token)) return;
          records.push(...responses.map((res) => res.data));
        }
        targets.value = records;
        const row = records[0];
        if (row && action === 'ADMIT' && sourceView('status') && row.status === PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.value) {
          blocked.value = '档案已停用，请先在原档案启用后再申请准入';
          return;
        }
        if (row && action === 'ADMIT' && !row.supplyType) {
          blocked.value = '原档案缺少可见的供货类型，请先核对原档案';
          return;
        }
        if (row && action === 'ADMIT' && row.admitted === true) {
          blocked.value = '已准入，请选择资料变更';
          return;
        }
        if ((action === 'CHANGE' || statusMode.value) && view('admitted') && records.some((record) => record.admitted === false)) {
          blocked.value = statusMode.value ? '所选单位包含未准入档案。未准入单位请在原档案办理启停。' : '请先办理准入';
          return;
        }
        tab.value = groups.value[0]?.key ?? 'data';
        const initial: Fields = {};
        for (const field of fields.value) initial[field] = row?.[field] ?? undefined;
        if (kind.value === 2 && view('supplyType')) initial.supplyType = 'FACTORY';
        original.value = initial;
        draft.value = { ...initial };
        files.value = { licenseFileId: row?.licenseFile ? [row.licenseFile] : [], invoiceFileId: row?.invoiceFile ? [row.invoiceFile] : [] };
      }
    } catch {
      if (valid(token)) blocked.value = '档案或申请读取失败，请重新打开';
    } finally {
      if (valid(token)) loading.value = false;
    }
  }
  defineExpose({ showModal, open, requestClose });
  watch(
    () => [draft.value.name, draft.value.code, draft.value.creditCode],
    () => {
      ++lookup;
      checking.value = false;
      matches.value = [];
      checked.value = false;
      confirmed.value = false;
    },
    { flush: 'sync' }
  );
  async function checkExisting() {
    if (checking.value || !isNew.value || !has('query') || !partner('query')) return;
    const name = draft.value.name?.trim();
    if (!name) {
      message.warning('请先填写全称');
      return;
    }
    const params: Partial<{ keyword: string; creditCode: string }>[] = [{ keyword: name }];
    if (draft.value.code?.trim()) params.push({ keyword: draft.value.code.trim() });
    if (draft.value.creditCode?.trim()) params.push({ creditCode: draft.value.creditCode.trim() });
    const token = seq;
    const check = ++lookup;
    checking.value = true;
    confirmed.value = false;
    checked.value = false;
    try {
      const result = await Promise.all(params.map((p) => profileApi.queryPage({ archiveType: kind.value, pageNum: 1, pageSize: PAGE_SIZE, ...p })));
      if (!valid(token) || check !== lookup) return;
      matches.value = [...new Map(result.flatMap((res) => res.data.list.map((row) => [row.id, row] as const))).values()];
      checked.value = true;
    } catch {
      if (valid(token) && check === lookup) message.warning('检索失败，请重试');
    } finally {
      if (valid(token) && check === lookup) checking.value = false;
    }
  }
  async function prepare(action: Action): Promise<ApplicationDTO | undefined> {
    const issue = permissionIssue(action, isNew.value);
    if (issue) {
      message.warning(issue);
      return;
    }
    if (!reason.value.trim()) {
      message.warning('请填写申请原因');
      return;
    }
    if (!changeExtra.value?.validate()) return;
    const body: ApplicationDTO = { action, archiveType: kind.value, reason: reason.value.trim(), extensions: changeExtra.value.patch() };
    if (canAttach.value && attachmentId.value) body.attachmentId = attachmentId.value;
    if (statusMode.value) return body;
    if (!profileExtra.value?.validate()) return;
    const missing = groups.value.flatMap((group) => group.fields).filter((key) => required.value.includes(key) && !draft.value[key]?.trim());
    if (missing.length) {
      tab.value = groupOf(missing[0]);
      message.warning('请填写' + missing.map((key) => fieldLabels[key]).join('、'));
      return;
    }
    const patch = profilePatch(draft.value, original.value, editable);
    if (patch.website && !checkedWebsite(patch.website)) {
      tab.value = 'data';
      message.warning('请填写不含账号密码的 HTTP 或 HTTPS 网址');
      return;
    }
    if ([patch.invoiceRate, patch.actualRate].some((value) => value && !/^(?:\d{1,2}(?:\.\d{1,4})?|100(?:\.0{1,4})?)$/.test(value))) {
      tab.value = 'billing';
      message.warning('税点必须介于 0 和 100，最多保留四位小数');
      return;
    }
    if (action === 'ADMIT') {
      body.invoiceAbility = draft.value.invoiceAbility;
      const problem = admissionIssue(isNew.value ? draft.value.code : undefined, categoryIds.value, primaryCategoryId.value);
      if (problem) {
        tab.value = problem.startsWith('编码') ? 'data' : 'categories';
        message.warning(problem);
        return;
      }
      if (isNew.value) {
        if (!checked.value) await checkExisting();
        if (!checked.value) return;
        if (draft.value.code && matches.value.some((row) => row.code === draft.value.code)) {
          tab.value = 'data';
          message.warning('编码已存在，请核对原档案');
          return;
        }
        if (matches.value.length && !confirmed.value) {
          tab.value = 'data';
          message.warning('请先比对已有档案');
          return;
        }
      }
      body.categoryIds = categoryIds.value;
      body.primaryCategoryId = primaryCategoryId.value;
      if (createEdit('supplyType') && draft.value.supplyType) body.supplyType = draft.value.supplyType;
    } else if (!Object.keys(patch).length && !profileExtra.value.dirty) {
      message.info('请先修改供方资料');
      return;
    }
    return { ...body, ...patch, profileExtensions: profileExtra.value.patch() };
  }
  async function submit(decision?: Decision | 'WITHDRAW') {
    if (archiveReadonly.value || !open.value || busy.value || blocked.value || !isCurrentSession(session) || !has('query') || !partner('query'))
      return;
    const token = seq;
    saving.value = true;
    let written = 0;
    try {
      const item = application.value;
      if (mode.value === 'APPLICATION') {
        if (!item || !decision) return;
        const target = { id: item.id, version: item.version };
        if (decision === 'WITHDRAW') {
          if (!canWithdraw.value) return;
          await profileApi.withdraw(target);
        } else {
          if (!canDecide.value) return;
          if (!opinion.value.trim()) {
            message.warning('请填写审批意见');
            return;
          }
          const decide = item.stage === 'FINANCE' ? profileApi.finance : profileApi.decide;
          await decide({ ...target, decision, opinion: opinion.value.trim() });
        }
      } else if (mode.value === 'DETAIL') {
        const row = current.value;
        if (!row || !canUpdate.value || !profileExtra.value?.dirty || !profileExtra.value.validate()) return;
        await profileApi.update({ id: row.id, archiveType: kind.value, version: row.version, extensions: profileExtra.value.patch() });
      } else {
        const action = mode.value;
        const body = await prepare(action);
        if (!body || !valid(token)) return;
        const send = action === 'ADMIT' ? profileApi.admit : action === 'CHANGE' ? profileApi.submit : profileApi.status;
        const records = targets.value.length ? targets.value : [undefined];
        for (const row of records) {
          if (!valid(token) || permissionIssue(action, !row)) return;
          const request = row ? { ...body, archiveId: row.id, archiveVersion: row.archiveVersion, version: row.version } : body;
          if (row && records.length > 1 && canAttach.value && batchFiles.value[row.id]) request.attachmentId = batchFiles.value[row.id];
          await send(request);
          if (!valid(token)) return;
          results.value[written++] = '已提交';
        }
      }
      if (!valid(token)) return;
      message.success(isRequest.value ? '已提交 ' + written + ' 家申请' : '操作成功');
      close();
      emit('reloadList');
    } catch (error) {
      if (!valid(token)) return;
      const { code } = readSaveFailure(error);
      if (written || !code || code === 30004 || code === 30038 || targets.value.length > 1) {
        if (targets.value.length > 1) results.value[written] = '提交未确认，请核对';
        blocked.value =
          targets.value.length > 1
            ? '已提交 ' +
              written +
              ' 家。第 ' +
              (written + 1) +
              ' 家需核对，其余 ' +
              (targets.value.length - written - 1) +
              ' 家未执行。请刷新核对后再操作。'
            : code === 30038
            ? '原值或权限已变化，请重新打开核对。'
            : '请求结果未知，请刷新核对后再操作。';
        emit('reloadList');
      }
    } finally {
      if (token === seq) saving.value = false;
    }
  }
</script>
<style scoped>
  .profile-request,
  .impact {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    align-items: center;
    overflow-wrap: anywhere;
  }
  .profile-request {
    flex-direction: column;
    align-items: stretch;
    gap: var(--record-section-gap);
  }
  .profile-request :deep(.ant-form-item) {
    margin-bottom: 0;
  }
  .profile-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 264px), 1fr));
    gap: var(--record-section-gap);
  }
  .profile-grid > div {
    min-width: 0;
  }
  .profile-grid .wide {
    grid-column: 1 / -1;
  }
  .profile-request :deep(.ant-tabs-tabpane-active) {
    display: grid;
    gap: var(--record-section-gap);
    grid-template-columns: minmax(0, 1fr);
    justify-items: stretch;
  }
  .profile-request :deep(.ant-tabs-tabpane > .ant-btn) {
    justify-self: start;
  }
  .primary-options {
    display: grid;
    gap: 8px;
    overflow-wrap: anywhere;
  }
  .impact {
    padding: 8px 0;
    border-bottom: 1px solid var(--di-line);
  }
  .previous {
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  .field-readonly-tip {
    color: var(--ant-color-error, #c52525);
  }
</style>
