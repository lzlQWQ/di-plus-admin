<!--
  * 加工厂档案列表主页面（左树切换加工类型/只读分类 + 右侧受控列表、快捷操作、20列导入与当前页导出）
  *
  * @author lzl
  * @since 2026-12-23
-->
<template>
  <div v-if="canQuery" class="partner-factory-page">
    <div class="partner-factory-layout">
      <!-- 左侧导航区：可切换加工类型（维护+筛选）与加工厂分类（只读筛选） -->
      <a-card size="small" :bordered="false" class="partner-factory-sider">
        <div class="sider-switch">
          <a-radio-group :value="leftPanelMode" button-style="solid" @change="handleLeftPanelRadioChange">
            <a-radio-button value="type">加工类型</a-radio-button>
            <a-radio-button value="category">加工厂分类</a-radio-button>
          </a-radio-group>
        </div>

        <FactoryType
          v-if="leftPanelMode === 'type'"
          ref="factoryTypeRef"
          :selected-id="selectedTypeId"
          :disabled="busy"
          @select="handleTypeSelect"
          @refresh="handleTypesRefresh"
        />

        <CategoryTree
          v-else
          ref="categoryTreeRef"
          archive-type="factory"
          :editable="false"
          :selected-id="selectedCategoryId"
          :disabled="busy"
          @select="handleCategorySelect"
        />
      </a-card>

      <!-- 右侧档案主工作区 -->
      <div class="partner-factory-main">
        <a-form class="query-form" :model="query" :disabled="busy" @finish="handleSearch">
          <a-row class="query-form-row">
            <a-form-item label="关键字" class="query-form-item">
              <a-input v-model:value.trim="query.keyword" allow-clear style="width: 220px" placeholder="编码 / 名称 / 简称 / 外部编码" />
            </a-form-item>

            <a-form-item v-if="canView('handoverPoint')" label="交接点" class="query-form-item">
              <a-select
                v-model:value="query.handoverPoint"
                allow-clear
                style="width: 140px"
                placeholder="全部交接点"
                :options="handoverFilterOptions"
              />
            </a-form-item>

            <a-form-item v-if="canView('isGroupSchedule')" label="集团排产" class="query-form-item">
              <EnumSelect
                v-model:value="query.isGroupSchedule"
                enum-name="PARTNER_FACTORY_YES_NO_ENUM"
                :options="PARTNER_FACTORY_YES_NO_OPTIONS"
                width="120px"
                placeholder="全部"
              />
            </a-form-item>

            <a-form-item v-if="canView('status')" label="状态" class="query-form-item">
              <EnumSelect
                v-model:value="query.status"
                enum-name="PARTNER_FACTORY_STATUS_ENUM"
                :options="PARTNER_FACTORY_STATUS_OPTIONS"
                width="120px"
                placeholder="全部状态"
              />
            </a-form-item>

            <a-form-item v-if="canViewOutsourceColumn" label="外发工序" class="query-form-item">
              <CommonSelect
                type="processOutsource"
                :params="OUTSOURCE_FILTER_PARAMS"
                :value="query.processId ?? undefined"
                width="180px"
                placeholder="全部外发工序"
                @update:value="query.processId = Array.isArray($event) ? undefined : $event"
              />
            </a-form-item>

            <a-form-item v-if="canViewApsNodeColumn" label="生产节点" class="query-form-item">
              <CommonSelect
                type="apsNode"
                :value="query.nodeId ?? undefined"
                width="180px"
                placeholder="全部生产节点"
                @update:value="query.nodeId = Array.isArray($event) ? undefined : $event"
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
          <a-form-item class="query-form-item"><QuickFilter module="partnerFactory" :value="extensionFilter" @apply="value => { extensionFilter = value; handleSearch(); }" /></a-form-item>
        </a-row>
        </a-form>

        <a-card size="small" :bordered="false">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <ProfileActions
                v-if="userStore.hasPermission('srm:profile:query')"
                :archive-type="2" :targets="list.targets" :disabled="busy"
                @reload-list="queryPage"
              />
              <a-button
                v-if="canCreate"
                :type="canAdmit ? 'default' : 'primary'"
                :disabled="busy"
                :title="canAdmit ? '仅建立基础档案，后续可选中档案办理关联准入' : undefined"
                @click="handleCreate"
              >
                <template #icon><PlusOutlined /></template>
                {{ canAdmit ? '仅建档' : '新建' }}
              </a-button>
              <a-button v-if="canDetail" :disabled="busy || !list.single" @click="companyTools ? companyTools.detail(list.single?.id, () => handleOpenDetail()) : handleOpenDetail()">
                <template #icon><EyeOutlined /></template>
                详情
              </a-button>
              <!-- 保持选中前后工具栏高度稳定，避免表格跳动。 -->
              <a-button
                v-if="canEnable && canEdit('status')"
                :disabled="busy || !allowBaseStatus || !enableTargets.length"
                @click="handleChangeStatus(PARTNER_FACTORY_STATUS_ENUM.ENABLED.value)"
              >
                <template #icon><CheckOutlined /></template>
                {{ canSeeAdmission ? '启用未准入档案' : '启用' }}
              </a-button>
              <a-button
                v-if="canDisable && canEdit('status')"
                :disabled="busy || !allowBaseStatus || !disableTargets.length"
                @click="handleChangeStatus(PARTNER_FACTORY_STATUS_ENUM.DISABLED.value)"
              >
                <template #icon><StopOutlined /></template>
                {{ canSeeAdmission ? '停用未准入档案' : '停用' }}
              </a-button>
              <a-button v-if="canExtension && canEdit('extendStr1')" :disabled="busy || !list.selected.length" @click="openExtensionModal">
                修改备用字段1
              </a-button>
              <a-button v-if="canMove && canEdit('typeIds')" :disabled="busy || !list.selected.length" @click="openMoveTypesModal">
                移动加工类型
              </a-button>
              <a-button
                v-if="canGenCustomer && canEdit('isGenCustomer')"
                :disabled="busy || !list.selected.length"
                @click="handleGenCustomer"
              >
                生成客户
              </a-button>
              <a-button v-if="canImport && configuration.importEnabled" :disabled="busy" @click="openImport">
                <template #icon><ImportOutlined /></template>
                导入
              </a-button>
              <a-button
                v-if="canExport"
                :loading="exporting"
                :disabled="busy || !rows.length || !visibleExportColumnKeys.length"
                @click="handleExportCurrentPage"
              >
                <template #icon><ExportOutlined /></template>
                导出
              </a-button>
              <a-button v-if="canManual" :disabled="busy" @click="openManualModal">
                <template #icon><BookOutlined /></template>
                操作手册
              </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="partnerFactory" :columns="columns" :rows="rows" />
        </div>

            <div class="table-setting-block">
              <TableOperator
                v-if="userStore.permissionsReady && canSettings"
                :key="columnSignature"
                :model-value="referenceSettings"
                :table-id="tableId"
                :refresh="queryPage"
                @update:model-value="handleColumnsChange"
                @columns-state="referenceSettingsChanged"
              />
              <a-button v-else :disabled="busy" @click="queryPage">
                <template #icon><ReloadOutlined /></template>
                刷新
              </a-button>
            </div>
          </div>

          <a-alert v-if="failed" type="error" show-icon message="加工厂列表加载失败，请刷新重试" style="margin-bottom: 12px" />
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
              <template v-else-if="column.dataIndex === 'typeNames'">
                <span>{{ formatArrayText(record.typeNames) }}</span>
              </template>
              <template v-else-if="column.dataIndex === 'categoryNames'">
                <span>{{ formatArrayText(record.categoryNames) }}</span>
              </template>
              <template v-else-if="column.dataIndex === 'processNames'">
                <span>{{ formatArrayText(record.processNames) }}</span>
              </template>
              <template v-else-if="column.dataIndex === 'nodeNames'">
                <span>{{ formatArrayText(record.nodeNames) }}</span>
              </template>
              <template v-else-if="column.dataIndex === 'handoverPoint'">
                <a-tag v-if="handoverMeta(record.handoverPoint)" :color="handoverMeta(record.handoverPoint)?.color">
                  {{ handoverMeta(record.handoverPoint)?.desc }}
                </a-tag>
                <span v-else>—</span>
              </template>
              <template v-else-if="column.dataIndex === 'status'">
                <a-tag v-if="record.status === PARTNER_FACTORY_STATUS_ENUM.ENABLED.value" :color="PARTNER_FACTORY_STATUS_ENUM.ENABLED.color">
                  {{ PARTNER_FACTORY_STATUS_ENUM.ENABLED.desc }}
                </a-tag>
                <a-tag v-else-if="record.status === PARTNER_FACTORY_STATUS_ENUM.DISABLED.value" :color="PARTNER_FACTORY_STATUS_ENUM.DISABLED.color">
                  {{ PARTNER_FACTORY_STATUS_ENUM.DISABLED.desc }}
                </a-tag>
                <span v-else>—</span>
              </template>
              <template v-else-if="column.dataIndex === 'outsourceType'">
                <span>{{ formatOutsourceType(record.outsourceType) }}</span>
              </template>
              <template
                v-else-if="
                  column.dataIndex === 'isAutoAps' ||
                  column.dataIndex === 'sendRefuse' ||
                  column.dataIndex === 'returnRefuse' ||
                  column.dataIndex === 'isGroupSchedule' ||
                  column.dataIndex === 'isFactorySchedule' ||
                  column.dataIndex === 'isGenCustomer'
                "
              >
                <span>{{ formatYesNo(record[column.dataIndex]) }}</span>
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

    <!-- 详情与新建多页签面板 -->
    <FactoryForm ref="formRef" :configuration="configuration" :factory-types="factoryTypes" :navigation="list.navigation" @reload-list="refreshSaved" />

    <!-- 26 列导入面板 -->
    <ArchiveImport ref="importRef" @success="queryPage" />

    <!-- 快捷修改备用字段1弹窗 -->
    <a-modal
      :open="extensionModalOpen"
      title="快捷修改备用字段1"
      :mask-closable="false"
      :closable="!actionSubmitting"
      :keyboard="!actionSubmitting"
      @cancel="closeExtensionModal"
    >
      <a-alert
        type="info"
        show-icon
        :message="`已选择 ${batchTargets.length} 条加工厂记录，仅修改备用字段1。留空提交将清空原值。`"
        style="margin-bottom: 12px"
      />
      <a-alert v-if="batchBlocked" type="warning" show-icon :message="batchBlocked" />
      <a-form layout="vertical" :disabled="actionSubmitting || !!batchBlocked">
        <a-form-item label="备用字段1">
          <a-input v-model:value="extensionValue" :maxlength="255" allow-clear placeholder="请输入新的备用字段1（留空表示清空）" />
        </a-form-item>
      </a-form>
      <template #footer>
        <div class="modal-left-footer">
          <a-space>
            <a-button :disabled="actionSubmitting" @click="closeExtensionModal">{{ batchCommitted ? '关闭' : '取消' }}</a-button>
            <a-button type="primary" :loading="actionSubmitting" :disabled="!canSaveExtension" @click="confirmChangeExtension">保存</a-button>
          </a-space>
        </div>
      </template>
    </a-modal>

    <!-- 移动加工类型弹窗 -->
    <a-modal :open="moveModalOpen" title="移动加工类型" :mask-closable="false" :keyboard="!actionSubmitting" :closable="!actionSubmitting" @cancel="closeMoveModal">
      <a-alert
        type="warning"
        show-icon
        :message="`将把已选 ${batchTargets.length} 条加工厂的原加工类型全部替换为目标加工类型，不会修改加工厂分类关系。`"
        style="margin-bottom: 12px"
      />
      <a-alert v-if="batchBlocked" type="warning" show-icon :message="batchBlocked" />
      <a-form layout="vertical" :disabled="actionSubmitting || !!batchBlocked">
        <a-form-item label="目标加工类型" required>
          <a-select
            v-model:value="moveTargetTypeId"
            show-search
            option-filter-prop="label"
            :options="factoryTypeSelectOptions"
            placeholder="请选择单一目标加工类型"
            style="width: 100%"
          />
        </a-form-item>
      </a-form>
      <template #footer>
        <div class="modal-left-footer">
          <a-space>
            <a-button :disabled="actionSubmitting" @click="closeMoveModal">{{ batchCommitted ? '关闭' : '取消' }}</a-button>
            <a-button type="primary" :loading="actionSubmitting" :disabled="!canSaveMove" @click="confirmMoveTypes"> 保存 </a-button>
          </a-space>
        </div>
      </template>
    </a-modal>

    <!-- 当前菜单关联操作手册弹窗 -->
    <a-modal v-model:open="manualModalOpen" title="加工厂档案操作手册" :footer="null" width="560px">
      <a-spin :spinning="manualLoading">
        <a-list v-if="manualList.length" bordered :data-source="manualList">
          <template #renderItem="{ item }">
            <a-list-item>
              <router-link target="_blank" :to="{ path: '/help-doc/detail', query: { id: item.id } }">
                {{ item.title }}
              </router-link>
            </a-list-item>
          </template>
        </a-list>
        <a-empty v-else description="当前菜单暂未关联操作手册文档" />
      </a-spin>
    </a-modal>
  </div>
  <a-result v-else status="403" title="没有加工厂档案查询权限" />
</template>

<script setup lang="ts">
  import { useArchiveTable, useArchiveSettingsFallback } from '/@/components/business/partner/archive-fields';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  const dynamicParams = () => extensionFilter.value ? {extensionFilter:extensionFilter.value} : {};
  import { defineAsyncComponent as companyComponent } from 'vue';
  const ProfileActions = companyComponent(() => import('/@/views/business/srm/profile/components/profile-actions.vue'));
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { displayDecimal } from '/@/lib/decimal';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { useRoute } from 'vue-router';
  import { Modal, message } from 'ant-design-vue';
  import {
    BookOutlined,
    CheckOutlined,
    ExportOutlined,
    EyeOutlined,
    ImportOutlined,
    PlusOutlined,
    ReloadOutlined,
    SearchOutlined,
    StopOutlined,
  } from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import { useArchiveBatch } from '../archive/batch-save';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import FactoryType from './components/factory-type.vue';
  import CategoryTree from '/@/views/business/partner/category/components/category-tree.vue';
  import ArchiveImport from './components/archive-import.vue';
  import FactoryForm from './form.vue';
  import { factoryApi } from '/@/api/business/partner/factory/factory-api';
  import type { PartnerConfigurationVO, PartnerFactoryQueryDTO, PartnerFactoryVO } from '/@/api/business/partner/factory/factory-model';
  import type { PartnerFactoryTypeVO } from '/@/api/business/partner/category/category-model';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import {
    PARTNER_FACTORY_HANDOVER_POINT_ENUM,
    PARTNER_FACTORY_HANDOVER_POINT_OPTIONS,
    PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM,
    PARTNER_FACTORY_STATUS_ENUM,
    PARTNER_FACTORY_STATUS_OPTIONS,
    PARTNER_FACTORY_YES_NO_ENUM,
    PARTNER_FACTORY_YES_NO_OPTIONS,
  } from '/@/constants/business/partner/factory/factory-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  interface FactoryColumnDef {
    title: string;
    dataIndex: keyof PartnerFactoryVO;
    width: number;
    ellipsis?: boolean;
    permResource?: string;
    permField?: string;
    extraCheck?: () => boolean;
    exportable?: boolean;
    showFlag?: boolean;
  }

  const RESOURCE_CODE = 'partnerFactory';
  const tableId = TABLE_ID_CONST.BUSINESS.PARTNER_FACTORY;
  const OUTSOURCE_FILTER_PARAMS = { onlyEnabled: false };

  const ALL_COLUMNS: FactoryColumnDef[] = [
    { title: '编码', dataIndex: 'code', width: 210, permField: 'code', ellipsis: true },
    { title: '外部编码', dataIndex: 'externalCode', width: 130, permField: 'externalCode' },
    { title: '名称', dataIndex: 'name', width: 180, ellipsis: true, permField: 'name' },
    { title: '简称', dataIndex: 'shortName', width: 140, ellipsis: true, permField: 'shortName' },
    { title: '加工类型', dataIndex: 'typeNames', width: 160, ellipsis: true, permField: 'typeIds' },
    { title: '加工厂分类', dataIndex: 'categoryNames', width: 160, ellipsis: true, permField: 'categoryIds' },
    {
      title: '外发工序',
      dataIndex: 'processNames',
      width: 180,
      ellipsis: true,
      permField: 'processIds',
      extraCheck: () => canQueryOutsource.value && canView('name', 'processOutsource'),
    },
    {
      title: '生产节点',
      dataIndex: 'nodeNames',
      width: 180,
      ellipsis: true,
      permField: 'nodeIds',
      extraCheck: () => canQueryApsNode.value && canView('name', 'apsNode'),
      exportable: false,
    },
    { title: '交接点', dataIndex: 'handoverPoint', width: 110, permField: 'handoverPoint' },
    { title: '状态', dataIndex: 'status', width: 90, permField: 'status' },
    { title: '邮箱地址', dataIndex: 'email', width: 170, ellipsis: true, permField: 'email' },
    { title: '主联系人', dataIndex: 'contactName', width: 120, permField: 'contactName' },
    { title: '联系电话', dataIndex: 'contactPhone', width: 140, permField: 'contactPhone' },
    { title: '联系地址', dataIndex: 'address', width: 220, ellipsis: true, permField: 'address' },
    { title: '国家地区', dataIndex: 'countryRegion', width: 130, permField: 'countryRegion' },
    { title: '档案收款人', dataIndex: 'payee', width: 130, permField: 'payee' },
    { title: '开户银行', dataIndex: 'bankName1', width: 160, ellipsis: true, permField: 'bankName1' },
    { title: '银行账号', dataIndex: 'bankAccount1', width: 170, permField: 'bankAccount1' },
    { title: '开户银行2', dataIndex: 'bankName2', width: 160, ellipsis: true, permField: 'bankName2' },
    { title: '银行账号2', dataIndex: 'bankAccount2', width: 170, permField: 'bankAccount2' },
    { title: '税号', dataIndex: 'taxNumber', width: 160, permField: 'taxNumber' },
    { title: '合同条款', dataIndex: 'covenantName', width: 218, ellipsis: true, permField: 'covenantId' },
    { title: '币种', dataIndex: 'currencyName', width: 218, ellipsis: true, permField: 'currencyId' },
    { title: '汇率', dataIndex: 'exchangeRate', width: 154, ellipsis: true, permField: 'exchangeRate' },
    { title: '接单公司', dataIndex: 'orderCompanyNames', width: 218, ellipsis: true, permField: 'orderCompanyIds' },
    { title: '付款公司', dataIndex: 'payCompanyName', width: 218, ellipsis: true, permField: 'payCompanyId' },
    { title: '付款方式', dataIndex: 'payTypeName', width: 120, permField: 'payTypeId' },
    { title: '发票类型', dataIndex: 'invoiceTypeName', width: 130, permField: 'invoiceTypeId' },
    { title: '税率(%)', dataIndex: 'taxRate', width: 100, permField: 'taxRate' },
    { title: '票点(%)', dataIndex: 'invoiceTax', width: 100, permField: 'invoiceTax' },
    { title: '生产效率', dataIndex: 'produceEfficiency', width: 100, permField: 'produceEfficiency' },
    { title: '日产量', dataIndex: 'dailyQty', width: 100, permField: 'dailyQty' },
    { title: '生产单位', dataIndex: 'produceUnit', width: 100, permField: 'produceUnit' },
    { title: '生产线数量', dataIndex: 'workLineQty', width: 110, permField: 'workLineQty' },
    { title: '总人数', dataIndex: 'totalStaffQty', width: 100, permField: 'totalStaffQty' },
    { title: '排产人数', dataIndex: 'scheduleCount', width: 100, permField: 'scheduleCount' },
    { title: '排产顺序', dataIndex: 'apsIdx', width: 100, permField: 'apsIdx' },
    { title: '参与自动排产', dataIndex: 'isAutoAps', width: 120, permField: 'isAutoAps' },
    { title: '发出超期拒收', dataIndex: 'sendRefuse', width: 120, permField: 'sendRefuse' },
    { title: '返工超期拒收', dataIndex: 'returnRefuse', width: 120, permField: 'returnRefuse' },
    { title: '集团排产', dataIndex: 'isGroupSchedule', width: 100, permField: 'isGroupSchedule' },
    { title: '工厂排产', dataIndex: 'isFactorySchedule', width: 100, permField: 'isFactorySchedule' },
    { title: '外发模式', dataIndex: 'outsourceType', width: 100, permField: 'outsourceType' },
    { title: '贸易条件', dataIndex: 'trade', width: 120, permField: 'trade' },
    { title: '纳税类型', dataIndex: 'payTaxType', width: 120, permField: 'payTaxType' },
    { title: '备用字段1', dataIndex: 'extendStr1', width: 150, ellipsis: true, permField: 'extendStr1' },
    { title: '备用字段2', dataIndex: 'extendStr2', width: 150, ellipsis: true, permField: 'extendStr2' },
    { title: '备用字段3', dataIndex: 'extendStr3', width: 150, ellipsis: true, permField: 'extendStr3' },
    { title: '备注', dataIndex: 'remark', width: 200, ellipsis: true, permField: 'remark' },
    { title: '是否生成客户', dataIndex: 'isGenCustomer', width: 110, permField: 'isGenCustomer' },
    {
      title: '客户编码',
      dataIndex: 'customerCode',
      width: 140,
      permResource: 'customer',
      permField: 'code',
      extraCheck: () => canQueryCustomer.value,
    },
    {
      title: '客户名称',
      dataIndex: 'customerName',
      width: 170,
      ellipsis: true,
      permResource: 'customer',
      permField: 'name',
      extraCheck: () => canQueryCustomer.value,
    },
    { title: '创建人', dataIndex: 'createByName', width: 110, permResource: 'partnerFactory', permField: 'createBy' },
    { title: '创建时间', dataIndex: 'createTime', width: 165, permField: 'createTime' },
    { title: '更新人', dataIndex: 'updateByName', width: 110, permResource: 'partnerFactory', permField: 'updateBy' },
    { title: '更新时间', dataIndex: 'updateTime', width: 165, permField: 'updateTime' },
  ];

  const route = useRoute();
  const userStore = useUserStore();

  const leftPanelMode = ref<'type' | 'category'>('type');
  let activeLeftPanelMode: 'type' | 'category' = 'type';
  const selectedTypeId = ref<Id | null>(null);
  const selectedCategoryId = ref<Id | null>(null);
  const factoryTypes = shallowRef<PartnerFactoryTypeVO[]>();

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

  interface FactoryListQueryState {
    pageNum: number;
    pageSize: number;
    keyword?: string;
    handoverPoint?: number | null;
    isGroupSchedule?: number;
    status?: number;
    typeId?: Id | null;
    categoryId?: Id | null;
    processId?: Id | null;
    nodeId?: Id | null;
    headerFilters?: Array<{ field: string; value: string }>;
    headerSort?: { field: string; asc: boolean };
  }

  const query = reactive<FactoryListQueryState>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    keyword: '',
    handoverPoint: null,
    isGroupSchedule: undefined,
    status: undefined,
    typeId: null,
    categoryId: null,
    processId: undefined,
    nodeId: undefined,
  });

  const rows = shallowRef<PartnerFactoryVO[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const actionSubmitting = ref(false);
  const exporting = ref(false);

  const extensionModalOpen = ref(false);
  const extensionValue = ref<string>('');
  const moveModalOpen = ref(false);
  const moveTargetTypeId = ref<Id | undefined>(undefined);
  const manualModalOpen = ref(false);
  const manualLoading = ref(false);
  const manualList = shallowRef<Array<{ id: Id; title: string }>>([]);

  const factoryTypeRef = ref<{ clearSelection: () => void; refresh: () => Promise<void> }>();
  const categoryTreeRef = ref<{ clearSelection: () => void; refresh: () => Promise<void> }>();
  const importRef = ref<{ open: () => void }>();
  const formRef = ref<{
    open: boolean;
    saving: boolean;
    showCreate: (seedTypeId?: Id | null) => Promise<void>;
    showDetail: (id: Id, detailOnly?: boolean) => Promise<void>;
    requestClose: () => Promise<boolean>;
  }>();

  let mounted = true;
  let querySeq = 0;

  const canQuery = computed(() => userStore.hasPermission('partner:factory:query'));
  const canDetail = computed(() => userStore.hasPermission('partner:factory:detail'));
  const canAdmit = computed(() => userStore.hasPermission('srm:profile:query') && userStore.hasPermission('srm:profile:admit'));
  const canSeeAdmission = computed(
    () => userStore.hasPermission('srm:profile:query') && userStore.canViewField('srmProfile', 'archiveType') && userStore.canViewField('srmProfile', 'admitted')
  );
  const canCreate = computed(() => userStore.hasPermission('partner:factory:create'));
  const canEnable = computed(() => userStore.hasPermission('partner:factory:enable'));
  const canDisable = computed(() => userStore.hasPermission('partner:factory:disable'));
  const canExtension = computed(() => userStore.hasPermission('partner:factory:extension'));
  const canMove = computed(() => userStore.hasPermission('partner:factory:move'));
  const canGenCustomer = computed(() => userStore.hasPermission('partner:factory:genCustomer'));
  const canQueryCustomer = computed(() => userStore.hasPermission('customer:archive:query'));
  const canQueryOutsource = computed(() => userStore.hasPermission('process:outsource:query'));
  const canQueryApsNode = computed(() => userStore.hasPermission('aps:node:query'));
  const canImport = computed(() => userStore.hasPermission('partner:factory:import'));
  const canExport = computed(() => userStore.hasPermission('partner:factory:export'));
  const canSettings = computed(() => userStore.hasPermission('partner:factory:settings'));
  const canManual = computed(() => userStore.hasPermission('partner:factory:manual'));

  const canView = (field: string, resource = RESOURCE_CODE) => userStore.canViewField(resource, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE_CODE, field);
  const canViewOutsourceColumn = computed(
    () => canView('processIds') && canQueryOutsource.value && canView('name', 'processOutsource')
  );
  const canViewApsNodeColumn = computed(
    () => canView('nodeIds') && canQueryApsNode.value && canView('name', 'apsNode')
  );
  const busy = computed(() => loading.value || actionSubmitting.value || exporting.value);

  const handoverFilterOptions = computed(() => PARTNER_FACTORY_HANDOVER_POINT_OPTIONS.map((item) => ({ value: item.value, label: item.desc })));

  const factoryTypeSelectOptions = computed(() => (factoryTypes.value ?? []).map((item) => ({ value: item.id, label: item.name || item.id })));

  // 先按当前账号字段查看权与跨模块查询权裁剪列目录，避免个人表头设置恢复无权列
  const allowedColumns = computed<FactoryColumnDef[]>(() =>
    ALL_COLUMNS.filter(
      (col) =>
        canView(col.permField || col.dataIndex, col.permResource || RESOURCE_CODE) &&
        (col.extraCheck ? col.extraCheck() : true)
    )
  );
  const columns = ref<FactoryColumnDef[]>([]);
  const { columns: displayColumns, settings: referenceSettings, changed: referenceTableChanged } = useArchiveTable(
    RESOURCE_CODE, () => rows.value, () => columns.value, () => companyTools.value?.arranged ?? columns.value,
    () => !loading.value && !failed.value && companyTools.value?.referencesReady === true
  );
  const referenceSettingsChanged = useArchiveSettingsFallback(canSettings, referenceTableChanged);
  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));

  watch(
    allowedColumns,
    (nextAllowed) => {
      columns.value = nextAllowed.map((col) => ({ ...col }));
    },
    { immediate: true }
  );

  function handleColumnsChange(next: FactoryColumnDef[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex));
  }

  /** 当前页实际可见（未在列设置隐藏、支持导出且具查看权）的导出列键，按界面列序排列 */
  const visibleExportColumnKeys = computed(() => {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    return columns.value
      .filter((col) => col.showFlag !== false && col.exportable !== false && allowedSet.has(col.dataIndex))
      .map((col) => String(col.dataIndex));
  });

  const list = useRecordList<PartnerFactoryVO>(() => rows.value, {
    key: (row) => row.id,
    disabled: () => busy.value,
    isOpen: () => Boolean(formRef.value?.open),
    beforeLeave: async () => (formRef.value ? formRef.value.requestClose() : true),
    open: async (row) => {
      if (!canDetail.value) return;
      await formRef.value?.showDetail(row.id, false);
    },
  });

  // 仅未准入档案走旧入口，不从混选中静默抽出部分记录。缺少准入查看权时由服务端锁内复核。
  const allowBaseStatus = computed(() => !canSeeAdmission.value || (list.selected.length > 0 && list.selected.every((row) => row.admitted === false)));
  const enableTargets = computed(() => list.selected.filter((row) => row.status === PARTNER_FACTORY_STATUS_ENUM.DISABLED.value));

  const disableTargets = computed(() => list.selected.filter((row) => row.status === PARTNER_FACTORY_STATUS_ENUM.ENABLED.value));

  function handoverMeta(value?: number | null) {
    if (value === undefined || value === null) return null;
    return Object.values(PARTNER_FACTORY_HANDOVER_POINT_ENUM).find((item) => item.value === value) ?? null;
  }

  function formatOutsourceType(value?: number | null): string {
    if (value === PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM.CMT.value) return PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM.CMT.desc;
    if (value === PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM.FOB.value) return PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM.FOB.desc;
    return '—';
  }

  function formatYesNo(value?: unknown): string {
    if (value === PARTNER_FACTORY_YES_NO_ENUM.YES.value) return PARTNER_FACTORY_YES_NO_ENUM.YES.desc;
    if (value === PARTNER_FACTORY_YES_NO_ENUM.NO.value) return PARTNER_FACTORY_YES_NO_ENUM.NO.desc;
    return '—';
  }

  function formatArrayText(items?: string[] | null): string {
    if (!Array.isArray(items) || !items.length) return '—';
    return items.join('、');
  }

  function buildQueryParams(): PartnerFactoryQueryDTO {
    return {
      ...dynamicParams(),
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      keyword: query.keyword?.trim() || undefined,
      handoverPoint: query.handoverPoint ?? undefined,
      isGroupSchedule: query.isGroupSchedule ?? undefined,
      status: query.status ?? undefined,
      typeId: leftPanelMode.value === 'type' ? selectedTypeId.value ?? undefined : undefined,
      categoryId: leftPanelMode.value === 'category' ? selectedCategoryId.value ?? undefined : undefined,
      processId: canViewOutsourceColumn.value ? query.processId ?? undefined : undefined,
      nodeId: canViewApsNodeColumn.value ? query.nodeId ?? undefined : undefined,
      headerFilters: query.headerFilters,
      headerSort: query.headerSort,
    };
  }

  async function loadConfiguration() {
    if (!canQuery.value) return;
    const session = captureSession();
    try {
      const res = await factoryApi.queryConfiguration();
      if (!mounted || !isCurrentSession(session)) return;
      if (res.data) {
        configuration.value = res.data;
      }
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    }
  }

  async function queryPage() {
    await readPage();
  }

  function refreshSaved(savedId?: Id) {
    return list.refreshAfterSave(() => readPage(true), savedId);
  }

  async function readPage(afterSave = false) {
    if (!canQuery.value) return;
    const seq = ++querySeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await factoryApi.queryPage(buildQueryParams());
      if (!mounted || seq !== querySeq || !isCurrentSession(session)) return;
      rows.value = Array.isArray(res.data?.list) ? res.data.list : [];
      total.value = Number(res.data?.total ?? 0);
      if (!afterSave) list.clear();
      return true;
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

  /** 在查询、重置、翻页、切树或切换筛选节点前统一询问并关闭已打开的详情/编辑面板 */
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
    query.keyword = '';
    query.handoverPoint = null;
    query.isGroupSchedule = undefined;
    query.status = undefined;
    query.processId = undefined;
    query.nodeId = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.pageNum = 1;
    await queryPage();
  }

  async function handlePageChange(page: number, pageSize: number) {
    if (!(await leaveEditor())) return;
    query.pageNum = page;
    query.pageSize = pageSize;
    await queryPage();
  }

  function handleLeftPanelRadioChange(event: { target?: { value?: 'type' | 'category' } }) {
    const nextMode = event?.target?.value;
    if (nextMode === 'type' || nextMode === 'category') {
      void handleSwitchLeftPanel(nextMode);
    }
  }

  /** 切换左侧树前拦截未保存草稿；确认后再切换模式、清空原树选择并重新按新条件查询第一页 */
  async function handleSwitchLeftPanel(nextMode?: 'type' | 'category') {
    const targetMode = nextMode ?? leftPanelMode.value;
    if (targetMode === activeLeftPanelMode) return;
    if (!(await leaveEditor())) {
      leftPanelMode.value = activeLeftPanelMode;
      return;
    }
    leftPanelMode.value = targetMode;
    activeLeftPanelMode = targetMode;
    if (targetMode === 'category') {
      selectedTypeId.value = null;
      query.typeId = null;
      factoryTypeRef.value?.clearSelection();
    } else {
      selectedCategoryId.value = null;
      query.categoryId = null;
      categoryTreeRef.value?.clearSelection();
    }
    query.pageNum = 1;
    await queryPage();
  }

  async function handleTypeSelect(payload: { id: Id | null }) {
    if (leftPanelMode.value !== 'type') return;
    const nextId = payload.id ?? null;
    if (nextId === selectedTypeId.value) return;
    if (!(await leaveEditor())) return;
    selectedTypeId.value = nextId;
    query.typeId = selectedTypeId.value;
    query.pageNum = 1;
    await queryPage();
  }

  function handleTypesRefresh(items: PartnerFactoryTypeVO[]) {
    factoryTypes.value = Array.isArray(items) ? items : undefined;
  }

  async function handleCategorySelect(payload: { id: Id | null }) {
    if (leftPanelMode.value !== 'category') return;
    const nextId = payload.id ?? null;
    if (nextId === selectedCategoryId.value) return;
    if (!(await leaveEditor())) return;
    selectedCategoryId.value = nextId;
    query.categoryId = selectedCategoryId.value;
    query.pageNum = 1;
    await queryPage();
  }

  /** 新建加工厂前强制要求在左侧先选中一个加工类型并自动带入 */
  async function handleCreate() {
    if (busy.value) return;
    if (leftPanelMode.value !== 'type' || !selectedTypeId.value) {
      message.warning('请先在左侧“加工类型”中选择一个加工类型后再新建加工厂');
      return;
    }
    const ok = formRef.value ? await formRef.value.requestClose() : true;
    if (!ok) return;
    await formRef.value?.showCreate(selectedTypeId.value);
  }

  async function handleOpenDetail() {
    if (!canDetail.value || busy.value || !list.single) return;
    await list.open(list.single);
  }

  function handleChangeStatus(targetStatus: number) {
    if (!allowBaseStatus.value) return;
    const isEnable = targetStatus === PARTNER_FACTORY_STATUS_ENUM.ENABLED.value;
    const targets = isEnable ? enableTargets.value : disableTargets.value;
    if (!targets.length || actionSubmitting.value) return;
    const actionLabel = isEnable ? '启用' : '停用';
    const selected = list.selected.length;
    const sameStatus = list.selected.filter((row) => row.status === targetStatus).length;
    const unknown = selected - targets.length - sameStatus;
    const reason = (sameStatus ? `，跳过 ${sameStatus} 家已${actionLabel}的加工厂` : '') + (unknown ? `，另有 ${unknown} 家状态不明，已跳过` : '');
    Modal.confirm({
      title: `确认${actionLabel} ${targets.length} 家加工厂？`,
      content: `已选 ${selected} 家，将${actionLabel} ${targets.length} 家${reason}。收款账户状态不变。`,
      okText: `${actionLabel} ${targets.length} 家`,
      cancelText: '取消',
      onOk: async () => {
        if (actionSubmitting.value || !canEdit('status') || !(isEnable ? canEnable.value : canDisable.value)) return;
        if (canSeeAdmission.value && targets.some((row) => row.admitted !== false)) return;
        actionSubmitting.value = true;
        const session = captureSession();
        try {
          await factoryApi.changeStatus({
            targets: targets.map((row) => ({
              id: row.id,
              version: row.version,
              extensionVersion: row.extensionVersion,
            })),
            status: targetStatus,
          });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已${actionLabel} ${targets.length} 条加工厂`);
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

  const { batchTargets, batchReady, batchValue, batchBlocked, batchCommitted, startBatch, clearBatch, refreshBatch, blockUnknownResult } =
    useArchiveBatch(() => list.selected, refreshSaved);
  const canSaveExtension = computed(() => extensionModalOpen.value && batchReady.value && canQuery.value && canExtension.value && canEdit('extendStr1') &&
    (!batchCommitted.value || extensionValue.value.trim() !== batchValue.value));
  const canSaveMove = computed(() => moveModalOpen.value && batchReady.value && canQuery.value && canMove.value && canEdit('typeIds') &&
    !!moveTargetTypeId.value && (!batchCommitted.value || moveTargetTypeId.value !== batchValue.value));

  function resetBatch() {
    clearBatch();
    extensionValue.value = '';
    moveTargetTypeId.value = undefined;
  }

  watch(() => [userStore.loginStamp, userStore.permissionVersion] as const, () => {
    extensionModalOpen.value = false;
    moveModalOpen.value = false;
    resetBatch();
  });

  function openExtensionModal() {
    if (!list.selected.length || busy.value || !canExtension.value || !canEdit('extendStr1')) return;
    startBatch();
    extensionValue.value = list.selected.length === 1 ? list.selected[0].extendStr1 ?? '' : '';
    extensionModalOpen.value = true;
  }

  function closeExtensionModal() {
    if (actionSubmitting.value) return;
    extensionModalOpen.value = false;
    resetBatch();
  }

  async function confirmChangeExtension() {
    if (busy.value || !canSaveExtension.value) return;
    actionSubmitting.value = true;
    const session = captureSession();
    try {
      const normalized = extensionValue.value.trim();
      // 服务端跳过已有同值的行。只允许这些行在整批回读时沿用原版本。
      const unchanged = new Set(list.selected.filter((row) => canView('extendStr1') && (row.extendStr1 ?? '') === normalized).map((row) => row.id));
      await factoryApi.changeExtension({
        targets: batchTargets.value,
        extendStr1: normalized ? normalized : null,
      });
      if (!mounted || !isCurrentSession(session)) return;
      message.success('备用字段1 已更新');
      if (await refreshBatch(normalized, (row, target) =>
        (row.version > target.version || unchanged.has(row.id)) && (!canView('extendStr1') || (row.extendStr1 ?? '') === normalized)
      )) {
        extensionValue.value = normalized;
      }
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      blockUnknownResult(error);
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        actionSubmitting.value = false;
      }
    }
  }

  function openMoveTypesModal() {
    if (!list.selected.length || busy.value || !canMove.value || !canEdit('typeIds')) return;
    startBatch();
    moveModalOpen.value = true;
  }

  function closeMoveModal() {
    if (actionSubmitting.value) return;
    moveModalOpen.value = false;
    resetBatch();
  }

  async function confirmMoveTypes() {
    if (busy.value || !canSaveMove.value || !moveTargetTypeId.value) return;
    actionSubmitting.value = true;
    const session = captureSession();
    const typeId = moveTargetTypeId.value;
    try {
      const isTargetType = (row: PartnerFactoryVO) => row.typeIds?.length === 1 && row.typeIds[0] === typeId;
      const unchanged = new Set(list.selected.filter((row) => canView('typeIds') && isTargetType(row)).map((row) => row.id));
      await factoryApi.moveTypes({
        targets: batchTargets.value,
        typeId,
      });
      if (!mounted || !isCurrentSession(session)) return;
      message.success('已移动所选加工厂的加工类型');
      await refreshBatch(typeId, (row, target) =>
        (row.extensionVersion > target.extensionVersion || unchanged.has(row.id)) && (!canView('typeIds') || isTargetType(row))
      );
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      blockUnknownResult(error);
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        actionSubmitting.value = false;
      }
    }
  }

  function openImport() {
    importRef.value?.open();
  }

  /** 批量生成客户：按所选加工厂两级版本调用专用生成端点，任一冲突整批回滚 */
  function handleGenCustomer() {
    const targets = list.selected;
    if (!targets.length || actionSubmitting.value || busy.value) return;
    Modal.confirm({
      title: '确认批量生成客户？',
      content: `即将为选中的 ${targets.length} 条加工厂生成或绑定关联客户档案。`,
      onOk: async () => {
        actionSubmitting.value = true;
        const session = captureSession();
        try {
          await factoryApi.genCustomer({
            targets: targets.map((row) => ({
              id: row.id,
              version: row.version,
              extensionVersion: row.extensionVersion,
            })),
          });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已为 ${targets.length} 条加工厂生成并绑定客户`);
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

  /** 当前页受控导出：仅提交当前查询条件、当前页有序行主键与当前可见列键 */
  async function handleExportCurrentPage() {
    if (exporting.value || busy.value) return;
    if (!rows.value.length) {
      message.warning('当前页暂无可导出的加工厂数据');
      return;
    }
    const columnKeys = visibleExportColumnKeys.value;
    if (!columnKeys.length) {
      message.warning('当前没有可导出的可见业务列');
      return;
    }
    exporting.value = true;
    const session = captureSession();
    try {
      await factoryApi.exportCurrentPage({
        query: buildQueryParams(),
        rowIds: rows.value.map((row) => row.id),
        columnKeys,
      });
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        exporting.value = false;
      }
    }
  }

  async function openManualModal() {
    if (!canManual.value) return;
    manualModalOpen.value = true;
    manualList.value = [];
    const menuId = route.meta?.id;
    if (typeof menuId !== 'string' || !/^\d+$/.test(menuId)) {
      return;
    }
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

  onMounted(() => {
    void loadConfiguration();
    void queryPage();
  });

  onBeforeUnmount(() => {
    mounted = false;
    querySeq += 1;
  });

  defineExpose({
    queryPage,
    handleSearch,
    handleReset,
    handlePageChange,
    handleCreate,
    handleGenCustomer,
    handleSwitchLeftPanel,
    handleExportCurrentPage,
    leftPanelMode,
    selectedTypeId,
    selectedCategoryId,
    formRef,
  });
</script>

<style scoped lang="less">
  .partner-factory-page {
    width: 100%;
    container: partner-list / inline-size;
  }

  .partner-factory-layout {
    display: flex;
    gap: 12px;
    align-items: flex-start;
  }

  .partner-factory-sider {
    width: 272px;
    flex-shrink: 0;
  }

  .sider-switch {
    margin-bottom: 12px;
    display: flex;
    justify-content: center;
  }

  .partner-factory-main {
    flex: 1;
    min-width: 0;
  }

  .modal-left-footer {
    display: flex;
    justify-content: flex-start;
  }

  // 右侧详情停靠时，列表实际宽度可能远小于浏览器宽度。
  @container partner-list (max-width: 880px) {
    .partner-factory-layout {
      flex-direction: column;
      align-items: stretch;
    }

    .partner-factory-main,
    .partner-factory-sider {
      width: 100%;
      min-width: 0;
    }

    .partner-factory-sider {
      max-height: min(35vh, 280px);
      overflow: auto;
    }
  }
</style>
