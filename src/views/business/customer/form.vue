<!--
  * 客户档案侧边新建与详情编辑面板（分类页签共享草稿，辅助区提供只读变更记录）
  *
  * @author lzl
  * @since 2026-12-23
  -->
<template>
  <RecordPanel
    ref="panelRef"
    :open="open"
    :draft="trackedDraft"
    :change-labels="CHANGE_LABELS"
    :tracking-ready="open && !loadingDetail"
    :save-changes="canSubmit ? handleSave : undefined"
    :title="panelTitle"
    :navigation="original ? navigation : undefined"
    :dirty="isPanelDirty"
    :busy="saving || loadingDetail || uploading"
    @close="close"
  >
    <template v-if="savedId && canQueryLogs && !loadingDetail && !loadFailed" #extra>
      <a-button :disabled="saving" @click="openLogPanel">
        <template #icon><HistoryOutlined /></template>
        变更记录
      </a-button>
    </template>

    <a-spin :spinning="loadingDetail" tip="正在加载客户资料">
      <div class="customer-form-body" :class="{ pending: loadingDetail }" :inert="saving || undefined">
        <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
        <a-alert v-else-if="!loadingDetail && !loadFailed && businessLockBanner" type="warning" show-icon :message="businessLockBanner" />
        <a-alert v-if="loadFailed" type="error" show-icon message="客户档案详情加载失败，请关闭重试或刷新列表" />

        <a-form
          v-if="open && !loadingDetail && !loadFailed"
          ref="formRef"
          :model="draft"
          layout="vertical"
          :disabled="saving || formReadonly"
          class="customer-form"
        >
          <a-tabs v-if="tabs.length > 1" v-model:active-key="activeTab" :tab-bar-gutter="16" class="customer-tabs">
            <a-tab-pane v-for="tab in tabs" :key="tab.key" :tab="tab.title" />
          </a-tabs>
          <!-- 板块一：基本资料与组织关联 -->
          <div :hidden="activeTab !== 'base'" class="form-section-card">
            <div class="form-section-title">基本资料与组织关联</div>
            <a-row :gutter="16">
              <a-col v-if="canView('code')" :xs="24" :md="8">
                <a-form-item label="客户编码" name="code" :rules="codeRules">
                  <a-input
                    v-model:value="draft.code"
                    :disabled="isCodeDisabled || saving"
                    :maxlength="255"
                    allow-clear
                    :placeholder="original ? '请输入客户编码' : '留空由系统自动生成 CU 编号'"
                  />
                  <p v-if="codeReadonlyTip" class="field-readonly-tip">{{ codeReadonlyTip }}</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('name')" :xs="24" :md="8">
                <a-form-item label="客户名称" name="name" :rules="nameRules">
                  <a-input
                    v-model:value="draft.name"
                    :disabled="isNameDisabled || saving"
                    :maxlength="160"
                    allow-clear
                    placeholder="请输入客户名称（必填）"
                  />
                  <p v-if="nameReadonlyTip" class="field-readonly-tip">{{ nameReadonlyTip }}</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('shortName')" :xs="24" :md="8">
                <a-form-item label="客户简称" name="shortName">
                  <a-input
                    v-model:value="draft.shortName"
                    :disabled="isFieldReadonly('shortName') || saving"
                    :maxlength="100"
                    allow-clear
                    placeholder="选填"
                  />
                  <p v-if="showNoEditTip('shortName')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('historicalName') && original" :xs="24" :md="8">
                <a-form-item label="历史客户全称">
                  <a-input :value="original.historicalName || '—'" disabled />
                </a-form-item>
              </a-col>

              <a-col v-if="canView('sortOrder')" :xs="24" :md="8">
                <a-form-item label="序号" name="sortOrder">
                  <a-input-number
                    v-model:value="draft.sortOrder"
                    :min="0"
                    :precision="0"
                    :disabled="isFieldReadonly('sortOrder') || saving"
                    placeholder="留空自动顺延"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('sortOrder')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('delayDays')" :xs="24" :md="8">
                <a-form-item label="交期延后（天）" name="delayDays">
                  <a-input-number
                    v-model:value="draft.delayDays"
                    :min="0"
                    :precision="0"
                    :disabled="isFieldReadonly('delayDays') || saving"
                    placeholder="默认 0"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('delayDays')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('isParentCompany')" :xs="24" :md="8">
                <a-form-item label="是否母公司" name="isParentCompany">
                  <a-checkbox
                    :checked="draft.isParentCompany === 1"
                    :disabled="isFieldReadonly('isParentCompany') || saving"
                    @change="handleParentCompanyToggle"
                  >
                    标记为母公司（勾选后不可再选总公司）
                  </a-checkbox>
                  <p v-if="showNoEditTip('isParentCompany')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('countryId') && canUseCountry" :xs="24" :md="8">
                <a-form-item label="所属国家地区" name="countryId">
                  <CommonSelect
                    v-if="!isFieldReadonly('countryId')"
                    v-model:value="draft.countryId"
                    type="basicCountry"
                    :historical-label="original?.countryName ?? undefined"
                    :disabled="saving"
                    allow-clear
                    placeholder="请选择所属国家地区"
                  />
                  <a-input v-else :value="original?.countryName || '—'" disabled />
                  <ReferenceValues
                    v-if="isFieldReadonly('countryId') && draft.countryId"
                    source="basicCountry" label="国家地区" :id="draft.countryId" :enabled="showBaseReferences"
                  />
                </a-form-item>
              </a-col>

              <a-col v-if="canView('defaultCurrencyId') && canUseCurrency" :xs="24" :md="8">
                <a-form-item label="默认币种" name="defaultCurrencyId">
                  <CommonSelect
                    v-if="!isFieldReadonly('defaultCurrencyId')"
                    v-model:value="draft.defaultCurrencyId"
                    type="basicCurrency"
                    :historical-label="original?.defaultCurrencyName ?? undefined"
                    :disabled="saving"
                    allow-clear
                    placeholder="请选择默认币种"
                  />
                  <a-input v-else :value="original?.defaultCurrencyName || '—'" disabled />
                  <ReferenceValues
                    v-if="isFieldReadonly('defaultCurrencyId') && draft.defaultCurrencyId"
                    source="basicCurrency" label="默认币种" :id="draft.defaultCurrencyId" :enabled="showBaseReferences"
                  />
                </a-form-item>
              </a-col>
              <a-col v-if="canView('voucherSubjectId') && canUseSubject" :xs="24" :md="8">
                <a-form-item label="凭证科目" name="voucherSubjectId">
                  <CommonSelect
                    v-if="!isFieldReadonly('voucherSubjectId')"
                    v-model:value="draft.voucherSubjectId"
                    type="supplySubject"
                    :historical-label="original?.voucherSubjectName ?? undefined"
                    :disabled="saving"
                    allow-clear
                    placeholder="请选择凭证科目"
                  />
                  <a-input v-else :value="original?.voucherSubjectName || '—'" disabled />
                  <ReferenceValues
                    v-if="isFieldReadonly('voucherSubjectId') && draft.voucherSubjectId"
                    source="supplySubject" label="凭证科目" :id="draft.voucherSubjectId" :enabled="showBaseReferences"
                  />
                </a-form-item>
              </a-col>

              <a-col v-if="canView('parentCompanyId')" :xs="24" :md="8">
                <a-form-item label="总公司" name="parentCompanyId">
                  <CommonSelect
                    v-if="!isParentCompanyDisabled && canQueryCustomer"
                    v-model:value="draft.parentCompanyId"
                    type="customer"
                    :params="parentCompanyParams"
                    :disabled="isParentCompanyDisabled || saving"
                    placeholder="仅可选启用态母公司"
                  />
                  <a-input v-else :value="parentCompanyDisplayText" disabled />
                  <ReferenceValues
                    v-if="isParentCompanyDisabled && draft.parentCompanyId && canView('name', 'customer')"
                    source="customer" label="总公司" :id="draft.parentCompanyId" :enabled="showBaseReferences"
                  />
                  <p v-if="showNoEditTip('parentCompanyId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canReadWarehouse" :xs="24" :md="8">
                <a-form-item label="默认仓库" name="warehouseId">
                  <a-select
                    v-model:value="draft.warehouseId"
                    allow-clear
                    show-search
                    option-filter-prop="label"
                    placeholder="选择默认仓库"
                    :options="warehouseOptions"
                    :loading="loadingWarehouses"
                    :disabled="!isWritableField('warehouseId') || saving"
                    @dropdown-visible-change="loadWarehouses"
                  >
                    <template #option="{ value, label }">
                      <ArchiveOption :label="label" :extra="warehouseText(value)" />
                    </template>
                  </a-select>
                  <ReferenceValues
                    v-if="draft.warehouseId" source="basicWarehouse" label="默认仓库"
                    :id="draft.warehouseId" :enabled="showBaseReferences"
                  />
                  <p v-if="showNoEditTip('warehouseId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('createWarehouse')" :xs="24" :md="8">
                <a-form-item label="自动建仓" name="createWarehouse">
                  <a-checkbox v-model:checked="draft.createWarehouse" :disabled="!isWritableField('createWarehouse') || saving">
                    本次保存时自动创建成品仓
                  </a-checkbox>
                  <p v-if="!formReadonly && !isWritableField('createWarehouse')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('customerGrade')" :xs="24" :md="8">
                <a-form-item label="客户等级" name="customerGrade">
                  <DictSelect
                    v-model:value="draft.customerGrade"
                    :dict-code="CUSTOMER_DICT_CODES.CUSTOMER_GRADE"
                    width="100%"
                    :disabled="isFieldReadonly('customerGrade') || saving"
                    placeholder="请选择客户等级"
                  />
                  <p v-if="showNoEditTip('customerGrade')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('customerType')" :xs="24" :md="8">
                <a-form-item label="客户类型" name="customerType">
                  <DictSelect
                    v-model:value="draft.customerType"
                    :dict-code="CUSTOMER_DICT_CODES.CUSTOMER_TYPE"
                    width="100%"
                    :disabled="isFieldReadonly('customerType') || saving"
                    placeholder="请选择客户类型"
                  />
                  <p v-if="showNoEditTip('customerType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('salesmanUserId')" :xs="24" :md="8">
                <a-form-item label="业务员" name="salesmanUserId">
                  <CommonSelect
                    v-if="!isFieldReadonly('salesmanUserId') && canQueryUsers"
                    v-model:value="draft.salesmanUserId"
                    type="user"
                    :disabled="saving"
                    placeholder="请选择启用态业务员"
                    @change="handleSalesmanChange"
                  />
                  <a-input v-else :value="salesmanDisplayText" disabled />
                  <p v-if="showNoEditTip('salesmanUserId')" class="field-readonly-tip">【无修改权限】</p>
                  <p v-else-if="!isFieldReadonly('salesmanUserId') && !canQueryUsers" class="field-readonly-tip">
                    【缺少员工查询权限，保留原关联】
                  </p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('salesmanDepartmentId')" :xs="24" :md="8">
                <a-form-item label="业务部门">
                  <a-input :value="salesmanDepartmentDisplay || '—'" disabled placeholder="选择业务员后自动带出" />
                </a-form-item>
              </a-col>

              <a-col v-if="canView('teamDepartmentId')" :xs="24" :md="8">
                <a-form-item label="所属业务团队" name="teamDepartmentId">
                  <DepartmentTreeSelect
                    v-if="!isFieldReadonly('teamDepartmentId')"
                    v-model:value="draft.teamDepartmentId"
                    source="options"
                    :disabled="saving"
                    placeholder="请选择所属业务团队"
                    @change="teamDepartmentTouched = true"
                  />
                  <a-input v-else :value="original?.teamDepartmentName || '—'" disabled />
                  <p v-if="showNoEditTip('teamDepartmentId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('brandIds')" :xs="24" :md="8">
                <a-form-item label="品牌" name="brandIds">
                  <template v-if="canQueryBrands">
                    <ArchiveBrowseField v-if="!isFieldReadonly('brandIds')" label="品牌" :request="brandBrowse"
                      :context="draft" :value="enabledSelectedBrandIds" :disabled="saving" @choose-many="handleBrandsChange">
                      <template #default="{ browsing }">
                        <CommonSelect
                          :value="enabledSelectedBrandIds"
                          type="productBrand"
                          :multiple="true"
                          :disabled="saving || browsing"
                          placeholder="可有序多选启用品牌"
                          @change="!browsing && handleBrandsChange($event)"
                        />
                      </template>
                      <template #multiple="{ request, choose, cancel }">
                        <BrandBrowser :request="request" :initial="enabledSelectedBrandIds" :disabled="!brandBrowse"
                          @close="cancel" @choose="choose" />
                      </template>
                    </ArchiveBrowseField>
                    <a-input v-else :value="brandDisplayText" disabled />
                    <ArchiveValues
                      v-if="isFieldReadonly('brandIds') || activeDisabledBrands.length"
                      source="productBrand" label="品牌"
                      :ids="isFieldReadonly('brandIds') ? draft.brandIds : activeDisabledBrands.map((item) => item.id)"
                      :enabled="showBaseReferences && canView('name', 'productBrand')"
                    />
                    <div v-if="activeDisabledBrands.length" class="disabled-brand-list">
                      <span class="disabled-brand-label">历史停用品牌：</span>
                      <a-tag
                        v-for="item in activeDisabledBrands"
                        :key="item.id"
                        color="default"
                        :closable="!isFieldReadonly('brandIds') && !saving"
                        @close="handleRemoveDisabledBrand(item.id)"
                      >
                        {{ item.label }}（已停用）
                      </a-tag>
                    </div>
                  </template>
                  <a-input v-else value="—" disabled />
                  <p v-if="showNoEditTip('brandIds')" class="field-readonly-tip">【无修改权限】</p>
                  <p v-else-if="!canQueryBrands" class="field-readonly-tip">【缺少品牌查询权限，不可查看或修改】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('mainCategories')" :xs="24" :md="8">
                <a-form-item label="主营分类" name="mainCategories">
                  <DictSelect
                    v-model:value="draft.mainCategories" :dict-code="PRODUCT_DICT.seriesId" mode="multiple"
                    width="100%" placeholder="可多选系列" :disabled="isFieldReadonly('mainCategories') || saving"
                  />
                </a-form-item>
              </a-col>

              <a-col v-if="canView('profileCode')" :xs="24" :md="8">
                <a-form-item label="客户画像代码">
                  <a-input :value="original?.profileCode || '—'" disabled />
                </a-form-item>
              </a-col>

              <a-col v-if="canView('nameEn')" :xs="24" :md="6">
                <a-form-item label="英文名称" name="nameEn">
                  <a-input
                    v-model:value="draft.nameEn"
                    :disabled="isFieldReadonly('nameEn') || saving"
                    :maxlength="500"
                    allow-clear
                    placeholder="英文名称"
                  />
                  <p v-if="showNoEditTip('nameEn')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('nameTw')" :xs="24" :md="6">
                <a-form-item label="繁体名称" name="nameTw">
                  <a-input
                    v-model:value="draft.nameTw"
                    :disabled="isFieldReadonly('nameTw') || saving"
                    :maxlength="500"
                    allow-clear
                    placeholder="繁体名称"
                  />
                  <p v-if="showNoEditTip('nameTw')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('nameVi')" :xs="24" :md="6">
                <a-form-item label="越南名称" name="nameVi">
                  <a-input
                    v-model:value="draft.nameVi"
                    :disabled="isFieldReadonly('nameVi') || saving"
                    :maxlength="500"
                    allow-clear
                    placeholder="越南名称"
                  />
                  <p v-if="showNoEditTip('nameVi')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('nameJa')" :xs="24" :md="6">
                <a-form-item label="日本名称" name="nameJa">
                  <a-input
                    v-model:value="draft.nameJa"
                    :disabled="isFieldReadonly('nameJa') || saving"
                    :maxlength="500"
                    allow-clear
                    placeholder="日本名称"
                  />
                  <p v-if="showNoEditTip('nameJa')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块二：联系与地址 -->
          <div :hidden="activeTab !== 'contact'" class="form-section-card">
            <div class="form-section-title">联系与地址</div>
            <a-row :gutter="16">
              <a-col v-if="canView('contactName')" :xs="24" :md="8">
                <a-form-item label="联系人" name="contactName">
                  <a-input
                    v-model:value="draft.contactName"
                    :disabled="isFieldReadonly('contactName') || saving"
                    :maxlength="100"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('contactName')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('contactPhone')" :xs="24" :md="8">
                <a-form-item label="联系电话" name="contactPhone">
                  <a-input
                    v-model:value="draft.contactPhone"
                    :disabled="isFieldReadonly('contactPhone') || saving"
                    :maxlength="64"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('contactPhone')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('email')" :xs="24" :md="8">
                <a-form-item label="邮箱地址" name="email">
                  <a-input v-model:value="draft.email" :disabled="isFieldReadonly('email') || saving" :maxlength="255" allow-clear />
                  <p v-if="showNoEditTip('email')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('address')" :xs="24" :md="24">
                <a-form-item label="联系地址" name="address">
                  <a-input v-model:value="draft.address" :disabled="isFieldReadonly('address') || saving" :maxlength="500" allow-clear />
                  <p v-if="showNoEditTip('address')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('englishAddress')" :xs="24" :md="12">
                <a-form-item label="英文联系地址" name="englishAddress">
                  <a-input
                    v-model:value="draft.englishAddress"
                    :disabled="isFieldReadonly('englishAddress') || saving"
                    :maxlength="500"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('englishAddress')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('deliveryAddress')" :xs="24" :md="12">
                <a-form-item label="收货地址" name="deliveryAddress">
                  <a-input
                    v-model:value="draft.deliveryAddress"
                    :disabled="isFieldReadonly('deliveryAddress') || saving"
                    :maxlength="500"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('deliveryAddress')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <div v-if="shipping.view" :hidden="activeTab !== 'shipping'" class="form-section-card">
            <CustomerAddresses
              :key="openSeq"
              v-model="draft.addresses"
              :access="shipping"
              :busy="saving || !extra.ready.value"
              :legacy="canView('deliveryAddress') ? draft.deliveryAddress : undefined"
              :sync-allowed="canView('deliveryAddress') && isWritableField('deliveryAddress')"
              @sync-address="draft.deliveryAddress = $event"
            />
          </div>
          <!-- 板块三：财务、结算与开票 -->
          <div :hidden="activeTab !== 'finance'" class="form-section-card">
            <div class="form-section-title">财务、结算与开票</div>
            <a-row :gutter="16">
              <a-col v-if="canView('creditLimit')" :xs="24" :md="6">
                <a-form-item label="授信额度" name="creditLimit">
                  <a-input-number
                    v-model:value="draft.creditLimit"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="2"
                    :disabled="isFieldReadonly('creditLimit') || saving"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('creditLimit')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('payType')" :xs="24" :md="6">
                <a-form-item label="付款方式" name="payType">
                  <DictSelect
                    v-model:value="draft.payType"
                    :dict-code="CUSTOMER_DICT_CODES.PAY_TYPE"
                    width="100%"
                    :disabled="isFieldReadonly('payType') || saving"
                    placeholder="请选择付款方式"
                  />
                  <p v-if="showNoEditTip('payType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('receiveType')" :xs="24" :md="6">
                <a-form-item label="收款方式" name="receiveType">
                  <DictSelect
                    v-model:value="draft.receiveType"
                    :dict-code="CUSTOMER_DICT_CODES.RECEIVE_TYPE"
                    width="100%"
                    :disabled="isFieldReadonly('receiveType') || saving"
                    placeholder="请选择收款方式"
                  />
                  <p v-if="showNoEditTip('receiveType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('intlTradePayMethod')" :xs="24" :md="6">
                <a-form-item label="国际贸易付款方式" name="intlTradePayMethod">
                  <DictSelect
                    v-model:value="draft.intlTradePayMethod"
                    :dict-code="CUSTOMER_DICT_CODES.INTL_TRADE_PAY_METHOD"
                    width="100%"
                    :disabled="isFieldReadonly('intlTradePayMethod') || saving"
                    placeholder="请选择国际贸易付款方式"
                  />
                  <p v-if="showNoEditTip('intlTradePayMethod')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('taxRate')" :xs="24" :md="6">
                <a-form-item label="税率（%）" name="taxRate">
                  <a-input-number
                    v-model:value="draft.taxRate"
                    :string-mode="true"
                    :min="'0'"
                    :max="'100'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('taxRate') || saving"
                    placeholder="如 13"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('taxRate')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('discountRate')" :xs="24" :md="6">
                <a-form-item label="折扣率（%）" name="discountRate">
                  <a-input-number
                    v-model:value="draft.discountRate"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('discountRate') || saving"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('discountRate')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('receivableRate')" :xs="24" :md="6">
                <a-form-item label="预收比例（%）" name="receivableRate">
                  <a-input-number
                    v-model:value="draft.receivableRate"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('receivableRate') || saving"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('receivableRate')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('receivableDays')" :xs="24" :md="6">
                <a-form-item label="预收天数" name="receivableDays">
                  <a-input-number
                    v-model:value="draft.receivableDays"
                    :precision="0"
                    :disabled="isFieldReadonly('receivableDays') || saving"
                    placeholder="允许负整数"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('receivableDays')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('profitUp')" :xs="24" :md="6">
                <a-form-item label="利润率上限（%）" name="profitUp" :rules="profitRangeRules">
                  <a-input-number
                    v-model:value="draft.profitUp"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('profitUp') || saving"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('profitUp')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('profitDown')" :xs="24" :md="6">
                <a-form-item label="利润率下限（%）" name="profitDown" :rules="profitRangeRules">
                  <a-input-number
                    v-model:value="draft.profitDown"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('profitDown') || saving"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('profitDown')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('bankCode')" :xs="24" :md="6">
                <a-form-item label="银行代码" name="bankCode">
                  <a-input v-model:value="draft.bankCode" :disabled="isFieldReadonly('bankCode') || saving" :maxlength="64" allow-clear />
                  <p v-if="showNoEditTip('bankCode')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('taxNumber')" :xs="24" :md="6">
                <a-form-item label="税号" name="taxNumber">
                  <a-input v-model:value="draft.taxNumber" :disabled="isFieldReadonly('taxNumber') || saving" :maxlength="64" allow-clear />
                  <p v-if="showNoEditTip('taxNumber')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('invoiceName')" :xs="24" :md="6">
                <a-form-item label="开票名称" name="invoiceName">
                  <a-input
                    v-model:value="draft.invoiceName"
                    :disabled="isFieldReadonly('invoiceName') || saving"
                    :maxlength="160"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('invoiceName')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('taxpayerIdNo')" :xs="24" :md="6">
                <a-form-item label="纳税人识别号" name="taxpayerIdNo">
                  <a-input
                    v-model:value="draft.taxpayerIdNo"
                    :disabled="isFieldReadonly('taxpayerIdNo') || saving"
                    :maxlength="64"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('taxpayerIdNo')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('invoiceBank')" :xs="24" :md="6">
                <a-form-item label="开户银行" name="invoiceBank">
                  <a-input
                    v-model:value="draft.invoiceBank"
                    :disabled="isFieldReadonly('invoiceBank') || saving"
                    :maxlength="160"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('invoiceBank')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('invoiceAccount')" :xs="24" :md="6">
                <a-form-item label="开户账号" name="invoiceAccount">
                  <a-input
                    v-model:value="draft.invoiceAccount"
                    :disabled="isFieldReadonly('invoiceAccount') || saving"
                    :maxlength="100"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('invoiceAccount')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('creditInsuranceStatus')" :xs="24" :md="6">
                <a-form-item label="信保情况" name="creditInsuranceStatus">
                  <DictSelect
                    v-model:value="draft.creditInsuranceStatus"
                    :dict-code="CUSTOMER_DICT_CODES.CREDIT_INSURANCE_STATUS"
                    width="100%"
                    :disabled="isFieldReadonly('creditInsuranceStatus') || saving"
                    placeholder="请选择信保情况"
                  />
                  <p v-if="showNoEditTip('creditInsuranceStatus')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('creditInsuranceName')" :xs="24" :md="6">
                <a-form-item label="信保客户名称" name="creditInsuranceName">
                  <a-input
                    v-model:value="draft.creditInsuranceName"
                    :disabled="isFieldReadonly('creditInsuranceName') || saving"
                    :maxlength="160"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('creditInsuranceName')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('creditRatingRemark')" :xs="24" :md="12">
                <a-form-item label="信用灯评判备注" name="creditRatingRemark">
                  <a-input
                    v-model:value="draft.creditRatingRemark"
                    :disabled="isFieldReadonly('creditRatingRemark') || saving"
                    :maxlength="500"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('creditRatingRemark')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块四：贸易、订单与生产参数 -->
          <div :hidden="activeTab !== 'trade'" class="form-section-card">
            <div class="form-section-title">贸易、订单与生产参数</div>
            <a-row :gutter="16">
              <a-col v-if="canView('priceType')" :xs="24" :md="6">
                <a-form-item label="价格类型" name="priceType">
                  <DictSelect
                    v-model:value="draft.priceType"
                    :dict-code="CUSTOMER_DICT_CODES.PRICE_TYPE"
                    width="100%"
                    :disabled="isFieldReadonly('priceType') || saving"
                    placeholder="请选择价格类型"
                  />
                  <p v-if="showNoEditTip('priceType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('priceTier')" :xs="24" :md="6">
                <a-form-item label="客户价格档次" name="priceTier">
                  <DictSelect
                    v-model:value="draft.priceTier"
                    :dict-code="CUSTOMER_DICT_CODES.PRICE_TIER"
                    width="100%"
                    :disabled="isFieldReadonly('priceTier') || saving"
                    placeholder="请选择价格档次"
                  />
                  <p v-if="showNoEditTip('priceTier')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('quantityTier')" :xs="24" :md="6">
                <a-form-item label="客户数量档次" name="quantityTier">
                  <DictSelect
                    v-model:value="draft.quantityTier"
                    :dict-code="CUSTOMER_DICT_CODES.QUANTITY_TIER"
                    width="100%"
                    :disabled="isFieldReadonly('quantityTier') || saving"
                    placeholder="请选择数量档次"
                  />
                  <p v-if="showNoEditTip('quantityTier')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('tradeMode')" :xs="24" :md="6">
                <a-form-item label="贸易方式" name="tradeMode">
                  <DictSelect
                    v-model:value="draft.tradeMode"
                    :dict-code="CUSTOMER_DICT_CODES.TRADE_MODE"
                    width="100%"
                    :disabled="isFieldReadonly('tradeMode') || saving"
                    placeholder="请选择贸易方式"
                  />
                  <p v-if="showNoEditTip('tradeMode')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('deliveryType')" :xs="24" :md="6">
                <a-form-item label="交货方式" name="deliveryType">
                  <DictSelect
                    v-model:value="draft.deliveryType"
                    :dict-code="CUSTOMER_DICT_CODES.DELIVERY_TYPE"
                    width="100%"
                    :disabled="isFieldReadonly('deliveryType') || saving"
                    placeholder="请选择交货方式"
                  />
                  <p v-if="showNoEditTip('deliveryType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('freightPaymentType')" :xs="24" :md="6">
                <a-form-item label="运费承担方式" name="freightPaymentType">
                  <DictSelect
                    v-model:value="draft.freightPaymentType"
                    :dict-code="CUSTOMER_DICT_CODES.FREIGHT_PAYMENT_TYPE"
                    width="100%"
                    :disabled="isFieldReadonly('freightPaymentType') || saving"
                    placeholder="请选择运费承担方式"
                  />
                  <p v-if="showNoEditTip('freightPaymentType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('orderTypePreference')" :xs="24" :md="6">
                <a-form-item label="主要订单类型偏好" name="orderTypePreference">
                  <DictSelect
                    v-model:value="draft.orderTypePreference"
                    :dict-code="CUSTOMER_DICT_CODES.ORDER_TYPE_PREFERENCE"
                    width="100%"
                    :disabled="isFieldReadonly('orderTypePreference') || saving"
                    placeholder="请选择订单类型偏好"
                  />
                  <p v-if="showNoEditTip('orderTypePreference')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('mainSalesChannels')" :xs="24" :md="6">
                <a-form-item label="主要销售渠道" name="mainSalesChannels">
                  <DictSelect
                    v-model:value="draft.mainSalesChannels"
                    :dict-code="CUSTOMER_DICT_CODES.MAIN_SALES_CHANNELS"
                    width="100%"
                    :disabled="isFieldReadonly('mainSalesChannels') || saving"
                    placeholder="请选择主要销售渠道"
                  />
                  <p v-if="showNoEditTip('mainSalesChannels')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('inspectionRequirements')" :xs="24" :md="6">
                <a-form-item label="验货要求" name="inspectionRequirements">
                  <DictSelect
                    v-model:value="draft.inspectionRequirements"
                    :dict-code="CUSTOMER_DICT_CODES.INSPECTION_REQUIREMENTS"
                    width="100%"
                    :disabled="isFieldReadonly('inspectionRequirements') || saving"
                    placeholder="请选择验货要求"
                  />
                  <p v-if="showNoEditTip('inspectionRequirements')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('factoryCertificationRequire')" :xs="24" :md="12">
                <a-form-item label="工厂认证要求" name="factoryCertificationRequire">
                  <DictSelect
                    v-model:value="draft.factoryCertificationRequire"
                    :dict-code="CUSTOMER_DICT_CODES.FACTORY_CERT_REQUIRE"
                    mode="multiple"
                    width="100%"
                    :disabled="isFieldReadonly('factoryCertificationRequire') || saving"
                    placeholder="可多选工厂认证要求"
                  />
                  <p v-if="showNoEditTip('factoryCertificationRequire')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('fabricWasteRate')" :xs="24" :md="6">
                <a-form-item label="面料损耗率（%）" name="fabricWasteRate">
                  <a-input-number
                    v-model:value="draft.fabricWasteRate"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('fabricWasteRate') || saving"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('fabricWasteRate')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('accessoryWasteRate')" :xs="24" :md="6">
                <a-form-item label="辅料损耗率（%）" name="accessoryWasteRate">
                  <a-input-number
                    v-model:value="draft.accessoryWasteRate"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('accessoryWasteRate') || saving"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('accessoryWasteRate')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('boxLength')" :xs="24" :md="6">
                <a-form-item label="箱长" name="boxLength">
                  <a-input-number
                    v-model:value="draft.boxLength"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('boxLength') || saving"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('boxLength')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('boxWidth')" :xs="24" :md="6">
                <a-form-item label="箱宽" name="boxWidth">
                  <a-input-number
                    v-model:value="draft.boxWidth"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('boxWidth') || saving"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('boxWidth')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('boxHeight')" :xs="24" :md="6">
                <a-form-item label="箱高" name="boxHeight">
                  <a-input-number
                    v-model:value="draft.boxHeight"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('boxHeight') || saving"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('boxHeight')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('orderColor')" :xs="24" :md="6">
                <a-form-item label="正式订单颜色" name="orderColor">
                  <a-input
                    v-model:value="draft.orderColor"
                    :disabled="isFieldReadonly('orderColor') || saving"
                    :maxlength="32"
                    allow-clear
                    placeholder="颜色值或色号"
                  />
                  <p v-if="showNoEditTip('orderColor')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('preOrderColor')" :xs="24" :md="6">
                <a-form-item label="预订单颜色" name="preOrderColor">
                  <a-input
                    v-model:value="draft.preOrderColor"
                    :disabled="isFieldReadonly('preOrderColor') || saving"
                    :maxlength="32"
                    allow-clear
                    placeholder="颜色值或色号"
                  />
                  <p v-if="showNoEditTip('preOrderColor')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('entCustomerCode')" :xs="24" :md="6">
                <a-form-item label="恩特客户代码" name="entCustomerCode">
                  <a-input
                    v-model:value="draft.entCustomerCode"
                    :disabled="isFieldReadonly('entCustomerCode') || saving"
                    :maxlength="64"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('entCustomerCode')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('registrationNumber')" :xs="24" :md="6">
                <a-form-item label="注册登记号" name="registrationNumber">
                  <a-input
                    v-model:value="draft.registrationNumber"
                    :disabled="isFieldReadonly('registrationNumber') || saving"
                    :maxlength="64"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('registrationNumber')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('customsRegistrationNo')" :xs="24" :md="6">
                <a-form-item label="海关注册识别号" name="customsRegistrationNo">
                  <a-input
                    v-model:value="draft.customsRegistrationNo"
                    :disabled="isFieldReadonly('customsRegistrationNo') || saving"
                    :maxlength="100"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('customsRegistrationNo')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('registrationAddress')" :xs="24" :md="12">
                <a-form-item label="注册地址" name="registrationAddress">
                  <a-input
                    v-model:value="draft.registrationAddress"
                    :disabled="isFieldReadonly('registrationAddress') || saving"
                    :maxlength="255"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('registrationAddress')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('testRequirements')" :xs="24" :md="12">
                <a-form-item label="测试要求" name="testRequirements">
                  <a-input
                    v-model:value="draft.testRequirements"
                    :disabled="isFieldReadonly('testRequirements') || saving"
                    :maxlength="500"
                    allow-clear
                  />
                  <p v-if="showNoEditTip('testRequirements')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('isSingleCode')" :xs="12" :md="8">
                <a-form-item label="是否单件码" name="isSingleCode">
                  <a-checkbox
                    :checked="draft.isSingleCode === 1"
                    :disabled="isFieldReadonly('isSingleCode') || saving"
                    @change="setFlag('isSingleCode', $event)"
                  >
                    启用单件码
                  </a-checkbox>
                  <p v-if="showNoEditTip('isSingleCode')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('isSubGenMps')" :xs="12" :md="8">
                <a-form-item label="按子款生成制单" name="isSubGenMps" extra="公司启用「生产订单审核时下达制单」后，套装按组成和规格对照下达。">
                  <a-checkbox
                    :checked="draft.isSubGenMps === 1"
                    :disabled="isFieldReadonly('isSubGenMps') || saving"
                    @change="setFlag('isSubGenMps', $event)"
                  >
                    按子款生成制单
                  </a-checkbox>
                  <p v-if="showNoEditTip('isSubGenMps')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('isFactoryAudit')" :xs="12" :md="8">
                <a-form-item label="是否验厂" name="isFactoryAudit">
                  <a-checkbox
                    :checked="draft.isFactoryAudit === 1"
                    :disabled="isFieldReadonly('isFactoryAudit') || saving"
                    @change="setFlag('isFactoryAudit', $event)"
                  >
                    需要验厂
                  </a-checkbox>
                  <p v-if="showNoEditTip('isFactoryAudit')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('isUseRfid')" :xs="12" :md="8">
                <a-form-item label="是否启用 RFID" name="isUseRfid">
                  <a-checkbox
                    :checked="draft.isUseRfid === 1"
                    :disabled="isFieldReadonly('isUseRfid') || saving"
                    @change="setFlag('isUseRfid', $event)"
                  >
                    启用 RFID
                  </a-checkbox>
                  <p v-if="showNoEditTip('isUseRfid')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('isSelfFactory')" :xs="12" :md="8">
                <a-form-item label="是否自营工厂" name="isSelfFactory">
                  <a-checkbox
                    :checked="draft.isSelfFactory === 1"
                    :disabled="isFieldReadonly('isSelfFactory') || saving"
                    @change="setFlag('isSelfFactory', $event)"
                  >
                    自营工厂
                  </a-checkbox>
                  <p v-if="showNoEditTip('isSelfFactory')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('workshopOffline')" :xs="12" :md="8">
                <a-form-item label="不计算车间下线期" name="workshopOffline">
                  <a-checkbox
                    :checked="draft.workshopOffline === 1"
                    :disabled="isFieldReadonly('workshopOffline') || saving"
                    @change="setFlag('workshopOffline', $event)"
                  >
                    不计算车间下线期
                  </a-checkbox>
                  <p v-if="showNoEditTip('workshopOffline')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块五：图片与备注 -->
          <div :hidden="activeTab !== 'media'" class="form-section-card">
            <div class="form-section-title form-section-title--with-action">
              <span>图片与备注</span>
              <a-button
                v-if="showSwapImagesButton"
                :disabled="!canSwapImages"
                @click="handleSwapImages"
              >
                <template #icon><SwapOutlined /></template>
                互换图片 1 / 图片 2
              </a-button>
            </div>
            <a-row :gutter="16">
              <a-col v-if="canView('imageFileId1')" :xs="24" :md="12">
                <a-form-item label="图片 1" name="imageFileId1" data-change-field="imageFileId1">
                  <FileUpload
                    :folder="FILE_FOLDER_TYPE_ENUM.CUSTOMER_ARCHIVE.value"
                    :business-id="savedId ?? undefined"
                    :default-file-list="imageFileList1"
                    :max-upload-size="1"
                    accept=".jpg,.jpeg,.png,.gif,.bmp,.webp"
                    button-text="上传图片 1"
                    :disabled="isFieldReadonly('imageFileId1') || saving"
                    @change="handleImageChange(1, $event)"
                    @pending="handleImagePending(1, $event)"
                  />
                  <p v-if="showNoEditTip('imageFileId1')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('imageFileId2')" :xs="24" :md="12">
                <a-form-item label="图片 2" name="imageFileId2" data-change-field="imageFileId2">
                  <FileUpload
                    :folder="FILE_FOLDER_TYPE_ENUM.CUSTOMER_ARCHIVE.value"
                    :business-id="savedId ?? undefined"
                    :default-file-list="imageFileList2"
                    :max-upload-size="1"
                    accept=".jpg,.jpeg,.png,.gif,.bmp,.webp"
                    button-text="上传图片 2"
                    :disabled="isFieldReadonly('imageFileId2') || saving"
                    @change="handleImageChange(2, $event)"
                    @pending="handleImagePending(2, $event)"
                  />
                  <p v-if="showNoEditTip('imageFileId2')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('remark')" :xs="24" :md="24">
                <a-form-item label="备注" name="remark">
                  <a-textarea
                    v-model:value="draft.remark"
                    :disabled="isFieldReadonly('remark') || saving"
                    :maxlength="500"
                    :rows="3"
                    show-count
                  />
                  <p v-if="showNoEditTip('remark')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>
          <div :hidden="activeTab !== 'base'" class="inline-design">
            <InlineFields :unsaved="isPanelDirty" :disabled="formReadonly || saving || !!blocked" />
          </div>
        </a-form>

        <!-- 只读状态、来源与审计信息板块（编辑已有客户时随正文滚动） -->
        <div v-if="open && !loadingDetail && !loadFailed && original && hasAnyAuditView" class="form-section-card">
          <div class="form-section-title">状态、来源与审计信息</div>
          <a-descriptions class="customer-audit" size="small" bordered :column="{ xs: 1, sm: 2 }">
            <a-descriptions-item v-if="canView('status')" label="启停状态">
              <a-tag v-if="original.status === CUSTOMER_STATUS_ENUM.ENABLED.value" :color="CUSTOMER_STATUS_ENUM.ENABLED.color">
                {{ CUSTOMER_STATUS_ENUM.ENABLED.desc }}
              </a-tag>
              <a-tag v-else-if="original.status === CUSTOMER_STATUS_ENUM.DISABLED.value" :color="CUSTOMER_STATUS_ENUM.DISABLED.color">
                {{ CUSTOMER_STATUS_ENUM.DISABLED.desc }}
              </a-tag>
              <span v-else>—</span>
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('checkState')" label="业务审核状态">
              <a-tag
                :color="
                  original.checkState === CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value
                    ? CUSTOMER_AUDIT_STATE_ENUM.CHECKED.color
                    : CUSTOMER_AUDIT_STATE_ENUM.UNCHECKED.color
                "
              >
                {{
                  original.checkState === CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value
                    ? CUSTOMER_AUDIT_STATE_ENUM.CHECKED.desc
                    : CUSTOMER_AUDIT_STATE_ENUM.UNCHECKED.desc
                }}
              </a-tag>
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('checkBy')" label="业务审核人">
              {{ original.checkByName || '—' }}
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('checkTime')" label="业务审核时间">
              {{ original.checkTime || '—' }}
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('financeState')" label="财务审核状态">
              <a-tag
                :color="
                  original.financeState === CUSTOMER_FINANCE_STATE_ENUM.CHECKED.value
                    ? CUSTOMER_FINANCE_STATE_ENUM.CHECKED.color
                    : CUSTOMER_FINANCE_STATE_ENUM.UNCHECKED.color
                "
              >
                {{
                  original.financeState === CUSTOMER_FINANCE_STATE_ENUM.CHECKED.value
                    ? CUSTOMER_FINANCE_STATE_ENUM.CHECKED.desc
                    : CUSTOMER_FINANCE_STATE_ENUM.UNCHECKED.desc
                }}
              </a-tag>
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('financeBy')" label="财务审核人">
              {{ original.financeName || '—' }}
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('financeTime')" label="财务审核时间">
              {{ original.financeTime || '—' }}
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('isFactoryGenCustomer')" label="加工厂生成">
              {{ original.isFactoryGenCustomer === 1 ? '是' : '否' }}
            </a-descriptions-item>

            <a-descriptions-item v-if="canViewFactoryRef" label="关联加工厂">
              {{ factoryDisplayText }}
              <ReferenceValues
                v-if="original.factoryId" source="partnerFactory" label="关联加工厂" :id="original.factoryId"
                :enabled="open && canQueryCustomer && !loadingDetail && !loadFailed"
              />
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('sourceTenantId') && original.sourceTenantId" label="来源企业标识">
              {{ original.sourceTenantId }}
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('sourceId') && original.sourceId" label="来源客户标识">
              {{ original.sourceId }}
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('createBy')" label="创建人">
              {{ original.createByName || '—' }}
              <span v-if="userStore.administratorFlag && original.createBy && original.createBy !== '0'">（ID {{ original.createBy }}）</span>
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('createTime')" label="创建时间">
              {{ original.createTime || '—' }}
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('updateBy')" label="更新人">
              {{ original.updateByName || '—' }}
              <span v-if="userStore.administratorFlag && original.updateBy && original.updateBy !== '0'">（ID {{ original.updateBy }}）</span>
            </a-descriptions-item>

            <a-descriptions-item v-if="canView('updateTime')" label="更新时间">
              {{ original.updateTime || '—' }}
            </a-descriptions-item>
          </a-descriptions>
        </div>
      </div>
    </a-spin>

    <template #footer="{ close: closePanel }">
      <div class="customer-form-footer">
        <a-space>
          <a-button :disabled="saving || loadingDetail || uploading" @click="closePanel">{{ canSubmit ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="canSubmit"
            type="primary"
            :loading="saving"
            :disabled="!!blocked || loadFailed || loadingDetail || uploading || !extra.ready.value"
            data-design-button="保存" @click="handleSave"
          >
            保存
          </a-button>
        </a-space>
      </div>
    </template>
  </RecordPanel>

  <!-- 辅助只读变更记录面板（复用 support/data-change-log） -->
  <RecordPanel v-model:open="logPanelOpen" :title="logPanelTitle" :dirty="false">
    <DataChangeLog
      v-if="logPanelOpen && savedId && canQueryLogs"
      :target-data-id="savedId"
      :business-type="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.CUSTOMER_ARCHIVE.value"
      :query-page="handleQueryLogs"
    />
  </RecordPanel>
</template>

<script setup lang="ts">
  import ArchiveOption from '/@/components/business/partner/archive-option.vue';
  import ArchiveValues from '/@/components/business/partner/archive-values.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { PRODUCT_DICT } from '/@/constants/business/product/item/item-const';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import CustomerAddresses from './customer-addresses.vue';
  import { shippingIssue, shippingPatch, type ShippingAccess } from './shipping';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import Decimal from 'decimal.js';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import type { Rule } from 'ant-design-vue/es/form';
  import { HistoryOutlined, SwapOutlined } from '@ant-design/icons-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
  import { brandRequest } from '/@/components/business/partner-options';
  import BrandBrowser from '/@/views/business/customer/components/brand-browser.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import type { WarehouseVO } from '/@/api/business/basic/warehouse/warehouse-model';
  import { customerApi } from '/@/api/business/customer/customer-api';
  import {
    type CustomerArchiveAddDTO,
    type CustomerArchiveUpdateDTO,
    type CustomerArchiveVO,
    type CustomerShippingRow,
    type CustomerFileVO,
    type CustomerLogVO,
  } from '/@/api/business/customer/customer-model';
  import type { PageResultModel } from '/@/api/base-model/page-result-model';
  import type { ResponseModel } from '/@/api/base-model/response-model';
  import {
    CUSTOMER_AUDIT_STATE_ENUM,
    CUSTOMER_DICT_CODES,
    CUSTOMER_FINANCE_STATE_ENUM,
    CUSTOMER_STATUS_ENUM,
  } from '/@/constants/business/customer/customer-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { decimalInput } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const RESOURCE_CODE = 'customer';

  type CustomerEditableField = keyof CustomerArchiveAddDTO;
  type CustomerFlagField = 'isSingleCode' | 'isSubGenMps' | 'isFactoryAudit' | 'isUseRfid' | 'isSelfFactory' | 'workshopOffline';

  const CHANGE_LABELS: Record<string, string> = {
    code: '客户编码',
    name: '客户名称',
    nameEn: '英文名称',
    nameTw: '繁体名称',
    nameVi: '越南名称',
    nameJa: '日本名称',
    shortName: '客户简称',
    sortOrder: '序号',
    isParentCompany: '是否母公司',
    countryId: '所属国家地区',
    defaultCurrencyId: '默认币种',
    voucherSubjectId: '凭证科目',
    parentCompanyId: '总公司',
    warehouseId: '默认仓库',
    createWarehouse: '自动创建成品仓',
    delayDays: '交期延后（天）',
    salesmanUserId: '业务员',
    teamDepartmentId: '所属业务团队',
    brandIds: '品牌',
    mainCategories: '主营分类',
    addresses: '收货地址明细',
    creditLimit: '授信额度',
    customerGrade: '客户等级',
    payType: '付款方式',
    contactName: '联系人',
    contactPhone: '联系电话',
    email: '邮箱地址',
    address: '联系地址',
    englishAddress: '英文联系地址',
    deliveryAddress: '收货地址',
    orderColor: '正式订单颜色',
    preOrderColor: '预订单颜色',
    taxRate: '税率（%）',
    fabricWasteRate: '面料损耗率（%）',
    accessoryWasteRate: '辅料损耗率（%）',
    receivableRate: '预收比例（%）',
    receivableDays: '预收天数',
    discountRate: '折扣率（%）',
    isSingleCode: '是否单件码',
    bankCode: '银行代码',
    boxLength: '箱长',
    boxWidth: '箱宽',
    boxHeight: '箱高',
    invoiceName: '开票名称',
    taxpayerIdNo: '纳税人识别号',
    invoiceBank: '开户银行',
    invoiceAccount: '开户账号',
    customerType: '客户类型',
    freightPaymentType: '运费承担方式',
    receiveType: '收款方式',
    isSubGenMps: '按子款生成制单',
    priceType: '价格类型',
    tradeMode: '贸易方式',
    orderTypePreference: '主要订单类型偏好',
    entCustomerCode: '恩特客户代码',
    taxNumber: '税号',
    registrationNumber: '注册登记号',
    isFactoryAudit: '是否验厂',
    registrationAddress: '注册地址',
    creditInsuranceName: '信保客户名称',
    creditRatingRemark: '信用灯评判备注',
    isUseRfid: '是否启用 RFID',
    isSelfFactory: '是否自营工厂',
    mainSalesChannels: '主要销售渠道',
    customsRegistrationNo: '海关注册识别号',
    testRequirements: '测试要求',
    deliveryType: '交货方式',
    priceTier: '客户价格档次',
    quantityTier: '客户数量档次',
    factoryCertificationRequire: '工厂认证要求',
    creditInsuranceStatus: '信保情况',
    intlTradePayMethod: '国际贸易付款方式',
    inspectionRequirements: '验货要求',
    profitUp: '利润率上限（%）',
    profitDown: '利润率下限（%）',
    workshopOffline: '不计算车间下线期',
    imageFileId1: '图片 1',
    imageFileId2: '图片 2',
    remark: '备注',
  };

  const SCALAR_EDITABLE_FIELDS: CustomerEditableField[] = [
    'code',
    'name',
    'nameEn',
    'nameTw',
    'nameVi',
    'nameJa',
    'shortName',
    'sortOrder',
    'isParentCompany',
    'countryId',
    'defaultCurrencyId',
    'voucherSubjectId',
    'parentCompanyId',
    'warehouseId',
    'createWarehouse',
    'delayDays',
    'salesmanUserId',
    'teamDepartmentId',
    'creditLimit',
    'customerGrade',
    'payType',
    'contactName',
    'contactPhone',
    'email',
    'address',
    'englishAddress',
    'deliveryAddress',
    'orderColor',
    'preOrderColor',
    'taxRate',
    'fabricWasteRate',
    'accessoryWasteRate',
    'receivableRate',
    'receivableDays',
    'discountRate',
    'isSingleCode',
    'bankCode',
    'boxLength',
    'boxWidth',
    'boxHeight',
    'invoiceName',
    'taxpayerIdNo',
    'invoiceBank',
    'invoiceAccount',
    'customerType',
    'freightPaymentType',
    'receiveType',
    'isSubGenMps',
    'priceType',
    'tradeMode',
    'orderTypePreference',
    'entCustomerCode',
    'taxNumber',
    'registrationNumber',
    'isFactoryAudit',
    'registrationAddress',
    'creditInsuranceName',
    'creditRatingRemark',
    'isUseRfid',
    'isSelfFactory',
    'mainSalesChannels',
    'customsRegistrationNo',
    'testRequirements',
    'deliveryType',
    'priceTier',
    'quantityTier',
    'creditInsuranceStatus',
    'intlTradePayMethod',
    'inspectionRequirements',
    'profitUp',
    'profitDown',
    'workshopOffline',
    'imageFileId1',
    'imageFileId2',
    'remark',
  ];

  const ARRAY_EDITABLE_FIELDS: CustomerEditableField[] = ['brandIds', 'factoryCertificationRequire', 'mainCategories'];

  const DECIMAL_FIELDS = new Set<CustomerEditableField>([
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

  const INT_FIELDS = new Set<CustomerEditableField>([
    'sortOrder',
    'isParentCompany',
    'delayDays',
    'receivableDays',
    'isSingleCode',
    'isSubGenMps',
    'isFactoryAudit',
    'isUseRfid',
    'isSelfFactory',
    'workshopOffline',
  ]);

  const FLAG_DEFAULT_ZERO_FIELDS = new Set<CustomerEditableField>([
    'isParentCompany',
    'delayDays',
    'isSingleCode',
    'isSubGenMps',
    'isFactoryAudit',
    'isUseRfid',
    'isSelfFactory',
    'workshopOffline',
  ]);

  type CustomerFormDraft = Omit<
    Partial<CustomerArchiveAddDTO>,
    | 'countryId'
    | 'defaultCurrencyId'
    | 'warehouseId'
    | 'voucherSubjectId'
    | 'parentCompanyId'
    | 'salesmanUserId'
    | 'teamDepartmentId'
    | 'brandIds'
    | 'addresses'
    | 'factoryCertificationRequire'
    | 'customerGrade'
    | 'customerType'
    | 'payType'
    | 'receiveType'
    | 'intlTradePayMethod'
    | 'creditInsuranceStatus'
    | 'priceType'
    | 'priceTier'
    | 'quantityTier'
    | 'tradeMode'
    | 'deliveryType'
    | 'freightPaymentType'
    | 'orderTypePreference'
    | 'mainSalesChannels'
    | 'inspectionRequirements'
  > & {
    countryId?: Id;
    defaultCurrencyId?: Id;
    warehouseId?: Id;
    voucherSubjectId?: Id;
    parentCompanyId?: Id;
    salesmanUserId?: Id;
    teamDepartmentId?: Id;
    brandIds?: Id[];
    addresses: CustomerShippingRow[];
    factoryCertificationRequire?: string[];
    customerGrade?: string;
    customerType?: string;
    payType?: string;
    receiveType?: string;
    intlTradePayMethod?: string;
    creditInsuranceStatus?: string;
    priceType?: string;
    priceTier?: string;
    quantityTier?: string;
    tradeMode?: string;
    deliveryType?: string;
    freightPaymentType?: string;
    orderTypePreference?: string;
    mainSalesChannels?: string;
    inspectionRequirements?: string;
  };

  defineProps<{
    navigation?: RecordNavigation;
  }>();

  const emit = defineEmits<{
    reloadList: [savedId?: Id];
  }>();

  const userStore = useUserStore();

  const open = ref(false);
  const loadingDetail = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const savedLocked = ref(false);
  const extra = useInlineFields('customer');
  const logPanelOpen = ref(false);

  const imagePending1 = ref(false);
  const imagePending2 = ref(false);
  const uploading = computed(() => imagePending1.value || imagePending2.value);

  const panelRef = ref<{
    requestClose: () => Promise<boolean>;
    resetChanges?: () => void;
    captureScroll?: () => () => Promise<void>;
  }>();
  const formRef = ref<FormInstance>();

  const original = shallowRef<CustomerArchiveVO | null>(null);
  const draft = ref<CustomerFormDraft>({ addresses: [] });
  const imageFileList1 = ref<UploadPreviewFile[]>([]);
  const imageFileList2 = ref<UploadPreviewFile[]>([]);
  const salesmanDepartmentDisplay = ref<string>('');

  // 追踪关联选择器是否由用户主动修改，避免编辑其他字段时误清不可见/停用的历史业务员、品牌或部门
  const salesmanTouched = ref(false);
  const brandsTouched = ref(false);
  const teamDepartmentTouched = ref(false);

  let mounted = true;
  let openSeq = 0;
  let salesmanDeptSeq = 0;
  let logRequestSeq = 0;

  const savedId = computed<Id | null>(() => original.value?.id ?? null);
  const canCreate = computed(() => userStore.hasPermission('customer:archive:create'));
  const canUpdate = computed(() => userStore.hasPermission('customer:archive:update'));
  const canQueryCustomer = computed(() => userStore.hasPermission('customer:archive:query'));
  const canQueryLogs = computed(() => userStore.hasPermission('customer:archive:logQuery'));
  const canQueryUsers = computed(() => userStore.hasPermission('system:user:query'));
  const canQueryBrands = computed(() => userStore.hasPermission('product:brand:query') &&
    (userStore.canViewField('productBrand', 'name') || userStore.canViewField('productBrand', 'code')));
  const canQueryFactory = computed(() => userStore.hasPermission('partner:factory:query'));

  const creationFields = new Set(['countryId', 'defaultCurrencyId', 'voucherSubjectId', 'mainCategories', 'addresses', 'shippingAddress', 'shippingPreferred']);
  function fieldResource(field: string) {
    return !original.value && creationFields.has(field) ? 'customerCreate' : RESOURCE_CODE;
  }
  const canView = (field: string, resource = fieldResource(field)) => userStore.canViewField(resource, field);
  const canEdit = (field: CustomerEditableField | 'shippingAddress' | 'shippingPreferred') => userStore.canEditField(fieldResource(field), field);
  const canUseCountry = computed(() => userStore.hasPermission('basic:country:query') && canView('name', 'basicCountry'));
  const canUseCurrency = computed(() =>
    userStore.hasPermission('basic:currency:query') && canView('code', 'basicCurrency') && canView('name', 'basicCurrency')
  );
  const canUseSubject = computed(() =>
    userStore.hasPermission('supply:subject:query') && canView('number', 'supplySubject') && canView('name', 'supplySubject') && canView('status', 'supplySubject')
  );

  const isApprovedLocked = computed(() => original.value?.checkState === CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value);
  const isFactoryGenLocked = computed(() => original.value?.isFactoryGenCustomer === 1);

  const businessLockBanner = computed(() => {
    if (isApprovedLocked.value) {
      return '该客户已通过业务审核，基本资料已锁定，需撤销业务审核后方可修改。';
    }
    if (isFactoryGenLocked.value) {
      return '该客户由加工厂生成，客户编码与客户名称受加工厂联动保护不可修改，其他资料可正常维护。';
    }
    return '';
  });

  const formReadonly = computed(() => {
    if (loadingDetail.value || loadFailed.value || !!blocked.value || isApprovedLocked.value) return true;
    return original.value ? !canUpdate.value : !canCreate.value;
  });

  function isFieldReadonly(field: CustomerEditableField): boolean {
    if (formReadonly.value) return true;
    return !canEdit(field);
  }

  function showNoEditTip(field: CustomerEditableField): boolean {
    return !formReadonly.value && !canEdit(field);
  }

  const isCodeDisabled = computed(
    () => isFieldReadonly('code') || isFactoryGenLocked.value
  );
  const codeReadonlyTip = computed(() => {
    if (showNoEditTip('code')) return '【无修改权限】';
    if (!formReadonly.value && isFactoryGenLocked.value) return '加工厂生成客户，禁止修改编码，请在加工厂档案同步变更';
    return '';
  });

  const isNameDisabled = computed(() => isFieldReadonly('name') || isFactoryGenLocked.value);
  const nameReadonlyTip = computed(() => {
    if (showNoEditTip('name')) return '【无修改权限】';
    if (!formReadonly.value && isFactoryGenLocked.value) return '加工厂生成客户，禁止修改名称，请在加工厂档案同步变更';
    return '';
  });

  const isParentCompanyDisabled = computed(
    () => isFieldReadonly('parentCompanyId') || draft.value.isParentCompany === 1
  );

  const parentCompanyParams = computed(() => ({
    parentCompanyOnly: true,
    excludeId: savedId.value ?? undefined,
  }));

  const parentCompanyDisplayText = computed(() => {
    if (draft.value.isParentCompany === 1) return '母公司不可选择总公司';
    if (original.value?.parentCompanyName) {
      return original.value.parentCompanyCode
        ? `${original.value.parentCompanyCode} · ${original.value.parentCompanyName}`
        : original.value.parentCompanyName;
    }
    return original.value?.parentCompanyCode || '—';
  });

  const salesmanDisplayText = computed(() => {
    if (canView('realName', 'systemUser') && original.value?.salesmanName) {
      return original.value.salesmanName;
    }
    return '—';
  });

  const brandDisplayText = computed(() => {
    if (!canQueryBrands.value || !canView('name', 'productBrand')) return '—';
    const names = original.value?.brandNames;
    return Array.isArray(names) && names.length ? names.join('、') : '—';
  });

  /** 识别详情返回的可见已停用历史品牌（兼容 disabledBrandIds 列表与名称中的已停用标注） */
  const disabledHistoricalBrandMap = computed(() => {
    const map = new Map<Id, string>();
    if (!canQueryBrands.value || !original.value) return map;
    const ids = original.value.brandIds ?? [];
    const names = canView('name', 'productBrand') ? original.value.brandNames ?? [] : [];
    const explicitDisabled = new Set<Id>(original.value.disabledBrandIds ?? []);
    ids.forEach((id, idx) => {
      const rawName = String(names[idx] ?? '').trim();
      const markedDisabled = explicitDisabled.has(id) || /[（(]已停用[）)]/.test(rawName);
      if (markedDisabled) {
        const cleanLabel = rawName.replace(/\s*[（(]已停用[）)]\s*$/g, '').trim() || rawName;
        map.set(id, cleanLabel && cleanLabel !== id ? cleanLabel : '历史品牌');
      }
    });
    return map;
  });

  /** 当前草稿中仍保留的可见已停用历史品牌列表（标明已停用并允许主动移除） */
  const activeDisabledBrands = computed(() => {
    const currentIds = Array.isArray(draft.value.brandIds) ? draft.value.brandIds : [];
    return currentIds
      .filter((id) => disabledHistoricalBrandMap.value.has(id))
      .map((id) => ({ id, label: disabledHistoricalBrandMap.value.get(id)! }));
  });

  /** 绑定给 CommonSelect(productBrand) 的启用态已选品牌 ID（隔离停用历史品牌，防止退化为裸主键展示） */
  const enabledSelectedBrandIds = computed<Id[]>(() => {
    const currentIds = Array.isArray(draft.value.brandIds) ? draft.value.brandIds : [];
    return currentIds.filter((id) => !disabledHistoricalBrandMap.value.has(id));
  });

  /** 图片 1 与图片 2 均具备查看权与修改权且非只读锁定时，才开放双位互换入口 */
  const showSwapImagesButton = computed(
    () =>
      !formReadonly.value &&
      canView('imageFileId1') &&
      canEdit('imageFileId1') &&
      canView('imageFileId2') &&
      canEdit('imageFileId2')
  );

  const canSwapImages = computed(
    () =>
      showSwapImagesButton.value &&
      !saving.value &&
      !uploading.value &&
      Boolean(draft.value.imageFileId1 || draft.value.imageFileId2)
  );

  const canViewFactoryRef = computed(
    () =>
      canQueryFactory.value &&
      canView('factoryId') &&
      (canView('code', 'partnerFactory') || canView('name', 'partnerFactory'))
  );

  const factoryDisplayText = computed(() => {
    const parts: string[] = [];
    if (canView('code', 'partnerFactory') && original.value?.factoryCode) parts.push(original.value.factoryCode);
    if (canView('name', 'partnerFactory') && original.value?.factoryName) parts.push(original.value.factoryName);
    return parts.length ? parts.join(' · ') : '—';
  });

  const hasAnyAuditView = computed(() =>
    [
      'status',
      'checkState',
      'checkBy',
      'checkTime',
      'financeState',
      'financeBy',
      'financeTime',
      'isFactoryGenCustomer',
      'sourceTenantId',
      'sourceId',
      'createBy',
      'createTime',
      'updateBy',
      'updateTime',
    ].some((field) => canView(field)) || canViewFactoryRef.value
  );

  const canReadWarehouse = computed(
    () =>
      canView('warehouseId') &&
      userStore.hasPermission('basic:warehouse:query') &&
      (canView('name', 'basicWarehouse') || canView('code', 'basicWarehouse'))
  );
  const warehouses = shallowRef<WarehouseVO[]>([]);
  const loadingWarehouses = ref(false);

  function warehouseLabel(code?: string, name?: string) {
    return [canView('code', 'basicWarehouse') && code, canView('name', 'basicWarehouse') && name].filter(Boolean).join(' ');
  }

  const warehouseOptions = computed(() => {
    const options = warehouses.value.map((row) => ({ value: row.id, label: warehouseLabel(row.code, row.name), disabled: false }));
    const saved = original.value;
    // 停用或已不适合新选的旧仓只作回显；清空不改变仓库侧的客户关联。
    if (saved?.warehouseId && !options.some((option) => option.value === saved.warehouseId)) {
      const label = warehouseLabel(saved.warehouseCode, saved.warehouseName);
      const inactive = canView('enabled', 'basicWarehouse') && saved.warehouseEnabled === false;
      options.unshift({ value: saved.warehouseId, label: inactive ? label + '（停用）' : label, disabled: true });
    }
    return options;
  });

  async function loadWarehouses(visible: boolean) {
    warehouseOpen.value = visible;
    if (!visible || loadingWarehouses.value || !isWritableField('warehouseId')) return;
    const seq = openSeq;
    const session = captureSession();
    loadingWarehouses.value = true;
    try {
      const res = await warehouseApi.queryTree({ purpose: 'customer' });
      if (mounted && seq === openSeq && isCurrentSession(session)) warehouses.value = res.data;
    } catch (error) {
      if (mounted && seq === openSeq && isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (mounted && seq === openSeq) loadingWarehouses.value = false;
    }
  }

  function isWritableField(field: CustomerEditableField): boolean {
    if (formReadonly.value || !canEdit(field)) return false;
    if (field === 'code' && isFactoryGenLocked.value) return false;
    if (field === 'name' && isFactoryGenLocked.value) return false;
    if (field === 'salesmanUserId' && !canQueryUsers.value) return false;
    if (field === 'countryId' && !canUseCountry.value) return false;
    if (field === 'defaultCurrencyId' && !canUseCurrency.value) return false;
    if (field === 'voucherSubjectId' && !canUseSubject.value) return false;
    if (field === 'brandIds' && (!canView('brandIds') || !canQueryBrands.value)) return false;
    if (field === 'warehouseId') return canReadWarehouse.value;
    if (field === 'createWarehouse') {
      return (
        canView('name') &&
        userStore.hasPermission('basic:warehouse:add') &&
        ['name', 'parentId', 'customerId'].every((key) => userStore.canEditField('basicWarehouse', key))
      );
    }
    return true;
  }

  const shipping = computed<ShippingAccess>(() => {
    const view = canView('addresses');
    const viewAddress = view && canView('shippingAddress');
    const viewPreferred = view && canView('shippingPreferred');
    const writable = view && !formReadonly.value && canEdit('addresses');
    return {
      view, viewAddress, viewPreferred,
      edit: writable,
      editAddress: writable && viewAddress && canEdit('shippingAddress'),
      editPreferred: writable && viewPreferred && canEdit('shippingPreferred'),
    };
  });
  const rowColumns = useRowColumns(extra.design);
  const sheet = computed(() => ({ id: savedId.value, addresses: draft.value.addresses }));
  provideRowSheet(() => sheet.value, () => shipping.value.edit && !saving.value, () => original.value ?? undefined);
  const addressChanges = computed(() =>
    shippingPatch(draft.value.addresses, original.value?.addresses ?? [], shipping.value, (row, old, output) =>
      shipping.value.edit && rowColumns.patch('addresses', row, old, output)
    )
  );
  const sections = [
    { key: 'base', title: '基本资料', fields: [
      'code', 'name', 'shortName', 'historicalName', 'sortOrder', 'delayDays', 'isParentCompany', 'countryId', 'defaultCurrencyId',
      'voucherSubjectId', 'parentCompanyId', 'warehouseId', 'createWarehouse', 'customerGrade', 'customerType', 'salesmanUserId',
      'salesmanDepartmentId', 'teamDepartmentId', 'brandIds', 'mainCategories', 'profileCode', 'nameEn', 'nameTw', 'nameVi', 'nameJa',
    ] },
    { key: 'contact', title: '联系资料', fields: ['contactName', 'contactPhone', 'email', 'address', 'englishAddress', 'deliveryAddress'] },
    { key: 'shipping', title: '收货地址', fields: ['addresses'] },
    { key: 'finance', title: '财务与结算', fields: [
      'creditLimit', 'payType', 'receiveType', 'intlTradePayMethod', 'taxRate', 'discountRate', 'receivableRate', 'receivableDays',
      'profitUp', 'profitDown', 'bankCode', 'taxNumber', 'invoiceName', 'taxpayerIdNo', 'invoiceBank', 'invoiceAccount',
      'creditInsuranceStatus', 'creditInsuranceName', 'creditRatingRemark',
    ] },
    { key: 'trade', title: '贸易与生产', fields: [
      'priceType', 'priceTier', 'quantityTier', 'tradeMode', 'deliveryType', 'freightPaymentType', 'orderTypePreference',
      'mainSalesChannels', 'inspectionRequirements', 'factoryCertificationRequire', 'fabricWasteRate', 'accessoryWasteRate',
      'boxLength', 'boxWidth', 'boxHeight', 'orderColor', 'preOrderColor', 'entCustomerCode', 'registrationNumber',
      'customsRegistrationNo', 'registrationAddress', 'testRequirements', 'isSingleCode', 'isSubGenMps', 'isFactoryAudit',
      'isUseRfid', 'isSelfFactory', 'workshopOffline',
    ] },
    { key: 'media', title: '图片与备注', fields: ['imageFileId1', 'imageFileId2', 'remark'] },
  ];
  const tabs = computed(() => sections.filter((section) => section.fields.some((key) => canView(key))
    || (section.key === 'base' && (extra.visible.value.length || extra.problem.value || extra.design.rights.value.edit)))
    .map((section) => section.key === 'shipping' ? { ...section, title: '收货地址（' + draft.value.addresses.length + '）' } : section));
  const selectedTab = ref('base');
  const activeTab = computed({
    get: () => tabs.value.find((tab) => tab.key === selectedTab.value)?.key ?? tabs.value[0]?.key ?? '',
    set: (value: string) => { selectedTab.value = value; },
  });

  const showBaseReferences = computed(() => open.value && activeTab.value === 'base' && canQueryCustomer.value &&
    !loadingDetail.value && !loadFailed.value);
  const brandBrowse = computed(() => showBaseReferences.value && !saving.value && !savedLocked.value && isWritableField('brandIds')
    ? brandRequest(!original.value, [...disabledHistoricalBrandMap.value.keys()]) : undefined);
  watch(() => !brandsTouched.value || (canQueryBrands.value && canView('brandIds') && canEdit('brandIds')), allowed => {
    if (allowed || !brandsTouched.value) return;
    draft.value.brandIds = [...(original.value?.brandIds ?? [])];
    brandsTouched.value = false;
  }, { flush: 'sync' });
  const warehouseOpen = ref(false);
  const warehouseText = useReferenceOptions({
    source: 'basicWarehouse', label: '仓库',
    rows: () => warehouseOptions.value,
    enabled: () => warehouseOpen.value && showBaseReferences.value && canReadWarehouse.value &&
      !loadingWarehouses.value && isWritableField('warehouseId'),
  });
  watch(showBaseReferences, (visible) => { if (!visible) warehouseOpen.value = false; });

  const canSubmit = computed(() => {
    if (formReadonly.value) return false;
    return extra.writable.value || shipping.value.editAddress || shipping.value.editPreferred ||
      (shipping.value.edit && rowColumns.fields('addresses').some((item) => item.create || item.edit)) ||
      [...SCALAR_EDITABLE_FIELDS, ...ARRAY_EDITABLE_FIELDS].some((field) => canView(field) && isWritableField(field));
  });

  const panelTitle = computed(() => {
    if (savedLocked.value) return '客户档案已保存';
    if (loadingDetail.value || loadFailed.value) return '客户档案详情';
    if (!original.value) return '新建客户档案';
    const title = canSubmit.value ? '编辑客户档案' : '客户档案详情';
    const label = (canView('name') && original.value.name) || (canView('code') && original.value.code);
    return label ? `${title} · ${label}` : title;
  });

  const logPanelTitle = computed(() => {
    const label = (canView('name') && original.value?.name) || (canView('code') && original.value?.code) || '';
    return label ? `变更记录 - ${label}` : '变更记录';
  });

  const codeRules = computed<Rule[]>(() => {
    if (isCodeDisabled.value || !original.value) return [];
    return [{ required: true, whitespace: true, message: '请输入客户编码' }];
  });

  const nameRules = computed<Rule[]>(() => {
    if (isNameDisabled.value) return [];
    return [{ required: true, whitespace: true, message: '请输入客户名称' }];
  });

  const profitRangeRules = computed<Rule[]>(() => {
    if (formReadonly.value || (!canEdit('profitUp') && !canEdit('profitDown'))) return [];
    return [
      {
        validator: async () => {
          const up = normalizeDecimalText(draft.value.profitUp);
          const down = normalizeDecimalText(draft.value.profitDown);
          if (up !== null && down !== null) {
            try {
              if (new Decimal(down).gt(new Decimal(up))) {
                return Promise.reject(new Error('利润率下限不得大于利润率上限'));
              }
            } catch {
              return Promise.reject(new Error('请输入合法的利润率数值'));
            }
          }
          return Promise.resolve();
        },
      },
    ];
  });

  const trackedDraft = computed(() => ({ ...draft.value }));

  function handleParentCompanyToggle(event: { target?: { checked?: boolean } }) {
    const checked = Boolean(event?.target?.checked);
    draft.value.isParentCompany = checked ? 1 : 0;
    if (checked) {
      draft.value.parentCompanyId = undefined;
    }
  }

  function setFlag(field: CustomerFlagField, event: { target?: { checked?: boolean } }) {
    draft.value[field] = event?.target?.checked ? 1 : 0;
  }

  async function handleSalesmanChange(value: Id | Id[] | undefined) {
    salesmanTouched.value = true;
    const nextUserId = typeof value === 'string' && value ? value : undefined;
    salesmanDeptSeq += 1;
    const seq = salesmanDeptSeq;
    if (!nextUserId) {
      salesmanDepartmentDisplay.value = '';
      return;
    }
    const session = captureSession();
    try {
      const res = await customerApi.querySalesmanDepartment(nextUserId);
      if (!mounted || seq !== salesmanDeptSeq || !isCurrentSession(session)) return;
      salesmanDepartmentDisplay.value = res.data?.label ?? '';
    } catch (error) {
      if (!mounted || seq !== salesmanDeptSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      salesmanDepartmentDisplay.value = '';
      errorReporter.captureError(error);
    }
  }

  function handleBrandsChange(value?: Id | Id[]) {
    if (saving.value || savedLocked.value || !canView('brandIds') || !canQueryBrands.value || isFieldReadonly('brandIds')) return;
    brandsTouched.value = true;
    const nextEnabledIds = Array.isArray(value) ? value : [];
    const nextEnabledSet = new Set<Id>(nextEnabledIds);
    // 合并时保留当前尚未被用户主动移除的已停用历史品牌在其原有相对位置，追加新选启用品牌
    const currentIds = Array.isArray(draft.value.brandIds) ? draft.value.brandIds : [];
    const merged: Id[] = [];
    const seen = new Set<Id>();
    for (const id of currentIds) {
      if (disabledHistoricalBrandMap.value.has(id)) {
        if (!seen.has(id)) {
          seen.add(id);
          merged.push(id);
        }
      } else if (nextEnabledSet.has(id) && !seen.has(id)) {
        seen.add(id);
        merged.push(id);
      }
    }
    for (const id of nextEnabledIds) {
      if (!seen.has(id)) {
        seen.add(id);
        merged.push(id);
      }
    }
    draft.value.brandIds = merged;
  }

  /** 允许用户主动移除可见已停用历史品牌（仍禁止新增已停用品牌） */
  function handleRemoveDisabledBrand(brandId: Id) {
    if (!canQueryBrands.value || isFieldReadonly('brandIds') || saving.value) return;
    brandsTouched.value = true;
    const currentIds = Array.isArray(draft.value.brandIds) ? draft.value.brandIds : [];
    draft.value.brandIds = currentIds.filter((id) => id !== brandId);
  }

  function toPreviewFiles(file?: CustomerFileVO | null, fallbackId?: Id | null): UploadPreviewFile[] {
    if (file?.id) {
      return [
        {
          id: file.id,
          uid: file.id,
          fileKey: file.fileKey ?? undefined,
          fileName: file.fileName ?? undefined,
          fileUrl: file.fileUrl ?? undefined,
          fileType: file.fileType ?? undefined,
          name: file.fileName ?? file.id,
          url: file.fileUrl ?? undefined,
        },
      ];
    }
    if (fallbackId) {
      return [{ id: fallbackId, uid: fallbackId, name: fallbackId }];
    }
    return [];
  }

  function handleImageChange(slot: 1 | 2, files: UploadPreviewFile[]) {
    const nextFile = Array.isArray(files) && files.length ? files[0] : null;
    const nextId = (nextFile?.id as Id | undefined) ?? null;
    const otherId = slot === 1 ? (draft.value.imageFileId2 ?? null) : (draft.value.imageFileId1 ?? null);
    if (nextId && otherId && nextId === otherId) {
      message.warning('图片 1 与图片 2 不能绑定同一文件，如需调整请使用互换按钮');
      return;
    }
    if (slot === 1) {
      imageFileList1.value = nextFile ? [nextFile] : [];
      draft.value.imageFileId1 = nextId;
    } else {
      imageFileList2.value = nextFile ? [nextFile] : [];
      draft.value.imageFileId2 = nextId;
    }
  }

  /** 同客户图片 1 与图片 2 互换（严格校验双位查看权与修改权，禁止双绑同一文件） */
  function handleSwapImages() {
    if (!canSwapImages.value) return;
    const prevId1 = draft.value.imageFileId1 ?? null;
    const prevId2 = draft.value.imageFileId2 ?? null;
    if (prevId1 && prevId2 && prevId1 === prevId2) return;
    const prevList1 = [...imageFileList1.value];
    const prevList2 = [...imageFileList2.value];
    draft.value.imageFileId1 = prevId2;
    draft.value.imageFileId2 = prevId1;
    imageFileList1.value = prevList2;
    imageFileList2.value = prevList1;
  }

  function handleImagePending(slot: 1 | 2, pending: boolean) {
    if (slot === 1) {
      imagePending1.value = pending;
    } else {
      imagePending2.value = pending;
    }
  }

  function normalizeText(val: unknown): string | null {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed ? trimmed : null;
  }

  function normalizeDecimalText(val: unknown): string | null {
    if (val === undefined || val === null || val === '') return null;
    const text = String(val).trim();
    return text ? text : null;
  }

  function normalizeInt(val: unknown): number | null {
    if (val === undefined || val === null || val === '') return null;
    const num = Number(val);
    return Number.isFinite(num) ? Math.trunc(num) : null;
  }

  function normalizeStringArray(val: unknown): string[] {
    if (!Array.isArray(val)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of val) {
      const text = String(item ?? '').trim();
      if (text && !seen.has(text)) {
        seen.add(text);
        out.push(text);
      }
    }
    return out;
  }

  function sameStringArray(left: unknown, right: unknown): boolean {
    const a = normalizeStringArray(left);
    const b = normalizeStringArray(right);
    if (a.length !== b.length) return false;
    return a.every((item, idx) => item === b[idx]);
  }

  function sameDecimalValue(left: string | null, right: string | null): boolean {
    if (left === right) return true;
    if (left === null || right === null) return false;
    try {
      return new Decimal(left).eq(new Decimal(right));
    } catch {
      return left === right;
    }
  }

  function normalizeFieldValue(field: CustomerEditableField, raw: unknown): unknown {
    if (field === 'createWarehouse') return raw === true ? true : null;
    if (DECIMAL_FIELDS.has(field)) return normalizeDecimalText(raw);
    if (INT_FIELDS.has(field)) return normalizeInt(raw);
    if (ARRAY_EDITABLE_FIELDS.includes(field)) return normalizeStringArray(raw);
    return normalizeText(raw);
  }

  function isFieldChanged(field: CustomerEditableField): boolean {
    if (!original.value) return true;
    // 未主动触碰关联选择器时，不触发变更对比，杜绝不可见或停用旧关联被误清
    if (field === 'salesmanUserId' && !salesmanTouched.value) return false;
    if (field === 'brandIds' && !brandsTouched.value) return false;
    if (field === 'teamDepartmentId' && !teamDepartmentTouched.value) return false;
    const current = draft.value[field];
    const base = (original.value as unknown as Record<string, unknown>)[field];
    if (ARRAY_EDITABLE_FIELDS.includes(field)) {
      return !sameStringArray(current, base);
    }
    const left = normalizeFieldValue(field, current);
    // 旧记录未填的标志和延后天数在回显时按 0 展示，比较时使用相同基准。
    const right = normalizeFieldValue(field, FLAG_DEFAULT_ZERO_FIELDS.has(field) ? base ?? 0 : base);
    if (DECIMAL_FIELDS.has(field)) {
      return !sameDecimalValue(left as string | null, right as string | null);
    }
    return left !== right;
  }

  function buildCreatePayload(): CustomerArchiveAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of SCALAR_EDITABLE_FIELDS) {
      if (!canView(field) || !isWritableField(field)) continue;
      if (field === 'parentCompanyId' && draft.value.isParentCompany === 1) continue;
      const val = normalizeFieldValue(field, draft.value[field]);
      if (val !== null && val !== undefined) {
        payload[field] = val;
      }
    }
    for (const field of ARRAY_EDITABLE_FIELDS) {
      if (!canView(field) || !isWritableField(field)) continue;
      const arr = normalizeStringArray(draft.value[field]);
      if (arr.length) {
        payload[field] = arr;
      }
    }
    if (addressChanges.value) payload.addresses = addressChanges.value;
    return payload as CustomerArchiveAddDTO;
  }

  function buildUpdatePayload(): { payload: CustomerArchiveUpdateDTO; hasChange: boolean } {
    const base = original.value!;
    const payload: Record<string, unknown> = {
      id: base.id,
      version: base.version,
    };
    let hasChange = false;
    for (const field of SCALAR_EDITABLE_FIELDS) {
      if (!canView(field) || !isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = normalizeFieldValue(field, draft.value[field]);
        hasChange = true;
      }
    }
    for (const field of ARRAY_EDITABLE_FIELDS) {
      if (!canView(field) || !isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = normalizeStringArray(draft.value[field]);
        hasChange = true;
      }
    }
    if (addressChanges.value) {
      payload.addresses = addressChanges.value;
      hasChange = true;
    }
    return { payload: payload as unknown as CustomerArchiveUpdateDTO, hasChange };
  }

  const isPanelDirty = computed(() => !savedLocked.value && (mainDirty.value || (open.value && extra.dirty.value)));
  const mainDirty = computed(() => {
    if (!open.value || loadFailed.value || loadingDetail.value) return false;
    if (addressChanges.value) return true;
    if (!original.value) {
      for (const field of SCALAR_EDITABLE_FIELDS) {
        if (!canView(field) || !isWritableField(field)) continue;
        const val = normalizeFieldValue(field, draft.value[field]);
        if (FLAG_DEFAULT_ZERO_FIELDS.has(field)) {
          if (val !== null && val !== 0) return true;
        } else if (val !== null && val !== undefined) {
          return true;
        }
      }
      for (const field of ARRAY_EDITABLE_FIELDS) {
        if (!canView(field) || !isWritableField(field)) continue;
        if (normalizeStringArray(draft.value[field]).length > 0) return true;
      }
      return false;
    }
    return buildUpdatePayload().hasChange;
  });

  function buildCreateDefaults(): CustomerFormDraft {
    const next: CustomerFormDraft = { addresses: [] };
    if (canView('createWarehouse')) next.createWarehouse = false;
    // 仅对有查看权且可修改的字段设置默认值，不可查看字段不设默认值
    if (canView('isParentCompany') && canEdit('isParentCompany')) next.isParentCompany = 0;
    if (canView('delayDays') && canEdit('delayDays')) next.delayDays = 0;
    if (canView('isSingleCode') && canEdit('isSingleCode')) next.isSingleCode = 0;
    if (canView('isSubGenMps') && canEdit('isSubGenMps')) next.isSubGenMps = 0;
    if (canView('isFactoryAudit') && canEdit('isFactoryAudit')) next.isFactoryAudit = 0;
    if (canView('isUseRfid') && canEdit('isUseRfid')) next.isUseRfid = 0;
    if (canView('isSelfFactory') && canEdit('isSelfFactory')) next.isSelfFactory = 0;
    if (canView('workshopOffline') && canEdit('workshopOffline')) next.workshopOffline = 0;
    if (canView('brandIds') && canEdit('brandIds')) next.brandIds = [];
    if (canView('mainCategories') && canEdit('mainCategories')) next.mainCategories = [];
    if (canView('factoryCertificationRequire') && canEdit('factoryCertificationRequire')) {
      next.factoryCertificationRequire = [];
    }
    return next;
  }

  function hydrateFromDetail(vo: CustomerArchiveVO) {
    original.value = vo;
    salesmanTouched.value = false;
    brandsTouched.value = false;
    teamDepartmentTouched.value = false;
    salesmanDepartmentDisplay.value = vo.salesmanDepartmentName ?? '';
    draft.value = {
      code: vo.code ?? null,
      name: vo.name ?? null,
      nameEn: vo.nameEn ?? null,
      nameTw: vo.nameTw ?? null,
      nameVi: vo.nameVi ?? null,
      nameJa: vo.nameJa ?? null,
      shortName: vo.shortName ?? null,
      sortOrder: vo.sortOrder ?? null,
      isParentCompany: vo.isParentCompany ?? 0,
      countryId: vo.countryId ?? undefined,
      defaultCurrencyId: vo.defaultCurrencyId ?? undefined,
      voucherSubjectId: vo.voucherSubjectId ?? undefined,
      parentCompanyId: vo.parentCompanyId ?? undefined,
      warehouseId: vo.warehouseId ?? undefined,
      createWarehouse: false,
      delayDays: vo.delayDays ?? 0,
      salesmanUserId: vo.salesmanUserId ?? undefined,
      teamDepartmentId: vo.teamDepartmentId ?? undefined,
      brandIds: vo.brandIds ? [...vo.brandIds] : [],
      mainCategories: canView('mainCategories') && vo.mainCategories ? [...vo.mainCategories] : [],
      addresses: shipping.value.view ? (vo.addresses ?? []).map((row) => ({
        id: row.id,
        shippingAddress: shipping.value.viewAddress ? row.shippingAddress : undefined,
        preferred: shipping.value.viewPreferred ? row.preferred : undefined,
        rowExtensions: row.rowExtensions && structuredClone(row.rowExtensions),
      })) : [],
      creditLimit: vo.creditLimit ?? null,
      customerGrade: vo.customerGrade ?? undefined,
      payType: vo.payType ?? undefined,
      contactName: vo.contactName ?? null,
      contactPhone: vo.contactPhone ?? null,
      email: vo.email ?? null,
      address: vo.address ?? null,
      englishAddress: vo.englishAddress ?? null,
      deliveryAddress: vo.deliveryAddress ?? null,
      orderColor: vo.orderColor ?? null,
      preOrderColor: vo.preOrderColor ?? null,
      taxRate: vo.taxRate ?? null,
      fabricWasteRate: vo.fabricWasteRate ?? null,
      accessoryWasteRate: vo.accessoryWasteRate ?? null,
      receivableRate: vo.receivableRate ?? null,
      receivableDays: vo.receivableDays ?? null,
      discountRate: vo.discountRate ?? null,
      isSingleCode: vo.isSingleCode ?? 0,
      bankCode: vo.bankCode ?? null,
      boxLength: vo.boxLength ?? null,
      boxWidth: vo.boxWidth ?? null,
      boxHeight: vo.boxHeight ?? null,
      invoiceName: vo.invoiceName ?? null,
      taxpayerIdNo: vo.taxpayerIdNo ?? null,
      invoiceBank: vo.invoiceBank ?? null,
      invoiceAccount: vo.invoiceAccount ?? null,
      customerType: vo.customerType ?? undefined,
      freightPaymentType: vo.freightPaymentType ?? undefined,
      receiveType: vo.receiveType ?? undefined,
      isSubGenMps: vo.isSubGenMps ?? 0,
      priceType: vo.priceType ?? undefined,
      tradeMode: vo.tradeMode ?? undefined,
      orderTypePreference: vo.orderTypePreference ?? undefined,
      entCustomerCode: vo.entCustomerCode ?? null,
      taxNumber: vo.taxNumber ?? null,
      registrationNumber: vo.registrationNumber ?? null,
      isFactoryAudit: vo.isFactoryAudit ?? 0,
      registrationAddress: vo.registrationAddress ?? null,
      creditInsuranceName: vo.creditInsuranceName ?? null,
      creditRatingRemark: vo.creditRatingRemark ?? null,
      isUseRfid: vo.isUseRfid ?? 0,
      isSelfFactory: vo.isSelfFactory ?? 0,
      mainSalesChannels: vo.mainSalesChannels ?? undefined,
      customsRegistrationNo: vo.customsRegistrationNo ?? null,
      testRequirements: vo.testRequirements ?? null,
      deliveryType: vo.deliveryType ?? undefined,
      priceTier: vo.priceTier ?? undefined,
      quantityTier: vo.quantityTier ?? undefined,
      factoryCertificationRequire: vo.factoryCertificationRequire ? [...vo.factoryCertificationRequire] : [],
      creditInsuranceStatus: vo.creditInsuranceStatus ?? undefined,
      intlTradePayMethod: vo.intlTradePayMethod ?? undefined,
      inspectionRequirements: vo.inspectionRequirements ?? undefined,
      profitUp: vo.profitUp ?? null,
      profitDown: vo.profitDown ?? null,
      workshopOffline: vo.workshopOffline ?? 0,
      imageFileId1: vo.imageFileId1 ?? null,
      imageFileId2: vo.imageFileId2 ?? null,
      remark: vo.remark ?? null,
    };
    imageFileList1.value = toPreviewFiles(vo.imageFile1, vo.imageFileId1);
    imageFileList2.value = toPreviewFiles(vo.imageFile2, vo.imageFileId2);
  }

  /** 打开新建面板前核查必填字段（客户名称）修改权，缺权直接拦截 */
  async function showCreate() {
    if (saving.value || !canCreate.value) return;
    if (!canEdit('name')) {
      message.warning('缺少必填字段修改权：客户名称');
      return;
    }
    const seq = ++openSeq;
    const session = captureSession();
    savedLocked.value = false;
    warehouses.value = [];
    loadingWarehouses.value = false;
    salesmanDeptSeq += 1;
    logRequestSeq += 1;
    logPanelOpen.value = false;
    blocked.value = '';
    loadFailed.value = false;
    original.value = null;
    salesmanTouched.value = false;
    brandsTouched.value = false;
    teamDepartmentTouched.value = false;
    salesmanDepartmentDisplay.value = '';
    imagePending1.value = false;
    imagePending2.value = false;
    imageFileList1.value = [];
    imageFileList2.value = [];
    draft.value = buildCreateDefaults();
    selectedTab.value = 'base';
    open.value = true;
    await extra.load(undefined, undefined);
    await nextTick();
    if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
    panelRef.value?.resetChanges?.();
  }

  /** 打开已有客户详情面板，切换客户时递增请求序号丢弃迟到详情/部门/日志响应 */
  async function showDetail(id: Id) {
    if (saving.value || !canQueryCustomer.value) return;
    savedLocked.value = false;
    const seq = ++openSeq;
    warehouses.value = [];
    loadingWarehouses.value = false;
    salesmanDeptSeq += 1;
    logRequestSeq += 1;
    const session = captureSession();
    blocked.value = '';
    loadFailed.value = false;
    imagePending1.value = false;
    imagePending2.value = false;
    open.value = true;
    loadingDetail.value = true;
    try {
      const res = await customerApi.queryDetail(id);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      hydrateFromDetail(res.data);
      selectedTab.value = 'base';
      await extra.load(id, original.value?.version);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      await nextTick();
      panelRef.value?.resetChanges?.();
    } catch (error) {
      if (!mounted || seq !== openSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      loadFailed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === openSeq) {
        loadingDetail.value = false;
      }
    }
  }

  async function handleSave(): Promise<boolean> {
    if (!open.value || saving.value || uploading.value || !canSubmit.value) return false;
    // 防连点：在表单异步校验前立即置位 saving，并在 finally 无条件复位
    saving.value = true;
    const seq = openSeq;
    const session = captureSession();
    const current = () => mounted && open.value && seq === openSeq && isCurrentSession(session);
    const before = original.value;
    const restore = panelRef.value?.captureScroll?.();
    let targetId = before?.id;
    let committed = false;
    try {
      if (!extra.validate()) {
        selectedTab.value = 'base';
        return false;
      }
      if (isWritableField('mainCategories') && (draft.value.mainCategories?.length ?? 0) > 100) {
        selectedTab.value = 'base';
        message.warning('主营分类最多选择 100 项');
        return false;
      }
      if (addressChanges.value) {
        const issue = shippingIssue(draft.value.addresses, shipping.value)
          || rowColumns.missing(sheet.value, original.value ?? undefined, () => shipping.value.edit)?.message;
        if (issue) {
          selectedTab.value = 'shipping';
          message.warning(issue);
          return false;
        }
      }
      const onlyExtra = !!original.value && extra.dirty.value && !mainDirty.value;
      if (!onlyExtra) await formRef.value?.validate();
      if (!current() || original.value !== before || !canSubmit.value) return false;

      if (!onlyExtra && draft.value.imageFileId1 && draft.value.imageFileId2 && draft.value.imageFileId1 === draft.value.imageFileId2) {
        selectedTab.value = 'media';
        message.warning('图片 1 与图片 2 不能绑定同一文件');
        return false;
      }

      if (!before) {
        const result = await customerApi.create(extra.attach(buildCreatePayload()));
        targetId = result?.data;
      } else {
        const { payload, hasChange } = buildUpdatePayload();
        if (!hasChange && !extra.dirty.value) {
          message.info('当前没有未保存的修改');
          return true;
        }
        if (hasChange) await customerApi.update(extra.attach(payload));
        else await extra.saveOnly();
      }
      if (!current()) return false;
      committed = true;
      message.success(before ? '客户档案已保存' : '客户档案已创建');
      emit('reloadList', targetId);
      if (typeof targetId !== 'string' || !targetId.trim() || targetId === '0' || !canQueryCustomer.value) {
        throw new Error('无可用的客户主键或查询权限');
      }
      const { data } = await customerApi.queryDetail(targetId);
      if (!current()) return false;
      if (!canQueryCustomer.value || data?.id !== targetId || !Number.isSafeInteger(data.version) || data.version < 0 ||
          (before && (data.version < before.version || (!onlyExtra && data.version === before.version)))) {
        throw new Error('客户详情版本不可用');
      }
      // 保留页签及收货地址表，回读生成的编码、地址行主键、字段权与扩展资料。
      ++salesmanDeptSeq;
      hydrateFromDetail(data);
      await extra.load(targetId, data.version, false, undefined, undefined, true);
      if (!current()) return false;
      if (!extra.ready.value || extra.problem.value) throw new Error('客户扩展资料不可用');
      await nextTick();
      if (!current()) return false;
      panelRef.value?.resetChanges?.();
      await restore?.();
      return true;
    } catch (error) {
      if (!mounted || seq !== openSeq || !isCurrentSession(session) || isStaleSessionError(error)) return false;
      if (committed) {
        savedLocked.value = true;
        blocked.value = '客户档案已保存，未能读取最新资料。请关闭窗口并刷新核对。';
        await nextTick();
        if (current()) panelRef.value?.resetChanges?.();
        return false;
      }
      if (error && typeof error === 'object' && 'errorFields' in error) {
        const key = (error.errorFields as { name?: string[] }[])?.[0]?.name?.[0];
        if (key) selectedTab.value = sections.find((section) => section.fields.includes(key))?.key ?? 'base';
        return false;
      }
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请刷新核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        blocked.value = msg || '客户数据或权限已发生变化，请关闭窗口后刷新核对';
      }
      return false;
    } finally {
      if (mounted && seq === openSeq) {
        saving.value = false;
      }
    }
  }

  function openLogPanel() {
    if (!savedId.value || !canQueryLogs.value) return;
    logPanelOpen.value = true;
  }

  /** 变更记录查询包装：绑定当前客户 ID 并丢弃切换客户或会话变更后的迟到响应 */
  async function handleQueryLogs(
    param: Record<string, unknown>
  ): Promise<ResponseModel<PageResultModel<Record<string, unknown>>> | undefined> {
    const targetId = savedId.value;
    if (!targetId || !canQueryLogs.value) return undefined;
    const seq = ++logRequestSeq;
    const session = captureSession();
    const res: ResponseModel<PageResultModel<CustomerLogVO>> = await customerApi.queryLogs(targetId, {
      pageNum: Number(param.pageNum || 1),
      pageSize: Number(param.pageSize || 10),
      keywords: typeof param.keywords === 'string' && param.keywords ? param.keywords : undefined,
    });
    if (!mounted || seq !== logRequestSeq || savedId.value !== targetId || !isCurrentSession(session)) {
      return undefined;
    }
    return res as unknown as ResponseModel<PageResultModel<Record<string, unknown>>>;
  }

  async function requestClose(): Promise<boolean> {
    if (!open.value) return true;
    if (saving.value || loadingDetail.value || uploading.value) return false;
    if (panelRef.value) {
      return panelRef.value.requestClose();
    }
    close();
    return true;
  }

  function close() {
    openSeq += 1;
    saving.value = false;
    loadingDetail.value = false;
    savedLocked.value = false;
    warehouses.value = [];
    loadingWarehouses.value = false;
    salesmanDeptSeq += 1;
    logRequestSeq += 1;
    logPanelOpen.value = false;
    open.value = false;
    blocked.value = '';
    loadFailed.value = false;
    imagePending1.value = false;
    imagePending2.value = false;
    original.value = null;
    draft.value = { addresses: [] };
    salesmanDepartmentDisplay.value = '';
    salesmanTouched.value = false;
    brandsTouched.value = false;
    teamDepartmentTouched.value = false;
    imageFileList1.value = [];
    imageFileList2.value = [];
  }

  watch(() => [userStore.loginStamp, userStore.permissionVersion] as const, () => {
    if (open.value) close();
  });

  onBeforeUnmount(() => {
    mounted = false;
    openSeq += 1;
    warehouses.value = [];
    loadingWarehouses.value = false;
    salesmanDeptSeq += 1;
    logRequestSeq += 1;
  });

  defineExpose({
    open,
    saving,
    uploading,
    draft,
    original,
    imageFileList1,
    imageFileList2,
    salesmanDepartmentDisplay,
    logPanelOpen,
    showCreate,
    showDetail,
    handleSave,
    handleImageChange,
    handleImagePending,
    handleSwapImages,
    handleSalesmanChange,
    handleBrandsChange,
    handleRemoveDisabledBrand,
    handleQueryLogs,
    openLogPanel,
    requestClose,
    close,
  });
</script>

<style scoped lang="less">
  .customer-form-body {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
    container-type: inline-size;

    &.pending {
      min-height: min(38vh, 300px);
    }
  }

  .customer-form {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
    background: var(--di-canvas, #f5f7fa);
    padding: 12px;
    border-radius: 6px;
    min-width: 0;
    container-type: inline-size;
  }

  .customer-tabs {
    flex: none;
    padding-inline: 12px;
    background: var(--di-surface);
    border-radius: 6px;
    :deep(.ant-tabs-nav) { margin: 0; }
  }

  .inline-design:not([hidden]) { display: contents; }
  @container (max-width: 720px) {
    .form-section-card > :deep(.ant-row > .ant-col) { max-width: 100%; flex: 1 1 230px; }
    .customer-audit :deep(.ant-descriptions-item-label),
    .customer-audit :deep(.ant-descriptions-item-content) {
      padding-inline: 8px;
      overflow-wrap: anywhere;
    }
  }
  @container (min-width: 500px) {
    .customer-audit :deep(.ant-descriptions-item-label) {
      white-space: nowrap;
    }
  }

  .form-section-card {
    min-width: 0;
    background: var(--di-surface, #ffffff);
    border-radius: 6px;
    padding: 16px 16px 4px;
    border: 1px solid var(--di-line, #f0f0f0);
  }

  .form-section-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--di-text, rgba(0, 0, 0, 0.88));
    margin-bottom: 12px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--di-line, #f0f0f0);
  }

  .form-section-title--with-action {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .disabled-brand-list {
    margin-top: 8px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .disabled-brand-label {
    font-size: 12px;
    color: var(--di-secondary, rgba(0, 0, 0, 0.55));
  }

  .field-readonly-tip {
    margin: 4px 0 0;
    color: var(--record-danger, #ff4d4f);
    font-size: 12px;
    line-height: 1.4;
  }

  .customer-form-footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
