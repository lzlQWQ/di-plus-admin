<!--
  * 客户档案列表主页面（查询筛选、启停、两级审核、默认排序上下移、普通导入导出、多语言导入导出及操作手册）
  *
  * @author lzl
  * @since 2026-12-23
  -->
<template>
  <div v-if="canQuery" class="customer-archive-page">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="handleSearch">
      <a-row class="query-form-row">
        <a-form-item v-if="canView('code')" label="编码" class="query-form-item">
          <a-input v-model:value.trim="query.code" allow-clear style="width: 160px" placeholder="客户编码" />
        </a-form-item>

        <a-form-item v-if="canView('name') || canView('shortName')" label="名称/简称" class="query-form-item">
          <a-input v-model:value.trim="query.name" allow-clear style="width: 180px" placeholder="客户名称或简称" />
        </a-form-item>

        <a-form-item v-if="canView('contactName')" label="联系人" class="query-form-item">
          <a-input v-model:value.trim="query.contactName" allow-clear style="width: 140px" placeholder="联系人" />
        </a-form-item>

        <a-form-item v-if="canView('contactPhone')" label="联系电话" class="query-form-item">
          <a-input v-model:value.trim="query.contactPhone" allow-clear style="width: 150px" placeholder="联系电话" />
        </a-form-item>

        <a-form-item v-if="canView('address')" label="联系地址" class="query-form-item">
          <a-input v-model:value.trim="query.address" allow-clear style="width: 180px" placeholder="联系地址" />
        </a-form-item>

        <a-form-item v-if="canView('salesmanUserId') && canQueryUsers" label="业务员" class="query-form-item">
          <CommonSelect v-model:value="query.salesmanUserId" type="user" width="150px" placeholder="全部业务员" />
        </a-form-item>

        <a-form-item v-if="canView('customerGrade')" label="客户等级" class="query-form-item">
          <DictSelect
            v-model:value="query.customerGrade"
            :dict-code="CUSTOMER_DICT_CODES.CUSTOMER_GRADE"
            width="140px"
            placeholder="全部等级"
          />
        </a-form-item>

        <a-form-item v-if="canView('status')" label="启停状态" class="query-form-item">
          <EnumSelect
            v-model:value="query.status"
            enum-name="CUSTOMER_STATUS_ENUM"
            :options="CUSTOMER_STATUS_OPTIONS"
            width="120px"
            placeholder="全部状态"
          />
        </a-form-item>

        <a-form-item v-if="canView('checkState')" label="审核状态" class="query-form-item">
          <a-radio-group v-model:value="auditFilter" button-style="solid" @change="handleAuditFilterChange">
            <a-radio-button v-for="opt in CUSTOMER_AUDIT_FILTER_OPTIONS" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </a-radio-button>
          </a-radio-group>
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
      <a-form-item class="query-form-item"><QuickFilter module="customer" :value="extensionFilter" @apply="value => { extensionFilter = value; handleSearch(); }" /></a-form-item>
        </a-row>
    </a-form>

    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreate" type="primary" :disabled="locked" @click="handleCreate">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button :disabled="locked || !list.current" @click="companyTools ? companyTools.detail(list.current?.id, () => handleOpenDetail()) : handleOpenDetail()">
            <template #icon><EyeOutlined /></template>
            详情
          </a-button>
          <a-button v-if="canEnable" :disabled="locked || !canBatchEnable" @click="handleChangeStatus(CUSTOMER_STATUS_ENUM.ENABLED.value)">
            <template #icon><CheckOutlined /></template>
            启用
          </a-button>
          <a-button v-if="canDisable" :disabled="locked || !canBatchDisable" @click="handleChangeStatus(CUSTOMER_STATUS_ENUM.DISABLED.value)">
            <template #icon><StopOutlined /></template>
            停用
          </a-button>
          <a-button v-if="canApprove" :disabled="locked || !canBatchApprove" @click="handleChangeApproval(true)">
            <template #icon><AuditOutlined /></template>
            批量审核
          </a-button>
          <a-button v-if="canRevoke" :disabled="locked || !canBatchRevoke" @click="handleChangeApproval(false)">
            <template #icon><RollbackOutlined /></template>
            批量撤审
          </a-button>
          <a-button v-if="canFinanceApprove" :disabled="locked || !canBatchFinanceApprove" @click="handleChangeFinanceApproval(true)">
            批量财审
          </a-button>
          <a-button v-if="canFinanceRevoke" :disabled="locked || !canBatchFinanceRevoke" @click="handleChangeFinanceApproval(false)">
            批量撤财审
          </a-button>
          <a-button v-if="canOrderUp" :disabled="locked || !canMoveCurrent('UP')" :title="orderBlockedTip" @click="handleChangeOrder('UP')">
            <template #icon><ArrowUpOutlined /></template>
            上移
          </a-button>
          <a-button
            v-if="canOrderDown"
            :disabled="locked || !canMoveCurrent('DOWN')"
            :title="orderBlockedTip"
            @click="handleChangeOrder('DOWN')"
          >
            <template #icon><ArrowDownOutlined /></template>
            下移
          </a-button>
          <a-button v-if="canImport" :disabled="locked" @click="openImport('standard')">
            <template #icon><ImportOutlined /></template>
            导入
          </a-button>
          <a-button v-if="canExport" :loading="exporting" :disabled="locked" @click="handleExportExcel">
            <template #icon><ExportOutlined /></template>
            导出
          </a-button>
          <a-button v-if="canTranslationExport" :loading="exportingTranslations" :disabled="locked" @click="handleExportTranslations">
            导出多语言
          </a-button>
          <a-button v-if="canTranslationImport" :disabled="locked" @click="openImport('translation')">
            导入多语言
          </a-button>
          <a-button v-if="canManual" :disabled="locked" @click="openManualModal">
            <template #icon><BookOutlined /></template>
            操作手册
          </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="customer" :columns="columns" :rows="rows" />
        </div>

        <div class="table-setting-block">
          <TableOperator
            v-if="userStore.permissionsReady && canSettings"
            :key="columnSignature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="queryPage"
            @update:model-value="handleColumnsChange"
          />
          <a-button v-else :disabled="locked" @click="queryPage">
            <template #icon><ReloadOutlined /></template>
            刷新
          </a-button>
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="客户档案列表加载失败，请刷新重试" style="margin-bottom: 12px" />
      <RecordTable
        v-else
        :columns="companyTools?.arranged ?? columns"
        :data-source="rows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        v-bind="list.table"
        :query="query"
        :scroll="{ x: 'max-content' }"
        @query-change="handleSearch"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="DECIMAL_COLUMN_KEYS.has(String(column.dataIndex))">
            {{ displayDecimal(record[column.dataIndex]) }}
          </template>
          <template v-else-if="column.dataIndex === 'status'">
            <a-tag v-if="record.status === CUSTOMER_STATUS_ENUM.ENABLED.value" :color="CUSTOMER_STATUS_ENUM.ENABLED.color">
              {{ CUSTOMER_STATUS_ENUM.ENABLED.desc }}
            </a-tag>
            <a-tag v-else-if="record.status === CUSTOMER_STATUS_ENUM.DISABLED.value" :color="CUSTOMER_STATUS_ENUM.DISABLED.color">
              {{ CUSTOMER_STATUS_ENUM.DISABLED.desc }}
            </a-tag>
            <span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex === 'checkState'">
            <a-tag
              v-if="record.checkState === CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value || record.checkState === CUSTOMER_AUDIT_STATE_ENUM.UNCHECKED.value"
              :color="record.checkState === CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value ? CUSTOMER_AUDIT_STATE_ENUM.CHECKED.color : CUSTOMER_AUDIT_STATE_ENUM.UNCHECKED.color"
            >
              {{ record.checkState === CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value ? CUSTOMER_AUDIT_STATE_ENUM.CHECKED.desc : CUSTOMER_AUDIT_STATE_ENUM.UNCHECKED.desc }}
            </a-tag>
            <span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex === 'financeState'">
            <a-tag
              v-if="
                record.financeState === CUSTOMER_FINANCE_STATE_ENUM.CHECKED.value ||
                record.financeState === CUSTOMER_FINANCE_STATE_ENUM.UNCHECKED.value
              "
              :color="
                record.financeState === CUSTOMER_FINANCE_STATE_ENUM.CHECKED.value
                  ? CUSTOMER_FINANCE_STATE_ENUM.CHECKED.color
                  : CUSTOMER_FINANCE_STATE_ENUM.UNCHECKED.color
              "
            >
              {{
                record.financeState === CUSTOMER_FINANCE_STATE_ENUM.CHECKED.value
                  ? CUSTOMER_FINANCE_STATE_ENUM.CHECKED.desc
                  : CUSTOMER_FINANCE_STATE_ENUM.UNCHECKED.desc
              }}
            </a-tag>
            <span v-else>—</span>
          </template>
          <template v-else-if="YES_NO_COLUMN_KEYS.has(String(column.dataIndex))">
            <span>{{ formatYesNo(record[column.dataIndex]) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'brandNames'">
            <span>{{ formatArrayText(record.brandNames) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'mainCategories'">
            <DictLabel v-if="record.mainCategories?.length" :dict-code="PRODUCT_DICT.seriesId" :data-value="record.mainCategories.join(',')" />
            <span v-else>—</span>
          </template>
          <template v-else-if="DICT_COLUMN_MAP[String(column.dataIndex)]">
            <DictLabel
              v-if="record[column.dataIndex]"
              :dict-code="DICT_COLUMN_MAP[String(column.dataIndex)]"
              :data-value="record[column.dataIndex]"
            />
            <span v-else>—</span>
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

    <!-- 客户档案侧边新建/详情面板 -->
    <CustomerForm ref="formRef" :navigation="list.navigation" @reload-list="queryPage" />

    <!-- 普通 Excel 导入弹窗 -->
    <ExcelImport
      ref="standardImportRef"
      title="导入客户档案（普通模板）"
      :columns="STANDARD_IMPORT_COLUMNS"
      :api="customerImportApi"
      @success="queryPage"
    >
      <template #editor="{ value, disabled, update }">
        <a-textarea
          :value="value"
          :disabled="disabled"
          :auto-size="{ minRows: 2, maxRows: 5 }"
          placeholder="每行一个收货地址，默认收货行号从 1 开始"
          @update:value="update"
        />
      </template>
    </ExcelImport>

    <!-- 6 列多语言 Excel 导入弹窗 -->
    <ExcelImport
      ref="translationImportRef"
      title="导入客户多语言（6 列译名模板）"
      :columns="TRANSLATION_IMPORT_COLUMNS"
      :api="customerTranslationImportApi"
      @success="queryPage"
    />

    <!-- 当前菜单关联操作手册弹窗 -->
    <a-modal v-model:open="manualModalOpen" title="客户档案操作手册" :footer="null" width="560px">
      <a-spin :spinning="manualLoading">
        <a-list v-if="manualList.length" bordered :data-source="manualList">
          <template #renderItem="{ item }">
            <a-list-item>
              <a @click="openHelpDocDetail(item.id)">{{ item.title }}</a>
            </a-list-item>
          </template>
        </a-list>
        <a-empty v-else description="当前菜单暂未关联操作手册文档" />
      </a-spin>
    </a-modal>
  </div>
  <a-result v-else status="403" title="没有客户档案查询权限" />
</template>

<script setup lang="ts">
  import { PRODUCT_DICT } from '/@/constants/business/product/item/item-const';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  const dynamicParams = () => extensionFilter.value ? {extensionFilter:extensionFilter.value} : {};
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { Modal, message } from 'ant-design-vue';
  import {
    ArrowDownOutlined,
    ArrowUpOutlined,
    AuditOutlined,
    BookOutlined,
    CheckOutlined,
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
  import { useRecordList } from '/@/components/framework/record-list';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import CustomerForm from './form.vue';
  import { customerApi, customerImportApi, customerTranslationImportApi } from '/@/api/business/customer/customer-api';
  import {
    isExternalCustomer,
    type CustomerArchiveQueryDTO,
    type CustomerArchiveVO,
    type CustomerConfigurationVO,
    type CustomerImportDTO,
    type CustomerOrderDirection,
    type CustomerTargetDTO,
    type CustomerTranslationImportDTO,
  } from '/@/api/business/customer/customer-model';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import {
    CUSTOMER_AUDIT_FILTER_OPTIONS,
    CUSTOMER_AUDIT_STATE_ENUM,
    CUSTOMER_DICT_CODES,
    CUSTOMER_FINANCE_STATE_ENUM,
    CUSTOMER_IMPORT_COLUMN_DEFS,
    CUSTOMER_STATUS_ENUM,
    CUSTOMER_STATUS_OPTIONS,
    CUSTOMER_TRANSLATION_IMPORT_COLUMN_DEFS,
    CUSTOMER_YES_NO_ENUM,
    type CustomerAuditFilterValue,
  } from '/@/constants/business/customer/customer-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  interface CustomerColumnDef {
    title: string;
    dataIndex: keyof CustomerArchiveVO;
    width: number;
    ellipsis?: boolean;
    permField?: string;
    permResource?: string;
    extraCheck?: () => boolean;
    showFlag?: boolean;
    headerQuery?: 'resize';
  }

  const RESOURCE_CODE = 'customer';
  const tableId = TABLE_ID_CONST.BUSINESS.CUSTOMER_ARCHIVE;

  const DECIMAL_COLUMN_KEYS = new Set([
    'creditLimit',
    'taxRate',
    'fabricWasteRate',
    'accessoryWasteRate',
    'receivableRate',
    'discountRate',
    'boxLength',
    'boxWidth',
    'boxHeight',
    'profitUp',
    'profitDown',
  ]);

  const YES_NO_COLUMN_KEYS = new Set([
    'isParentCompany',
    'isSingleCode',
    'isSubGenMps',
    'isFactoryAudit',
    'isUseRfid',
    'isSelfFactory',
    'workshopOffline',
    'isFactoryGenCustomer',
  ]);

  const DICT_COLUMN_MAP: Record<string, string> = {
    customerGrade: CUSTOMER_DICT_CODES.CUSTOMER_GRADE,
    customerType: CUSTOMER_DICT_CODES.CUSTOMER_TYPE,
    payType: CUSTOMER_DICT_CODES.PAY_TYPE,
    receiveType: CUSTOMER_DICT_CODES.RECEIVE_TYPE,
    deliveryType: CUSTOMER_DICT_CODES.DELIVERY_TYPE,
    tradeMode: CUSTOMER_DICT_CODES.TRADE_MODE,
    priceType: CUSTOMER_DICT_CODES.PRICE_TYPE,
    priceTier: CUSTOMER_DICT_CODES.PRICE_TIER,
    quantityTier: CUSTOMER_DICT_CODES.QUANTITY_TIER,
  };

  const STANDARD_IMPORT_COLUMNS: ExcelImportColumn<CustomerImportDTO>[] = CUSTOMER_IMPORT_COLUMN_DEFS.map((col) => ({
    field: col.field,
    title: col.title,
    editor: col.field === 'shippingAddress' ? 'slot' : 'text',
    width: col.width,
  }));

  const TRANSLATION_IMPORT_COLUMNS: ExcelImportColumn<CustomerTranslationImportDTO>[] = CUSTOMER_TRANSLATION_IMPORT_COLUMN_DEFS.map((col) => ({
    field: col.field,
    title: col.title,
    width: col.width,
  }));

  const route = useRoute();
  const router = useRouter();
  const userStore = useUserStore();

  const canQuery = computed(() => userStore.hasPermission('customer:archive:query'));
  const canCreate = computed(() => userStore.hasPermission('customer:archive:create'));
  const canQueryUsers = computed(() => userStore.hasPermission('system:user:query'));
  const canQueryBrands = computed(() => userStore.hasPermission('product:brand:query'));
  const canQueryFactory = computed(() => userStore.hasPermission('partner:factory:query'));
  const canView = (field: string, resource = RESOURCE_CODE) => userStore.canViewField(resource, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE_CODE, field);

  const canEnable = computed(() => userStore.hasPermission('customer:archive:enable') && canEdit('status'));
  const canDisable = computed(() => userStore.hasPermission('customer:archive:disable') && canEdit('status'));
  const canApprove = computed(() => userStore.hasPermission('customer:archive:approve'));
  const canRevoke = computed(() => userStore.hasPermission('customer:archive:revoke'));
  const canFinanceApprove = computed(() => userStore.hasPermission('customer:archive:financeApprove'));
  const canFinanceRevoke = computed(() => userStore.hasPermission('customer:archive:financeRevoke'));
  const canOrderUp = computed(() => userStore.hasPermission('customer:archive:up') && canEdit('sortOrder'));
  const canOrderDown = computed(() => userStore.hasPermission('customer:archive:down') && canEdit('sortOrder'));
  const canImport = computed(() => userStore.hasPermission('customer:archive:import'));
  const canExport = computed(() => userStore.hasPermission('customer:archive:export'));
  const canTranslationExport = computed(
    () => configuration.value.useIntl && userStore.hasPermission('customer:archive:translationExport')
  );
  const canTranslationImport = computed(
    () => configuration.value.useIntl && userStore.hasPermission('customer:archive:translationImport')
  );
  const canSettings = computed(() => userStore.hasPermission('customer:archive:settings'));
  const canManual = computed(() => userStore.hasPermission('customer:archive:manual'));

  const ALL_COLUMNS: CustomerColumnDef[] = [
    { title: '编码', dataIndex: 'code', width: 150, permField: 'code' },
    { title: '名称', dataIndex: 'name', width: 200, ellipsis: true, permField: 'name' },
    { title: '简称', dataIndex: 'shortName', width: 140, ellipsis: true, permField: 'shortName' },
    { title: '历史客户全称', dataIndex: 'historicalName', width: 180, ellipsis: true, permField: 'historicalName' },
    { title: '序号', dataIndex: 'sortOrder', width: 85, permField: 'sortOrder' },
    { title: '状态', dataIndex: 'status', width: 85, permField: 'status' },
    { title: '业务审核', dataIndex: 'checkState', width: 95, permField: 'checkState' },
    { title: '审核人', dataIndex: 'checkByName', width: 100, permField: 'checkBy' },
    { title: '审核时间', dataIndex: 'checkTime', width: 165, permField: 'checkTime' },
    { title: '财务审核', dataIndex: 'financeState', width: 95, permField: 'financeState' },
    { title: '财审人', dataIndex: 'financeName', width: 100, permField: 'financeBy' },
    { title: '财审时间', dataIndex: 'financeTime', width: 165, permField: 'financeTime' },
    { title: '是否母公司', dataIndex: 'isParentCompany', width: 105, permField: 'isParentCompany' },
    {
      title: '所属国家地区', dataIndex: 'countryName', width: 160, ellipsis: true, permField: 'countryId',
      extraCheck: () => userStore.hasPermission('basic:country:query') && canView('name', 'basicCountry'),
    },
    {
      title: '默认币种', dataIndex: 'defaultCurrencyName', width: 160, ellipsis: true, permField: 'defaultCurrencyId',
      extraCheck: () => userStore.hasPermission('basic:currency:query') && canView('name', 'basicCurrency') && canView('code', 'basicCurrency'),
    },
    {
      title: '凭证科目', dataIndex: 'voucherSubjectName', width: 160, ellipsis: true, permField: 'voucherSubjectId',
      extraCheck: () => userStore.hasPermission('supply:subject:query') && canView('name', 'supplySubject') && canView('number', 'supplySubject'),
    },
    { title: '总公司', dataIndex: 'parentCompanyName', width: 170, ellipsis: true, permField: 'parentCompanyId' },
    {
      title: '仓库编码',
      dataIndex: 'warehouseCode',
      width: 145,
      ellipsis: true,
      permField: 'warehouseId',
      headerQuery: 'resize',
      extraCheck: () => userStore.hasPermission('basic:warehouse:query') && canView('code', 'basicWarehouse'),
    },
    {
      title: '仓库名称',
      dataIndex: 'warehouseName',
      width: 170,
      ellipsis: true,
      permField: 'warehouseId',
      headerQuery: 'resize',
      extraCheck: () => userStore.hasPermission('basic:warehouse:query') && canView('name', 'basicWarehouse'),
    },
    {
      title: '业务员',
      dataIndex: 'salesmanName',
      width: 110,
      permField: 'salesmanUserId',
      extraCheck: () => canView('realName', 'systemUser'),
    },
    { title: '业务部门', dataIndex: 'salesmanDepartmentName', width: 130, ellipsis: true, permField: 'salesmanDepartmentId' },
    { title: '所属业务团队', dataIndex: 'teamDepartmentName', width: 140, ellipsis: true, permField: 'teamDepartmentId' },
    {
      title: '品牌',
      dataIndex: 'brandNames',
      width: 160,
      ellipsis: true,
      permField: 'brandIds',
      extraCheck: () => canQueryBrands.value,
    },
    { title: '主营分类', dataIndex: 'mainCategories', width: 180, ellipsis: true, permField: 'mainCategories', headerQuery: 'resize' },
    { title: '客户等级', dataIndex: 'customerGrade', width: 110, permField: 'customerGrade' },
    { title: '客户类型', dataIndex: 'customerType', width: 110, permField: 'customerType' },
    { title: '联系人', dataIndex: 'contactName', width: 110, permField: 'contactName' },
    { title: '联系电话', dataIndex: 'contactPhone', width: 140, permField: 'contactPhone' },
    { title: '邮箱地址', dataIndex: 'email', width: 170, ellipsis: true, permField: 'email' },
    { title: '联系地址', dataIndex: 'address', width: 220, ellipsis: true, permField: 'address' },
    { title: '授信额度', dataIndex: 'creditLimit', width: 120, permField: 'creditLimit' },
    { title: '付款方式', dataIndex: 'payType', width: 120, permField: 'payType' },
    { title: '收款方式', dataIndex: 'receiveType', width: 120, permField: 'receiveType' },
    { title: '税率(%)', dataIndex: 'taxRate', width: 95, permField: 'taxRate' },
    { title: '折扣率(%)', dataIndex: 'discountRate', width: 100, permField: 'discountRate' },
    { title: '交期延后(天)', dataIndex: 'delayDays', width: 115, permField: 'delayDays' },
    { title: '交货方式', dataIndex: 'deliveryType', width: 115, permField: 'deliveryType' },
    { title: '贸易方式', dataIndex: 'tradeMode', width: 115, permField: 'tradeMode' },
    { title: '加工厂生成', dataIndex: 'isFactoryGenCustomer', width: 105, permField: 'isFactoryGenCustomer' },
    {
      title: '关联加工厂编码',
      dataIndex: 'factoryCode',
      width: 140,
      permField: 'factoryId',
      extraCheck: () => canQueryFactory.value && canView('code', 'partnerFactory'),
    },
    {
      title: '关联加工厂名称',
      dataIndex: 'factoryName',
      width: 170,
      ellipsis: true,
      permField: 'factoryId',
      extraCheck: () => canQueryFactory.value && canView('name', 'partnerFactory'),
    },
    { title: '繁体名称', dataIndex: 'nameTw', width: 160, ellipsis: true, permField: 'nameTw' },
    { title: '英文名称', dataIndex: 'nameEn', width: 180, ellipsis: true, permField: 'nameEn' },
    { title: '越南名称', dataIndex: 'nameVi', width: 180, ellipsis: true, permField: 'nameVi' },
    { title: '日本名称', dataIndex: 'nameJa', width: 180, ellipsis: true, permField: 'nameJa' },
    { title: '备注', dataIndex: 'remark', width: 200, ellipsis: true, permField: 'remark' },
    { title: '创建人', dataIndex: 'createByName', width: 100, permField: 'createBy' },
    { title: '创建时间', dataIndex: 'createTime', width: 165, permField: 'createTime' },
    { title: '更新人', dataIndex: 'updateByName', width: 100, permField: 'updateBy' },
    { title: '更新时间', dataIndex: 'updateTime', width: 165, permField: 'updateTime' },
  ];

  const configuration = ref<CustomerConfigurationVO>({
    useIntl: false,
  });

  const auditFilter = ref<CustomerAuditFilterValue>('all');
  const query = reactive<CustomerArchiveQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    code: undefined,
    name: undefined,
    contactName: undefined,
    contactPhone: undefined,
    address: undefined,
    salesmanUserId: undefined,
    customerGrade: undefined,
    status: undefined,
    checkState: undefined,
    financeState: undefined,
    headerFilters: undefined,
    headerSort: undefined,
  });

  const rows = shallowRef<CustomerArchiveVO[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const actionSubmitting = ref(false);
  const exporting = ref(false);
  const exportingTranslations = ref(false);

  const manualModalOpen = ref(false);
  const manualLoading = ref(false);
  const manualList = shallowRef<Array<{ id: Id; title: string }>>([]);

  const standardImportRef = ref<{ open: () => void }>();
  const translationImportRef = ref<{ open: () => void }>();
  const formRef = ref<{
    open: boolean;
    saving: boolean;
    showCreate: () => Promise<void>;
    showDetail: (id: Id) => Promise<void>;
    requestClose: () => Promise<boolean>;
  }>();

  let mounted = true;
  let querySeq = 0;
  let configSeq = 0;

  const busy = computed(() => loading.value || actionSubmitting.value || exporting.value || exportingTranslations.value);
  const locked = computed(() => !mounted || busy.value || Boolean(formRef.value?.saving));

  // 先按字段查看权裁列，再交给 TableOperator 恢复个人列设置，避免无权列被个人配置恢复
  const allowedColumns = computed<CustomerColumnDef[]>(() =>
    ALL_COLUMNS.filter((col) => {
      const resource = col.permResource || RESOURCE_CODE;
      const field = col.permField || String(col.dataIndex);
      if (!canView(field, resource)) return false;
      return col.extraCheck ? col.extraCheck() : true;
    })
  );
  const columns = ref<CustomerColumnDef[]>([]);
  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));

  const list = useRecordList<CustomerArchiveVO>(() => rows.value, {
    key: (row) => row.id,
    disabled: () => locked.value,
    isOpen: () => Boolean(formRef.value?.open),
    beforeLeave: async () => (formRef.value ? formRef.value.requestClose() : true),
    open: async (row) => {
      if (!canQuery.value) return;
      await formRef.value?.showDetail(row.id);
    },
  });

  watch(
    columnSignature,
    () => {
      columns.value = allowedColumns.value.map((col) => ({ ...col }));
      list.clear();
    },
    { immediate: true }
  );

  function handleColumnsChange(next: CustomerColumnDef[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex), {
      fallback: () => allowedColumns.value.map((col) => ({ ...col })),
    });
  }

  /** 批量操作目标：优先勾选行，未勾选取当前行 */
  const actionCandidates = computed<CustomerArchiveVO[]>(() => {
    if (list.selected.length) return list.selected;
    return list.current ? [list.current] : [];
  });

  /** 批内任一条前置状态不合法或为外部下发记录时整批禁止 */
  const canBatchEnable = computed(
    () =>
      actionCandidates.value.length > 0 &&
      actionCandidates.value.every(
        (row) => !isExternalCustomer(row) && (row.status === undefined || row.status === null || row.status === CUSTOMER_STATUS_ENUM.DISABLED.value)
      )
  );
  const canBatchDisable = computed(
    () =>
      actionCandidates.value.length > 0 &&
      actionCandidates.value.every(
        (row) => !isExternalCustomer(row) && (row.status === undefined || row.status === null || row.status === CUSTOMER_STATUS_ENUM.ENABLED.value)
      )
  );
  const canBatchApprove = computed(
    () =>
      actionCandidates.value.length > 0 &&
      actionCandidates.value.every(
        (row) =>
          !isExternalCustomer(row) &&
          (row.checkState === undefined || row.checkState === null || row.checkState === CUSTOMER_AUDIT_STATE_ENUM.UNCHECKED.value) &&
          row.financeState !== CUSTOMER_FINANCE_STATE_ENUM.CHECKED.value
      )
  );
  const canBatchRevoke = computed(
    () =>
      actionCandidates.value.length > 0 &&
      actionCandidates.value.every(
        (row) =>
          !isExternalCustomer(row) &&
          (row.checkState === undefined || row.checkState === null || row.checkState === CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value) &&
          (row.financeState === undefined || row.financeState === null || row.financeState === CUSTOMER_FINANCE_STATE_ENUM.UNCHECKED.value)
      )
  );
  const canBatchFinanceApprove = computed(
    () =>
      actionCandidates.value.length > 0 &&
      actionCandidates.value.every(
        (row) =>
          !isExternalCustomer(row) &&
          (row.checkState === undefined || row.checkState === null || row.checkState === CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value) &&
          (row.financeState === undefined || row.financeState === null || row.financeState === CUSTOMER_FINANCE_STATE_ENUM.UNCHECKED.value)
      )
  );
  const canBatchFinanceRevoke = computed(
    () =>
      actionCandidates.value.length > 0 &&
      actionCandidates.value.every(
        (row) =>
          !isExternalCustomer(row) &&
          (row.checkState === undefined || row.checkState === null || row.checkState === CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value) &&
          (row.financeState === undefined || row.financeState === null || row.financeState === CUSTOMER_FINANCE_STATE_ENUM.CHECKED.value)
      )
  );

  const isCustomHeaderSortActive = computed(() => Boolean(query.headerSort?.field));
  const orderBlockedTip = computed(() => (isCustomHeaderSortActive.value ? '表头自定义排序开启时不支持上移/下移' : ''));

  function canMoveCurrent(direction: CustomerOrderDirection): boolean {
    if (isCustomHeaderSortActive.value || !list.current) return false;
    const index = rows.value.findIndex((item) => item.id === list.current?.id);
    if (index < 0) return false;
    const adjacentIndex = direction === 'UP' ? index - 1 : index + 1;
    if (adjacentIndex < 0 || adjacentIndex >= rows.value.length) return false;
    const currentRow = rows.value[index];
    const adjacentRow = rows.value[adjacentIndex];
    if (isExternalCustomer(currentRow) || isExternalCustomer(adjacentRow)) return false;
    if (currentRow.checkState === CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value) return false;
    if (adjacentRow.checkState === CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value) return false;
    return true;
  }

  function toTargets(listRows: CustomerArchiveVO[]): CustomerTargetDTO[] {
    return listRows.map((row) => ({
      id: row.id,
      version: row.version,
    }));
  }

  function formatYesNo(value: unknown): string {
    if (value === CUSTOMER_YES_NO_ENUM.YES.value) return CUSTOMER_YES_NO_ENUM.YES.desc;
    if (value === CUSTOMER_YES_NO_ENUM.NO.value) return CUSTOMER_YES_NO_ENUM.NO.desc;
    return '—';
  }

  function formatArrayText(items?: string[] | null): string {
    if (!Array.isArray(items) || !items.length) return '—';
    return items.join('、');
  }

  function handleAuditFilterChange() {
    if (auditFilter.value === 'unchecked') {
      query.checkState = CUSTOMER_AUDIT_STATE_ENUM.UNCHECKED.value;
      query.financeState = undefined;
    } else if (auditFilter.value === 'checked') {
      query.checkState = CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value;
      query.financeState = undefined;
    } else if (auditFilter.value === 'financeChecked') {
      query.checkState = CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value;
      query.financeState = CUSTOMER_FINANCE_STATE_ENUM.CHECKED.value;
    } else {
      query.checkState = undefined;
      query.financeState = undefined;
    }
    void handleSearch();
  }

  function buildQueryParams(): CustomerArchiveQueryDTO {
    return {
      ...dynamicParams(),
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      code: query.code?.trim() || undefined,
      name: query.name?.trim() || undefined,
      contactName: query.contactName?.trim() || undefined,
      contactPhone: query.contactPhone?.trim() || undefined,
      address: query.address?.trim() || undefined,
      salesmanUserId: query.salesmanUserId || undefined,
      customerGrade: query.customerGrade || undefined,
      status: query.status,
      checkState: query.checkState,
      financeState: query.financeState,
      headerFilters: query.headerFilters,
      headerSort: query.headerSort,
    };
  }

  async function loadConfiguration() {
    if (!canQuery.value) return;
    const seq = ++configSeq;
    const session = captureSession();
    try {
      const res = await customerApi.queryConfiguration();
      if (!mounted || seq !== configSeq || !isCurrentSession(session)) return;
      if (res.data) {
        configuration.value = res.data;
      }
    } catch (error) {
      if (!mounted || seq !== configSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    }
  }

  async function queryPage() {
    if (!canQuery.value) return;
    const seq = ++querySeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await customerApi.queryPage(buildQueryParams());
      if (!mounted || seq !== querySeq || !isCurrentSession(session)) return;
      rows.value = Array.isArray(res.data?.list) ? res.data.list : [];
      total.value = Number(res.data?.total ?? 0);
      list.clear();
    } catch (error) {
      if (!mounted || seq !== querySeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === querySeq) {
        loading.value = false;
      }
    }
  }

  async function leaveEditor(): Promise<boolean> {
    if (!formRef.value?.open) return true;
    return (await formRef.value.requestClose()) === true;
  }

  async function handleSearch() {
    if (!(await leaveEditor())) return;
    query.pageNum = 1;
    await queryPage();
  }

  async function handleReset() {
    extensionFilter.value = undefined;
    if (!(await leaveEditor())) return;
    auditFilter.value = 'all';
    query.code = undefined;
    query.name = undefined;
    query.contactName = undefined;
    query.contactPhone = undefined;
    query.address = undefined;
    query.salesmanUserId = undefined;
    query.customerGrade = undefined;
    query.status = undefined;
    query.checkState = undefined;
    query.financeState = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.pageNum = 1;
    await queryPage();
  }

  async function handlePageChange(pageNum: number, pageSize: number) {
    if (!(await leaveEditor())) return;
    query.pageNum = pageNum;
    query.pageSize = pageSize;
    await queryPage();
  }

  async function handleCreate() {
    if (locked.value || !canCreate.value) return;
    if (!(await leaveEditor())) return;
    await formRef.value?.showCreate();
  }

  async function handleOpenDetail() {
    if (locked.value || !list.current) return;
    if (!(await leaveEditor())) return;
    await formRef.value?.showDetail(list.current.id);
  }

  function handleChangeStatus(targetStatus: number) {
    const isEnable = targetStatus === CUSTOMER_STATUS_ENUM.ENABLED.value;
    if (locked.value || !(isEnable ? canBatchEnable.value : canBatchDisable.value)) return;
    const targets = actionCandidates.value;
    const label = isEnable ? '启用' : '停用';
    Modal.confirm({
      title: `确认${label}选中的 ${targets.length} 条客户档案？`,
      content: '启停状态变更不影响业务审核与财务审核状态。',
      onOk: async () => {
        actionSubmitting.value = true;
        const session = captureSession();
        try {
          await customerApi.changeStatus({ targets: toTargets(targets), status: targetStatus });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`客户档案${label}成功`);
          await queryPage();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) {
            actionSubmitting.value = false;
          }
        }
      },
    });
  }

  function handleChangeApproval(approved: boolean) {
    if (locked.value || !(approved ? canBatchApprove.value : canBatchRevoke.value)) return;
    const targets = actionCandidates.value;
    const label = approved ? '业务审核' : '撤销业务审核';
    Modal.confirm({
      title: `确认对选中的 ${targets.length} 条客户档案执行${label}？`,
      content: approved ? '审核通过后将锁定基本资料编辑、列表调序与导入覆盖。' : '撤销业务审核后将解锁基本资料编辑。',
      onOk: async () => {
        actionSubmitting.value = true;
        const session = captureSession();
        try {
          await customerApi.changeApproval({ targets: toTargets(targets), approved });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`客户档案${label}成功`);
          await queryPage();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) {
            actionSubmitting.value = false;
          }
        }
      },
    });
  }

  function handleChangeFinanceApproval(approved: boolean) {
    if (locked.value || !(approved ? canBatchFinanceApprove.value : canBatchFinanceRevoke.value)) return;
    const targets = actionCandidates.value;
    const label = approved ? '财务审核' : '撤销财务审核';
    Modal.confirm({
      title: `确认对选中的 ${targets.length} 条客户档案执行${label}？`,
      onOk: async () => {
        actionSubmitting.value = true;
        const session = captureSession();
        try {
          await customerApi.changeFinanceApproval({ targets: toTargets(targets), approved });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`客户档案${label}成功`);
          await queryPage();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) {
            actionSubmitting.value = false;
          }
        }
      },
    });
  }

  async function handleChangeOrder(direction: CustomerOrderDirection) {
    if (locked.value || !canMoveCurrent(direction) || !list.current) return;
    const index = rows.value.findIndex((item) => item.id === list.current?.id);
    const adjacentIndex = direction === 'UP' ? index - 1 : index + 1;
    const currentRow = rows.value[index];
    const adjacentRow = rows.value[adjacentIndex];
    actionSubmitting.value = true;
    const session = captureSession();
    try {
      await customerApi.changeOrder({
        currentTarget: { id: currentRow.id, version: currentRow.version },
        adjacentTarget: { id: adjacentRow.id, version: adjacentRow.version },
        direction,
        query: buildQueryParams(),
      });
      if (!mounted || !isCurrentSession(session)) return;
      message.success(direction === 'UP' ? '已上移当前客户' : '已下移当前客户');
      await queryPage();
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        actionSubmitting.value = false;
      }
    }
  }

  function openImport(mode: 'standard' | 'translation') {
    if (locked.value) return;
    if (mode === 'translation') {
      if (!configuration.value.useIntl) {
        message.warning('当前企业未启用多语言功能');
        return;
      }
      translationImportRef.value?.open();
      return;
    }
    standardImportRef.value?.open();
  }

  async function handleExportExcel() {
    if (locked.value || !canExport.value) return;
    exporting.value = true;
    const session = captureSession();
    try {
      await customerApi.exportExcel(buildQueryParams());
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        exporting.value = false;
      }
    }
  }

  async function handleExportTranslations() {
    if (locked.value || !canTranslationExport.value) return;
    exportingTranslations.value = true;
    const session = captureSession();
    try {
      await customerApi.exportTranslations(buildQueryParams());
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        exportingTranslations.value = false;
      }
    }
  }

  async function openManualModal() {
    if (!canManual.value) return;
    manualModalOpen.value = true;
    manualList.value = [];
    const menuId = route.meta?.id;
    if (typeof menuId !== 'string' || !/^\d+$/.test(menuId)) return;
    manualLoading.value = true;
    const session = captureSession();
    try {
      const res = (await helpDocApi.queryListByRelation(menuId)) as { data?: Array<{ id: Id; title: string }> };
      if (!mounted || !isCurrentSession(session)) return;
      manualList.value = Array.isArray(res?.data) ? res.data : [];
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
    void queryPage();
  });

  onBeforeUnmount(() => {
    mounted = false;
    querySeq += 1;
    configSeq += 1;
  });

  defineExpose({
    queryPage,
    handleSearch,
    handleReset,
    handlePageChange,
    handleCreate,
    handleOpenDetail,
    handleChangeStatus,
    handleChangeApproval,
    handleChangeFinanceApproval,
    handleChangeOrder,
    handleExportExcel,
    handleExportTranslations,
    openImport,
    openManualModal,
    canMoveCurrent,
    configuration,
    columns,
    rows,
    query,
    auditFilter,
    formRef,
  });
</script>

<style scoped lang="less">
  .customer-archive-page {
    width: 100%;
  }
</style>
