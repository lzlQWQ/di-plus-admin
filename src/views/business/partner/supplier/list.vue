<!--
  * 往来单位供应商档案管理主页面（左树右表：左侧可维护供应商分类树 + 右侧只读列表/调序/三类审核/导入导出，统一双击或点击详情进入表单维护）
  *
  * @author lzl
  * @since 2026-12-23
  -->
<template>
  <div class="partner-supplier-page">
    <a-result v-if="!canQuery" status="403" title="没有供应商档案查询权限" />
    <div v-else class="supplier-layout">
      <a-card size="small" :bordered="false" class="supplier-tree-card" title="供应商分类">
        <CategoryTree
          ref="categoryTreeRef"
          archive-type="supplier"
          :editable="true"
          :selected-id="query.categoryId ?? null"
          :disabled="busy"
          @select="handleCategorySelect"
          @refresh="handleCategoriesRefresh"
        />
      </a-card>

      <div class="supplier-main">
        <a-form class="query-form" :disabled="busy" :model="query" @finish="handleSearch">
          <a-row class="query-form-row">
            <a-form-item label="关键字" class="query-form-item">
              <a-input v-model:value.trim="query.keyword" allow-clear style="width: 220px" placeholder="编码 / 名称 / 简称 / 联系人 / 税号" />
            </a-form-item>
            <a-form-item v-if="userStore.canViewField(RESOURCE_CODE, 'supplierType')" label="供货类型" class="query-form-item">
              <a-select v-model:value="query.supplierType" :options="supplierTypeOptions" allow-clear style="width: 120px" placeholder="全部类型" />
            </a-form-item>
            <a-form-item v-if="userStore.canViewField(RESOURCE_CODE, 'supplierCategory')" label="供应商分类" class="query-form-item">
              <DictSelect
                v-model:value="query.supplierCategory"
                :dict-code="PARTNER_SUPPLIER_DICT_CODE.SUPPLIER_CATEGORY"
                width="140px"
                placeholder="全部分类"
              />
            </a-form-item>
            <a-form-item v-if="userStore.canViewField(RESOURCE_CODE, 'status')" label="启停状态" class="query-form-item">
              <a-select v-model:value="query.status" :options="statusOptions" allow-clear style="width: 110px" placeholder="全部" />
            </a-form-item>
            <a-form-item v-if="userStore.canViewField(RESOURCE_CODE, 'checkState')" label="审核状态" class="query-form-item">
              <a-select v-model:value="query.checkState" :options="auditStateOptions" allow-clear style="width: 110px" placeholder="全部" />
            </a-form-item>
            <a-form-item v-if="userStore.canViewField(RESOURCE_CODE, 'financeState')" label="财务审核" class="query-form-item">
              <a-select v-model:value="query.financeState" :options="auditStateOptions" allow-clear style="width: 110px" placeholder="全部" />
            </a-form-item>
            <a-form-item v-if="userStore.canViewField(RESOURCE_CODE, 'filesState')" label="附件审核" class="query-form-item">
              <a-select v-model:value="query.filesState" :options="auditStateOptions" allow-clear style="width: 110px" placeholder="全部" />
            </a-form-item>
            <a-form-item class="query-form-item">
              <a-space>
                <a-button type="primary" html-type="submit">
                  <template #icon><SearchOutlined /></template>
                  查询
                </a-button>
                <a-button @click="handleReset">
                  <template #icon><ReloadOutlined /></template>
                  重置
                </a-button>
              </a-space>
            </a-form-item>
            <a-form-item class="query-form-item">
              <QuickFilter module="partnerSupplier" :value="extensionFilter" @apply="applyExtensionFilter" />
            </a-form-item>
        </a-row>
        </a-form>

        <a-card size="small" :bordered="false">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <ProfileActions
                v-if="userStore.hasPermission('srm:profile:query')"
                :archive-type="1" :targets="list.targets" :disabled="locked"
                @reload-list="requestRefresh"
              />
              <a-button
                v-if="canCreate"
                :type="canAdmit ? 'default' : 'primary'"
                :disabled="locked"
                :title="canAdmit ? '仅建立基础档案，后续可选中档案办理关联准入' : undefined"
                @click="handleCreate"
              >
                <template #icon><PlusOutlined /></template>
                {{ canAdmit ? '仅建档' : '新建' }}
              </a-button>
              <a-button v-if="canDetail" :disabled="locked || !list.single" @click="companyTools ? companyTools.detail(list.single?.id, () => handleOpenDetail()) : handleOpenDetail()">
                <template #icon><EyeOutlined /></template>
                详情
              </a-button>
              <a-button v-if="canOrderUp" :disabled="locked || !canMoveCurrent('up')" :title="orderBlockedTip" @click="handleChangeOrder('up')">
                <template #icon><ArrowUpOutlined /></template>
                上移
              </a-button>
              <a-button v-if="canOrderDown" :disabled="locked || !canMoveCurrent('down')" :title="orderBlockedTip" @click="handleChangeOrder('down')">
                <template #icon><ArrowDownOutlined /></template>
                下移
              </a-button>
              <a-button v-if="canSyncRates" :disabled="locked || !actionCandidates.length" @click="previewRates">同步币种汇率</a-button>
              <!-- 双击的第一击会切换选中行，避免增删按钮导致表格换位。 -->
              <a-button
                v-if="canEnable"
                :disabled="locked || !allowBaseStatus || !enableTargets.length || !!enableIssue"
                :title="enableIssue || undefined"
                @click="handleChangeStatus(1)"
              >
                <template #icon><CheckOutlined /></template>
                {{ canSeeAdmission ? '启用未准入档案' : '启用' }}
              </a-button>
              <a-button v-if="canDisable" :disabled="locked || !allowBaseStatus || !disableTargets.length" @click="handleChangeStatus(0)">
                <template #icon><StopOutlined /></template>
                {{ canSeeAdmission ? '停用未准入档案' : '停用' }}
              </a-button>
              <a-button v-if="canApprove" :disabled="locked || !approveTargets.length" @click="handleChangeApproval(true)">
                <template #icon><AuditOutlined /></template>
                审核
              </a-button>
              <a-button v-if="canRevoke" :disabled="locked || !revokeTargets.length" @click="handleChangeApproval(false)">
                <template #icon><RollbackOutlined /></template>
                撤审
              </a-button>
              <a-button v-if="canFinanceApprove" :disabled="locked || !financeApproveTargets.length" @click="handleChangeFinanceApproval(true)">
                财务审核
              </a-button>
              <a-button v-if="canFinanceRevoke" :disabled="locked || !financeRevokeTargets.length" @click="handleChangeFinanceApproval(false)">
                撤财审
              </a-button>
              <a-button v-if="canExtension" :disabled="locked || !extensionTargets.length" @click="openExtensionModal">
                <template #icon><EditOutlined /></template>
                修改备用字段1
              </a-button>
              <a-button v-if="canImport" :disabled="locked" @click="handleOpenImport('standard')">
                <template #icon><ImportOutlined /></template>
                导入
              </a-button>
              <a-button v-if="canExport" :disabled="locked || !rows.length" @click="handleExportCurrentPage">
                <template #icon><ExportOutlined /></template>
                导出
              </a-button>
              <a-button v-if="canTranslationImport" :disabled="locked" @click="handleOpenImport('translation')"> 多语言导入 </a-button>
              <a-button v-if="canTranslationExport" :disabled="locked" @click="handleExportTranslations"> 多语言导出 </a-button>
              <a-button v-if="canManual" :disabled="locked" @click="openManualModal">
                <template #icon><BookOutlined /></template>
                操作手册
              </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="partnerSupplier" :columns="columns" :rows="rows" />
        </div>
            <div class="table-setting-block">
              <TableOperator
                v-if="userStore.permissionsReady && canSettings"
                :key="columnSignature"
                :model-value="referenceSettings"
                :table-id="tableId"
                :refresh="requestRefresh"
                @update:model-value="handleColumnsChange"
                @columns-state="referenceSettingsChanged"
              />
            </div>
          </div>

          <a-alert v-if="failed" type="error" show-icon message="供应商列表加载失败，请刷新重试" />
          <RecordTable
            v-else
            :columns="displayColumns"
            :data-source="rows"
            :pagination="false"
            :loading="loading"
            size="small"
            bordered
            row-key="id"
            v-bind="list.table"
            :query="query"
            @query-change="handleSearch"
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record }">
              <a v-if="column.dataIndex === 'code' && canDetail && record.code" @click.stop="list.open(record)">{{ record.code }}</a>
              <template
                v-else-if="
                  ['purchasePeriod', 'discountRate', 'invoiceTax', 'taxRate', 'exchangeRate', 'score', 'produceEfficiency', 'cpm'].includes(
                    column.dataIndex
                  )
                "
              >
                {{ displayDecimal(record[column.dataIndex]) }}
              </template>
              <template v-else-if="column.dataIndex === 'supplierType'">
                <a-tag v-if="record.supplierType === 1" :color="PARTNER_SUPPLIER_TYPE_ENUM.FABRIC.color">
                  {{ PARTNER_SUPPLIER_TYPE_ENUM.FABRIC.desc }}
                </a-tag>
                <a-tag v-else-if="record.supplierType === 2" :color="PARTNER_SUPPLIER_TYPE_ENUM.ACCESSORY.color">
                  {{ PARTNER_SUPPLIER_TYPE_ENUM.ACCESSORY.desc }}
                </a-tag>
                <a-tag v-else-if="record.supplierType === 3" :color="PARTNER_SUPPLIER_TYPE_ENUM.ALL.color">
                  {{ PARTNER_SUPPLIER_TYPE_ENUM.ALL.desc }}
                </a-tag>
                <span v-else>—</span>
              </template>
              <template v-else-if="column.dataIndex === 'status'">
                <a-tag v-if="record.status === 1" :color="PARTNER_SUPPLIER_STATUS_ENUM.ENABLED.color">
                  {{ PARTNER_SUPPLIER_STATUS_ENUM.ENABLED.desc }}
                </a-tag>
                <a-tag v-else-if="record.status === 0" :color="PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.color">
                  {{ PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.desc }}
                </a-tag>
                <span v-else>—</span>
                <div v-if="record.externalMode && userStore.canViewField(RESOURCE_CODE, 'status')">
                  <EnumTag enum-name="PARTNER_SUPPLIER_EXTERNAL_MODE_ENUM" :value="record.externalMode" />
                </div>
              </template>
              <template v-else-if="['checkState', 'financeState', 'filesState'].includes(column.dataIndex)">
                <EnumTag enum-name="PARTNER_SUPPLIER_AUDIT_STATE_ENUM" :value="record[column.dataIndex]" />
              </template>
              <template v-else-if="column.dataIndex === 'categoryNames'">
                <span>{{ (record.categoryNames || []).join('、') || '—' }}</span>
              </template>
              <template v-else-if="column.dataIndex === 'pcRoleNames'">
                <span>{{ (record.pcRoleNames || []).join('、') || '—' }}</span>
              </template>
            </template>
          </RecordTable>

          <div v-if="!failed" class="query-table-page">
            <span class="record-count">已选 {{ list.selected.length }} 条</span>
            <a-pagination
              :current="query.pageNum"
              :page-size="query.pageSize"
              show-size-changer
              show-quick-jumper
              show-less-items
              :page-size-options="PAGE_SIZE_OPTIONS"
              :show-total="showTableTotal"
              :total="total"
              @change="handlePageChange"
            />
          </div>
        </a-card>
      </div>
    </div>

    <a-modal v-model:open="ratesOpen" title="同步币种汇率" :width="760" :mask-closable="!syncing" :closable="!syncing" :keyboard="!syncing">
      <a-alert type="info" show-icon message="仅更新勾选供应商的汇率。历史名称须唯一匹配，已过期或重名的币种请在详情手动确认。" />
      <div class="supplier-rate-preview">
        <div v-for="item in rates" :key="item.row.id">
          <a-checkbox v-model:checked="item.selected" :disabled="syncing || !!item.reason">{{
            item.row.name || item.row.code || '供应商'
          }}</a-checkbox>
          <span>{{ item.row.currencyName || '未登记币种' }}</span>
          <span>{{ displayDecimal(item.row.exchangeRate) || '—' }} → {{ displayDecimal(item.money?.exchangeRate) || '—' }}</span>
          <a-tag v-if="item.reason" :color="item.reason === '已更新' ? 'success' : 'default'">{{ item.reason }}</a-tag>
          <div v-if="rateDetails.length" class="rate-details">
            <span v-for="column in rateDetails" :key="column.key">
              <span>{{ column.title }}</span> {{ column.companyDisplay(item.row) }}
            </span>
          </div>
        </div>
      </div>
      <template #footer>
        <a-button :disabled="syncing" @click="ratesOpen = false">关闭</a-button>
        <a-button type="primary" :disabled="!selectedRates.length" :loading="syncing" @click="syncRates">更新 {{ selectedRates.length }} 家</a-button>
      </template>
    </a-modal>

    <SupplierForm ref="formRef" :configuration="configuration" :categories="categories" :navigation="list.navigation" @reload-list="refreshSaved" />

    <ArchiveImport ref="importRef" @success="requestRefresh" />

    <a-modal
      :open="extensionModalOpen"
      title="批量修改备用字段 1"
      :mask-closable="false"
      :closable="!extensionSubmitting"
      :keyboard="!extensionSubmitting"
      @cancel="closeExtensionModal"
    >
      <a-alert v-if="batchBlocked" type="warning" show-icon :message="batchBlocked" />
      <a-alert v-else-if="actionCandidates.length !== batchTargets.length" type="info" show-icon message="仅修改本次选中的未审核供应商。" />
      <a-form layout="vertical">
        <a-form-item :label="`目标记录数：${batchTargets.length} 条`">
          <a-input
            v-model:value="extensionDraftValue"
            :maxlength="255"
            allow-clear
            :disabled="extensionSubmitting || !!batchBlocked"
            placeholder="请输入备用字段 1 内容（留空表示清空）"
          />
        </a-form-item>
      </a-form>
      <template #footer>
        <div class="supplier-modal-footer">
          <a-space>
            <a-button :disabled="extensionSubmitting" @click="closeExtensionModal">{{ batchCommitted ? '关闭' : '取消' }}</a-button>
            <a-button type="primary" :loading="extensionSubmitting" :disabled="!canSaveExtension" @click="confirmChangeExtension">保存</a-button>
          </a-space>
        </div>
      </template>
    </a-modal>

    <a-modal v-model:open="manualModalOpen" title="供应商档案操作手册" :footer="null">
      <a-spin :spinning="manualLoading">
        <a-list v-if="manualDocs.length" :data-source="manualDocs" bordered size="small">
          <template #renderItem="{ item }">
            <a-list-item>
              <a @click="openHelpDocDetail(item.id)">{{ item.title }}</a>
            </a-list-item>
          </template>
        </a-list>
        <a-empty v-else description="当前菜单尚未关联操作手册" />
      </a-spin>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
  import { useArchiveTable, useArchiveSettingsFallback } from '/@/components/business/partner/archive-fields';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  const dynamicParams = () => extensionFilter.value ? {extensionFilter:extensionFilter.value} : {};
  import { defineAsyncComponent as companyComponent } from 'vue';
  const ProfileActions = companyComponent(() => import('/@/views/business/srm/profile/components/profile-actions.vue'));
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { canSelectSubject } from '/@/components/business/delivery/linked-archive';
  import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
  import type { BasicCurrencyVO } from '/@/api/business/basic/currency/currency-model';
  import { displayDecimal } from '/@/lib/decimal';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { Modal, message } from 'ant-design-vue';
  import {
    ArrowDownOutlined,
    ArrowUpOutlined,
    AuditOutlined,
    BookOutlined,
    CheckOutlined,
    EditOutlined,
    ExportOutlined,
    EyeOutlined,
    ImportOutlined,
    PlusOutlined,
    ReloadOutlined,
    RollbackOutlined,
    SearchOutlined,
    StopOutlined,
  } from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import CategoryTree from '/@/views/business/partner/category/components/category-tree.vue';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
  import {
    externalActivationIssue,
    type PartnerConfigurationVO,
    type PartnerSupplierQueryModel,
    type PartnerSupplierTargetModel,
    type PartnerSupplierVO,
  } from '/@/api/business/partner/supplier/supplier-model';
  import type { PartnerCategoryVO } from '/@/api/business/partner/category/category-model';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import {
    PARTNER_SUPPLIER_AUDIT_STATE_ENUM,
    PARTNER_SUPPLIER_AUDIT_STATE_OPTIONS,
    PARTNER_SUPPLIER_DICT_CODE,
    PARTNER_SUPPLIER_STATUS_ENUM,
    PARTNER_SUPPLIER_STATUS_OPTIONS,
    PARTNER_SUPPLIER_TYPE_ENUM,
    PARTNER_SUPPLIER_TYPE_OPTIONS,
  } from '/@/constants/business/partner/supplier/supplier-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useArchiveBatch } from '../archive/batch-save';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ArchiveImport, { type SupplierImportMode } from './components/archive-import.vue';
  import SupplierForm from './form.vue';

  interface SupplierColumn {
    title: string;
    dataIndex: keyof PartnerSupplierVO;
    width: number;
    ellipsis?: boolean;
    fieldCode?: string;
    resourceCode?: string;
  }

  const RESOURCE_CODE = 'partnerSupplier';
  const tableId = TABLE_ID_CONST.BUSINESS.PARTNER_SUPPLIER;

  const route = useRoute();
  const router = useRouter();
  const userStore = useUserStore();

  const loading = ref(false);
  const busy = ref(false);
  const failed = ref(false);
  const total = ref(0);
  const rows = ref<PartnerSupplierVO[]>([]);
  const categories = shallowRef<PartnerCategoryVO[]>([]);

  const configuration = ref<PartnerConfigurationVO>({
    autoCodeEnabled: true,
    allowDuplicateName: false,
    useIntl: false,
    certificateEnabled: false,
    importEnabled: true,
    translationImportEnabled: false,
    importColumns: [],
    importRequiredColumns: [],
    translationColumns: [],
    translationRequiredColumns: [],
  });

  const query = reactive<PartnerSupplierQueryModel>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    keyword: undefined,
    categoryId: undefined,
    supplierType: undefined,
    supplierCategory: undefined,
    status: undefined,
    checkState: undefined,
    financeState: undefined,
    filesState: undefined,
  });

  const formRef = ref<{
    open: boolean;
    saving: boolean;
    openCreate: (categoryId?: Id | null) => Promise<void>;
    openDetail: (id: Id, tab?: string) => Promise<void>;
    requestClose: (destination?: string) => Promise<boolean>;
    close: () => void;
  }>();
  const importRef = ref<{ open: (mode: SupplierImportMode) => void }>();

  const extensionModalOpen = ref(false);
  const extensionDraftValue = ref('');
  const extensionSubmitting = ref(false);

  const manualModalOpen = ref(false);
  const manualLoading = ref(false);
  const manualDocs = ref<Array<{ id: Id; title: string }>>([]);

  let pageSeq = 0;
  let configSeq = 0;
  let mounted = true;

  const supplierTypeOptions = PARTNER_SUPPLIER_TYPE_OPTIONS.map((item) => ({ label: item.desc, value: item.value }));
  const statusOptions = PARTNER_SUPPLIER_STATUS_OPTIONS.map((item) => ({ label: item.desc, value: item.value }));
  const auditStateOptions = PARTNER_SUPPLIER_AUDIT_STATE_OPTIONS.map((item) => ({ label: item.desc, value: item.value }));

  const canQuery = computed(() => userStore.hasPermission('partner:supplier:query'));
  const canDetail = computed(() => userStore.hasPermission('partner:supplier:detail'));
  const canAdmit = computed(() => userStore.hasPermission('srm:profile:query') && userStore.hasPermission('srm:profile:admit'));
  const canSeeAdmission = computed(
    () => userStore.hasPermission('srm:profile:query') && userStore.canViewField('srmProfile', 'archiveType') && userStore.canViewField('srmProfile', 'admitted')
  );
  const canCreate = computed(() => userStore.hasPermission('partner:supplier:create'));
  const canOrderUp = computed(() => userStore.hasPermission('partner:supplier:up') && userStore.canEditField(RESOURCE_CODE, 'sortOrder'));
  const canOrderDown = computed(() => userStore.hasPermission('partner:supplier:down') && userStore.canEditField(RESOURCE_CODE, 'sortOrder'));
  const canEnable = computed(() => userStore.hasPermission('partner:supplier:enable') && userStore.canEditField(RESOURCE_CODE, 'status'));
  const canDisable = computed(() => userStore.hasPermission('partner:supplier:disable') && userStore.canEditField(RESOURCE_CODE, 'status'));
  const canApprove = computed(() => userStore.hasPermission('partner:supplier:approve'));
  const canRevoke = computed(() => userStore.hasPermission('partner:supplier:revoke'));
  const canFinanceApprove = computed(() => userStore.hasPermission('partner:supplier:financeApprove'));
  const canFinanceRevoke = computed(() => userStore.hasPermission('partner:supplier:financeRevoke'));
  const canExtension = computed(() => userStore.hasPermission('partner:supplier:extension') && userStore.canEditField(RESOURCE_CODE, 'extendStr1'));
  const canImport = computed(() => userStore.hasPermission('partner:supplier:import'));
  const canExport = computed(() => userStore.hasPermission('partner:supplier:export'));
  const canTranslationImport = computed(() => configuration.value.useIntl && userStore.hasPermission('partner:supplier:translationImport'));
  const canTranslationExport = computed(() => configuration.value.useIntl && userStore.hasPermission('partner:supplier:translationExport'));
  const canSettings = computed(() => userStore.hasPermission('partner:supplier:settings'));
  const canManual = computed(() => userStore.hasPermission('partner:supplier:manual'));

  const locked = computed(() => !mounted || loading.value || busy.value || Boolean(formRef.value?.saving));

  const BASE_COLUMNS: SupplierColumn[] = [
    { title: '编码', dataIndex: 'code', width: 210, ellipsis: true },
    { title: '外部编码', dataIndex: 'externalCode', width: 130 },
    { title: '名称', dataIndex: 'name', width: 200, ellipsis: true },
    { title: '简称', dataIndex: 'shortName', width: 140, ellipsis: true },
    { title: '供货类型', dataIndex: 'supplierType', width: 110 },
    { title: '供应商分类', dataIndex: 'supplierCategory', width: 130 },
    { title: '分类树', dataIndex: 'categoryNames', fieldCode: 'categoryIds', width: 180, ellipsis: true },
    { title: '排序号', dataIndex: 'sortOrder', width: 90 },
    { title: '状态', dataIndex: 'status', width: 126 },
    { title: '审核状态', dataIndex: 'checkState', width: 100 },
    { title: '审核人', dataIndex: 'checkByName', resourceCode: 'partnerSupplier', fieldCode: 'checkBy', width: 100 },
    { title: '审核时间', dataIndex: 'checkTime', width: 170 },
    { title: '财务审核', dataIndex: 'financeState', width: 100 },
    { title: '财务审核人', dataIndex: 'financeName', width: 110 },
    { title: '财务审核时间', dataIndex: 'financeTime', width: 170 },
    { title: '附件审核', dataIndex: 'filesState', width: 100 },
    { title: '附件审核人', dataIndex: 'filesName', width: 110 },
    { title: '附件审核时间', dataIndex: 'filesTime', width: 170 },
    { title: '联系人', dataIndex: 'contactName', width: 120 },
    { title: '联系电话', dataIndex: 'contactPhone', width: 140 },
    { title: '联系地址', dataIndex: 'address', width: 220, ellipsis: true },
    { title: '收款人', dataIndex: 'payee', width: 130 },
    { title: '开户银行', dataIndex: 'bankName1', width: 180, ellipsis: true },
    { title: '银行账号一', dataIndex: 'bankAccount1', width: 170 },
    { title: '合同条款', dataIndex: 'covenantName', width: 218, ellipsis: true, fieldCode: 'covenantId' },
    { title: '凭证科目', dataIndex: 'voucherSubjectName', width: 210, ellipsis: true, fieldCode: 'voucherSubjectId' },
    { title: '币种', dataIndex: 'currencyName', width: 218, ellipsis: true, fieldCode: 'currencyId' },
    { title: '汇率', dataIndex: 'exchangeRate', width: 154, ellipsis: true, fieldCode: 'exchangeRate' },
    { title: '接单公司', dataIndex: 'orderCompanyNames', width: 218, ellipsis: true, fieldCode: 'orderCompanyIds' },
    { title: '国家地区', dataIndex: 'countryName', width: 218, ellipsis: true, fieldCode: 'countryId' },
    { title: '付款方式', dataIndex: 'payTypeName', fieldCode: 'payTypeId', width: 130 },
    { title: '发票类型', dataIndex: 'invoiceTypeName', fieldCode: 'invoiceTypeId', width: 130 },
    { title: '税率(%)', dataIndex: 'taxRate', width: 100 },
    { title: '票点(%)', dataIndex: 'invoiceTax', width: 100 },
    { title: '企业税号', dataIndex: 'enterpriseTaxNumber', width: 170 },
    { title: '交货方式', dataIndex: 'deliveryType', width: 120 },
    { title: '备用字段1', dataIndex: 'extendStr1', width: 150, ellipsis: true },
    { title: '备用字段2', dataIndex: 'extendStr2', width: 150, ellipsis: true },
    { title: '备用字段3', dataIndex: 'extendStr3', width: 150, ellipsis: true },
    { title: '备注', dataIndex: 'remark', width: 200, ellipsis: true },
    { title: '电脑端角色', dataIndex: 'pcRoleNames', fieldCode: 'pcRoleIds', width: 150, ellipsis: true },
    { title: '繁体中文名', dataIndex: 'nameTw', width: 160, ellipsis: true },
    { title: '英文名', dataIndex: 'nameEn', width: 180, ellipsis: true },
    { title: '越南语名', dataIndex: 'nameVi', width: 180, ellipsis: true },
    { title: '日文名', dataIndex: 'nameJa', width: 180, ellipsis: true },
    { title: '创建人', dataIndex: 'createByName', resourceCode: 'partnerSupplier', fieldCode: 'createBy', width: 100 },
    { title: '创建时间', dataIndex: 'createTime', width: 170 },
    { title: '更新人', dataIndex: 'updateByName', resourceCode: 'partnerSupplier', fieldCode: 'updateBy', width: 100 },
    { title: '更新时间', dataIndex: 'updateTime', width: 170 },
  ];

  const allowedColumns = computed<SupplierColumn[]>(() => {
    const visible = BASE_COLUMNS.filter((col) => {
      if (!configuration.value.useIntl && ['nameTw', 'nameEn', 'nameVi', 'nameJa'].includes(String(col.dataIndex))) {
        return false;
      }
      if (col.fieldCode === 'voucherSubjectId' && !canSelectSubject(userStore)) return false;
      const resCode = col.resourceCode ?? RESOURCE_CODE;
      const fldCode = col.fieldCode ?? String(col.dataIndex);
      return userStore.canViewField(resCode, fldCode);
    });
    if (!visible.length) {
      return [{ title: 'ID', dataIndex: 'id', width: 200 }];
    }
    return visible;
  });

  const columns = ref<SupplierColumn[]>([]);
  const { columns: displayColumns, settings: referenceSettings, changed: referenceTableChanged } = useArchiveTable(
    RESOURCE_CODE, () => rows.value, () => columns.value, () => companyTools.value?.arranged ?? columns.value,
    () => !loading.value && !failed.value && companyTools.value?.referencesReady === true
  );
  const referenceSettingsChanged = useArchiveSettingsFallback(canSettings, referenceTableChanged);
  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));

  const list = useRecordList<PartnerSupplierVO>(() => rows.value, {
    disabled: () => locked.value,
    open: (row) => {
      if (canDetail.value) {
        return formRef.value?.openDetail(row.id);
      }
    },
    isOpen: () => Boolean(formRef.value?.open),
    beforeLeave: async (nextRow) => {
      if (formRef.value?.open && list.current?.id === nextRow.id) return false;
      if (formRef.value?.open) {
        return await formRef.value.requestClose();
      }
      return true;
    },
  });

  watch(
    columnSignature,
    () => {
      columns.value = [...allowedColumns.value];
      list.clear();
    },
    { immediate: true }
  );

  /** 列表批量操作目标规则：先取勾选行，未勾选取当前行 */
  const actionCandidates = computed<PartnerSupplierVO[]>(() => {
    if (list.selected.length) return list.selected;
    return list.current ? [list.current] : [];
  });

  const canSyncRates = computed(
    () =>
      userStore.hasPermission('partner:supplier:update') &&
      userStore.hasPermission('basic:currency:query') &&
      ['name', 'code', 'exchangeRate'].every((key) => userStore.canViewField('basicCurrency', key)) &&
      userStore.canViewField(RESOURCE_CODE, 'currencyId') &&
      userStore.canEditField(RESOURCE_CODE, 'exchangeRate')
  );
  const ratesOpen = ref(false),
    syncing = ref(false);
  const rates = ref<{ row: PartnerSupplierVO; money?: BasicCurrencyVO; selected: boolean; reason: string }[]>([]);
  const rateRows = () => rates.value.map((item) => item.row);
  const ratePreview = () => ratesOpen.value && canQuery.value && canSyncRates.value && !!rates.value.length;
  const rateParty = useReferenceFields<PartnerSupplierVO>({
    source: 'partnerSupplier', label: '供应商', slot: 'rateSupplier',
    rows: rateRows, id: (row) => row.id, enabled: () => ratePreview() && userStore.canViewField(RESOURCE_CODE, 'name'),
  });
  // 历史名称唯一匹配只供原同步操作确认，在保存之前不能把推测出的币种当作已绑定主键。
  const rateCurrency = useReferenceFields<PartnerSupplierVO>({
    source: 'basicCurrency', label: '已登记币种', slot: 'rateCurrency',
    rows: rateRows, id: (row) => row.currencyId, enabled: () => ratePreview() && rateRows().some((row) => row.currencyId),
  });
  const rateDetails = computed(() => ratePreview() ? [rateParty, rateCurrency].flatMap((result) =>
    result.failed.value || result.loading.value ? [] : result.columns.value
  ) : []);
  const selectedRates = computed(() => rates.value.filter((item) => item.selected && !item.reason));
  async function previewRates() {
    if (!canSyncRates.value || !actionCandidates.value.length || locked.value) return;
    const targets = [...actionCandidates.value],
      session = captureSession();
    busy.value = true;
    try {
      const options = (await basicCurrencyApi.effectiveRates()).data;
      if (!mounted || !isCurrentSession(session)) return;
      rates.value = targets.map((row) => {
        const matches = options.filter((c) => (row.currencyId ? c.id === row.currencyId : !!row.currencyName && c.name === row.currencyName));
        const money = matches.length === 1 ? matches[0] : undefined;
        let reason = '';
        if (row.status === 0) reason = '供应商已停用';
        else if (row.checkState === 1) reason = '供应商已审核';
        else if (!money) reason = matches.length ? '名称重复' : '无有效匹配';
        else if (!row.currencyId && !userStore.canEditField(RESOURCE_CODE, 'currencyId')) reason = '缺少币种修改权';
        else if (row.currencyId && displayDecimal(row.exchangeRate) === displayDecimal(money.exchangeRate)) reason = '无需更新';
        return { row, money, selected: !reason, reason };
      });
      ratesOpen.value = true;
    } finally {
      busy.value = false;
    }
  }
  async function syncRates() {
    if (syncing.value || !canSyncRates.value) return;
    syncing.value = true;
    const session = captureSession();
    try {
      const options = (await basicCurrencyApi.effectiveRates()).data;
      for (const item of [...selectedRates.value]) {
        if (!mounted || !isCurrentSession(session) || !canSyncRates.value) return;
        const { row, money } = item;
        const latest = options.find((c) => c.id === money?.id);
        if (
          !latest ||
          !money ||
          latest.version !== money.version ||
          (!row.currencyId && options.filter((c) => c.name === row.currencyName).length !== 1)
        ) {
          item.reason = '币种已变更，请刷新';
          continue;
        }
        try {
          await supplierApi.update({
            ...toTargets([row])[0],
            ...(!row.currencyId ? { currencyId: money.id } : {}),
            exchangeRate: money.exchangeRate,
          });
          item.reason = '已更新';
        } catch {
          item.reason = '未更新，请检查权限或版本';
        }
        item.selected = false;
      }
      if (mounted && isCurrentSession(session)) await refreshSaved();
    } finally {
      syncing.value = false;
    }
  }

  // 仅未准入档案走旧入口，不从混选中静默抽出部分记录。缺少准入查看权时由服务端锁内复核。
  const allowBaseStatus = computed(() => !canSeeAdmission.value || (actionCandidates.value.length > 0 && actionCandidates.value.every((row) => row.admitted === false)));
  const enableTargets = computed(() =>
    actionCandidates.value.filter((row) => row.status === PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.value)
  );
  const enableIssue = computed(() => {
    if (!canEnable.value || !userStore.canViewField(RESOURCE_CODE, 'status')) return '';
    if (canSeeAdmission.value && actionCandidates.value.some((row) => row.admitted)) return '已准入档案请通过「启停与清退」办理';
    const issue = enableTargets.value.map(externalActivationIssue).find(Boolean);
    return issue ? `${issue}，暂不可启用` : '';
  });
  const disableTargets = computed(() =>
    actionCandidates.value.filter((row) => row.status === PARTNER_SUPPLIER_STATUS_ENUM.ENABLED.value)
  );
  const approveTargets = computed(() =>
    actionCandidates.value.filter(
      (row) => row.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.value && row.financeState !== 1
    )
  );
  const revokeTargets = computed(() =>
    actionCandidates.value.filter(
      (row) => row.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value && row.financeState !== 1
    )
  );
  const financeApproveTargets = computed(() =>
    actionCandidates.value.filter(
      (row) =>
        row.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value &&
        row.financeState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.value
    )
  );
  const financeRevokeTargets = computed(() =>
    actionCandidates.value.filter(
      (row) =>
        row.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value &&
        row.financeState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value
    )
  );
  const extensionTargets = computed(() =>
    actionCandidates.value.filter((row) => row.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.value)
  );

  const isOrderBlockedByFilter = computed(() => query.supplierType !== undefined || Boolean(query.supplierCategory));
  const orderBlockedTip = computed(() => (isOrderBlockedByFilter.value ? '按供货类型或供应商分类筛选时不支持调整顺序' : ''));

  function canMoveCurrent(direction: 'up' | 'down'): boolean {
    if (isOrderBlockedByFilter.value || !list.current || !(direction === 'up' ? canOrderUp.value : canOrderDown.value)) return false;
    const index = rows.value.findIndex((item) => item.id === list.current?.id);
    if (index < 0) return false;
    const adjacentIndex = direction === 'up' ? index - 1 : index + 1;
    return adjacentIndex >= 0 && adjacentIndex < rows.value.length;
  }

  /** 列配置更新时强按当前已授权可见列过滤，杜绝撤权后从持久化列设置恢复受限列 */
  function handleColumnsChange(next: SupplierColumn[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex), {
      fallback: () => [...allowedColumns.value],
    });
  }

  function toTargets(listRows: PartnerSupplierVO[]): PartnerSupplierTargetModel[] {
    return listRows.map((row) => ({
      id: row.id,
      version: row.version,
      extensionVersion: row.extensionVersion,
    }));
  }

  async function loadConfiguration() {
    if (!canQuery.value) return;
    const seq = ++configSeq;
    const session = captureSession();
    try {
      const res = await supplierApi.queryConfiguration();
      if (!mounted || seq !== configSeq || !isCurrentSession(session)) return;
      if (res.data) {
        configuration.value = res.data;
      }
    } catch (error) {
      if (!mounted || seq !== configSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    }
  }

  async function requestRefresh() {
    await readPage();
  }

  function refreshSaved(savedId?: Id) {
    return list.refreshAfterSave(() => readPage(true), savedId);
  }

  async function readPage(afterSave = false) {
    if (!canQuery.value) return;
    const seq = ++pageSeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await supplierApi.queryPage({ ...query, ...dynamicParams() });
      if (!mounted || seq !== pageSeq || !isCurrentSession(session)) return;
      rows.value = (res.data?.list ?? []).map((item) => ({ ...item }));
      total.value = Number(res.data?.total ?? 0);
      if (!afterSave) list.clear();
      return true;
    } catch (error) {
      if (!mounted || seq !== pageSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === pageSeq) {
        loading.value = false;
      }
    }
  }

  /** 切换筛选、重置、翻页或左侧分类树前统一守护未保存表单抽屉 */
  async function leaveEditor(destination = '刷新'): Promise<boolean> {
    if (formRef.value?.open) {
      const closed = await formRef.value.requestClose(destination);
      if (!closed) return false;
    }
    return true;
  }

  async function handleSearch() {
    await applyExtensionFilter(extensionFilter.value);
  }

  async function applyExtensionFilter(value?: string) {
    if (!(await leaveEditor())) return;
    extensionFilter.value = value;
    query.pageNum = 1;
    void requestRefresh();
  }

  async function handleReset() {
    if (!(await leaveEditor('重置'))) return;
    extensionFilter.value = undefined;
    query.pageNum = 1;
    query.keyword = undefined;
    query.supplierType = undefined;
    query.supplierCategory = undefined;
    query.status = undefined;
    query.checkState = undefined;
    query.financeState = undefined;
    query.filesState = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    void requestRefresh();
  }

  async function handlePageChange(pageNum: number, pageSize: number) {
    if (!(await leaveEditor('翻页'))) return;
    query.pageNum = pageNum;
    query.pageSize = pageSize;
    void requestRefresh();
  }

  async function handleCategorySelect(payload: { id: Id | null }) {
    if (!(await leaveEditor('切换'))) return;
    query.categoryId = payload.id ?? undefined;
    query.pageNum = 1;
    void requestRefresh();
  }

  function handleCategoriesRefresh(nextCategories: PartnerCategoryVO[]) {
    categories.value = nextCategories;
  }

  function handleCreate() {
    void formRef.value?.openCreate(query.categoryId ?? null);
  }

  function handleOpenDetail() {
    if (!canDetail.value || locked.value || !list.single) return;
    return list.open(list.single);
  }

  /** 本页相邻两行上移/下移调序 */
  async function handleChangeOrder(direction: 'up' | 'down') {
    if (locked.value || !canMoveCurrent(direction) || !list.current) return;
    const index = rows.value.findIndex((item) => item.id === list.current?.id);
    const adjacentIndex = direction === 'up' ? index - 1 : index + 1;
    const currentRow = rows.value[index];
    const adjacentRow = rows.value[adjacentIndex];
    const session = captureSession();
    busy.value = true;
    try {
      await supplierApi.changeOrder({
        id: currentRow.id,
        version: currentRow.version,
        extensionVersion: currentRow.extensionVersion,
        adjacentId: adjacentRow.id,
        adjacentVersion: adjacentRow.version,
        adjacentExtensionVersion: adjacentRow.extensionVersion,
        direction,
        query: { ...query },
      });
      if (!mounted || !isCurrentSession(session)) return;
      message.success(direction === 'up' ? '已上移当前供应商' : '已下移当前供应商');
      await requestRefresh();
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        busy.value = false;
      }
    }
  }

  /** 批量启用或停用供应商档案（不改变审核状态） */
  function handleChangeStatus(targetStatus: number) {
    if (!allowBaseStatus.value || (targetStatus === 1 ? !canEnable.value || !!enableIssue.value : !canDisable.value)) return;
    const targets = targetStatus === 1 ? enableTargets.value : disableTargets.value;
    if (!targets.length || locked.value) return;
    const label = targetStatus === 1 ? '启用' : '停用';
    const session = captureSession();
    Modal.confirm({
      title: `确认${label}选中的 ${targets.length} 条供应商档案？`,
      onOk: async () => {
        if (!isCurrentSession(session) || locked.value || !(targetStatus === 1 ? canEnable.value : canDisable.value)) return;
        if (canSeeAdmission.value && targets.some((row) => row.admitted !== false)) return;
        busy.value = true;
        try {
          await supplierApi.changeStatus({ targets: toTargets(targets), status: targetStatus });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`供应商${label}成功`);
          await requestRefresh();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) {
            busy.value = false;
          }
        }
      },
    });
  }

  /** 批量办理普通审核或撤审 */
  function handleChangeApproval(approved: boolean) {
    const targets = approved ? approveTargets.value : revokeTargets.value;
    if (!targets.length || locked.value || !(approved ? canApprove.value : canRevoke.value)) return;
    const label = approved ? '审核' : '撤审';
    const session = captureSession();
    Modal.confirm({
      title: `确认对选中的 ${targets.length} 条供应商执行${label}？`,
      onOk: async () => {
        if (!isCurrentSession(session) || locked.value || !(approved ? canApprove.value : canRevoke.value)) return;
        busy.value = true;
        try {
          await supplierApi.changeApproval({ targets: toTargets(targets), approved });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`供应商${label}成功`);
          await requestRefresh();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) {
            busy.value = false;
          }
        }
      },
    });
  }

  /** 批量办理财务审核或撤财审 */
  function handleChangeFinanceApproval(approved: boolean) {
    const targets = approved ? financeApproveTargets.value : financeRevokeTargets.value;
    if (!targets.length || locked.value || !(approved ? canFinanceApprove.value : canFinanceRevoke.value)) return;
    const label = approved ? '财务审核' : '撤销财务审核';
    const session = captureSession();
    Modal.confirm({
      title: `确认对选中的 ${targets.length} 条供应商执行${label}？`,
      onOk: async () => {
        if (!isCurrentSession(session) || locked.value || !(approved ? canFinanceApprove.value : canFinanceRevoke.value)) return;
        busy.value = true;
        try {
          await supplierApi.changeFinanceApproval({ targets: toTargets(targets), approved });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`供应商${label}成功`);
          await requestRefresh();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) {
            busy.value = false;
          }
        }
      },
    });
  }

  const { batchTargets, batchReady, batchValue, batchBlocked, batchCommitted, startBatch, clearBatch, refreshBatch, blockUnknownResult } =
    useArchiveBatch(() => extensionTargets.value, refreshSaved);
  const canSaveExtension = computed(() => extensionModalOpen.value && canExtension.value && canQuery.value && batchReady.value &&
    (!batchCommitted.value || extensionDraftValue.value.trim() !== batchValue.value));

  watch(() => [userStore.loginStamp, userStore.permissionVersion] as const, () => {
    extensionModalOpen.value = false;
    extensionDraftValue.value = '';
    ratesOpen.value = false;
    rates.value = [];
    clearBatch();
  });

  function openExtensionModal() {
    if (!canExtension.value || !extensionTargets.value.length || locked.value) return;
    startBatch();
    extensionDraftValue.value = extensionTargets.value.length === 1 ? extensionTargets.value[0].extendStr1 ?? '' : '';
    extensionModalOpen.value = true;
  }

  function closeExtensionModal() {
    if (extensionSubmitting.value) return;
    extensionModalOpen.value = false;
    extensionDraftValue.value = '';
    clearBatch();
  }

  async function confirmChangeExtension() {
    if (!canSaveExtension.value || extensionSubmitting.value || locked.value) return;
    const session = captureSession();
    const value = extensionDraftValue.value.trim();
    extensionSubmitting.value = true;
    try {
      await supplierApi.changeExtension({
        targets: batchTargets.value,
        extendStr1: value || null,
      });
      if (!mounted || !isCurrentSession(session)) return;
      message.success('备用字段 1 修改成功');
      if (await refreshBatch(value, (row, target) =>
        row.version > target.version && (!userStore.canViewField(RESOURCE_CODE, 'extendStr1') || (row.extendStr1 ?? '') === value)
      )) {
        extensionDraftValue.value = value;
      }
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      blockUnknownResult(error);
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        extensionSubmitting.value = false;
      }
    }
  }

  function handleOpenImport(mode: SupplierImportMode) {
    if (mode === 'translation' && !configuration.value.useIntl) {
      message.warning('当前企业未启用多语言功能');
      return;
    }
    importRef.value?.open(mode);
  }

  /** 按当前已加载页行序与可见业务列顺序导出当前页 Excel */
  async function handleExportCurrentPage() {
    if (!canExport.value || locked.value || !rows.value.length) return;
    const rowIds = rows.value.map((row) => row.id);
    const columnKeys = columns.value.map((col) => String(col.dataIndex)).filter((key) => key !== 'id');
    if (!columnKeys.length) {
      message.warning('当前没有可导出的可见业务列');
      return;
    }
    const session = captureSession();
    busy.value = true;
    try {
      await supplierApi.exportExcel({
        query: { ...query },
        rowIds,
        columnKeys,
      });
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        busy.value = false;
      }
    }
  }

  /** 按当前筛选条件跨页导出供应商多语言（至多 10,000 行） */
  async function handleExportTranslations() {
    if (!canTranslationExport.value || locked.value) return;
    const session = captureSession();
    busy.value = true;
    try {
      await supplierApi.exportTranslations({ ...query });
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        busy.value = false;
      }
    }
  }

  /** 按当前路由菜单 ID 加载关联的操作手册文档 */
  async function openManualModal() {
    if (!canManual.value) return;
    manualModalOpen.value = true;
    manualDocs.value = [];
    const menuId = route.meta?.id;
    if (typeof menuId !== 'string' || !/^\d+$/.test(menuId)) {
      return;
    }
    const session = captureSession();
    manualLoading.value = true;
    try {
      const res = await helpDocApi.queryListByRelation(menuId);
      if (!mounted || !isCurrentSession(session)) return;
      manualDocs.value = (res.data ?? []) as Array<{ id: Id; title: string }>;
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        manualLoading.value = false;
      }
    }
  }

  function openHelpDocDetail(docId: Id) {
    const resolved = router.resolve({ path: '/help-doc/detail', query: { id: docId } });
    window.open(resolved.href, '_blank', 'noopener,noreferrer');
  }

  onMounted(() => {
    void loadConfiguration();
    void requestRefresh();
  });

  onBeforeUnmount(() => {
    mounted = false;
    pageSeq += 1;
    configSeq += 1;
  });

  defineExpose({
    requestRefresh,
    configuration,
    columns,
    rows,
    query,
    handleExportCurrentPage,
    handleExportTranslations,
  });
</script>

<style scoped lang="less">
  .partner-supplier-page {
    width: 100%;
    container: partner-list / inline-size;
  }

  .supplier-layout {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  .supplier-tree-card {
    width: 280px;
    flex-shrink: 0;
  }

  .supplier-main {
    flex: 1;
    min-width: 0;
  }

  .supplier-modal-footer {
    display: flex;
    justify-content: flex-start;
  }

  // 右侧详情停靠时，列表实际宽度可能远小于浏览器宽度。
  @container partner-list (max-width: 880px) {
    .supplier-layout {
      flex-direction: column;
      align-items: stretch;
    }

    .supplier-main,
    .supplier-tree-card {
      width: 100%;
      min-width: 0;
    }

    .supplier-tree-card {
      max-height: min(35vh, 280px);
      overflow: auto;
    }
  }
</style>

<style scoped>
  .supplier-rate-preview {
    margin-top: 12px;
    max-height: 50vh;
    overflow: auto;
  }
  .supplier-rate-preview > div {
    display: grid;
    gap: 10px;
    grid-template-columns: 1.2fr 1fr 1fr auto;
    align-items: center;
    padding: 12px 4px;
    border-bottom: 1px solid #8883;
    overflow-wrap: anywhere;
  }
  .rate-details {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
    font-size: 12px;
  }
  .rate-details > span > span { color: var(--di-secondary); }
  @media (max-width: 680px) {
    .supplier-rate-preview > div {
      grid-template-columns: 1fr 1fr;
    }
  }
</style>
