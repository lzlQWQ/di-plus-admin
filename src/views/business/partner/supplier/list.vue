<!--
  * 往来单位供应商档案管理主页面（左树右表：左侧可维护供应商分类树 + 右侧行内编辑/调序/三类审核/导入导出列表）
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
              <a-input
                v-model:value.trim="query.keyword"
                allow-clear
                style="width: 220px"
                placeholder="编码 / 名称 / 简称 / 联系人 / 税号"
              />
            </a-form-item>
            <a-form-item v-if="userStore.canViewField(RESOURCE_CODE, 'supplierType')" label="供货类型" class="query-form-item">
              <a-select
                v-model:value="query.supplierType"
                :options="supplierTypeOptions"
                allow-clear
                style="width: 120px"
                placeholder="全部类型"
              />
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
              <a-select
                v-model:value="query.status"
                :options="statusOptions"
                allow-clear
                style="width: 110px"
                placeholder="全部"
              />
            </a-form-item>
            <a-form-item v-if="userStore.canViewField(RESOURCE_CODE, 'checkState')" label="审核状态" class="query-form-item">
              <a-select
                v-model:value="query.checkState"
                :options="auditStateOptions"
                allow-clear
                style="width: 110px"
                placeholder="全部"
              />
            </a-form-item>
            <a-form-item v-if="userStore.canViewField(RESOURCE_CODE, 'financeState')" label="财务审核" class="query-form-item">
              <a-select
                v-model:value="query.financeState"
                :options="auditStateOptions"
                allow-clear
                style="width: 110px"
                placeholder="全部"
              />
            </a-form-item>
            <a-form-item v-if="userStore.canViewField(RESOURCE_CODE, 'filesState')" label="附件审核" class="query-form-item">
              <a-select
                v-model:value="query.filesState"
                :options="auditStateOptions"
                allow-clear
                style="width: 110px"
                placeholder="全部"
              />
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
          </a-row>
        </a-form>

        <a-card size="small" :bordered="false">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button v-if="canCreate" type="primary" :disabled="locked" @click="handleCreate">
                <template #icon><PlusOutlined /></template>
                新建
              </a-button>
              <a-button v-if="canDetail" :disabled="locked || !list.current" @click="handleOpenDetail">
                <template #icon><EyeOutlined /></template>
                详情
              </a-button>
              <a-button
                v-if="canInlineRows"
                type="primary"
                :loading="busy"
                :disabled="locked || !dirtyRowCount"
                @click="handleSaveInlineRows"
              >
                <template #icon><SaveOutlined /></template>
                保存修改{{ dirtyRowCount ? `(${dirtyRowCount})` : '' }}
              </a-button>
              <a-button
                v-if="canOrderUp"
                :disabled="locked || !canMoveCurrent('up')"
                :title="orderBlockedTip"
                @click="handleChangeOrder('up')"
              >
                <template #icon><ArrowUpOutlined /></template>
                上移
              </a-button>
              <a-button
                v-if="canOrderDown"
                :disabled="locked || !canMoveCurrent('down')"
                :title="orderBlockedTip"
                @click="handleChangeOrder('down')"
              >
                <template #icon><ArrowDownOutlined /></template>
                下移
              </a-button>
              <a-button v-if="canEnable" :disabled="locked || !enableTargets.length" @click="handleChangeStatus(1)">
                <template #icon><CheckOutlined /></template>
                启用
              </a-button>
              <a-button v-if="canDisable" :disabled="locked || !disableTargets.length" @click="handleChangeStatus(0)">
                <template #icon><StopOutlined /></template>
                停用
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
              <a-button v-if="canTranslationImport" :disabled="locked" @click="handleOpenImport('translation')">
                多语言导入
              </a-button>
              <a-button v-if="canTranslationExport" :disabled="locked" @click="handleExportTranslations">
                多语言导出
              </a-button>
              <a-button v-if="canManual" :disabled="locked" @click="openManualModal">
                <template #icon><BookOutlined /></template>
                操作手册
              </a-button>
            </div>
            <div class="table-setting-block">
              <TableOperator
                v-if="userStore.permissionsReady && canSettings"
                :key="columnSignature"
                :model-value="columns"
                :table-id="tableId"
                :refresh="requestRefresh"
                @update:model-value="handleColumnsChange"
              />
            </div>
          </div>

          <a-alert v-if="failed" type="error" show-icon message="供应商列表加载失败，请刷新重试" />
          <RecordTable
            v-else
            :columns="columns"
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
            <template #headerCell="{ column, title }">
              <span v-if="isRequiredInlineColumn(column.dataIndex)" class="required-col-mark" aria-hidden="true">*</span>{{ title ?? column.title }}
            </template>
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'supplierType'">
                <a-select
                  v-if="canInlineEditCell(record, 'supplierType')"
                  :value="record.supplierType"
                  :options="supplierTypeOptions"
                  size="small"
                  style="width: 100%"
                  @change="(val: number) => updateInlineCell(record, 'supplierType', val)"
                />
                <a-tag v-else-if="record.supplierType === 1" :color="PARTNER_SUPPLIER_TYPE_ENUM.FABRIC.color">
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
              </template>
              <template v-else-if="column.dataIndex === 'checkState'">
                <a-tag :color="record.checkState === 1 ? PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.color : PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.color">
                  {{ record.checkState === 1 ? PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.desc : PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.desc }}
                </a-tag>
              </template>
              <template v-else-if="column.dataIndex === 'financeState'">
                <a-tag :color="record.financeState === 1 ? PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.color : PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.color">
                  {{ record.financeState === 1 ? PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.desc : PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.desc }}
                </a-tag>
              </template>
              <template v-else-if="column.dataIndex === 'filesState'">
                <a-tag :color="record.filesState === 1 ? PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.color : PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.color">
                  {{ record.filesState === 1 ? PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.desc : PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.desc }}
                </a-tag>
              </template>
              <template v-else-if="column.dataIndex === 'categoryNames'">
                <span>{{ (record.categoryNames || []).join('、') || '—' }}</span>
              </template>
              <template v-else-if="column.dataIndex === 'pcRoleNames'">
                <span>{{ (record.pcRoleNames || []).join('、') || '—' }}</span>
              </template>
              <template v-else-if="isInlineTextColumn(column.dataIndex) && canInlineEditCell(record, column.dataIndex)">
                <a-input
                  :value="record[column.dataIndex]"
                  size="small"
                  allow-clear
                  @click.stop
                  @dblclick.stop
                  @update:value="(val: string) => updateInlineCell(record, column.dataIndex, val)"
                />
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

    <SupplierForm
      ref="formRef"
      :configuration="configuration"
      :categories="categories"
      :navigation="list.navigation"
      @reload-list="requestRefresh"
    />

    <ArchiveImport ref="importRef" @success="requestRefresh" />

    <a-modal
      v-model:open="extensionModalOpen"
      title="批量修改备用字段 1"
      :mask-closable="false"
      :closable="!extensionSubmitting"
      @cancel="closeExtensionModal"
    >
      <a-form layout="vertical">
        <a-form-item :label="`目标记录数：${extensionTargets.length} 条`">
          <a-input
            v-model:value="extensionDraftValue"
            :maxlength="255"
            allow-clear
            :disabled="extensionSubmitting"
            placeholder="请输入备用字段 1 内容（留空表示清空）"
          />
        </a-form-item>
      </a-form>
      <template #footer>
        <div class="supplier-modal-footer">
          <a-space>
            <a-button :disabled="extensionSubmitting" @click="closeExtensionModal">取消</a-button>
            <a-button type="primary" :loading="extensionSubmitting" @click="confirmChangeExtension">确定</a-button>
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
    SaveOutlined,
    SearchOutlined,
    StopOutlined,
  } from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import CategoryTree from '/@/views/business/partner/category/components/category-tree.vue';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
  import {
    isExternalSupplier,
    type PartnerConfigurationVO,
    type PartnerSupplierInlineRowDTO,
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

  const INLINE_TEXT_COLUMNS = new Set<string>([
    'name',
    'shortName',
    'contactName',
    'contactPhone',
    'address',
    'payee',
    'bankName1',
    'bankAccount1',
    'enterpriseTaxNumber',
    'extendStr1',
    'extendStr2',
    'extendStr3',
    'remark',
  ]);
  const RENAME_REQUIRED_FIELDS = new Set<string>(['name', 'shortName', 'nameTw', 'nameEn', 'nameVi', 'nameJa']);

  const route = useRoute();
  const router = useRouter();
  const userStore = useUserStore();

  const loading = ref(false);
  const busy = ref(false);
  const failed = ref(false);
  const total = ref(0);
  const rows = ref<PartnerSupplierVO[]>([]);
  const categories = shallowRef<PartnerCategoryVO[]>([]);
  const inlineDirtyMap = ref<Map<Id, Set<string>>>(new Map());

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
    requestClose: () => Promise<boolean>;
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
  const canCreate = computed(() => userStore.hasPermission('partner:supplier:create'));
  const canInlineRows = computed(() => userStore.hasPermission('partner:supplier:rows'));
  const canRename = computed(() => userStore.hasPermission('partner:supplier:rename'));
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
  const dirtyRowCount = computed(() => inlineDirtyMap.value.size);

  const BASE_COLUMNS: SupplierColumn[] = [
    { title: '编码', dataIndex: 'code', width: 150 },
    { title: '外部编码', dataIndex: 'externalCode', width: 130 },
    { title: '名称', dataIndex: 'name', width: 200, ellipsis: true },
    { title: '简称', dataIndex: 'shortName', width: 140, ellipsis: true },
    { title: '供货类型', dataIndex: 'supplierType', width: 110 },
    { title: '供应商分类', dataIndex: 'supplierCategory', width: 130 },
    { title: '分类树', dataIndex: 'categoryNames', fieldCode: 'categoryIds', width: 180, ellipsis: true },
    { title: '排序号', dataIndex: 'sortOrder', width: 90 },
    { title: '状态', dataIndex: 'status', width: 90 },
    { title: '审核状态', dataIndex: 'checkState', width: 100 },
    { title: '审核人', dataIndex: 'checkByName', resourceCode: 'systemUser', fieldCode: 'realName', width: 100 },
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
    { title: '创建人', dataIndex: 'createByName', resourceCode: 'systemUser', fieldCode: 'realName', width: 100 },
    { title: '创建时间', dataIndex: 'createTime', width: 170 },
    { title: '更新人', dataIndex: 'updateByName', resourceCode: 'systemUser', fieldCode: 'realName', width: 100 },
    { title: '更新时间', dataIndex: 'updateTime', width: 170 },
  ];

  const allowedColumns = computed<SupplierColumn[]>(() => {
    const visible = BASE_COLUMNS.filter((col) => {
      if (!configuration.value.useIntl && ['nameTw', 'nameEn', 'nameVi', 'nameJa'].includes(String(col.dataIndex))) {
        return false;
      }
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
  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));

  const list = useRecordList<PartnerSupplierVO>(() => rows.value, {
    disabled: () => locked.value,
    open: (row) => {
      if (canDetail.value) {
        void formRef.value?.openDetail(row.id);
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

  const enableTargets = computed(() =>
    actionCandidates.value.filter((row) => !isExternalSupplier(row) && row.status === PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.value)
  );
  const disableTargets = computed(() =>
    actionCandidates.value.filter((row) => !isExternalSupplier(row) && row.status === PARTNER_SUPPLIER_STATUS_ENUM.ENABLED.value)
  );
  const approveTargets = computed(() =>
    actionCandidates.value.filter(
      (row) => !isExternalSupplier(row) && row.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.value && row.financeState !== 1
    )
  );
  const revokeTargets = computed(() =>
    actionCandidates.value.filter(
      (row) => !isExternalSupplier(row) && row.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value && row.financeState !== 1
    )
  );
  const financeApproveTargets = computed(() =>
    actionCandidates.value.filter(
      (row) =>
        !isExternalSupplier(row) &&
        row.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value &&
        row.financeState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.value
    )
  );
  const financeRevokeTargets = computed(() =>
    actionCandidates.value.filter(
      (row) =>
        !isExternalSupplier(row) &&
        row.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value &&
        row.financeState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value
    )
  );
  const extensionTargets = computed(() =>
    actionCandidates.value.filter(
      (row) => !isExternalSupplier(row) && row.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.value
    )
  );

  const isOrderBlockedByFilter = computed(() => query.supplierType !== undefined || Boolean(query.supplierCategory));
  const orderBlockedTip = computed(() =>
    isOrderBlockedByFilter.value ? '按供货类型或供应商分类筛选时不支持调整顺序' : ''
  );

  function canMoveCurrent(direction: 'up' | 'down'): boolean {
    if (isOrderBlockedByFilter.value || !list.current) return false;
    const index = rows.value.findIndex((item) => item.id === list.current?.id);
    if (index < 0) return false;
    const adjacentIndex = direction === 'up' ? index - 1 : index + 1;
    if (adjacentIndex < 0 || adjacentIndex >= rows.value.length) return false;
    const currentRow = rows.value[index];
    const adjacentRow = rows.value[adjacentIndex];
    return !isExternalSupplier(currentRow) && !isExternalSupplier(adjacentRow);
  }

  function isInlineTextColumn(field: unknown): boolean {
    return typeof field === 'string' && INLINE_TEXT_COLUMNS.has(field);
  }

  function isRequiredInlineColumn(field: unknown): boolean {
    if (!canInlineRows.value) return false;
    if (field === 'name') {
      return canRename.value && userStore.canEditField(RESOURCE_CODE, 'name');
    }
    if (field === 'supplierType') {
      return userStore.canEditField(RESOURCE_CODE, 'supplierType');
    }
    return false;
  }

  /** 判断某行某列是否允许列表行内编辑：需具备 rows 权、字段修改权、改名权（改名称/简称/译名时）且为启用未审的本地记录 */
  function canInlineEditCell(row: PartnerSupplierVO, field: keyof PartnerSupplierVO): boolean {
    if (!canInlineRows.value || locked.value) return false;
    if (isExternalSupplier(row)) return false;
    if (row.status !== PARTNER_SUPPLIER_STATUS_ENUM.ENABLED.value) return false;
    if (row.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value) return false;
    const fieldKey = String(field);
    if (!userStore.canEditField(RESOURCE_CODE, fieldKey)) return false;
    if (RENAME_REQUIRED_FIELDS.has(fieldKey) && !canRename.value) return false;
    return true;
  }

  function updateInlineCell(row: PartnerSupplierVO, field: keyof PartnerSupplierVO, value: unknown) {
    (row as unknown as Record<string, unknown>)[String(field)] = value;
    const nextMap = new Map(inlineDirtyMap.value);
    const dirtyFields = new Set(nextMap.get(row.id) ?? []);
    dirtyFields.add(String(field));
    nextMap.set(row.id, dirtyFields);
    inlineDirtyMap.value = nextMap;
  }

  /** 列配置更新时强按当前已授权可见列过滤，杜绝撤权后从持久化列设置恢复受限列 */
  function handleColumnsChange(next: SupplierColumn[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    const filtered = next.filter((col) => allowedSet.has(col.dataIndex));
    columns.value = filtered.length ? filtered : [...allowedColumns.value];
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
    if (!canQuery.value) return;
    const seq = ++pageSeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await supplierApi.queryPage({ ...query });
      if (!mounted || seq !== pageSeq || !isCurrentSession(session)) return;
      rows.value = (res.data?.list ?? []).map((item) => ({ ...item }));
      total.value = Number(res.data?.total ?? 0);
      inlineDirtyMap.value = new Map();
      list.clear();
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

  /** 切换筛选、重置、翻页或左侧分类树前统一守护未保存表单抽屉与行内修改草稿 */
  async function leaveEditor(): Promise<boolean> {
    if (formRef.value?.open) {
      const closed = await formRef.value.requestClose();
      if (!closed) return false;
    }
    if (dirtyRowCount.value > 0) {
      return new Promise((resolve) => {
        Modal.confirm({
          title: '确认放弃未保存的行内修改？',
          content: `当前页存在 ${dirtyRowCount.value} 条未保存的行内修改，继续操作将会丢失。`,
          onOk: () => resolve(true),
          onCancel: () => resolve(false),
        });
      });
    }
    return true;
  }

  async function handleSearch() {
    if (!(await leaveEditor())) return;
    query.pageNum = 1;
    void requestRefresh();
  }

  async function handleReset() {
    if (!(await leaveEditor())) return;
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
    if (!(await leaveEditor())) return;
    query.pageNum = pageNum;
    query.pageSize = pageSize;
    void requestRefresh();
  }

  async function handleCategorySelect(payload: { id: Id | null }) {
    if (!(await leaveEditor())) return;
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
    if (!list.current) return;
    void formRef.value?.openDetail(list.current.id);
  }

  /** 列表行内批量保存发生变更且启用未审的供应商行 */
  async function handleSaveInlineRows() {
    if (!canInlineRows.value || locked.value || !inlineDirtyMap.value.size) return;
    const payloadRows: PartnerSupplierInlineRowDTO[] = [];
    for (const [id, dirtyFields] of inlineDirtyMap.value.entries()) {
      const row = rows.value.find((item) => item.id === id);
      if (!row || !dirtyFields.size) continue;
      const patch: PartnerSupplierInlineRowDTO = {
        id: row.id,
        version: row.version,
        extensionVersion: row.extensionVersion,
      };
      for (const field of dirtyFields) {
        (patch as unknown as Record<string, unknown>)[field] = (row as unknown as Record<string, unknown>)[field] ?? null;
      }
      payloadRows.push(patch);
    }
    if (!payloadRows.length) return;

    const session = captureSession();
    busy.value = true;
    try {
      await supplierApi.updateRows({ rows: payloadRows });
      if (!mounted || !isCurrentSession(session)) return;
      message.success(`成功保存 ${payloadRows.length} 条行内修改`);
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
    const targets = targetStatus === 1 ? enableTargets.value : disableTargets.value;
    if (!targets.length || locked.value) return;
    const label = targetStatus === 1 ? '启用' : '停用';
    Modal.confirm({
      title: `确认${label}选中的 ${targets.length} 条供应商档案？`,
      onOk: async () => {
        const session = captureSession();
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
    if (!targets.length || locked.value) return;
    const label = approved ? '审核' : '撤审';
    Modal.confirm({
      title: `确认对选中的 ${targets.length} 条供应商执行${label}？`,
      onOk: async () => {
        const session = captureSession();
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
    if (!targets.length || locked.value) return;
    const label = approved ? '财务审核' : '撤销财务审核';
    Modal.confirm({
      title: `确认对选中的 ${targets.length} 条供应商执行${label}？`,
      onOk: async () => {
        const session = captureSession();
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

  function openExtensionModal() {
    if (!extensionTargets.value.length || locked.value) return;
    extensionDraftValue.value = extensionTargets.value.length === 1 ? (extensionTargets.value[0].extendStr1 ?? '') : '';
    extensionModalOpen.value = true;
  }

  function closeExtensionModal() {
    if (extensionSubmitting.value) return;
    extensionModalOpen.value = false;
  }

  async function confirmChangeExtension() {
    if (!extensionTargets.value.length || extensionSubmitting.value) return;
    const session = captureSession();
    extensionSubmitting.value = true;
    try {
      await supplierApi.changeExtension({
        targets: toTargets(extensionTargets.value),
        extendStr1: extensionDraftValue.value.trim() || null,
      });
      if (!mounted || !isCurrentSession(session)) return;
      message.success('备用字段 1 修改成功');
      extensionModalOpen.value = false;
      await requestRefresh();
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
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
    const columnKeys = columns.value
      .map((col) => String(col.dataIndex))
      .filter((key) => key !== 'id');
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

  .required-col-mark {
    color: var(--ant-color-error, #ff4d4f);
    margin-right: 4px;
    font-family: SimSun, sans-serif;
    line-height: 1;
  }
</style>
