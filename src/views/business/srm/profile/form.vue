<template>
  <RecordPanel
    ref="panel"
    :open="open && !archiveForm?.open"
    :title="title"
    :dialog-width="1040"
    :navigation="blocked ? undefined : navigation"
    :busy="busy"
    :tracking-ready="!loading && (!blocked || batchComplete)"
    :draft="tracked"
    :change-labels="labels"
    :save-changes="(isRequest || canUpdate) && !blocked ? submit : undefined"
    :save-label="isRequest ? submitLabel : '保存'"
    @close="close"
  >
    <a-spin :spinning="loading" :tip="mode === 'APPLICATION' ? '正在读取申请记录' : '正在读取供方资料'">
      <div v-if="loading" class="profile-loading" />
      <template v-else-if="blocked">
        <a-alert :type="batchComplete ? 'success' : 'warning'" :message="blocked" show-icon />
        <template v-if="results.length && targets.length > 1">
          <div v-for="(item, i) in targets" :key="item.id" class="impact">{{ i + 1 }}. {{ identity(item) }} · {{ results[i] || '未执行' }}</div>
        </template>
      </template>
      <div v-else-if="open" class="profile-body">
        <a-alert v-if="approvalWarning" type="warning" show-icon :message="approvalWarning" />
        <a-alert v-if="archiveReadonly" type="info" show-icon message="当前档案仅供查阅。请到「供方准入与变更」或「供应商待办」办理申请。" />
        <div v-if="application && partyColumns.length" class="reference">{{ referenceText(partyColumns, application) }}</div>
        <div v-else-if="!statusMode && current && partyColumns.length" class="reference">{{ referenceText(partyColumns, current) }}</div>
        <template v-if="application">
          <div v-if="workflowHint" class="workflow" role="status">{{ workflowHint }}</div>
          <a-descriptions size="small" bordered :column="{ xs: 1, sm: 2, lg: 3 }">
            <a-descriptions-item v-if="changeView('number')" label="申请单号">{{ application.number }}</a-descriptions-item>
            <a-descriptions-item v-if="changeView('action')" label="申请类型"
              ><EnumTag enum-name="SRM_PROFILE_ACTION_ENUM" :value="application.action"
            /></a-descriptions-item>
            <a-descriptions-item v-if="changeView('status')" label="办理状态"
              ><EnumTag enum-name="SRM_PROFILE_STATUS_ENUM" :value="application.status"
            /></a-descriptions-item>
            <a-descriptions-item v-if="changeView('stage')" label="流程节点"
              ><EnumTag enum-name="SRM_PROFILE_STAGE_ENUM" :value="application.stage"
            /></a-descriptions-item>
            <a-descriptions-item v-if="changeView('createByName')" label="申请人">{{ application.createByName || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="changeView('approverName') && application.approverName" label="当前审批人">{{
              application.approverName
            }}</a-descriptions-item>
            <a-descriptions-item v-if="changeView('createTime')" label="申请时间">{{ application.createTime }}</a-descriptions-item>
          </a-descriptions>
          <a-descriptions
            v-if="changeView('reason') || (changeView('opinion') && application.opinion) || (application.attachment && changeView('attachmentId') && has('proof'))"
            size="small"
            bordered
            :column="1"
          >
            <a-descriptions-item v-if="changeView('reason')" label="原因">{{ application.reason }}</a-descriptions-item>
            <a-descriptions-item v-if="changeView('opinion') && application.opinion" label="审批意见">{{
              application.opinion
            }}</a-descriptions-item>
            <a-descriptions-item v-if="application.attachment && changeView('attachmentId') && has('proof')" label="附件">
              <FilePreview :file-list="[application.attachment]" />
            </a-descriptions-item>
          </a-descriptions>
          <a-alert v-if="approvalIssue" type="warning" show-icon :message="approvalIssue" description="可填写意见后退回或驳回。" />
          <a-form v-if="canDecide" :model="formModel" layout="vertical">
            <a-form-item label="本次审批意见" required name="opinion">
              <a-textarea v-model:value="opinion" :maxlength="1000" :disabled="saving" :rows="2" placeholder="请核对下方变更内容并填写审批意见" />
            </a-form-item>
          </a-form>
          <ArchivedFinance
            v-if="!archiveReadonly && changeView('status') && application.status === 'APPROVED'"
            :key="application.id"
            :application="application"
          />
          <ProfileSnapshot :archive-type="kind" :previous="application.previous" :proposed="application.proposed" compare />
          <ProfileFields ref="changeExtra" resource="srmProfileChange" :record="application" :editable="false" />
        </template>
        <template v-else-if="mode === 'DETAIL'">
          <a-alert
            v-if="readOnlyReason || sourceNotice"
            type="info"
            show-icon
            :message="readOnlyReason || sourceNotice"
            :description="readOnlyReason && sourceNotice"
          />
          <ProfileSnapshot :archive-type="kind" :proposed="current" />
          <ProfileFields
            v-if="current?.version"
            ref="profileExtra"
            resource="srmProfile"
            :record="current"
            :editable="canUpdate"
            :disabled="saving"
          />
          <a-descriptions
            v-if="current && ((view('createTime') && current.createTime) || (view('updateTime') && current.updateTime))"
            size="small"
            bordered
            :column="{ xs: 1, sm: 2 }"
          >
            <a-descriptions-item v-if="view('createTime')" label="创建时间">{{ current.createTime || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="view('updateTime')" label="更新时间">{{ current.updateTime || '—' }}</a-descriptions-item>
          </a-descriptions>
        </template>
        <a-form v-else-if="!archiveReadonly" :model="formModel" layout="vertical" :disabled="saving" class="profile-request">
          <template v-if="statusMode">
            <div class="workflow" role="status">
              <strong>整档{{ statusLabel }}</strong>
              <span>发起 → 供应链总监会签 → 设计总监审批 → 生效</span>
              <span v-if="adminTrial">开发环境可在「准入与变更申请」勾选「仅待我审批」，逐步办理本人发起的申请。</span>
            </div>
            <a-alert
              type="warning"
              show-icon
              :message="
                '所选 ' +
                targets.length +
                ' 家将分别生成整档申请。请核对未结采购、欠款及待审批事项。' +
                (mode === 'EXIT' ? '清退将停用档案，保留历史结算。' : '')
              "
            />
            <div v-for="(row, i) in targets" :key="row.id" class="impact">
              <strong>{{ i + 1 }}. {{ identity(row) }}</strong>
              <span v-if="partyColumns.length" class="reference">{{ referenceText(partyColumns, row) }}</span>
              <EnumTag v-if="sourceView('status')" enum-name="PARTNER_SUPPLIER_STATUS_ENUM" :value="row.status" />
              <EnumTag
                v-if="kind === 1 && sourceView('status') && row.externalMode"
                enum-name="PARTNER_SUPPLIER_EXTERNAL_MODE_ENUM"
                :value="row.externalMode"
              />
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
            <div class="workflow" role="status">
              <strong>{{ mode === 'ADMIT' ? '供方准入' : '资料变更' }}</strong>
              <span>提交 → 校验通过 → 归档生效</span>
              <span>无需审批，请在提交前核对信息。</span>
            </div>
            <a-alert
              v-if="current"
              show-icon
              type="info"
              :message="
                identity(current) + (view('relationCount') && current.relationCount != null ? ' · 影响 ' + current.relationCount + ' 个组合' : '')
              "
              :description="sourceNotice + (mode === 'ADMIT' ? '沿用已有档案，请核对开票资料和主要分类。' : '基本资料和联系人请到原档案维护。')"
            />
            <a-alert v-else type="info" show-icon message="填写全称后可查重。已有档案请在列表选中后点击「关联准入」。" />
            <a-tabs v-if="groups.length || showCategories" v-model:active-key="tab">
              <a-tab-pane v-for="group in groups" :key="group.key" :tab="group.title" force-render>
                <div class="profile-grid">
                  <div v-for="field in group.fields" :key="field" :class="{ wide: long(field) }">
                    <a-form-item :name="['draft', field]" :data-change-field="field" :label="fieldLabels[field]" :required="required.includes(field)">
                      <EnumSelect
                        v-if="enumFor[field]"
                        :value="draft[field] ?? undefined"
                        :enum-name="enumFor[field]"
                        :allow-clear="field !== 'supplyType'"
                        :hidden-option="field === 'supplyType' && kind === 1 ? ['FACTORY'] : []"
                        :disabled="!editable(field) || saving"
                        @update:value="setEnum(field, $event)"
                      />
                      <DecimalNumber
                        v-else-if="field === 'invoiceRate' || field === 'actualRate'"
                        v-model:value="draft[field]"
                        :min="0"
                        :max="100"
                        :disabled="!editable(field) || saving || noInvoice"
                        style="width: 100%"
                      />
                      <span v-else-if="field === 'processCraft' && !manualCraft" class="craft-value">{{ craftPreview }}</span>
                      <CommonSelect
                        v-else-if="(field === 'ownerId' || field === 'introducerId') && editable(field)"
                        type="user"
                        :value="draft[field] ?? undefined"
                        :disabled="saving"
                        :placeholder="field === 'introducerId' && needsIntroducer ? '请选择实际引入人' : '留空采用系统默认'"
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
                      <div v-if="!editable(field) && field !== 'supplyType' && (field !== 'processCraft' || manualCraft)" class="field-readonly-tip">
                        【无修改权限】
                      </div>
                      <div v-if="field === 'supplyType' && !editable(field)" class="field-readonly-tip">
                        {{ mode === 'ADMIT' ? '沿用原档案供货类型' : current?.supplyTypeRestriction || '需有供应商档案和供方资料的供货类型修改权' }}
                      </div>
                      <div v-if="mode === 'CHANGE' && edited(field)" class="previous">原值 {{ previousValue(field) }}</div>
                    </a-form-item>
                  </div>
                </div>
                <a-alert v-if="group.key === 'data' && supplyConflict" type="warning" show-icon :message="supplyConflict">
                  <template #action><a-button type="link" @click="tab = 'categories'">核对供货分类</a-button></template>
                </a-alert>
                <a-alert v-if="group.key === 'billing' && invoiceConflict" type="warning" show-icon :message="invoiceConflict" />
                <template v-if="group.key === 'data' && isNew">
                  <a-button :loading="checking" :disabled="saving" @click="checkExisting">检索已有档案</a-button>
                  <a-alert v-if="checked && !matches.length" type="success" show-icon message="在有权查看的档案内未查到匹配项" />
                  <template v-if="matches.length">
                    <a-alert show-icon type="warning" message="发现相似档案，请检查是否重复。仅展示各检索条件的首屏匹配项。" />
                    <div v-for="item in matches" :key="item.id" class="impact">
                      {{ identity(item) }} <span v-if="sourceView('creditCode')">{{ item.creditCode }}</span>
                      <span v-if="partyColumns.length" class="reference">{{ referenceText(partyColumns, item) }}</span>
                    </div>
                    <a-checkbox v-model:checked="confirmed">已核对，确需新建</a-checkbox>
                  </template>
                </template>
              </a-tab-pane>
              <a-tab-pane v-if="showCategories" key="categories" tab="供货分类" force-render>
                <a-button v-if="!draft.supplyType && mode === 'ADMIT'" type="link" @click="tab = 'data'">请先到「供方资料」选择供货类型</a-button>
                <a-form-item
                  v-if="mode === 'ADMIT'"
                  label="供货分类"
                  name="categoryIds"
                  :rules="[{ required: true, type: 'array', min: 1, message: '请选择供货分类' }]"
                >
                  <CategorySelect
                    :value="categoryIds"
                    multiple
                    hide-selected
                    :reference-enabled="view('categoryIds') && tab === 'categories'"
                    :placeholder="draft.supplyType ? '可选择多个二级分类' : '未选择供货类型'"
                    :main-name="mainName"
                    :disabled="saving || !draft.supplyType"
                    @change="selectCategories"
                  />
                </a-form-item>
                <template v-else>
                  <a-alert v-if="categoryIssue" type="warning" show-icon :message="categoryIssue" />
                  <a-checkbox v-else v-model:checked="adjustCategories" :disabled="saving || categoriesChanged">变更供货分类</a-checkbox>
                  <a-alert v-if="supplyConflict" type="warning" show-icon :message="supplyConflict" />
                  <a-form-item
                    v-if="adjustCategories && (canChangeCategory('add') || canChangeCategory('restore'))"
                    label="新增或恢复分类"
                    name="categoryIds"
                  >
                    <CategorySelect
                      :value="[]"
                      multiple
                      :reference-enabled="view('categoryIds') && tab === 'categories'"
                      :exclude-ids="categoryIds"
                      :main-name="mainName"
                      placeholder="选择二级分类，已解除的分类将恢复"
                      :disabled="saving"
                      @change="addCategories"
                    />
                  </a-form-item>
                </template>
                <template v-if="mode === 'ADMIT' && kind === 2 && view('processCraft')">
                  <div class="craft-value" role="status">
                    <strong>加工工艺</strong> {{ craftPreview }}
                    <a-button v-if="craftFailed" type="link" @click="loadCrafts">重新读取</a-button>
                    <a-button v-if="manualCraft" type="link" @click="tab = 'data'">到供方资料填写</a-button>
                  </div>
                </template>
                <div v-if="mode === 'CHANGE' && !adjustCategories" class="primary-options">
                  <div v-for="item in selected" :key="item.id">
                    {{ item.path }} <strong v-if="item.id === primaryCategoryId">（主要）</strong>
                    <span v-if="categoryText(item.id)" class="reference">{{ categoryText(item.id) }}</span>
                  </div>
                </div>
                <a-form-item v-else label="主要分类（仅选一项）" :required="canSetPrimary" name="primaryCategoryId">
                  <span v-if="!selected.length" class="previous">选择供货分类后，在此指定主要分类</span>
                  <a-radio-group v-model:value="primaryCategoryId" :disabled="saving || !canSetPrimary" class="primary-options">
                    <div v-for="item in selected" :key="item.id" class="category-row">
                      <a-radio :value="item.id">{{ item.path }}</a-radio>
                      <span v-if="categoryText(item.id)" class="reference">{{ categoryText(item.id) }}</span>
                      <template v-if="mode === 'CHANGE'">
                        <a-tag v-if="!originalIds.includes(item.id)" color="processing">{{ isRestore(item.id) ? '将恢复' : '将新增' }}</a-tag>
                        <a-button v-if="canRemove(item.id)" type="link" danger :disabled="saving" @click="removeCategory(item.id)">{{
                          originalIds.includes(item.id) ? '解除' : '取消添加'
                        }}</a-button>
                      </template>
                    </div>
                  </a-radio-group>
                </a-form-item>
                <div v-if="mode === 'CHANGE' && categoriesChanged" class="category-summary">
                  <span v-for="item in removed" :key="item.id">将解除 {{ item.path }} {{ categoryText(item.id) }}</span>
                  <span v-if="primaryCategoryId !== current?.primaryCategoryId">主要分类已调整，请核对后提交。</span>
                  <a-button :disabled="saving" @click="resetCategories">撤销分类调整</a-button>
                </div>
              </a-tab-pane>
              <a-tab-pane v-if="mode === 'CHANGE' && current" key="original" tab="原档与影响">
                <ProfileSnapshot :archive-type="kind" :proposed="current" />
                <a-descriptions
                  v-if="(view('createTime') && current.createTime) || (view('updateTime') && current.updateTime)"
                  size="small"
                  bordered
                  :column="{ xs: 1, sm: 2 }"
                >
                  <a-descriptions-item v-if="view('createTime') && current.createTime" label="创建时间">{{ current.createTime }}</a-descriptions-item>
                  <a-descriptions-item v-if="view('updateTime') && current.updateTime" label="更新时间">{{ current.updateTime }}</a-descriptions-item>
                </a-descriptions>
              </a-tab-pane>
            </a-tabs>
            <ProfileFields ref="profileExtra" resource="srmProfile" :record="mode === 'CHANGE' ? current : undefined" editable :disabled="saving" />
          </template>
          <a-form-item label="申请原因" name="reason" required
            ><a-textarea
              v-model:value="reason"
              :maxlength="1000"
              :rows="2"
              :placeholder="statusMode ? '请说明本次申请的原因，供审批人核对' : '请填写本次办理原因，随记录归档'"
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
      </div>
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">{{ blocked || (!isRequest && !canDecide && !canUpdate) ? '关闭' : '取消' }}</a-button>
        <template v-if="!blocked && !loading">
          <a-button v-if="isRequest" type="primary" :loading="saving" :disabled="busy" @click="submit()">{{ submitLabel }}</a-button>
          <span v-if="pendingUploads.size" role="status">正在上传 {{ pendingUploads.size }} 份附件，请稍候</span>
          <a-button v-if="canUpdate" type="primary" :loading="saving" :disabled="!profileExtra?.dirty" @click="submit()">保存</a-button>
          <a-popconfirm v-if="canWithdraw" title="确认撤回这份申请？" @confirm="submit('WITHDRAW')"
            ><a-button :disabled="saving">撤回</a-button></a-popconfirm
          >
          <template v-if="canDecide">
            <a-button :disabled="saving" @click="submit('RETURNED')">退回</a-button>
            <a-button danger :disabled="saving" @click="submit('REJECTED')">驳回</a-button>
            <a-button v-if="!approvalIssue" type="primary" :loading="saving" @click="submit('APPROVED')">批准</a-button>
          </template>
        </template>
      </a-space>
    </template>
  </RecordPanel>
  <component :is="editor.component" v-if="editor" ref="archiveForm" v-bind="editor.props" :navigation="navigation" @reload-list="emit('reloadList')" />
</template>
<script setup lang="ts">
  import { computed, nextTick, reactive, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { readSaved, useSaveReceipt } from '../retained';
  import { message } from 'ant-design-vue';
  import { profileApi } from '/@/api/business/srm/profile/profile-api';
  import { rulesApi } from '/@/api/business/srm/rules/rules-api';
  import { canViewSetting } from '/@/api/business/srm/rules/rules-model';
  import {
    archiveLabels,
    fieldLabels,
    profilePatch,
    supplySignProgress,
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
  import { directoryApi } from '/@/api/business/srm/directory/directory-api';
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
  import { referenceText, useIdReferences, usePartyReferences } from '/@/components/business/srm/references';
  import ProfileFields from '/@/views/business/srm/profile/components/profile-fields.vue';
  import ArchivedFinance from '/@/views/business/srm/profile/components/archived-finance.vue';
  import { useArchiveEditor } from '/@/views/business/srm/profile/components/archive-editor';
  import ProfileSnapshot from '/@/views/business/srm/profile/components/profile-snapshot.vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { SRM_PROFILE_ACTION_ENUM, SRM_PROFILE_ABILITY_ENUM, SRM_PROFILE_KIND_ENUM, SRM_PROFILE_SUPPLY_ENUM } from '/@/constants/business/srm/profile/profile-const';
  import { PARTNER_SUPPLIER_STATUS_ENUM } from '/@/constants/business/partner/supplier/supplier-const';
  import { externalActivationIssue, externalSupplierNotice } from '/@/api/business/partner/supplier/supplier-model';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  type Mode = Action | 'DETAIL' | 'APPLICATION';
  const props = defineProps<{ navigation?: RecordNavigation; archiveId?: Id }>();
  // 从父档案查看时只投影当前记录，避免审批、整档状态或扩展写入使父表草稿失效。
  const archiveReadonly = computed(() => props.archiveId !== undefined);
  const emit = defineEmits(['reloadList']);
  const { editor, form: archiveForm, show: openArchive, clear: clearArchive } = useArchiveEditor();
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
  const busy = computed(() => loading.value || saving.value || checking.value || pendingUploads.size > 0 || craftLoading.value);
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
  const { capture } = useSaveReceipt(panel, blocked);
  const batchComplete = ref(false);
  const attachmentId = ref<Id>();
  const batchFiles = ref<Record<Id, Id | undefined>>({});
  const application = shallowRef<Application>();
  const targets = shallowRef<Profile[]>([]);
  const results = ref<string[]>([]);
  const current = computed(() => targets.value[0]);
  const draft = ref<Fields>({});
  const original = shallowRef<Fields>({});
  type Category = { id: Id; path: string };
  const selected = shallowRef<Category[]>([]);
  const adjustCategories = ref(false);
  const categoryIds = computed(() => selected.value.map((item) => item.id));
  const primaryCategoryId = ref<Id>();
  // 控件更新后 FormItem 会在同一事件中取值校验，直接引用各字段，避免读到上一次渲染的快照。
  const formModel = reactive({ draft, reason, opinion, attachmentId, categoryIds, primaryCategoryId });
  const files = ref<Partial<Record<Field, UploadPreviewFile[]>>>({});
  const matches = shallowRef<Profile[]>([]);
  const checked = ref(false),
    confirmed = ref(false);
  const isRequest = computed(() => !archiveReadonly.value && mode.value !== 'APPLICATION' && mode.value !== 'DETAIL');
  const isNew = ref(false);
  const statusMode = computed(() => ['ENABLE', 'DISABLE', 'EXIT'].includes(mode.value));
  const statusLabel = computed(() => (mode.value === 'DETAIL' || mode.value === 'APPLICATION' ? '' : SRM_PROFILE_ACTION_ENUM[mode.value].desc));
  const submitLabel = computed(() => {
    if (mode.value === 'ADMIT') return '提交准入并生效';
    if (mode.value === 'CHANGE') return '提交变更并生效';
    return targets.value.length > 1 ? '提交 ' + targets.value.length + ' 家申请' : '提交申请';
  });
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
    if (blocked.value) return subject + (batchComplete.value ? '批量办理结果' : '供货资料');
    if (mode.value === 'APPLICATION')
      return subject + '申请详情' + (changeView('number') && application.value?.number ? ' · ' + application.value.number : '');
    if (mode.value === 'DETAIL') return subject + '供货资料' + (current.value ? ' · ' + identity(current.value) : '');
    if (mode.value === 'ADMIT') return subject + (isNew.value ? '新建准入' : '关联准入');
    if (mode.value === 'CHANGE') return subject + '资料变更' + (current.value ? ' · ' + identity(current.value) : '');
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
  const sourceNotice = computed(() => kind.value === 1 && current.value ? externalSupplierNotice(current.value, sourceView('status')) : '');
  const canShowReferences = () => open.value && !loading.value && !blocked.value && has('query') && partner('query') && view('archiveType');
  const partyColumns = usePartyReferences<Application | Profile>({
    rows: () => (application.value ? [application.value] : [...targets.value, ...(tab.value === 'data' ? matches.value : [])]),
    enabled: () => canShowReferences() && sourceView('name'),
    id: (row) => row.archiveId, type: (row) => row.archiveType, view: 'detail', current: true,
    profile: () => !!application.value || statusMode.value,
  });
  // 外部同步账号不能代作引入人。只在关联准入时补选，不影响旧资料按差异修改。
  const needsIntroducer = computed(() => {
    const row = current.value;
    return mode.value === 'ADMIT' && kind.value === 1 && row?.version === 0 && row.externalManaged && !row.introducerId;
  });
  const readOnlyReason = computed(() => {
    const row = current.value;
    if (!row || archiveReadonly.value) return '';
    if (row.changeRestriction) return row.changeRestriction;
    if (view('exited') && row.exited) return '已清退，请先办理启用';
    if (!row.version || (view('admitted') && row.admitted === false)) return '尚未准入，请选择「关联准入」。基本资料在原档案中维护。';
    return permissionIssue('CHANGE', false);
  });
  const canUpdate = computed(() => !archiveReadonly.value && mode.value === 'DETAIL' && !!current.value?.version && !current.value.changeRestriction &&
    !(view('exited') && current.value.exited) && !(view('admitted') && current.value.admitted === false) && has('change'));
  const canWithdraw = computed(
    () =>
      !archiveReadonly.value &&
      application.value?.canWithdraw === true &&
      application.value.status === 'PENDING' &&
      changeView('status') &&
      has('withdraw')
  );
  const canDecide = computed(
    () =>
      !archiveReadonly.value &&
      application.value?.canDecide === true &&
      ['action', 'reason', 'stage', 'status'].every(changeView) &&
      partner('detail') &&
      !!application.value.stage &&
      application.value.stage !== 'ARCHIVE' &&
      application.value.status === 'PENDING' &&
      has(application.value.stage === 'FINANCE' ? 'finance' : 'approve') &&
      user.canEditField('srmProfileChange', 'opinion')
  );
  // canDecide 只表示可以办理。批准还需核对原档、历史准入和财审字段，隐藏材料由服务端按原单复核。
  const approvalIssue = computed(() => {
    const row = application.value;
    if (!row || !canDecide.value) return '';
    if (!row.action) return '未读取到申请类型，请刷新核对。';
    if (!sourceView('name')) return '缺少原档名称查看权限。';
    if ((row.attachmentId || row.attachment) && (!has('proof') || !changeView('attachmentId'))) return '申请材料查看权限已变化，请重新核对。';
    if (row.action !== 'ADMIT' && row.action !== 'CHANGE') return sourceView('status') ? '' : '缺少原档状态查看权限。';
    const data = row.proposed;
    if (
      ((data?.licenseFileId || data?.licenseFile) && (!has('proof') || !view('licenseFileId'))) ||
      ((data?.invoiceFileId || data?.invoiceFile) && (!has('proof') || !view('invoiceFileId')))
    ) return '申请材料查看权限已变化，请重新核对。';
    if (row.action === 'ADMIT' && (
      !user.hasPermission('srm:directory:query') ||
      !['categoryIds', 'primaryCategoryId', 'supplyType'].every(view) ||
      !['mainName', 'firstName', 'name'].every((key) => user.canViewField('srmDirectory', key))
    )) return '缺少供货类型或分类查看权限。';
    if (row.stage === 'FINANCE' && !['invoiceAbility', 'invoiceKind', 'actualRate', 'invoiceRate'].every(view))
      return '缺少票税信息查看权限。';
    return '';
  });
  const workflowHint = computed(() => {
    const row = application.value;
    if (!row || !['action', 'status', 'stage'].every(changeView)) return '';
    if (row.stage === 'ARCHIVE' && row.status === 'APPROVED') return '本次办理已归档，资料已生效。';
    if (row.status !== 'PENDING') return '';
    if (row.stage === 'FINANCE') return '历史申请待财务复核，复核通过后生效。';
    if (row.stage === 'DIRECTOR1') {
      const progress = supplySignProgress(row);
      if (progress) return `供应链总监会签（${progress}）。全部同意后转交设计总监，任一人退回或驳回即结束本次申请。`;
      return '当前由供应链总监审批，通过后转交设计总监。';
    }
    if (row.stage === 'DIRECTOR2') return row.action === 'ADMIT' ? '历史准入申请待设计总监审批。' : '当前由设计总监审批，通过后生效。';
    return '';
  });
  const mainName = computed(() =>
    kind.value === 2 ? '加工厂' : draft.value.supplyType === 'FABRIC' ? '面料' : draft.value.supplyType === 'TRIM' ? '辅料' : '原料厂'
  );
  const invoiceConflict = computed(() => {
    const { invoiceAbility, invoiceKind, actualRate, invoiceRate } = draft.value;
    if (invoiceAbility === 'YES' && invoiceKind === 'NONE') return '已选择可开票，请核对发票类型。';
    if (invoiceAbility === 'NO' && ((invoiceKind && invoiceKind !== 'NONE') || [actualRate, invoiceRate].some((rate) => rate && /[1-9]/.test(rate))))
      return '不可开票时，发票类型应为无或留空，税率和税点不能大于零。';
    return '';
  });
  const noInvoice = computed(() => mode.value === 'ADMIT' && draft.value.invoiceKind === 'NONE');
  const fields = computed(() =>
    (Object.keys(fieldLabels) as Field[]).filter((key) => {
      if (key in archiveLabels) return isNew.value && sourceView(key);
      if (key === 'development') return false;
      if (key === 'supplyType' && (kind.value === 2 || !sourceView('supplierType'))) return false;
      if (kind.value === 1 && ['processType', 'processCraft'].includes(key)) return false;
      if (['introducerId', 'ownerId'].includes(key) && !user.canViewField('systemUser', 'realName')) return false;
      if (['licenseFileId', 'invoiceFileId'].includes(key) && !has('proof')) return false;
      return view(key);
    })
  );
  function groupOf(field: Field) {
    if (['enterpriseTaxNumber', 'invoiceAbility', 'invoiceKind', 'invoiceRate', 'actualRate', 'licenseFileId', 'invoiceFileId'].includes(field))
      return 'billing';
    if (['sourceProcess', 'externalId', 'introducerId', 'ownerId'].includes(field)) return 'cooperation';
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
    sourceProcess: 120,
    externalId: 120,
    processType: 120,
  };
  const long = (field: Field) => ['address', 'remark', 'processCraft'].includes(field);
  function editable(field: Field) {
    if (!fields.value.includes(field)) return false;
    if (field in archiveLabels) return user.canEditField(source.value, field);
    if (['ownerId', 'introducerId'].includes(field) && !user.hasPermission('system:user:query')) return false;
    if (field === 'supplyType' && (kind.value === 2 || !user.canEditField(source.value, 'supplierType') ||
      (!isNew.value && (mode.value !== 'CHANGE' || !partner('update') || current.value?.supplyTypeRestriction)))) return false;
    if (field === 'processCraft' && !manualCraft.value) return false;
    if (['licenseFileId', 'invoiceFileId'].includes(field) && !user.hasPermission('support:file:upload')) return false;
    return mode.value === 'ADMIT' ? createEdit(field) : mode.value === 'CHANGE' && user.canEditField('srmProfile', field);
  }
  const required = computed(() => {
    const keys: Field[] = ['invoiceAbility'];
    if (needsIntroducer.value) keys.push('introducerId');
    if (mode.value === 'CHANGE' && kind.value === 1) keys.push('supplyType');
    if (isNew.value) {
      keys.push('name');
      if (kind.value === 1) keys.push('supplyType');
      else keys.push('shortName', 'email', 'contactName', 'contactPhone', 'address');
    }
    if (kind.value === 2) {
      keys.push('processType');
      if (manualCraft.value) keys.push('processCraft');
    }
    return keys.filter((key) => mode.value === 'ADMIT' || editable(key));
  });
  function permissionIssue(action: Mode, newRecord: boolean) {
    if (!has('query') || !partner('query')) return '缺少供方查询权限';
    if (!view('archiveType')) return '缺少供方档案类型查看权限';
    if (archiveReadonly.value && action !== 'DETAIL' && action !== 'APPLICATION') return '档案内仅供查阅';
    if (!newRecord && !partner('detail')) return '缺少原档案详情权限';
    if (action === 'DETAIL' || action === 'APPLICATION') return '';
    if (!has(action === 'ADMIT' ? 'admit' : action === 'CHANGE' ? 'change' : 'status') || !requestEdit('action') || !requestEdit('reason'))
      return '缺少申请权限或申请类型、原因填写权';
    if (action === 'ADMIT') {
      if (newRecord && !['code', 'name', 'shortName'].every(sourceView)) return '准入查重需要原档编码、全称和简称查看权限';
      if (kind.value === 1 && (!view('supplyType') || (newRecord && !createEdit('supplyType')) || !sourceView('supplierType')))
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
    if (field === 'supplyType' && !editable(field)) return;
    if (field === 'supplyType' && mode.value === 'ADMIT' && value !== draft.value.supplyType) {
      selected.value = [];
      primaryCategoryId.value = undefined;
    }
    draft.value[field] = value;
    if (field === 'supplyType' && supplyConflict.value && !categoryIssue.value) adjustCategories.value = true;
    if (field === 'invoiceKind' && noInvoice.value) {
      for (const rate of ['invoiceRate', 'actualRate'] as const) if (editable(rate)) draft.value[rate] = '0';
    }
  }
  const showCategories = computed(
    () =>
      mode.value === 'ADMIT' ||
      (mode.value === 'CHANGE' &&
        kind.value === 1 &&
        view('categoryIds') &&
        view('primaryCategoryId') &&
        user.hasPermission('srm:relation:query') &&
        user.hasPermission('srm:directory:query') &&
        ['archiveId', 'categoryId', 'enabled', 'primaryFlag'].every((key) => user.canViewField('srmRelation', key)) &&
        ['mainName', 'firstName', 'name'].every((key) => user.canViewField('srmDirectory', key)))
  );
  const originalIds = computed(() => current.value?.categoryIds ?? []);
  const baseline = computed(() => originalIds.value.map((id, i) => ({ id, path: current.value?.categoryPaths?.[i] ?? '' })));
  // 缩小供货范围时保留原有分类，避免切换类型就隐式解除组合或丢失已有主项。
  const supplyConflict = computed(() => {
    if (!showCategories.value || mode.value !== 'CHANGE' || !edited('supplyType') || mainName.value === '原料厂') return '';
    const conflicts = selected.value.filter((item) => item.path && item.path.split(' / ')[0] !== mainName.value);
    return conflicts.length ? `供货类型已改为${mainName.value}，仍有 ${conflicts.length} 个分类不匹配。请调整分类和主要分类，或改回原供货类型。` : '';
  });
  const categoryIssue = computed(() => {
    const row = current.value;
    if (!showCategories.value || mode.value !== 'CHANGE') return '';
    if (sourceView('status') && row?.status === PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.value)
      return '供方已停用，请先启用再调整供货分类。其他资料仍可按权限修改。';
    if (!['categoryIds', 'primaryCategoryId'].every((key) => user.canEditField('srmProfile', key)))
      return '供货分类仅可查看，缺少分类或主要分类修改权限。';
    if (!draft.value.supplyType || !user.canViewField('srmDirectory', 'enabled')) return '请核对供货类型和分类启停状态查看权限。';
    if (!['add', 'restore', 'remove', 'primary'].some((action) => user.hasPermission('srm:relation:' + action))) return '当前仅有供货分类查看权限。';
    if (
      !row?.categoryVersions ||
      !row.categoryIds ||
      !row.categoryPaths ||
      row.categoryIds.length !== row.categoryPaths.length ||
      baseline.value.some((item) => !item.path || row.categoryVersions?.[item.id] == null)
    )
      return '未取得完整供货组合，暂不可调整分类。其他资料仍可修改。';
    return '';
  });
  function canChangeCategory(operation: 'add' | 'restore' | 'remove' | 'primary') {
    const field = operation === 'add' ? 'categoryId' : operation === 'primary' ? 'primaryFlag' : 'enabled';
    return (
      mode.value === 'CHANGE' &&
      showCategories.value &&
      !categoryIssue.value &&
      user.hasPermission('srm:relation:' + operation) &&
      user.canEditField('srmRelation', field)
    );
  }
  const canSetPrimary = computed(() => mode.value === 'ADMIT' || canChangeCategory('primary'));
  const isRestore = (id: Id) => !originalIds.value.includes(id) && current.value?.categoryVersions?.[id] != null;
  const canRemove = (id: Id) =>
    !originalIds.value.includes(id) || (canChangeCategory('remove') && (id !== current.value?.primaryCategoryId || canSetPrimary.value));
  const removed = computed(() => baseline.value.filter((item) => !categoryIds.value.includes(item.id)));
  const categoryText = useIdReferences({
    source: 'srmDirectory', slot: 'category', label: '供货分类', view: 'detail',
    enabled: () => canShowReferences() && tab.value === 'categories' && showCategories.value && view('categoryIds'),
    ids: () => [...categoryIds.value, ...removed.value.map((item) => item.id)],
  });
  const categoriesChanged = computed(
    () =>
      mode.value === 'CHANGE' &&
      (primaryCategoryId.value !== current.value?.primaryCategoryId ||
        removed.value.length > 0 ||
        categoryIds.value.some((id) => !originalIds.value.includes(id)))
  );
  function resetCategories() {
    selected.value = baseline.value;
    primaryCategoryId.value = current.value?.primaryCategoryId;
  }
  function categoryRows(items: DirectoryVO[]) {
    if (items.some((item) => (mainName.value === '原料厂' ? !['面料', '辅料'].includes(item.mainName ?? '') : mainName.value !== item.mainName))) {
      message.warning('供货分类与档案供货类型不一致');
      return;
    }
    return items.map((item) => ({ id: item.id, path: [item.mainName, item.firstName, item.name].filter(Boolean).join(' / ') }));
  }
  function selectCategories(_value: unknown, items: DirectoryVO[]) {
    const rows = categoryRows(items);
    if (!rows || mode.value !== 'ADMIT' || saving.value) return;
    selected.value = rows;
    if (kind.value === 2) void loadCrafts();
    if (!items.some((item) => item.id === primaryCategoryId.value)) primaryCategoryId.value = undefined;
  }
  // 目录列表不返回工艺名称。仅在加工厂准入时读取已选分类的详情，已读取的项在当前表单内复用。
  const crafts = reactive(new Map<Id, string[] | 'pending' | 'failed'>());
  const canReadCrafts = computed(
    () =>
      kind.value === 2 &&
      mode.value === 'ADMIT' &&
      view('processCraft') &&
      user.hasPermission('srm:directory:query') &&
      user.canViewField('srmDirectory', 'craftIds') &&
      user.hasPermission('product:craft:query') &&
      user.canViewField('productCraft', 'name')
  );
  const craftLoading = computed(() => canReadCrafts.value && categoryIds.value.some((id) => crafts.get(id) === 'pending'));
  const craftFailed = computed(() => canReadCrafts.value && categoryIds.value.some((id) => crafts.get(id) === 'failed'));
  const mappedCraft = computed(() => {
    if (!canReadCrafts.value) return '';
    const names = categoryIds.value.flatMap((id) => {
      const items = crafts.get(id);
      return Array.isArray(items) ? items : [];
    });
    return [...new Set(names)].join('、');
  });
  const manualCraft = computed(
    () => canReadCrafts.value && categoryIds.value.length > 0 && !mappedCraft.value && !craftLoading.value && !craftFailed.value
  );
  const craftPreview = computed(() => {
    if (mode.value !== 'ADMIT') return current.value?.processCraft || '—';
    if (!canReadCrafts.value) return '无权查看分类关联的工艺';
    if (!selected.value.length) return '选择供货分类后自动带出';
    if (craftLoading.value) return '正在读取分类工艺…';
    if (craftFailed.value) return '分类工艺读取失败，请在供货分类页签重新读取';
    return mappedCraft.value || draft.value.processCraft || '当前分类未关联工艺，请填写加工工艺';
  });
  async function loadCrafts() {
    if (!canReadCrafts.value || !open.value || saving.value) return;
    const token = seq;
    const missing = categoryIds.value.filter((id) => !crafts.has(id) || crafts.get(id) === 'failed');
    await Promise.all(
      missing.map(async (id) => {
        crafts.set(id, 'pending');
        try {
          const { data } = await directoryApi.queryDetail(id);
          if (!valid(token) || !canReadCrafts.value) return;
          const names = data.craftNames?.filter(Boolean) ?? [];
          crafts.set(id, data.id === id && Array.isArray(data.craftIds) && names.length === data.craftIds.length ? names : 'failed');
        } catch {
          if (valid(token)) crafts.set(id, 'failed');
        }
      })
    );
  }
  // 变更仅追加明确选中的行。选择器过滤掉的停用分类仍保留，不能随本次选择被隐式解除。
  function addCategories(_value: unknown, items: DirectoryVO[]) {
    const rows = categoryRows(items);
    if (!rows || saving.value || mode.value !== 'CHANGE' || !adjustCategories.value) return;
    const incoming = rows.filter((item) => !categoryIds.value.includes(item.id));
    if (incoming.some((item) => !originalIds.value.includes(item.id) && !canChangeCategory(isRestore(item.id) ? 'restore' : 'add'))) {
      message.warning('请核对新增或恢复供货组合的操作及字段权限');
      return;
    }
    selected.value = [...selected.value, ...incoming];
  }
  function removeCategory(id: Id) {
    if (saving.value || !canRemove(id)) return;
    selected.value = selected.value.filter((item) => item.id !== id);
    if (primaryCategoryId.value === id) primaryCategoryId.value = undefined;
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
        [...Object.values(SRM_PROFILE_ABILITY_ENUM), ...Object.values(SRM_PROFILE_KIND_ENUM), ...Object.values(SRM_PROFILE_SUPPLY_ENUM)].find((item) => item.value === row[field])?.desc || '—'
      );
    return row[field] || '—';
  }
  let seq = 0,
    lookup = 0;
  let session = captureSession();
  const approvalWarning = ref('');
  const adminTrial = ref(false);
  // 只校验本人可见的设置。空值也可能来自人员范围裁剪，提交时由服务端按最新配置复核。
  async function checkStatusApproval(token: number) {
    // 供应链总监优先按岗位会签，不能用备用审批人是否为空推断此节点无法办理。
    if (!user.hasPermission('srm:rules:query') || !canViewSetting(user, 'secondDirectorId')) return;
    try {
      const { data } = await rulesApi.settings();
      if (!valid(token)) return;
      adminTrial.value = data.adminTrial === true;
      if (adminTrial.value) return;
      if (!data.secondDirectorId) {
        approvalWarning.value = '设计总监未设置或不可见，请在「系统支撑 → 系统配置 → 供应商配置 → 组织与周期」核对。';
      } else if (data.secondDirectorId === user.id) {
        approvalWarning.value = '申请人不能审批自己的整档申请，请由其他经办人提交。';
      }
    } catch {
      if (valid(token)) approvalWarning.value = '未能提前核对整档审批人，提交时会再次校验。';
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
    crafts.clear();
    matches.value = [];
  }
  onBeforeUnmount(close);
  watch(() => props.archiveId, () => {
    clearArchive();
    close();
  }, { flush: 'sync' });
  watch(
    () => [user.loginStamp, user.permissionsReady, user.permissionVersion, user.fieldPermissionMap],
    () => {
      clearArchive();
      if (open.value) close();
    }
  );
  async function requestClose() {
    if (archiveForm.value?.open) return !busy.value && archiveForm.value.requestClose();
    return !open.value || (!busy.value && !!(await panel.value?.requestClose()));
  }
  async function showModal(
    type: ArchiveType,
    action: Mode,
    ids: Id[],
    listRow?: { id: Id; archiveType?: ArchiveType | null; admitted?: boolean | null; version?: number }
  ) {
    if (archiveReadonly.value && (!props.archiveId || (action !== 'APPLICATION' && (action !== 'DETAIL' || ids[0] !== props.archiveId)))) return;
    const openingSession = captureSession();
    if (!(await requestClose()) || !isCurrentSession(openingSession)) return;
    if (
      (ids.length !== 1 && action !== 'ADMIT' && !['ENABLE', 'DISABLE', 'EXIT'].includes(action)) ||
      (action === 'ADMIT' && ids.length > 1) ||
      (!ids.length && action !== 'ADMIT')
    )
      return;
    clearArchive();
    session = openingSession;
    const token = ++seq;
    kind.value = type;
    mode.value = action;
    batchComplete.value = false;
    isNew.value = action === 'ADMIT' && ids.length === 0;
    approvalWarning.value = '';
    adminTrial.value = false;
    targets.value = [];
    application.value = undefined;
    blocked.value = '';
    reason.value = '';
    opinion.value = '';
    attachmentId.value = undefined;
    batchFiles.value = {};
    selected.value = [];
    adjustCategories.value = false;
    crafts.clear();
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
    if (statusMode.value) void checkStatusApproval(token);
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
        const canOpenArchive = () => valid(token) && !archiveReadonly.value && has('query') && view('archiveType');
        const canCheckAdmission = () => canOpenArchive() && view('admitted') && sourceView('archiveType');
        // 明确未准入时以原档实时状态分流。已准入或缺少判断依据时仍按准入详情打开。
        if (action === 'DETAIL' && listRow?.id === ids[0] && listRow.admitted === false && listRow.version === 0 && canCheckAdmission()) {
          if (listRow.archiveType != null && listRow.archiveType !== type) {
            blocked.value = '档案身份不符，请刷新后核对';
            return;
          }
          const result = await openArchive(type, listRow.id, 'basic', canCheckAdmission, true);
          if (!valid(token)) return;
          if (result === 'mismatch') {
            blocked.value = '档案身份不符，请刷新后核对';
            return;
          }
          if (result !== 'profile') {
            close();
            return;
          }
        }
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
        // 未建立本地供货资料时仅编辑原档，不因来源不同另建准入记录。原档按自己的权限、审核状态和版本控制保存。
        if (row && !archiveReadonly.value && (action === 'DETAIL' || action === 'CHANGE')) {
          if (row.id !== ids[0] || (row.archiveType && row.archiveType !== type)) {
            blocked.value = '档案身份不符，请刷新后核对';
            return;
          }
          if (row.version === 0 && row.admitted !== true && !row.changeRestriction && !row.exited) {
            await openArchive(type, row.id, 'basic', canOpenArchive);
            if (valid(token)) close();
            return;
          }
          mode.value = readOnlyReason.value ? 'DETAIL' : 'CHANGE';
        }
        if (kind.value === 1 && (action === 'ADMIT' || action === 'ENABLE') && sourceView('status')) {
          const denied = records.find((record) => externalActivationIssue(record));
          if (denied) {
            blocked.value = identity(denied) + ' ' + externalActivationIssue(denied) + '，暂不可' + (action === 'ADMIT' ? '关联准入' : '启用');
            return;
          }
        }
        if (row && action === 'ADMIT' && sourceView('status') && row.status === PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.value) {
          blocked.value = '档案已停用，请先在原档案启用后再申请准入';
          return;
        }
        if (row && action === 'ADMIT' && kind.value === 1 && !row.supplyType) {
          blocked.value = '原档案缺少可见的供货类型，请先核对原档案';
          return;
        }
        if (row && action === 'ADMIT' && row.admitted === true) {
          blocked.value = '已准入，请选择资料变更';
          return;
        }
        if (needsIntroducer.value && !editable('introducerId')) {
          blocked.value = '关联准入需指定实际引入人，请核对员工查询和引入人填写权限';
          return;
        }
        if ((action === 'CHANGE' || statusMode.value) && view('admitted') && records.some((record) => record.admitted === false)) {
          blocked.value = statusMode.value ? '所选单位包含未准入档案。未准入单位请在原档案办理启停。' : '请先办理准入';
          return;
        }
        if (statusMode.value) {
          const invalid = records.find(
            (record) =>
              (action === 'EXIT' && view('exited') && record.exited) ||
              (sourceView('status') &&
                ((action === 'ENABLE' && record.status === PARTNER_SUPPLIER_STATUS_ENUM.ENABLED.value) ||
                  (action === 'DISABLE' && record.status === PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.value)))
          );
          if (invalid) {
            blocked.value = identity(invalid) + ' 已' + statusLabel.value + '，请重新选择档案。';
            return;
          }
        }
        fillProfile(row);
      }
    } catch {
      if (valid(token)) blocked.value = '档案或申请读取失败，请重新打开';
    } finally {
      if (valid(token)) loading.value = false;
    }
  }
  function fillProfile(row?: Profile, preserve = false) {
    const keepTab = groups.value.some(({ key }) => tab.value === key) || (showCategories.value && tab.value === 'categories') ||
      (mode.value === 'CHANGE' && tab.value === 'original');
    if (!preserve || !keepTab) tab.value = groups.value[0]?.key ?? (showCategories.value ? 'categories' : 'data');
    if (mode.value === 'CHANGE') resetCategories();
    const initial: Fields = {};
    for (const field of fields.value) initial[field] = row?.[field] ?? undefined;
    if (kind.value === 2) initial.supplyType = 'FACTORY';
    original.value = initial;
    draft.value = { ...initial };
    files.value = { licenseFileId: row?.licenseFile ? [row.licenseFile] : [], invoiceFileId: row?.invoiceFile ? [row.invoiceFile] : [] };
  }
  defineExpose({ showModal, open: computed(() => open.value || !!archiveForm.value?.open), requestClose });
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
    if (supplyConflict.value) {
      tab.value = 'categories';
      message.warning(supplyConflict.value);
      return;
    }
    if (invoiceConflict.value && (action === 'ADMIT' || ['invoiceAbility', 'invoiceKind', 'invoiceRate', 'actualRate'].some((key) => key in patch))) {
      tab.value = 'billing';
      message.warning(invoiceConflict.value);
      return;
    }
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
      if (craftFailed.value) {
        tab.value = 'categories';
        message.warning('请重新读取分类工艺后提交');
        return;
      }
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
      if (kind.value === 1 && createEdit('supplyType') && draft.value.supplyType) body.supplyType = draft.value.supplyType;
    } else if (categoriesChanged.value) {
      const error = admissionIssue(undefined, categoryIds.value, primaryCategoryId.value);
      const invalid =
        !showCategories.value ||
        categoryIssue.value ||
        !current.value?.categoryVersions ||
        (primaryCategoryId.value !== current.value.primaryCategoryId && !canSetPrimary.value) ||
        removed.value.some((item) => !canRemove(item.id)) ||
        categoryIds.value.some((id) => !originalIds.value.includes(id) && !canChangeCategory(isRestore(id) ? 'restore' : 'add'));
      if (error || invalid) {
        tab.value = 'categories';
        message.warning(error || '分类数据或权限已变化，请重新核对后办理');
        return;
      }
      body.categoryIds = categoryIds.value;
      body.primaryCategoryId = primaryCategoryId.value;
      body.categoryVersions = current.value?.categoryVersions;
    } else if (!Object.keys(patch).length && !profileExtra.value.dirty) {
      message.info('请先修改供方资料');
      return;
    }
    return { ...body, ...patch, profileExtensions: profileExtra.value.patch() };
  }
  async function refreshSaved(token: number, action: Action | 'DETAIL', applicationId?: Id) {
    const type = kind.value;
    const previous = current.value;
    const active = () => valid(token) && kind.value === type && !permissionIssue('DETAIL', false);
    if (!active()) return false;
    let id = previous?.id;
    if (action !== 'DETAIL') {
      // 准入/变更返回的是申请主键。新建档案只能通过这次申请的 archiveId 找回。
      const saved = await readSaved(applicationId, profileApi.change);
      if (!saved || !active() || (saved.archiveType && saved.archiveType !== type) || (saved.action && saved.action !== action) ||
          (id && saved.archiveId && saved.archiveId !== id)) return false;
      if (statusMode.value) {
        application.value = saved;
        mode.value = 'APPLICATION';
        approvalWarning.value = reason.value = opinion.value = '';
        attachmentId.value = undefined;
        await nextTick();
        return active() && !!(await changeExtra.value?.settled());
      }
      // archiveId 是申请返回的定位主键（PLAIN）。详情查询权和原档操作权仍单独核验。
      if (!id) {
        if (!saved.archiveId) return false;
        id = saved.archiveId;
      }
    }
    const row = await readSaved(id, (key) => profileApi.detail(key, type), previous?.version);
    if (!row || !active() || (row.archiveType && row.archiveType !== type) || !row.version || row.admitted === false ||
        !Number.isSafeInteger(row.archiveVersion) || row.archiveVersion < 0 || (previous && row.archiveVersion < previous.archiveVersion) ||
        (action === 'CHANGE' && row.version === previous?.version)) return false;
    targets.value = [row];
    isNew.value = false;
    mode.value = action === 'DETAIL' || readOnlyReason.value ? 'DETAIL' : 'CHANGE';
    reason.value = opinion.value = '';
    attachmentId.value = undefined;
    crafts.clear();
    fillProfile(row, true);
    await nextTick();
    if (!active() || !(await profileExtra.value?.settled())) return false;
    return active() && (mode.value !== 'CHANGE' || !!(await changeExtra.value?.settled(true)));
  }
  async function submit(decision?: Decision | 'WITHDRAW') {
    if (archiveReadonly.value || !open.value || busy.value || blocked.value || !isCurrentSession(session) || !has('query') || !partner('query'))
      return;
    const token = seq;
    saving.value = true;
    let written = 0;
    try {
      const item = application.value;
      const action = mode.value;
      const retain = capture(() => valid(token));
      let applicationId: Id | undefined;
      if (action === 'APPLICATION') {
        if (!item || !decision) return;
        const target = { id: item.id, version: item.version };
        if (decision === 'WITHDRAW') {
          if (!canWithdraw.value) return;
          await profileApi.withdraw(target);
        } else {
          if (!canDecide.value || (decision === 'APPROVED' && approvalIssue.value)) return;
          if (!opinion.value.trim()) {
            message.warning('请填写审批意见');
            return;
          }
          const decide = item.stage === 'FINANCE' ? profileApi.finance : profileApi.decide;
          await decide({ ...target, decision, opinion: opinion.value.trim() });
        }
      } else if (action === 'DETAIL') {
        const row = current.value;
        if (!row || !canUpdate.value || !profileExtra.value?.dirty || !profileExtra.value.validate()) return;
        await profileApi.update({ id: row.id, archiveType: kind.value, version: row.version, extensions: profileExtra.value.patch() });
      } else {
        const body = await prepare(action);
        if (!body || !valid(token)) return;
        const send = action === 'ADMIT' ? profileApi.admit : action === 'CHANGE' ? profileApi.submit : profileApi.status;
        const records = targets.value.length ? targets.value : [undefined];
        for (const row of records) {
          if (!valid(token) || permissionIssue(action, !row)) return;
          const request = row ? { ...body, archiveId: row.id, archiveVersion: row.archiveVersion, version: row.version } : body;
          if (row && records.length > 1 && canAttach.value && batchFiles.value[row.id]) request.attachmentId = batchFiles.value[row.id];
          applicationId = (await send(request))?.data;
          if (!valid(token)) return;
          results.value[written++] = '已提交';
        }
      }
      if (!valid(token)) return;
      const result =
        action === 'ADMIT'
          ? '准入已生效'
          : action === 'CHANGE'
          ? '资料变更已生效'
          : statusMode.value
          ? '已提交 ' + written + ' 家申请，等待供应链总监会签'
          : action === 'DETAIL' ? '供方资料已保存' : '操作成功';
      message.success(result);
      if (action === 'APPLICATION') {
        close();
        emit('reloadList');
        return;
      }
      emit('reloadList');
      if (written > 1) {
        batchComplete.value = true;
        blocked.value = result;
        await nextTick();
        panel.value?.resetChanges?.();
        return true;
      }
      return await retain(() => refreshSaved(token, action, applicationId), result);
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
  .profile-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
    overflow-wrap: anywhere;
  }
  .profile-body > * {
    min-width: 0;
  }
  .profile-body :deep(.ant-form-item) {
    margin-bottom: 0;
  }
  .profile-loading {
    min-height: 200px;
  }
  .reference {
    color: var(--di-secondary);
    overflow-wrap: anywhere;
    font-weight: normal;
  }
  .workflow,
  .category-row,
  .category-summary {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
  }
  .workflow {
    border-inline-start: 3px solid var(--di-link);
    padding-inline-start: 12px;
  }
  .workflow span + span {
    color: var(--di-secondary);
  }
  .category-row {
    padding-block: 4px;
    border-bottom: 1px solid var(--di-line);
  }
  .category-row :deep(.ant-radio-wrapper) {
    flex: 1 1 180px;
    min-width: 0;
    white-space: normal;
  }
  .category-summary {
    color: var(--di-secondary);
  }
  .craft-value {
    display: inline-block;
    padding-block: 5px;
    overflow-wrap: anywhere;
  }
  .impact {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    align-items: center;
    overflow-wrap: anywhere;
  }
  .profile-request {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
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
