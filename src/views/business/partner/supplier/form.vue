<!--
  * 往来单位供应商档案新建与多页签详情编辑面板
  *
  * 托管：基本信息（含三图、独立主附件、其他联系人 1-8 槽位、双击开户行/更多选本档账户仅回填 bankName1）、
  * 供应商地址（DeliveryList）、收款账户（AccountList）、操作日志（ArchiveLog）、附件列表（Attachments）与付款方式（PayTypes）。
  * 严禁开放供应商证书、跟单人、备用 4-15/数字/日期及后置暂缓字段。
  *
  * @author lzl
  * @since 2026-12-23
  -->
<template>
  <RecordPanel
    :dialog-width="1240"
    ref="panelRef"
    :open="open"
    :title="panelTitle"
    :navigation="original ? navigation : undefined"
    :dirty="dirty"
    :before-close="closeChildren"
    :save-changes="activeTab === 'basic' && hasWritableBasic && canSubmitBasic && extra.ready.value && !childrenDirty ? handleSaveBasic : undefined"
    :busy="saving || detailLoading || refreshingChild || childrenBusy"
    @close="close"
  >
    <a-spin :spinning="detailLoading || refreshingChild">
      <a-alert v-if="submitBlockMessage" type="warning" show-icon :message="submitBlockMessage" style="margin-bottom: 12px" />
      <a-alert v-else-if="blockedReason" type="warning" show-icon :message="blockedReason" style="margin-bottom: 12px" />
      <a-alert v-else-if="formNotice" type="info" show-icon :message="formNotice" style="margin-bottom: 12px" />

      <PrimaryRelation
        v-if="open && original?.id && userStore.hasPermission('srm:relation:query') && userStore.canViewField('srmRelation','archiveId')"
        ref="primaryRelation" :key="original.id" :archive-id="original.id"
      />
      <a-tabs
        v-if="open"
        v-model:active-key="activeTab"
        :class="{ 'partner-archive-tabs': !!original?.id, 'partner-basic-tab': activeTab === 'basic' }"
      >
        <a-tab-pane key="basic" tab="基本信息">
          <a-form class="partner-form" :class="{ 'readonly-archive': formReadonly }" ref="formRef" :model="draft" layout="vertical"
            :inert="saving || refreshingChild || undefined" :disabled="saving || refreshingChild || formReadonly">
            <div v-if="visibleSections.basic" class="form-section-card">
              <div class="form-section-title">基础信息</div>
            <a-row :gutter="16">
              <a-col v-if="canView('code')" :xs="24" :md="8">
                <a-form-item
                  label="供应商编码"
                  name="code"
                  :rules="original && canEdit('code') ? [{ required: true, whitespace: true, message: '请输入供应商编码' }] : []"
                >
                  <a-input
                    v-model:value="draft.code"
                    :disabled="isFieldReadonly('code') || saving"
                    :maxlength="original ? 64 : undefined"
                    allow-clear
                    :placeholder="isFieldReadonly('code') ? '—' : original ? '请输入供应商编码' : '留空由系统自动生成 PS 编码'"
                  />
                  <p v-if="admitted" class="field-hint">准入后编码固定</p>
                  <p v-else-if="original?.codeWritable === false && !formReadonly" class="field-hint">当前档案不能直接修改编码</p>
                  <p v-else-if="isFieldReadonly('code')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('externalCode')" :xs="24" :md="8">
                <a-form-item label="外部编码" name="externalCode">
                  <a-input
                    v-model:value="draft.externalCode"
                    :disabled="isFieldReadonly('externalCode') || saving"
                    :maxlength="100"
                    allow-clear
                    :placeholder="isFieldReadonly('externalCode') ? '—' : '请输入外部编码'"
                  />
                  <p v-if="isFieldReadonly('externalCode')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('supplierType')" :xs="24" :md="8">
                <a-form-item
                  label="供货类型"
                  name="supplierType"
                  :rules="canEdit('supplierType') ? [{ required: true, message: '请选择供货类型' }] : []"
                >
                  <div class="supply-type">
                    <a-select
                      v-model:value="draft.supplierType"
                      :disabled="isFieldReadonly('supplierType') || saving"
                      :options="supplierTypeOptions"
                      :placeholder="isFieldReadonly('supplierType') ? '—' : '请选择供货类型'"
                    />
                    <a-button
                      v-if="canChangeSupplyType"
                      :disabled="!profileForm || dirty || saving || detailLoading || submitBlocked"
                      title="在资料变更中调整供货类型并核对供货分类"
                      @click="changeSupplyType"
                    >变更供货类型</a-button>
                  </div>
                  <p v-if="canChangeSupplyType && dirty" class="field-hint">请先保存当前修改，再变更供货类型</p>
                  <p v-else-if="isFieldReadonly('supplierType') && !canChangeSupplyType" class="field-readonly-tip">
                    {{ supplyTypeHint }}
                  </p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('name')" :xs="24" :md="8">
                <a-form-item
                  label="供应商名称"
                  name="name"
                  :rules="canEditNameField('name') ? [{ required: true, whitespace: true, message: '请输入供应商名称' }] : []"
                >
                  <a-input
                    v-model:value="draft.name"
                    :disabled="isNameFieldReadonly('name') || saving"
                    :maxlength="160"
                    allow-clear
                    :placeholder="isNameFieldReadonly('name') ? '—' : '请输入供应商名称'"
                  />
                  <p v-if="nameFieldReadonlyTip('name')" class="field-readonly-tip">{{ nameFieldReadonlyTip('name') }}</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('shortName')" :xs="24" :md="8">
                <a-form-item label="供应商简称" name="shortName">
                  <a-input
                    v-model:value="draft.shortName"
                    :disabled="isNameFieldReadonly('shortName') || saving"
                    :maxlength="100"
                    allow-clear
                    :placeholder="isNameFieldReadonly('shortName') ? '—' : '选填，启用记录非空简称唯一'"
                  />
                  <p v-if="nameFieldReadonlyTip('shortName')" class="field-readonly-tip">{{ nameFieldReadonlyTip('shortName') }}</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('supplierCategory')" :xs="24" :md="8">
                <a-form-item label="供应商分类" name="supplierCategory">
                  <DictSelect
                    v-model:value="draft.supplierCategory"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.SUPPLIER_CATEGORY"
                    width="100%"
                    :disabled="isFieldReadonly('supplierCategory') || saving"
                    :placeholder="isFieldReadonly('supplierCategory') ? '—' : '请选择供应商分类'"
                  />
                  <p v-if="isFieldReadonly('supplierCategory')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('categoryIds')" :xs="24" :md="16">
                <a-form-item label="所属分类树" name="categoryIds">
                  <a-tree-select
                    v-model:value="draft.categoryIds"
                    :tree-data="categoryTreeOptions"
                    v-bind="treeScrollProps(categoryTreeOptions)"
                    :disabled="isFieldReadonly('categoryIds') || saving"
                    multiple
                    allow-clear
                    tree-default-expand-all
                    tree-node-filter-prop="title"
                    :placeholder="isFieldReadonly('categoryIds') ? '—' : '可多选供应商分类节点'"
                    style="width: 100%"
                    tree-node-label-prop="title"
                    @dropdown-visible-change="categoryOpen = $event"
                  >
                    <template #title="{ value, title }">
                      <ArchiveOption :label="title" :extra="categoryText(value)" />
                    </template>
                  </a-tree-select>
                  <ArchiveValues
                    source="partnerSupplierCategory" label="供应商分类" :ids="draft.categoryIds"
                    :enabled="showCategory"
                  />
                  <p v-if="isFieldReadonly('categoryIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('sortOrder')" :xs="24" :md="8">
                <a-form-item label="排序号" name="sortOrder">
                  <a-input-number
                    v-model:value="draft.sortOrder"
                    :min="0"
                    :precision="0"
                    :disabled="isFieldReadonly('sortOrder') || saving"
                    :placeholder="isFieldReadonly('sortOrder') ? '—' : '留空自动顺延'"
                    style="width: 100%"
                  />
                  <p v-if="isFieldReadonly('sortOrder')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <template v-if="configuration.useIntl">
                <a-col v-if="canView('nameTw')" :xs="24" :md="6">
                  <a-form-item label="繁体中文名" name="nameTw">
                    <a-input
                      v-model:value="draft.nameTw"
                      :disabled="isNameFieldReadonly('nameTw') || saving"
                      :maxlength="500"
                      allow-clear
                      :placeholder="isNameFieldReadonly('nameTw') ? '—' : '繁体中文译名'"
                    />
                    <p v-if="nameFieldReadonlyTip('nameTw')" class="field-readonly-tip">{{ nameFieldReadonlyTip('nameTw') }}</p>
                  </a-form-item>
                </a-col>
                <a-col v-if="canView('nameEn')" :xs="24" :md="6">
                  <a-form-item label="英文名" name="nameEn">
                    <a-input
                      v-model:value="draft.nameEn"
                      :disabled="isNameFieldReadonly('nameEn') || saving"
                      :maxlength="500"
                      allow-clear
                      :placeholder="isNameFieldReadonly('nameEn') ? '—' : '英文译名'"
                    />
                    <p v-if="nameFieldReadonlyTip('nameEn')" class="field-readonly-tip">{{ nameFieldReadonlyTip('nameEn') }}</p>
                  </a-form-item>
                </a-col>
                <a-col v-if="canView('nameVi')" :xs="24" :md="6">
                  <a-form-item label="越南语名" name="nameVi">
                    <a-input
                      v-model:value="draft.nameVi"
                      :disabled="isNameFieldReadonly('nameVi') || saving"
                      :maxlength="500"
                      allow-clear
                      :placeholder="isNameFieldReadonly('nameVi') ? '—' : '越南语译名'"
                    />
                    <p v-if="nameFieldReadonlyTip('nameVi')" class="field-readonly-tip">{{ nameFieldReadonlyTip('nameVi') }}</p>
                  </a-form-item>
                </a-col>
                <a-col v-if="canView('nameJa')" :xs="24" :md="6">
                  <a-form-item label="日文名" name="nameJa">
                    <a-input
                      v-model:value="draft.nameJa"
                      :disabled="isNameFieldReadonly('nameJa') || saving"
                      :maxlength="500"
                      allow-clear
                      :placeholder="isNameFieldReadonly('nameJa') ? '—' : '日文译名'"
                    />
                    <p v-if="nameFieldReadonlyTip('nameJa')" class="field-readonly-tip">{{ nameFieldReadonlyTip('nameJa') }}</p>
                  </a-form-item>
                </a-col>
              </template>
            </a-row>

            </div>
            <div v-if="visibleSections.contact" class="form-section-card">
              <div class="form-section-title">联系信息</div>
            <a-row :gutter="16">
              <a-col v-if="canView('contactName')" :xs="24" :md="8">
                <a-form-item label="主联系人" name="contactName">
                  <a-input v-model:value="draft.contactName" :disabled="isFieldReadonly('contactName') || saving" :maxlength="100" allow-clear />
                  <p v-if="isFieldReadonly('contactName')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('contactPhone')" :xs="24" :md="8">
                <a-form-item label="联系电话" name="contactPhone">
                  <a-input v-model:value="draft.contactPhone" :disabled="isFieldReadonly('contactPhone') || saving" :maxlength="64" allow-clear />
                  <p v-if="isFieldReadonly('contactPhone')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('contactEmail')" :xs="24" :md="8">
                <a-form-item label="联系人邮箱" name="contactEmail">
                  <a-input v-model:value="draft.contactEmail" :disabled="isFieldReadonly('contactEmail') || saving" :maxlength="255" allow-clear />
                  <p v-if="isFieldReadonly('contactEmail')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('contactPosition')" :xs="24" :md="8">
                <a-form-item label="联系人职务" name="contactPosition">
                  <a-input
                    v-model:value="draft.contactPosition"
                    :disabled="isFieldReadonly('contactPosition') || saving"
                    :maxlength="100"
                    allow-clear
                  />
                  <p v-if="isFieldReadonly('contactPosition')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('contactRemark')" :xs="24" :md="8">
                <a-form-item label="联系人备注" name="contactRemark">
                  <a-input v-model:value="draft.contactRemark" :disabled="isFieldReadonly('contactRemark') || saving" :maxlength="500" allow-clear />
                  <p v-if="isFieldReadonly('contactRemark')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('email')" :xs="24" :md="8">
                <a-form-item label="档案邮箱" name="email">
                  <a-input v-model:value="draft.email" :disabled="isFieldReadonly('email') || saving" :maxlength="255" allow-clear />
                  <p v-if="isFieldReadonly('email')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('address')" :xs="24" :md="12">
                <a-form-item label="联系地址" name="address">
                  <a-input v-model:value="draft.address" :disabled="isFieldReadonly('address') || saving" :maxlength="500" allow-clear />
                  <p v-if="isFieldReadonly('address')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('otherAddress')" :xs="24" :md="12">
                <a-form-item label="其他地址" name="otherAddress">
                  <a-input v-model:value="draft.otherAddress" :disabled="isFieldReadonly('otherAddress') || saving" :maxlength="255" allow-clear />
                  <p v-if="isFieldReadonly('otherAddress')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('wechat')" :xs="24" :md="6">
                <a-form-item label="微信" name="wechat">
                  <a-input v-model:value="draft.wechat" :disabled="isFieldReadonly('wechat') || saving" :maxlength="100" allow-clear />
                  <p v-if="isFieldReadonly('wechat')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('qq')" :xs="24" :md="6">
                <a-form-item label="QQ" name="qq">
                  <a-input v-model:value="draft.qq" :disabled="isFieldReadonly('qq') || saving" :maxlength="50" allow-clear />
                  <p v-if="isFieldReadonly('qq')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('creditCode')" :xs="24" :md="6">
                <a-form-item label="信用代码" name="creditCode">
                  <a-input v-model:value="draft.creditCode" :disabled="isFieldReadonly('creditCode') || saving" :maxlength="64" allow-clear />
                  <p v-if="isFieldReadonly('creditCode')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('fax')" :xs="24" :md="6">
                <a-form-item label="传真" name="fax">
                  <a-input v-model:value="draft.fax" :disabled="isFieldReadonly('fax') || saving" :maxlength="64" allow-clear />
                  <p v-if="isFieldReadonly('fax')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>

            <div v-if="canView('otherContactSlot')" class="contacts-section">
              <div class="contacts-header">
                <span>其他联系人（最多 8 个槽位，保留历史槽位号）</span>
                <a-button
                  v-if="!formReadonly && canEdit('otherContactSlot') && draft.otherContacts.length < 8"
                  :disabled="saving"
                  @click="handleAddContactSlot"
                >
                  <template #icon><PlusOutlined /></template>
                  添加联系人
                </a-button>
              </div>
              <div v-for="(contact, idx) in draft.otherContacts" :key="contact.slot" class="contact-card">
                <div class="contact-card-title">
                  <span>联系人位 #{{ contact.slot }}</span>
                  <a-button
                    v-if="!formReadonly && canEdit('otherContactSlot')"
                    type="link"
                    danger
                    :disabled="saving"
                    @click="handleRemoveContactSlot(idx)"
                  >
                    移除
                  </a-button>
                </div>
                <a-row :gutter="12">
                  <a-col v-if="canView('otherContactName')" :xs="24" :md="5">
                    <a-input
                      v-model:value="contact.name"
                      :disabled="isFieldReadonly('otherContactName') || saving"
                      :maxlength="100"
                      aria-label="姓名"
                      :placeholder="isFieldReadonly('otherContactName') ? '—' : '姓名'"
                      @change="contactsDirty = true"
                    />
                  </a-col>
                  <a-col v-if="canView('otherContactPhone')" :xs="24" :md="5">
                    <a-input
                      v-model:value="contact.phone"
                      :disabled="isFieldReadonly('otherContactPhone') || saving"
                      :maxlength="64"
                      aria-label="电话"
                      :placeholder="isFieldReadonly('otherContactPhone') ? '—' : '电话'"
                      @change="contactsDirty = true"
                    />
                  </a-col>
                  <a-col v-if="canView('otherContactEmail')" :xs="24" :md="5">
                    <a-input
                      v-model:value="contact.email"
                      :disabled="isFieldReadonly('otherContactEmail') || saving"
                      :maxlength="255"
                      aria-label="邮箱"
                      :placeholder="isFieldReadonly('otherContactEmail') ? '—' : '邮箱'"
                      @change="contactsDirty = true"
                    />
                  </a-col>
                  <a-col v-if="canView('otherContactPosition')" :xs="24" :md="4">
                    <a-input
                      v-model:value="contact.position"
                      :disabled="isFieldReadonly('otherContactPosition') || saving"
                      :maxlength="100"
                      aria-label="职务"
                      :placeholder="isFieldReadonly('otherContactPosition') ? '—' : '职务'"
                      @change="contactsDirty = true"
                    />
                  </a-col>
                  <a-col v-if="canView('otherContactRemark')" :xs="24" :md="5">
                    <a-input
                      v-model:value="contact.remark"
                      :disabled="isFieldReadonly('otherContactRemark') || saving"
                      :maxlength="500"
                      aria-label="备注"
                      :placeholder="isFieldReadonly('otherContactRemark') ? '—' : '备注'"
                      @change="contactsDirty = true"
                    />
                  </a-col>
                </a-row>
              </div>
            </div>

            </div>
            <div v-if="visibleSections.purchase" class="form-section-card">
              <div class="form-section-title">采购与条码</div>
            <a-row :gutter="16">
              <a-col v-if="canView('purchasePeriod')" :xs="24" :md="6">
                <a-form-item label="购置期（天）" name="purchasePeriod">
                  <a-input-number
                    v-model:value="draft.purchasePeriod"
                    string-mode
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="2"
                    :disabled="isFieldReadonly('purchasePeriod') || saving"
                    style="width: 100%"
                  />
                  <p v-if="isFieldReadonly('purchasePeriod')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('deliveryType')" :xs="24" :md="6">
                <a-form-item label="交货方式" name="deliveryType">
                  <DictSelect
                    v-model:value="draft.deliveryType"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.DELIVERY_TYPE"
                    width="100%"
                    :placeholder="isFieldReadonly('deliveryType') ? '—' : undefined"
                    :disabled="isFieldReadonly('deliveryType') || saving"
                  />
                  <p v-if="isFieldReadonly('deliveryType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('deliveryCycle')" :xs="24" :md="6">
                <a-form-item label="交货周期" name="deliveryCycle">
                  <a-input v-model:value="draft.deliveryCycle" :disabled="isFieldReadonly('deliveryCycle') || saving" :maxlength="50" allow-clear />
                  <p v-if="isFieldReadonly('deliveryCycle')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('minimumOrderQuantity')" :xs="24" :md="6">
                <a-form-item label="起订量" name="minimumOrderQuantity">
                  <a-input
                    v-model:value="draft.minimumOrderQuantity"
                    :disabled="isFieldReadonly('minimumOrderQuantity') || saving"
                    :maxlength="50"
                    allow-clear
                  />
                  <p v-if="isFieldReadonly('minimumOrderQuantity')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('placeOrigin')" :xs="24" :md="8">
                <a-form-item label="产地" name="placeOrigin">
                  <a-input v-model:value="draft.placeOrigin" :disabled="isFieldReadonly('placeOrigin') || saving" :maxlength="150" allow-clear />
                  <p v-if="isFieldReadonly('placeOrigin')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('isSpecified')" :xs="24" :md="5">
                <a-form-item label="指定供应商" name="isSpecified">
                  <a-switch
                    :checked="draft.isSpecified === 1"
                    :disabled="isFieldReadonly('isSpecified') || saving"
                    @change="(checked: boolean) => (draft.isSpecified = checked ? 1 : 0)"
                  />
                  <p v-if="isFieldReadonly('isSpecified')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('isProviderBarcode')" :xs="24" :md="5">
                <a-form-item label="条码绑定" name="isProviderBarcode">
                  <a-switch
                    :checked="draft.isProviderBarcode === 1"
                    :disabled="isFieldReadonly('isProviderBarcode') || saving"
                    @change="handleBarcodeToggle"
                  />
                  <p v-if="isFieldReadonly('isProviderBarcode')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('bindType')" :xs="24" :md="6">
                <a-form-item label="条码绑定方向" name="bindType">
                  <a-select
                    v-model:value="draft.bindType"
                    :options="bindTypeOptions"
                    :disabled="isFieldReadonly('bindType') || saving"
                    allow-clear
                    :placeholder="isFieldReadonly('bindType') ? '—' : '开启条码默认入库'"
                  />
                  <p v-if="isFieldReadonly('bindType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>

            </div>
            <div v-if="visibleSections.finance" class="form-section-card">
              <div class="form-section-title">银行与税务结算</div>
            <a-row :gutter="16">
              <a-col v-if="canView('bankName1')" :xs="24" :md="12">
                <a-form-item label="开户银行" name="bankName1">
                  <a-input-group compact class="bank-picker-group">
                    <a-input
                      v-model:value="draft.bankName1"
                      :disabled="isFieldReadonly('bankName1') || saving"
                      :maxlength="160"
                      allow-clear
                      :placeholder="isFieldReadonly('bankName1') ? '—' : '输入开户银行，已保存档案可双击或点击更多选本档账户'"
                      class="bank-picker-input"
                      @dblclick="handleOpenAccountBankPicker"
                    />
                    <a-button v-if="canShowAccountPickerButton" :disabled="saving || formReadonly" @click="handleOpenAccountBankPicker">
                      更多
                    </a-button>
                  </a-input-group>
                  <p v-if="isFieldReadonly('bankName1')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('payee')" :xs="24" :md="6">
                <a-form-item label="收款人" name="payee">
                  <a-input v-model:value="draft.payee" :disabled="isFieldReadonly('payee') || saving" :maxlength="160" allow-clear />
                  <p v-if="isFieldReadonly('payee')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('payUnit')" :xs="24" :md="6">
                <a-form-item label="付款方" name="payUnit">
                  <a-input v-model:value="draft.payUnit" :disabled="isFieldReadonly('payUnit') || saving" :maxlength="100" allow-clear />
                  <p v-if="isFieldReadonly('payUnit')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('bankCode')" :xs="24" :md="6">
                <a-form-item label="银行代码" name="bankCode">
                  <a-input v-model:value="draft.bankCode" :disabled="isFieldReadonly('bankCode') || saving" :maxlength="50" allow-clear />
                  <p v-if="isFieldReadonly('bankCode')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('bankNumber')" :xs="24" :md="6">
                <a-form-item label="开户行行号" name="bankNumber">
                  <a-input v-model:value="draft.bankNumber" :disabled="isFieldReadonly('bankNumber') || saving" :maxlength="50" allow-clear />
                  <p v-if="isFieldReadonly('bankNumber')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('bankAccount1')" :xs="24" :md="6">
                <a-form-item label="银行账号一" name="bankAccount1">
                  <a-input v-model:value="draft.bankAccount1" :disabled="isFieldReadonly('bankAccount1') || saving" :maxlength="100" allow-clear />
                  <p v-if="isFieldReadonly('bankAccount1')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('bankAccount2')" :xs="24" :md="6">
                <a-form-item label="银行账号二" name="bankAccount2">
                  <a-input v-model:value="draft.bankAccount2" :disabled="isFieldReadonly('bankAccount2') || saving" :maxlength="100" allow-clear />
                  <p v-if="isFieldReadonly('bankAccount2')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('alipayAccount')" :xs="24" :md="6">
                <a-form-item label="支付宝账号" name="alipayAccount">
                  <a-input v-model:value="draft.alipayAccount" :disabled="isFieldReadonly('alipayAccount') || saving" :maxlength="100" allow-clear />
                  <p v-if="isFieldReadonly('alipayAccount')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('covenantId') && covenantSource" :xs="24" :md="12" :xl="6">
                <a-form-item label="合同条款" name="covenantId">
                  <ArchiveBrowseField v-slot="{ browsing }" label="合同条款" :context="original ?? draft" :value="draft.covenantId"
                    :request="browsePartner('covenantId')" :disabled="formReadonly || !canEdit('covenantId') || saving"
                    @choose="choosePartner('covenantId', $event.id)">
                    <CommonSelect
                      type="basicCovenant"
                      :value="draft.covenantId ?? undefined"
                      :historical-label="original?.covenantName"
                      :placeholder="isFieldReadonly('covenantId') ? '—' : undefined"
                      :disabled="browsing || formReadonly || !canEdit('covenantId') || saving"
                      @update:value="!browsing && (draft.covenantId = Array.isArray($event) ? undefined : $event)"
                    />
                  </ArchiveBrowseField>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('voucherSubjectId') && subjectSource" :xs="24" :md="12" :xl="6">
                <a-form-item label="凭证科目" name="voucherSubjectId">
                  <CommonSelect
                    v-if="canEdit('voucherSubjectId')"
                    type="supplySubject"
                    :value="draft.voucherSubjectId"
                    :historical-label="draft.voucherSubjectId === original?.voucherSubjectId ? original?.voucherSubjectName ?? undefined : undefined"
                    :disabled="saving"
                    placeholder="选择凭证科目"
                    @update:value="draft.voucherSubjectId = Array.isArray($event) ? undefined : $event"
                  />
                  <a-input v-else :value="original?.voucherSubjectName || '—'" disabled />
                  <ReferenceValues
                    v-if="!canEdit('voucherSubjectId') && draft.voucherSubjectId"
                    source="supplySubject" label="凭证科目" :id="draft.voucherSubjectId" :enabled="basicReferences"
                  />
                  <p v-if="!formReadonly && !canEdit('voucherSubjectId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('currencyId') && currencySource" :xs="24" :md="12" :xl="6">
                <a-form-item label="币种" name="currencyId">
                  <ArchiveBrowseField v-slot="{ browsing }" label="币种" :context="original ?? draft" :value="draft.currencyId"
                    :request="browsePartner('currencyId')" :disabled="formReadonly || !canEdit('currencyId') || saving"
                    @choose="choosePartner('currencyId', $event.id)">
                    <CommonSelect
                      type="basicCurrency"
                      :value="draft.currencyId ?? undefined"
                      :historical-label="original?.currencyName"
                      :placeholder="isFieldReadonly('currencyId') ? '—' : undefined"
                      :disabled="browsing || formReadonly || !canEdit('currencyId') || saving"
                      @update:value="!browsing && (draft.currencyId = Array.isArray($event) ? undefined : $event)"
                      @change="!browsing && selectMoney($event)"
                    />
                  </ArchiveBrowseField>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('exchangeRate') && rateSource" :xs="24" :md="12" :xl="6">
                <a-form-item label="汇率" name="exchangeRate">
                  <DecimalNumber
                    v-model:value="draft.exchangeRate"
                    :disabled="formReadonly || !canEdit('exchangeRate') || saving || loadingRate"
                    :min="0"
                    style="width: 100%"
                    :placeholder="isFieldReadonly('exchangeRate') ? '—' : '选币种带入，可调整'"
                  />
                </a-form-item>
              </a-col>
              <a-col v-if="canView('orderCompanyIds') && companySource" :xs="24" :md="12" :xl="12">
                <a-form-item label="接单公司" name="orderCompanyIds">
                  <CommonSelect
                    type="basicCompany"
                    :value="draft.orderCompanyIds ?? undefined"
                    :historical-label="original?.orderCompanyNames"
                    :placeholder="isFieldReadonly('orderCompanyIds') ? '—' : undefined"
                    :disabled="formReadonly || !canEdit('orderCompanyIds') || saving"
                    multiple
                    @update:value="draft.orderCompanyIds = Array.isArray($event) ? $event : []"
                  />
                </a-form-item>
              </a-col>
              <a-col v-if="canView('countryId') && regionSource" :xs="24" :md="12" :xl="6">
                <a-form-item label="国家地区" name="countryId">
                  <CommonSelect
                    type="basicCountry"
                    :value="draft.countryId ?? undefined"
                    :historical-label="original?.countryName"
                    :placeholder="isFieldReadonly('countryId') ? '—' : undefined"
                    :disabled="formReadonly || !canEdit('countryId') || saving"
                    :exclude-values="['1']"
                    @update:value="draft.countryId = Array.isArray($event) ? undefined : $event"
                  />
                </a-form-item>
              </a-col>
              <a-col v-if="canView('payTypeId')" :xs="24" :md="6">
                <a-form-item label="默认付款方式" name="payTypeId">
                  <DictSelect
                    v-model:value="draft.payTypeId"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.PAY_TYPE"
                    :use-id="true"
                    width="100%"
                    :disabled="isFieldReadonly('payTypeId') || saving"
                    :placeholder="original?.payTypeName && !draft.payTypeId ? `历史原名：${original.payTypeName}` : isFieldReadonly('payTypeId') ? '—' : '请选择付款方式'"
                  />
                  <p v-if="isFieldReadonly('payTypeId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('discountRate')" :xs="24" :md="6">
                <a-form-item label="折扣率（%）" name="discountRate">
                  <a-input-number
                    v-model:value="draft.discountRate"
                    string-mode
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('discountRate') || saving"
                    style="width: 100%"
                  />
                  <p v-if="isFieldReadonly('discountRate')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('invoiceTypeId')" :xs="24" :md="6">
                <a-form-item label="发票类型" name="invoiceTypeId">
                  <DictSelect
                    v-model:value="draft.invoiceTypeId"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.INVOICE_TYPE"
                    :use-id="true"
                    width="100%"
                    :placeholder="isFieldReadonly('invoiceTypeId') ? '—' : undefined"
                    :disabled="isFieldReadonly('invoiceTypeId') || saving"
                  />
                  <p v-if="isFieldReadonly('invoiceTypeId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('isInvoice')" :xs="24" :md="6">
                <a-form-item label="是否开票" name="isInvoice">
                  <a-switch
                    :checked="draft.isInvoice === 1"
                    :disabled="isFieldReadonly('isInvoice') || saving"
                    @change="(checked: boolean) => (draft.isInvoice = checked ? 1 : 0)"
                  />
                  <p v-if="isFieldReadonly('isInvoice')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('taxRate')" :xs="24" :md="6">
                <a-form-item label="税率（%）" name="taxRate">
                  <a-input-number
                    v-model:value="draft.taxRate"
                    string-mode
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('taxRate') || saving"
                    style="width: 100%"
                  />
                  <p v-if="isFieldReadonly('taxRate')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('invoiceTax')" :xs="24" :md="6">
                <a-form-item label="票点（%）" name="invoiceTax">
                  <a-input-number
                    v-model:value="draft.invoiceTax"
                    string-mode
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="4"
                    :disabled="isFieldReadonly('invoiceTax') || saving"
                    style="width: 100%"
                  />
                  <p v-if="isFieldReadonly('invoiceTax')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('enterpriseTaxNumber')" :xs="24" :md="6">
                <a-form-item label="企业税号" name="enterpriseTaxNumber">
                  <a-input
                    v-model:value="draft.enterpriseTaxNumber"
                    :disabled="isFieldReadonly('enterpriseTaxNumber') || saving"
                    :maxlength="100"
                    allow-clear
                  />
                  <p v-if="isFieldReadonly('enterpriseTaxNumber')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('taxpayerNumber')" :xs="24" :md="6">
                <a-form-item label="纳税人识别号" name="taxpayerNumber">
                  <a-input
                    v-model:value="draft.taxpayerNumber"
                    :disabled="isFieldReadonly('taxpayerNumber') || saving"
                    :maxlength="100"
                    allow-clear
                  />
                  <p v-if="isFieldReadonly('taxpayerNumber')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('vatRegNumber')" :xs="24" :md="6">
                <a-form-item label="增值税登记号" name="vatRegNumber">
                  <a-input v-model:value="draft.vatRegNumber" :disabled="isFieldReadonly('vatRegNumber') || saving" :maxlength="50" allow-clear />
                  <p v-if="isFieldReadonly('vatRegNumber')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('trade')" :xs="24" :md="6">
                <a-form-item label="贸易条件" name="trade">
                  <DictSelect
                    v-model:value="draft.trade"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.TRADE"
                    width="100%"
                    :placeholder="isFieldReadonly('trade') ? '—' : undefined"
                    :disabled="isFieldReadonly('trade') || saving"
                  />
                  <p v-if="isFieldReadonly('trade')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('payTaxType')" :xs="24" :md="6">
                <a-form-item label="纳税类型" name="payTaxType">
                  <DictSelect
                    v-model:value="draft.payTaxType"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.PAY_TAX_TYPE"
                    width="100%"
                    :placeholder="isFieldReadonly('payTaxType') ? '—' : undefined"
                    :disabled="isFieldReadonly('payTaxType') || saving"
                  />
                  <p v-if="isFieldReadonly('payTaxType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('taxCreditEvaluation')" :xs="24" :md="6">
                <a-form-item label="纳税信用评估" name="taxCreditEvaluation">
                  <a-select
                    v-model:value="draft.taxCreditEvaluation"
                    :options="taxCreditOptions"
                    :disabled="isFieldReadonly('taxCreditEvaluation') || saving"
                    allow-clear
                    :placeholder="isFieldReadonly('taxCreditEvaluation') ? '—' : '请选择等级'"
                  />
                  <p v-if="isFieldReadonly('taxCreditEvaluation')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('cspVsPsConsistency')" :xs="24" :md="6">
                <a-form-item label="签约主体与场地一致" name="cspVsPsConsistency">
                  <a-switch
                    :checked="draft.cspVsPsConsistency === 1"
                    :disabled="isFieldReadonly('cspVsPsConsistency') || saving"
                    @change="(checked: boolean) => (draft.cspVsPsConsistency = checked ? 1 : 0)"
                  />
                  <p v-if="isFieldReadonly('cspVsPsConsistency')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>

            </div>
            <div v-if="visibleSections.assessment" class="form-section-card">
              <div class="form-section-title">评估、角色与备用信息</div>
            <a-row :gutter="16">
              <a-col v-if="canView('isSpecify')" :xs="24" :md="6">
                <a-form-item label="是否指定评估" name="isSpecify">
                  <DictSelect
                    v-model:value="draft.isSpecify"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.IS_SPECIFY"
                    width="100%"
                    :placeholder="isFieldReadonly('isSpecify') ? '—' : undefined"
                    :disabled="isFieldReadonly('isSpecify') || saving"
                  />
                  <p v-if="isFieldReadonly('isSpecify')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('developmentCapability')" :xs="24" :md="6">
                <a-form-item label="开发能力" name="developmentCapability">
                  <DictSelect
                    v-model:value="draft.developmentCapability"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.DEV_CAP"
                    width="100%"
                    :placeholder="isFieldReadonly('developmentCapability') ? '—' : undefined"
                    :disabled="isFieldReadonly('developmentCapability') || saving"
                  />
                  <p v-if="isFieldReadonly('developmentCapability')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('cooperationDegree')" :xs="24" :md="6">
                <a-form-item label="配合度" name="cooperationDegree">
                  <DictSelect
                    v-model:value="draft.cooperationDegree"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.COOP_DEGREE"
                    width="100%"
                    :placeholder="isFieldReadonly('cooperationDegree') ? '—' : undefined"
                    :disabled="isFieldReadonly('cooperationDegree') || saving"
                  />
                  <p v-if="isFieldReadonly('cooperationDegree')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('grade')" :xs="24" :md="6">
                <a-form-item label="供应商等级" name="grade">
                  <DictSelect
                    v-model:value="draft.grade"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.GRADE"
                    width="100%"
                    :placeholder="isFieldReadonly('grade') ? '—' : undefined"
                    :disabled="isFieldReadonly('grade') || saving"
                  />
                  <p v-if="isFieldReadonly('grade')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('qualityGrade')" :xs="24" :md="8">
                <a-form-item label="品质等级" name="qualityGrade">
                  <DictSelect
                    v-model:value="draft.qualityGrade"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.QUALITY_GRADE"
                    mode="multiple"
                    width="100%"
                    :placeholder="isFieldReadonly('qualityGrade') ? '—' : undefined"
                    :disabled="isFieldReadonly('qualityGrade') || saving"
                  />
                  <p v-if="isFieldReadonly('qualityGrade')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('priceTier')" :xs="24" :md="8">
                <a-form-item label="价格档位" name="priceTier">
                  <DictSelect
                    v-model:value="draft.priceTier"
                    :dict-code="PARTNER_SUPPLIER_DICT_CODE.PRICE_TIER"
                    mode="multiple"
                    width="100%"
                    :placeholder="isFieldReadonly('priceTier') ? '—' : undefined"
                    :disabled="isFieldReadonly('priceTier') || saving"
                  />
                  <p v-if="isFieldReadonly('priceTier')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('score')" :xs="24" :md="8">
                <a-form-item label="评估评分" name="score">
                  <a-input-number
                    v-model:value="draft.score"
                    string-mode
                    :min="'0'"
                    :formatter="decimalInput"
                    :precision="2"
                    :disabled="isFieldReadonly('score') || saving"
                    style="width: 100%"
                  />
                  <p v-if="isFieldReadonly('score')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('pcRoleIds')" :xs="24" :md="12">
                <a-form-item label="电脑端角色" name="pcRoleIds">
                  <a-select
                    v-if="canLoadRoleOptions"
                    v-model:value="draft.pcRoleIds"
                    mode="multiple"
                    allow-clear
                    :options="roleOptions"
                    :loading="rolesLoading"
                    :disabled="isFieldReadonly('pcRoleIds') || saving || detailLoading"
                    @dropdown-visible-change="loadRoles"
                    :placeholder="isFieldReadonly('pcRoleIds') ? '—' : '请选择电脑端角色'"
                  />
                  <span v-else class="readonly-text-value">{{ pcRoleDisplayText }}</span>
                  <p v-if="isFieldReadonly('pcRoleIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('extendStr1')" :xs="24" :md="4">
                <a-form-item label="备用字段 1" name="extendStr1">
                  <a-input v-model:value="draft.extendStr1" :disabled="isFieldReadonly('extendStr1') || saving" :maxlength="255" allow-clear />
                  <p v-if="isFieldReadonly('extendStr1')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('extendStr2')" :xs="24" :md="4">
                <a-form-item label="备用字段 2" name="extendStr2">
                  <a-input v-model:value="draft.extendStr2" :disabled="isFieldReadonly('extendStr2') || saving" :maxlength="255" allow-clear />
                  <p v-if="isFieldReadonly('extendStr2')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('extendStr3')" :xs="24" :md="4">
                <a-form-item label="备用字段 3" name="extendStr3">
                  <a-input v-model:value="draft.extendStr3" :disabled="isFieldReadonly('extendStr3') || saving" :maxlength="255" allow-clear />
                  <p v-if="isFieldReadonly('extendStr3')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('remark')" :xs="24" :md="24">
                <a-form-item label="备注" name="remark">
                  <a-textarea v-model:value="draft.remark" :rows="2" :maxlength="500" :disabled="isFieldReadonly('remark') || saving" />
                  <p v-if="isFieldReadonly('remark')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>

            </div>
            <div v-if="visibleSections.media" class="form-section-card">
              <div class="form-section-title">图片与基本信息主附件</div>
            <a-row :gutter="16">
              <a-col v-if="canView('imageFileId1')" :xs="24" :md="6">
                <a-form-item label="图片一">
                  <FileUpload
                    list-type="picture-card"
                    button-text="上传图片一"
                    accept=".jpg,.jpeg,.png,.webp,.gif"
                    :max-upload-size="1"
                    :folder="PARTNER_ARCHIVE_FOLDER"
                    :business-id="original?.id ? String(original.id) : undefined"
                    :disabled="isFieldReadonly('imageFileId1') || saving"
                    :default-file-list="imageFileList1"
                    @change="(files: UploadedItem[]) => handleSingleFileChange('imageFileId1', files)"
                  />
                  <p v-if="isFieldReadonly('imageFileId1')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('imageFileId2')" :xs="24" :md="6">
                <a-form-item label="图片二">
                  <FileUpload
                    list-type="picture-card"
                    button-text="上传图片二"
                    accept=".jpg,.jpeg,.png,.webp,.gif"
                    :max-upload-size="1"
                    :folder="PARTNER_ARCHIVE_FOLDER"
                    :business-id="original?.id ? String(original.id) : undefined"
                    :disabled="isFieldReadonly('imageFileId2') || saving"
                    :default-file-list="imageFileList2"
                    @change="(files: UploadedItem[]) => handleSingleFileChange('imageFileId2', files)"
                  />
                  <p v-if="isFieldReadonly('imageFileId2')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('imageFileId3')" :xs="24" :md="6">
                <a-form-item label="图片三">
                  <FileUpload
                    list-type="picture-card"
                    button-text="上传图片三"
                    accept=".jpg,.jpeg,.png,.webp,.gif"
                    :max-upload-size="1"
                    :folder="PARTNER_ARCHIVE_FOLDER"
                    :business-id="original?.id ? String(original.id) : undefined"
                    :disabled="isFieldReadonly('imageFileId3') || saving"
                    :default-file-list="imageFileList3"
                    @change="(files: UploadedItem[]) => handleSingleFileChange('imageFileId3', files)"
                  />
                  <p v-if="isFieldReadonly('imageFileId3')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('attachmentFileId')" :xs="24" :md="6">
                <a-form-item label="基本信息主附件">
                  <FileUpload
                    list-type="text"
                    button-text="上传主附件"
                    :max-upload-size="1"
                    :folder="PARTNER_ARCHIVE_FOLDER"
                    :business-id="original?.id ? String(original.id) : undefined"
                    :disabled="isFieldReadonly('attachmentFileId') || saving"
                    :default-file-list="attachmentFileList"
                    @change="(files: UploadedItem[]) => handleSingleFileChange('attachmentFileId', files)"
                  />
                  <p v-if="isFieldReadonly('attachmentFileId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>

            </div>
            <InlineFields :unsaved="dirty" v-if="!detailLoading" :disabled="formReadonly || saving || refreshingChild || !!blockedReason || submitBlocked" />
            <div v-if="original && visibleSections.status" class="form-section-card">
              <div class="form-section-title">审核与系统状态（只读）</div>
              <a-descriptions bordered size="small" :column="{ xs: 1, sm: 2, lg: 3 }">
                <a-descriptions-item v-if="canView('status')" label="启停状态">
                  {{ original.status === 1 ? '启用' : '停用' }}
                  <EnumTag v-if="original.externalMode" enum-name="PARTNER_SUPPLIER_EXTERNAL_MODE_ENUM" :value="original.externalMode" />
                </a-descriptions-item>
                <a-descriptions-item v-if="canView('checkState')" label="普通审核">
                  {{ original.checkState === 1 ? '已审核' : '未审核' }}
                  <span v-if="canView('checkBy') && original.checkByName">（{{ original.checkByName }}）</span>
                </a-descriptions-item>
                <a-descriptions-item v-if="canView('financeState')" label="财务审核">
                  {{ original.financeState === 1 ? '已审核' : '未审核' }}
                  <span v-if="canView('financeName') && original.financeName">（{{ original.financeName }}）</span>
                </a-descriptions-item>
                <a-descriptions-item v-if="canView('filesState')" label="附件审核">
                  {{ original.filesState === 1 ? '已审核' : '未审核' }}
                  <span v-if="canView('filesName') && original.filesName">（{{ original.filesName }}）</span>
                </a-descriptions-item>
                <a-descriptions-item v-if="canView('createTime')" label="创建时间">
                  {{ original.createTime || '—' }}
                </a-descriptions-item>
                <a-descriptions-item v-if="canView('updateTime')" label="更新时间">
                  {{ original.updateTime || '—' }}
                </a-descriptions-item>
              </a-descriptions>
            </div>
          </a-form>
        </a-tab-pane>

        <a-tab-pane
          v-if="original?.id && userStore.hasPermission('partner:supplieraddress:query') && userStore.hasPermission('partner:supplier:query')
            && userStore.canViewField('partnerSupplierAddress','supplierId') && canView('name')"
          key="addresses" tab="供应商地址"
        >
          <DeliveryList v-if="open" :key="original.id" resource="partnerSupplierAddress" :supplier-id="original.id"
            :supplier-label="original.name || undefined" :block-create="archiveReadonly" />
        </a-tab-pane>

        <a-tab-pane v-if="userStore.hasPermission('partner:supplier:accountQuery')" key="accounts" tab="收款账户">
          <AccountList
            ref="accountManageRef"
            archive-type="supplier"
            mode="manage"
            :readonly="saving || refreshingChild || submitBlocked"
            :archive-id="original?.id ?? null"
            :archive-version="original?.version"
            :extension-version="original?.extensionVersion"
            @updated="handleSubResourceUpdated"
          />
        </a-tab-pane>

        <a-tab-pane v-if="open && original?.id && userStore.hasPermission('srm:relation:query') && userStore.canViewField('srmRelation','archiveId')" key="relations" tab="供货分类">
          <ArchiveRelations :key="original.id" :archive-id="original.id" archive-type="SUPPLIER" :supply-blocked="supplyBlocked"
            :external-managed="original.externalManaged" @changed="primaryRelation?.refresh()"/>
        </a-tab-pane>
        <a-tab-pane v-if="open && original?.id && canViewSupplyItems" key="materials" tab="供货物料">
          <SupplierMaterials :key="original.id" :archive-id="original.id" :archive-name="original.name ?? undefined"
            :block-create="archiveReadonly" :supplier-type="canView('supplierType') ? original.supplierType : undefined" />
        </a-tab-pane>
        <a-tab-pane v-if="open && original?.id && userStore.hasPermission('srm:score:query') && userStore.canViewField('srmScore', 'archiveId')" key="scores" tab="分类评分">
          <ArchiveScores @changed="primaryRelation?.refresh()" :key="original.id" :archive-id="original.id" archive-type="SUPPLIER" :supply-blocked="supplyBlocked" />
        </a-tab-pane>
        <a-tab-pane v-if="open && original?.id && userStore.hasPermission('srm:review:query') && userStore.canViewField('srmReview', 'archiveId') && canView('name')" key="reviews" tab="评估任务">
          <ArchiveReviews :key="original.id" :archive-id="original.id" :supply-blocked="supplyBlocked" />
        </a-tab-pane>
        <a-tab-pane v-if="open && original?.id && userStore.hasPermission('srm:profile:query')" key="changes" tab="变更记录">
          <ArchiveChanges :key="original.id" :archive-id="original.id" :archive-type="1"/>
        </a-tab-pane>
        <a-tab-pane v-if="userStore.hasPermission('partner:supplier:logQuery')" key="logs" tab="操作日志">
          <ArchiveLog archive-type="supplier" :archive-id="original?.id ?? null" />
        </a-tab-pane>

        <a-tab-pane v-if="userStore.hasPermission('partner:supplier:attachmentList') && userStore.hasPermission('partner:supplier:attachmentQuery')" key="attachments" tab="附件列表">
          <SupplierAttachments
            ref="attachmentsRef"
            :capture-scroll="captureChildScroll"
            :parent-busy="saving || refreshingChild || submitBlocked"
            :archive-id="original?.id ?? null"
            :archive-version="original?.version"
            :extension-version="original?.extensionVersion"
            :files-state="original?.filesState"
            :writable="original?.attachmentWritable"
            :files-name="original?.filesName"
            :files-time="original?.filesTime"
            @updated="handleSubResourceUpdated"
          />
        </a-tab-pane>

        <a-tab-pane v-if="userStore.hasPermission('partner:supplier:payTypeQuery')" key="payTypes" tab="付款方式">
          <SupplierPayTypes
            ref="payTypesRef"
            :capture-scroll="captureChildScroll"
            :parent-busy="saving || refreshingChild || submitBlocked"
            :archive-id="original?.id ?? null"
            :archive-version="original?.version"
            :extension-version="original?.extensionVersion"
            :readonly="payTypeReadonly"
            :readonly-reason="payTypeReadonlyReason"
            @updated="handleSubResourceUpdated"
          />
        </a-tab-pane>
      </a-tabs>

      <!-- 本档收款账户选择器：仅在基本信息双击开户行或点“更多”触发，严格仅带回 bankName1 -->
      <AccountList
        ref="accountPickerRef"
        archive-type="supplier"
        mode="select"
        :archive-id="original?.id ?? null"
        :archive-editable="!formReadonly"
        @select-bank-name="handlePickedBankName"
      />
      <ProfileForm v-if="canChangeSupplyType" ref="profileForm" @reload-list="refreshSupplyType" />
    </a-spin>

    <template #footer>
      <div class="supplier-form-footer">
        <a-space>
          <a-button :disabled="saving || refreshingChild" @click="requestClose">{{ dirty ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="activeTab === 'basic' && hasWritableBasic && !blockedReason"
            type="primary"
            :loading="saving"
            :disabled="submitBlocked || detailLoading || refreshingChild || childrenBusy || !extra.ready.value || (!!original && !basicDirty)"
            data-design-button="保存" @click="handleSaveBasic"
          >
            保存
          </a-button>
        </a-space>
      </div>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import ArchiveOption from '/@/components/business/partner/archive-option.vue';
  import { useCategoryOptions } from '/@/components/business/partner/archive-options';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ArchiveValues from '/@/components/business/partner/archive-values.vue';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { supplierCodeIssue } from '/@/api/business/srm/profile/profile-model';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { usePartnerBasic } from '../basic-references';
  import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
  import { partnerRequest } from '/@/components/business/partner-options';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { decimalInput } from '/@/lib/decimal';
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import ArchiveLog from '/@/views/business/partner/archive/components/archive-log.vue';
  import DeliveryList from '/@/components/business/delivery/list.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import AccountList from '/@/views/business/partner/account/list.vue';
  import { useArchiveRoleOptions } from '/@/views/business/partner/archive/role-options';
  import { archiveDraftChanges, matchesArchive, savedArchive } from '/@/views/business/partner/archive/child-refresh';
  import { savedKey, type ArchivePanel } from '../archive/saved-record';
  import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
  import {
    externalActivationIssue,
    externalSupplierNotice,
    type DecimalFieldValue,
    type PartnerConfigurationVO,
    type PartnerContactModel,
    type PartnerSupplierAddDTO,
    type PartnerSupplierUpdateDTO,
    type PartnerSupplierVO,
  } from '/@/api/business/partner/supplier/supplier-model';
  import { buildCategoryTree, formatCategoryLabel, type PartnerCategoryVO } from '/@/api/business/partner/category/category-model';
  import {
    PARTNER_SUPPLIER_AUDIT_STATE_ENUM,
    PARTNER_SUPPLIER_BIND_TYPE_ENUM,
    PARTNER_SUPPLIER_BIND_TYPE_OPTIONS,
    PARTNER_SUPPLIER_DICT_CODE,
    PARTNER_SUPPLIER_TAX_CREDIT_OPTIONS,
    PARTNER_SUPPLIER_TYPE_ENUM,
    PARTNER_SUPPLIER_TYPE_OPTIONS,
  } from '/@/constants/business/partner/supplier/supplier-const';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { canSelectSubject } from '/@/components/business/delivery/linked-archive';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import SupplierAttachments from './components/attachments.vue';
  import SupplierPayTypes from './components/pay-types.vue';

  interface UploadedItem {
    id?: Id;
    fileId?: Id;
    fileKey?: string;
    fileName?: string;
  }

  interface SupplierFormDraft {
    code: string;
    externalCode: string;
    name: string;
    shortName: string;
    supplierType: number | undefined;
    supplierCategory: string | undefined;
    categoryIds: Id[];
    sortOrder: number | null;
    nameTw: string;
    nameEn: string;
    nameVi: string;
    nameJa: string;
    email: string;
    contactName: string;
    contactPhone: string;
    contactEmail: string;
    contactPosition: string;
    contactRemark: string;
    otherContacts: PartnerContactModel[];
    address: string;
    otherAddress: string;
    wechat: string;
    qq: string;
    creditCode: string;
    fax: string;
    purchasePeriod: DecimalFieldValue;
    deliveryType: string | undefined;
    deliveryCycle: string;
    minimumOrderQuantity: string;
    placeOrigin: string;
    isSpecified: number;
    isProviderBarcode: number;
    bindType: number | undefined;
    payee: string;
    bankName1: string;
    bankCode: string;
    bankNumber: string;
    bankAccount1: string;
    bankAccount2: string;
    alipayAccount: string;
    payUnit: string;
    covenantId: Id | undefined;
    voucherSubjectId: Id | undefined;
    currencyId: Id | undefined;
    exchangeRate: string | null;
    orderCompanyIds: Id[];
    countryId: Id | undefined;
    payTypeId: Id | undefined;
    discountRate: DecimalFieldValue;
    invoiceTypeId: Id | undefined;
    invoiceTax: DecimalFieldValue;
    isInvoice: number;
    taxRate: DecimalFieldValue;
    enterpriseTaxNumber: string;
    taxpayerNumber: string;
    vatRegNumber: string;
    trade: string | undefined;
    payTaxType: string | undefined;
    taxCreditEvaluation: string | undefined;
    cspVsPsConsistency: number;
    isSpecify: string | undefined;
    developmentCapability: string | undefined;
    cooperationDegree: string | undefined;
    qualityGrade: string[];
    priceTier: string[];
    score: DecimalFieldValue;
    grade: string | undefined;
    imageFileId1: Id | null;
    imageFileId2: Id | null;
    imageFileId3: Id | null;
    attachmentFileId: Id | null;
    pcRoleIds: Id[];
    extendStr1: string;
    extendStr2: string;
    extendStr3: string;
    remark: string;
  }

  const RESOURCE_CODE = 'partnerSupplier';
  const PARTNER_ARCHIVE_FOLDER = FILE_FOLDER_TYPE_ENUM.PARTNER_ARCHIVE.value;
  /** 对齐 RoleController.queryList 的操作权限集合，无权时不请求候选角色接口 */
  const ROLE_LIST_PERMISSIONS = [
    'system:role:query',
    'system:role:add',
    'system:role:update',
    'system:role:delete',
    'system:role:menu:update',
    'system:role:dataScope:update',
    'system:role:field:update',
    'system:role:user:add',
    'system:role:user:delete',
    'system:role:user:batch:delete',
    'system:user:add',
    'system:user:update',
  ] as const;

  const submitBlocked = ref(false);
  const savedLocked = ref(false);
  const panelRef = shallowRef<ArchivePanel>();
  const submitBlockMessage = ref('');

  const props = defineProps<{
    configuration: PartnerConfigurationVO;
    categories: PartnerCategoryVO[];
    navigation?: { previous?: () => void; next?: () => void };
  }>();

  const emit = defineEmits<{
    reloadList: [savedId?: Id];
  }>();

  const PrimaryRelation = defineAsyncComponent(() => import('/@/views/business/srm/profile/components/primary-relation.vue'));
  const primaryRelation = ref<{ refresh: () => void }>();
  const ArchiveRelations = defineAsyncComponent(() => import('/@/views/business/srm/relation/list.vue'));
  const SupplierMaterials = defineAsyncComponent(() => import('/@/views/business/material/item/components/supplier-materials.vue'));
  const ArchiveScores = defineAsyncComponent(() => import('/@/views/business/srm/score/components/archive-scores.vue'));
  const ArchiveReviews = defineAsyncComponent(() => import('/@/views/business/srm/review/list.vue'));
  const ArchiveChanges = defineAsyncComponent(() => import('/@/views/business/srm/profile/list.vue'));
  const ProfileForm = defineAsyncComponent(() => import('/@/views/business/srm/profile/form.vue'));
  const profileForm = ref<InstanceType<typeof ProfileForm>>();
  const userStore = useUserStore();
  const canViewSupplyItems = computed(() => userStore.hasPermission('partner:supplier:query') && canView('name') && (
    (userStore.hasPermission('material:item:query') && userStore.canViewField('materialItem', 'supplierName')) ||
    (userStore.hasPermission('material:accessory:query') && userStore.canViewField('materialAccessory', 'supplierName'))
  ));
  const open = ref(false);
  const activeTab = ref('basic');
  const detailLoading = ref(false);
  const refreshingChild = ref(false);
  const saving = ref(false);
  const original = shallowRef<PartnerSupplierVO | null>(null);
  const extra = useInlineFields('partnerSupplier');
  const baselineJson = ref('');
  const contactsDirty = ref(false);
  const formRef = ref<{ validate: () => Promise<void>; clearValidate: () => void }>();

  const accountPickerRef = ref<{
    showSelectModal: (options?: { archiveId?: Id | null; archiveEditable?: boolean }) => void;
    canOpenSupplierAccountPicker: (archiveId?: Id | null, archiveEditable?: boolean) => boolean;
  }>();
  const accountManageRef = ref<{ requestClose: () => Promise<boolean> }>();
  const payTypesRef = ref<{ hasDirtyChanges?: boolean; busy?: boolean }>();
  const attachmentsRef = ref<{ hasDirtyChanges?: boolean; busy?: boolean }>();
  const childrenBusy = computed(() => Boolean(payTypesRef.value?.busy || attachmentsRef.value?.busy));
  const captureChildScroll = () => panelRef.value?.captureScroll?.();

  const imageFileList1 = ref<UploadedItem[]>([]);
  const imageFileList2 = ref<UploadedItem[]>([]);
  const imageFileList3 = ref<UploadedItem[]>([]);
  const attachmentFileList = ref<UploadedItem[]>([]);

  let detailSeq = 0;
  let mounted = true;

  const supplierTypeOptions = PARTNER_SUPPLIER_TYPE_OPTIONS.map((item) => ({ label: item.desc, value: item.value }));
  const bindTypeOptions = PARTNER_SUPPLIER_BIND_TYPE_OPTIONS.map((item) => ({ label: item.desc, value: item.value }));
  const taxCreditOptions = PARTNER_SUPPLIER_TAX_CREDIT_OPTIONS.map((item) => ({ label: item.desc, value: item.value }));
  const categoryTreeOptions = computed(() =>
    buildCategoryTree(
      props.categories,
      (row) =>
        formatCategoryLabel(
          row,
          userStore.canViewField('partnerSupplierCategory', 'code'),
          userStore.canViewField('partnerSupplierCategory', 'name')
        ),
      userStore.canViewField('partnerSupplierCategory', 'parentId')
    )
  );

  function createEmptyDraft(): SupplierFormDraft {
    return {
      code: '',
      externalCode: '',
      name: '',
      shortName: '',
      supplierType: PARTNER_SUPPLIER_TYPE_ENUM.FABRIC.value,
      supplierCategory: undefined,
      categoryIds: [],
      sortOrder: null,
      nameTw: '',
      nameEn: '',
      nameVi: '',
      nameJa: '',
      email: '',
      contactName: '',
      contactPhone: '',
      contactEmail: '',
      contactPosition: '',
      contactRemark: '',
      otherContacts: [],
      address: '',
      otherAddress: '',
      wechat: '',
      qq: '',
      creditCode: '',
      fax: '',
      purchasePeriod: null,
      deliveryType: undefined,
      deliveryCycle: '',
      minimumOrderQuantity: '',
      placeOrigin: '',
      isSpecified: 0,
      isProviderBarcode: 0,
      bindType: undefined,
      payee: '',
      bankName1: '',
      bankCode: '',
      bankNumber: '',
      bankAccount1: '',
      bankAccount2: '',
      alipayAccount: '',
      payUnit: '',
      covenantId: undefined,
      voucherSubjectId: undefined,
      currencyId: undefined,
      exchangeRate: null,
      orderCompanyIds: [],
      countryId: undefined,
      payTypeId: undefined,
      discountRate: null,
      invoiceTypeId: undefined,
      invoiceTax: null,
      isInvoice: 0,
      taxRate: null,
      enterpriseTaxNumber: '',
      taxpayerNumber: '',
      vatRegNumber: '',
      trade: undefined,
      payTaxType: undefined,
      taxCreditEvaluation: undefined,
      cspVsPsConsistency: 0,
      isSpecify: undefined,
      developmentCapability: undefined,
      cooperationDegree: undefined,
      qualityGrade: [],
      priceTier: [],
      score: null,
      grade: undefined,
      imageFileId1: null,
      imageFileId2: null,
      imageFileId3: null,
      attachmentFileId: null,
      pcRoleIds: [],
      extendStr1: '',
      extendStr2: '',
      extendStr3: '',
      remark: '',
    };
  }

  const draft = reactive<SupplierFormDraft>(createEmptyDraft());

  // 核准范围只约束供货业务。主档、账户和附件分别沿用各自的授权与审核状态。
  const archiveReadonly = computed(() => {
    const row = original.value;
    if (!row || (!row.externalManaged && !row.externalMode)) return false;
    return !canView('status') || row.status !== 1 || !!externalActivationIssue(row);
  });
  // 已有组合和任务沿用各自的权限。只在明确不具备供货资格时限制生效操作，状态不可见时交由业务接口复核。
  const supplyBlocked = computed(() => {
    const row = original.value;
    return !!row && canView('status') && (row.status === 0 || !!externalActivationIssue(row));
  });
  const isNormalApproved = computed(() => canView('checkState') && original.value?.checkState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value);
  const canCreate = computed(() => userStore.hasPermission('partner:supplier:create'));
  const canUpdate = computed(() => userStore.hasPermission('partner:supplier:update'));
  const canDetail = computed(() => userStore.hasPermission('partner:supplier:detail'));
  const canRename = computed(() => userStore.hasPermission('partner:supplier:rename'));
  const hasRoleQueryPermission = computed(() => ROLE_LIST_PERMISSIONS.some((code) => userStore.hasPermission(code)));

  const formReadonly = computed(() => {
    if (savedLocked.value) return true;
    if (!original.value) return !canCreate.value;
    return !canUpdate.value || original.value.basicWritable !== true || isNormalApproved.value;
  });
  // 付款方式使用独立操作权。状态未授权时只依据服务端可办性，不能由可办性反推并展示审核状态。
  const payTypeReadonly = computed(() => original.value?.payTypeWritable !== true || isNormalApproved.value);
  const payTypeReadonlyReason = computed(() => {
    if (!original.value || !payTypeReadonly.value || !userStore.hasPermission('partner:supplier:payTypeUpdate')) return '';
    return isNormalApproved.value ? '供应商已审核，请先撤销普通审核再修改付款方式。' : '当前付款方式仅供查看。';
  });
  const admitted = computed(() =>
    original.value?.admitted === true && userStore.hasPermission('srm:profile:query') &&
    userStore.canViewField('srmProfile', 'archiveType') && userStore.canViewField('srmProfile', 'admitted')
  );
  const canChangeSupplyType = computed(() =>
    admitted.value && original.value?.supplierTypeChangeAllowed === true && !formReadonly.value && canDetail.value &&
    userStore.hasPermission('partner:supplier:query') &&
    userStore.hasPermission('srm:profile:change') && canView('supplierType') && userStore.canEditField(RESOURCE_CODE, 'supplierType') &&
    userStore.canViewField('srmProfile', 'supplyType') && userStore.canEditField('srmProfile', 'supplyType') &&
    ['action', 'reason'].every((key) => userStore.canViewField('srmProfileChange', key) && userStore.canEditField('srmProfileChangeCreate', key))
  );
  const supplyTypeHint = computed(() => {
    if (admitted.value) return original.value?.supplierTypeChangeAllowed === false
      ? '当前档案暂不能办理供货类型变更' : '已准入，需供货类型和资料变更权限';
    return original.value?.supplierTypeWritable === false ? '当前档案不能直接修改供货类型' : '【无修改权限】';
  });

  // 已准入的类型和供货分类共用同一份变更申请，不能拆为两次独立保存。
  async function changeSupplyType() {
    if (!original.value || !canChangeSupplyType.value || dirty.value || saving.value || detailLoading.value || submitBlocked.value) return;
    await profileForm.value?.showModal(1, 'CHANGE', [original.value.id]);
  }

  // 变更申请普通保存后仍留在子窗。关闭时只合并一次同一档案的最新资料，避免卸载子窗。
  let profileRefreshId: Id | undefined;
  async function refreshSupplyType() {
    if (!open.value || !original.value || !canDetail.value) return;
    if (profileForm.value?.open) {
      profileRefreshId = original.value.id;
      return;
    }
    const id = original.value.id;
    profileRefreshId = undefined;
    await handleSubResourceUpdated();
    if (open.value && original.value?.id === id && canDetail.value) await primaryRelation.value?.refresh();
  }
  watch(() => profileForm.value?.open, (visible) => {
    if (!visible && profileRefreshId && profileRefreshId === original.value?.id) void refreshSupplyType();
  });

  const canLoadRoleOptions = computed(() => canView('pcRoleIds') && canEdit('pcRoleIds') && hasRoleQueryPermission.value);
  const { roleOptions, rolesLoading, loadRoles, resetRoles } = useArchiveRoleOptions(open, () => canLoadRoleOptions.value);
  const pcRoleDisplayText = computed(() => {
    const names = original.value?.pcRoleNames;
    if (names && names.length) return names.join('、');
    return '—';
  });

  const readonlyBanner = computed(() => {
    if (!original.value) return '';
    if (!canUpdate.value) return '当前账号无供应商修改权限，基本资料仅供查看。';
    if (isNormalApproved.value) return '供应商已审核，请先撤销普通审核再修改基本资料与付款方式。';
    if (original.value.basicWritable !== true) return '当前基本资料仅供查看。';
    return '';
  });
  const formNotice = computed(() => {
    const row = original.value;
    if (!row) return '';
    return readonlyBanner.value + externalSupplierNotice(row, canView('status'));
  });

  /** 新建时集中校验全部新建必填字段修改权（名称、供货类型），缺任一权限在弹窗顶部提示并禁用保存 */
  const blockedReason = computed(() => {
    if (original.value) return '';
    if (!canCreate.value) return '缺少供应商新建操作权限';
    const missing: string[] = [];
    if (!userStore.canEditField(RESOURCE_CODE, 'name')) missing.push('供应商名称');
    if (!userStore.canEditField(RESOURCE_CODE, 'supplierType')) missing.push('供货类型');
    return missing.length ? `缺少新建必填字段修改权限（${missing.join('、')}），无法保存` : '';
  });

  const canSubmitBasic = computed(() => !formReadonly.value && !blockedReason.value && !submitBlocked.value && !refreshingChild.value);

  /** 基本信息双击开户行/点“更多”仅在已保存、可编辑、且具备收款账户查询权与 bankName1 修改权时开放 */
  const canShowAccountPickerButton = computed(() => {
    if (!original.value?.id || formReadonly.value) return false;
    return (
      userStore.hasPermission('partner:supplier:accountQuery') &&
      userStore.canEditField(RESOURCE_CODE, 'bankName1') &&
      userStore.canViewField('partnerAccount', 'bankName')
    );
  });

  // 付款方式和附件使用独立保存，不能仅因子表有改动就启用主档保存。
  const basicDirty = computed(() => JSON.stringify(draft) !== baselineJson.value || extra.dirty.value);
  const childrenDirty = computed(() => Boolean(payTypesRef.value?.hasDirtyChanges || attachmentsRef.value?.hasDirtyChanges));
  const dirty = computed(() => {
    if (!open.value) return false;
    return (!savedLocked.value && basicDirty.value) || childrenDirty.value;
  });

  function canView(field: string): boolean {
    return userStore.canViewField(RESOURCE_CODE, field);
  }

  function canEdit(field: string): boolean {
    if (original.value) {
      if (field === 'code' && (admitted.value || original.value.codeWritable !== true)) return false;
      if (field === 'supplierType' && (admitted.value || original.value.supplierTypeWritable !== true)) return false;
    }
    if (field === 'voucherSubjectId' && (!canView(field) || !subjectSource.value)) return false;
    if (field === 'covenantId' || field === 'currencyId' || field === 'exchangeRate') return !formReadonly.value && referenceWritable(field);
    const separateCreate = field === 'voucherSubjectId';
    return !formReadonly.value && userStore.canEditField(separateCreate && !original.value ? 'partnerSupplierCreate' : RESOURCE_CODE, field);
  }

  const subjectSource = computed(() => canSelectSubject(userStore));
  watch(() => canEdit('voucherSubjectId'), (allowed) => {
    if (!allowed && open.value) draft.voucherSubjectId = original.value?.voucherSubjectId ?? undefined;
  }, { flush: 'sync' });
  const basicReferences = computed(() => open.value && activeTab.value === 'basic' && userStore.hasPermission('partner:supplier:query'));
  const { opened: categoryOpen, allowed: showCategory, describe: categoryText } = useCategoryOptions(
    () => 'partnerSupplierCategory', () => categoryTreeOptions.value, () => basicReferences.value && canView('categoryIds')
  );
  const { referenceWritable, covenantSource, companySource, currencySource, regionSource, rateSource, selectMoney, seedCurrency, loadingRate } = usePartnerBasic(
    RESOURCE_CODE,
    () => draft,
    () => !formReadonly.value && open.value,
    () => detailSeq,
    () => original.value
  );
  function browsePartner(field: 'currencyId' | 'covenantId') {
    if (!basicReferences.value || saving.value || refreshingChild.value || formReadonly.value || !canEdit(field) ||
        detailLoading.value || !canSubmitBasic.value) return;
    return partnerRequest(RESOURCE_CODE, field, !original.value);
  }
  function choosePartner(field: 'currencyId' | 'covenantId', id: Id) {
    if (!browsePartner(field) || draft[field] === id) return;
    draft[field] = id;
    if (field === 'currencyId') void selectMoney(id);
  }
  // 分组沿用具体字段的可见条件，关联字段还需具备来源查看权。
  const matchingSections = (matches: (field: string) => boolean) => ({
    basic: ['code', 'externalCode', 'supplierType', 'name', 'shortName', 'supplierCategory', 'categoryIds', 'sortOrder'].some(matches) ||
      (props.configuration.useIntl && ['nameTw', 'nameEn', 'nameVi', 'nameJa'].some(matches)),
    contact: ['contactName', 'contactPhone', 'contactEmail', 'contactPosition', 'contactRemark', 'email',
      'address', 'otherAddress', 'wechat', 'qq', 'creditCode', 'fax', 'otherContactSlot'].some(matches),
    purchase: ['purchasePeriod', 'deliveryType', 'deliveryCycle', 'minimumOrderQuantity', 'placeOrigin',
      'isSpecified', 'isProviderBarcode', 'bindType'].some(matches),
    finance: ['bankName1', 'payee', 'payUnit', 'bankCode', 'bankNumber', 'bankAccount1', 'bankAccount2', 'alipayAccount',
      'payTypeId', 'discountRate', 'invoiceTypeId', 'isInvoice', 'taxRate', 'invoiceTax', 'enterpriseTaxNumber',
      'taxpayerNumber', 'vatRegNumber', 'trade', 'payTaxType', 'taxCreditEvaluation', 'cspVsPsConsistency'].some(matches) ||
      (matches('covenantId') && covenantSource.value) || (matches('voucherSubjectId') && subjectSource.value) ||
      (matches('currencyId') && currencySource.value) || (matches('exchangeRate') && rateSource.value) ||
      (matches('orderCompanyIds') && companySource.value) || (matches('countryId') && regionSource.value),
    assessment: ['isSpecify', 'developmentCapability', 'cooperationDegree', 'grade', 'qualityGrade',
      'priceTier', 'score', 'pcRoleIds', 'extendStr1', 'extendStr2', 'extendStr3', 'remark'].some(matches),
    media: ['imageFileId1', 'imageFileId2', 'imageFileId3', 'attachmentFileId'].some(matches),
  });
  const visibleSections = computed(() => ({
    ...matchingSections(canView),
    status: ['status', 'checkState', 'financeState', 'filesState', 'createTime', 'updateTime'].some(canView),
  }));

  // 以实际可修改的主档字段为准。子表和准入变更有独立的操作入口。
  const hasWritableBasic = computed(() => {
    if (formReadonly.value) return false;
    if (!original.value || extra.writable.value) return true;
    return Object.values(matchingSections((field) => {
      if (!canView(field)) return false;
      if (['name', 'shortName', 'nameTw', 'nameEn', 'nameVi', 'nameJa'].includes(field)) return canEditNameField(field);
      if (field === 'pcRoleIds') return canLoadRoleOptions.value;
      if (field === 'otherContactSlot' && draft.otherContacts.length) {
        return canEdit(field) || ['otherContactName', 'otherContactPhone', 'otherContactEmail', 'otherContactPosition', 'otherContactRemark']
          .some((key) => canView(key) && canEdit(key));
      }
      return !isFieldReadonly(field);
    })).some(Boolean);
  });

  const panelTitle = computed(() => {
    if (savedLocked.value) return '供应商档案已保存';
    if (detailLoading.value) return '供应商档案详情';
    if (!original.value) return '新建供应商档案';
    const title = hasWritableBasic.value && !submitBlocked.value ? '编辑供应商档案' : '供应商档案详情';
    const label = (canView('code') && original.value.code) || (canView('name') && original.value.name);
    return label ? `${title} · ${label}` : title;
  });

  function isFieldReadonly(field: string): boolean {
    if (original.value && ['bankAccount1', 'bankAccount2', 'alipayAccount'].includes(field)) return true;
    return !canEdit(field);
  }

  function canEditNameField(field: string): boolean {
    if (!canEdit(field)) return false;
    return !original.value || canRename.value;
  }

  function isNameFieldReadonly(field: string): boolean {
    if (isFieldReadonly(field)) return true;
    return Boolean(original.value) && !canRename.value;
  }

  /** 区分名称/简称/译名缺少字段修改权与缺少改名操作权的提示文本 */
  function nameFieldReadonlyTip(field: string): string {
    if (formReadonly.value) return '';
    if (!userStore.canEditField(RESOURCE_CODE, field)) return '【无修改权限】';
    if (original.value && !canRename.value) return '【无改名权限】';
    return '';
  }

  /** 将服务端 BigDecimal 响应保持为规范字符串（遵循跨端序列化契约，避免 number 精度丢失） */
  function normalizeDecimalForDraft(value?: DecimalFieldValue): DecimalFieldValue {
    if (value === undefined || value === null || value === '') return null;
    return String(value);
  }

  function buildSingleFileList(fileId?: Id | null, fileKey?: string | null, fileName?: string | null): UploadedItem[] {
    if (!fileId) return [];
    return [{ id: fileId, fileId, fileKey: fileKey ?? undefined, fileName: fileName ?? '已上传文件' }];
  }

  function supplierDraft(vo: PartnerSupplierVO): SupplierFormDraft {
    return {
      code: vo.code ?? '',
      externalCode: vo.externalCode ?? '',
      name: vo.name ?? '',
      shortName: vo.shortName ?? '',
      supplierType: vo.supplierType ?? undefined,
      supplierCategory: vo.supplierCategory ?? undefined,
      categoryIds: vo.categoryIds ? [...vo.categoryIds] : [],
      sortOrder: vo.sortOrder ?? null,
      nameTw: vo.nameTw ?? '',
      nameEn: vo.nameEn ?? '',
      nameVi: vo.nameVi ?? '',
      nameJa: vo.nameJa ?? '',
      email: vo.email ?? '',
      contactName: vo.contactName ?? '',
      contactPhone: vo.contactPhone ?? '',
      contactEmail: vo.contactEmail ?? '',
      contactPosition: vo.contactPosition ?? '',
      contactRemark: vo.contactRemark ?? '',
      otherContacts: vo.otherContacts ? vo.otherContacts.map((item) => ({ ...item })) : [],
      address: vo.address ?? '',
      otherAddress: vo.otherAddress ?? '',
      wechat: vo.wechat ?? '',
      qq: vo.qq ?? '',
      creditCode: vo.creditCode ?? '',
      fax: vo.fax ?? '',
      purchasePeriod: normalizeDecimalForDraft(vo.purchasePeriod),
      deliveryType: vo.deliveryType ?? undefined,
      deliveryCycle: vo.deliveryCycle ?? '',
      minimumOrderQuantity: vo.minimumOrderQuantity ?? '',
      placeOrigin: vo.placeOrigin ?? '',
      isSpecified: vo.isSpecified ?? 0,
      isProviderBarcode: vo.isProviderBarcode ?? 0,
      bindType: vo.bindType ?? undefined,
      payee: vo.payee ?? '',
      bankName1: vo.bankName1 ?? '',
      bankCode: vo.bankCode ?? '',
      bankNumber: vo.bankNumber ?? '',
      bankAccount1: vo.bankAccount1 ?? '',
      bankAccount2: vo.bankAccount2 ?? '',
      alipayAccount: vo.alipayAccount ?? '',
      payUnit: vo.payUnit ?? '',
      covenantId: vo.covenantId ?? undefined,
      voucherSubjectId: vo.voucherSubjectId ?? undefined,
      currencyId: vo.currencyId ?? undefined,
      exchangeRate: vo.exchangeRate ?? null,
      orderCompanyIds: vo.orderCompanyIds ?? [],
      countryId: vo.countryId ?? undefined,
      payTypeId: vo.payTypeId ?? undefined,
      discountRate: normalizeDecimalForDraft(vo.discountRate),
      invoiceTypeId: vo.invoiceTypeId ?? undefined,
      invoiceTax: normalizeDecimalForDraft(vo.invoiceTax),
      isInvoice: vo.isInvoice ?? 0,
      taxRate: normalizeDecimalForDraft(vo.taxRate),
      enterpriseTaxNumber: vo.enterpriseTaxNumber ?? '',
      taxpayerNumber: vo.taxpayerNumber ?? '',
      vatRegNumber: vo.vatRegNumber ?? '',
      trade: vo.trade ?? undefined,
      payTaxType: vo.payTaxType ?? undefined,
      taxCreditEvaluation: vo.taxCreditEvaluation ?? undefined,
      cspVsPsConsistency: vo.cspVsPsConsistency ?? 0,
      isSpecify: vo.isSpecify ?? undefined,
      developmentCapability: vo.developmentCapability ?? undefined,
      cooperationDegree: vo.cooperationDegree ?? undefined,
      qualityGrade: vo.qualityGrade ? [...vo.qualityGrade] : [],
      priceTier: vo.priceTier ? [...vo.priceTier] : [],
      score: normalizeDecimalForDraft(vo.score),
      grade: vo.grade ?? undefined,
      imageFileId1: vo.imageFileId1 ?? null,
      imageFileId2: vo.imageFileId2 ?? null,
      imageFileId3: vo.imageFileId3 ?? null,
      attachmentFileId: vo.attachmentFileId ?? null,
      pcRoleIds: vo.pcRoleIds ? [...vo.pcRoleIds] : [],
      extendStr1: vo.extendStr1 ?? '',
      extendStr2: vo.extendStr2 ?? '',
      extendStr3: vo.extendStr3 ?? '',
      remark: vo.remark ?? '',
    };
  }

  function applyDetailToDraft(vo: PartnerSupplierVO, changes: Partial<SupplierFormDraft> = {}) {
    Object.assign(draft, supplierDraft(vo));
    baselineJson.value = JSON.stringify(draft);
    Object.assign(draft, changes);
    contactsDirty.value = Object.hasOwn(changes, 'otherContacts');
    if (!Object.hasOwn(changes, 'imageFileId1')) imageFileList1.value = buildSingleFileList(vo.imageFileId1, vo.imageFileKey1, vo.imageFileName1);
    if (!Object.hasOwn(changes, 'imageFileId2')) imageFileList2.value = buildSingleFileList(vo.imageFileId2, vo.imageFileKey2, vo.imageFileName2);
    if (!Object.hasOwn(changes, 'imageFileId3')) imageFileList3.value = buildSingleFileList(vo.imageFileId3, vo.imageFileKey3, vo.imageFileName3);
    if (!Object.hasOwn(changes, 'attachmentFileId')) attachmentFileList.value = buildSingleFileList(vo.attachmentFileId, vo.attachmentFileKey, vo.attachmentFileName);
  }

  /** 打开新建表单，可选带入当前左侧分类树选中节点 */
  async function openCreate(defaultCategoryId?: Id | null) {
    if (saving.value) return;
    profileRefreshId = undefined;
    savedLocked.value = false;
    detailSeq += 1;
    refreshingChild.value = false;
    resetRoles();
    original.value = null;
    submitBlocked.value = false;
    submitBlockMessage.value = '';
    activeTab.value = 'basic';
    Object.assign(draft, createEmptyDraft(), {
      categoryIds: defaultCategoryId ? [defaultCategoryId] : [],
    });
    imageFileList1.value = [];
    imageFileList2.value = [];
    imageFileList3.value = [];
    attachmentFileList.value = [];
    contactsDirty.value = false;
    baselineJson.value = JSON.stringify(draft);
    open.value = true;
    formRef.value?.clearValidate();
    const seq = detailSeq;
    await Promise.all([extra.load(undefined, undefined), seedCurrency(() => seq === detailSeq && !original.value)]);
    if (seq === detailSeq && !original.value) baselineJson.value = JSON.stringify(draft);
  }

  /** 仅复用准入页本次读取的同一供应商原档。其他入口按主键读取最新详情。 */
  async function openDetail(id: Id, initialTab = 'basic', initial?: PartnerSupplierVO) {
    if (saving.value || !canDetail.value) return;
    profileRefreshId = undefined;
    savedLocked.value = false;
    const seq = ++detailSeq;
    refreshingChild.value = false;
    resetRoles();
    const session = captureSession();
    submitBlocked.value = false;
    submitBlockMessage.value = '';
    activeTab.value = initialTab;
    open.value = true;
    detailLoading.value = true;
    try {
      const detail = initial?.id === id && initial.archiveType === 1 && initial.admitted === false
        ? initial
        : (await supplierApi.queryDetail(id)).data;
      if (!mounted || seq !== detailSeq || !isCurrentSession(session)) return;
      if (detail.id !== id || !canDetail.value) {
        close();
        message.warning('供应商详情或访问权限已变化，请刷新列表后重试');
        return;
      }
      original.value = detail;
      applyDetailToDraft(detail);
      await Promise.all([extra.load(id, detail.version), loadRoles(draft.pcRoleIds.length > 0)]);
      if (!mounted || seq !== detailSeq || !isCurrentSession(session)) return;
      formRef.value?.clearValidate();
    } catch (error) {
      if (!mounted || seq !== detailSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      open.value = false;
    } finally {
      if (mounted && seq === detailSeq) {
        detailLoading.value = false;
      }
    }
  }

  /** 子页签单独保存后核对主档和动态字段。发生冲突时保留输入，不把新版锁号交给旧草稿。 */
  async function handleSubResourceUpdated() {
    emit('reloadList', original.value?.id);
    const before = original.value;
    if (!before || !open.value || detailLoading.value || submitBlocked.value || saving.value) return;
    const restore = panelRef.value?.captureScroll?.();
    const seq = ++detailSeq;
    const session = captureSession();
    const current = () => mounted && open.value && seq === detailSeq && original.value === before && isCurrentSession(session);
    const block = (reason: string) => {
      if (!current()) return;
      submitBlocked.value = true;
      submitBlockMessage.value = reason + '。已保留本次输入并暂停保存，请核对后重新打开档案。';
    };
    refreshingChild.value = true;
    try {
      if (!canDetail.value) return block('供应商详情权限已变化');
      const { data: latest } = await supplierApi.queryDetail(before.id);
      if (!current()) return;
      if (!canDetail.value || !matchesArchive(before, latest)) return block('无法核对供应商的最新版本');
      const ready = await extra.refreshVersion(before.id, before.version, latest.version, () => current() && canDetail.value);
      if (!current()) return;
      if (!ready || !canDetail.value) return block('动态字段已变化或暂时无法核对');
      const changes = archiveDraftChanges(supplierDraft(before), draft, supplierDraft(latest), [
        ['currencyId', 'exchangeRate'],
        ['isProviderBarcode', 'bindType'],
      ]);
      if (!changes) return block('其他人或外部系统也修改了正在编辑的资料');
      if (((Object.keys(changes).length > 0 || extra.dirty.value) && latest.basicWritable !== true) ||
          ('code' in changes && latest.codeWritable !== true) ||
          ('supplierType' in changes && latest.supplierTypeWritable !== true)) {
        return block('部分已修改的供应商资料现在仅供查看');
      }
      original.value = latest;
      applyDetailToDraft(latest, changes);
      await nextTick();
      if (mounted && seq === detailSeq && isCurrentSession(session)) {
        if (!dirty.value) panelRef.value?.resetChanges?.();
        await restore?.();
      }
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      block('读取最新供应商资料失败');
      errorReporter.captureError(error);
    } finally {
      if (seq === detailSeq) refreshingChild.value = false;
    }
  }

  /** 开启条码绑定且未选方向时前端同步默认 1（入库） */
  function handleBarcodeToggle(checked: boolean) {
    draft.isProviderBarcode = checked ? 1 : 0;
    if (checked && !draft.bindType) {
      draft.bindType = PARTNER_SUPPLIER_BIND_TYPE_ENUM.INBOUND.value;
    }
  }

  /** 添加其他联系人槽位（自动取 1-8 中首个未占用的最小槽位号，不压缩既有槽位） */
  function handleAddContactSlot() {
    const used = new Set(draft.otherContacts.map((item) => item.slot));
    for (let slot = 1; slot <= 8; slot += 1) {
      if (!used.has(slot)) {
        draft.otherContacts.push({ slot, name: '', phone: '', email: '', position: '', remark: '' });
        draft.otherContacts.sort((a, b) => a.slot - b.slot);
        contactsDirty.value = true;
        return;
      }
    }
  }

  function handleRemoveContactSlot(index: number) {
    draft.otherContacts.splice(index, 1);
    contactsDirty.value = true;
  }

  function handleSingleFileChange(field: 'imageFileId1' | 'imageFileId2' | 'imageFileId3' | 'attachmentFileId', files: UploadedItem[]) {
    const first = files[0];
    draft[field] = (first?.id ?? first?.fileId ?? null) as Id | null;
  }

  /** 双击开户银行或点击“更多”打开本档收款账户选择器（仅带回 bankName1） */
  function handleOpenAccountBankPicker() {
    if (!canShowAccountPickerButton.value || !original.value?.id) return;
    accountPickerRef.value?.showSelectModal({
      archiveId: original.value.id,
      archiveEditable: !formReadonly.value,
    });
  }

  /** 接收本档收款账户选择器回填：仅写入开户银行 bankName1，不带账号、不自动保存 */
  function handlePickedBankName(bankName: string) {
    if (isFieldReadonly('bankName1') || formReadonly.value) return;
    draft.bankName1 = bankName;
  }

  function toTrimmedOrNull(value: string): string | null {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  /** 组装新建提交载荷（仅提交当前具备修改权的字段） */
  function buildCreatePayload(): PartnerSupplierAddDTO {
    const payload: PartnerSupplierAddDTO = {};
    const assignIfEditable = <K extends keyof PartnerSupplierAddDTO>(field: K, value: PartnerSupplierAddDTO[K]) => {
      if (userStore.canEditField(RESOURCE_CODE, String(field))) {
        payload[field] = value;
      }
    };
    assignIfEditable('code', toTrimmedOrNull(draft.code));
    assignIfEditable('externalCode', toTrimmedOrNull(draft.externalCode));
    assignIfEditable('name', toTrimmedOrNull(draft.name));
    assignIfEditable('shortName', toTrimmedOrNull(draft.shortName));
    assignIfEditable('supplierType', draft.supplierType ?? null);
    assignIfEditable('supplierCategory', draft.supplierCategory ?? null);
    assignIfEditable('categoryIds', draft.categoryIds);
    assignIfEditable('sortOrder', draft.sortOrder);
    if (props.configuration.useIntl) {
      assignIfEditable('nameTw', toTrimmedOrNull(draft.nameTw));
      assignIfEditable('nameEn', toTrimmedOrNull(draft.nameEn));
      assignIfEditable('nameVi', toTrimmedOrNull(draft.nameVi));
      assignIfEditable('nameJa', toTrimmedOrNull(draft.nameJa));
    }
    assignIfEditable('email', toTrimmedOrNull(draft.email));
    assignIfEditable('contactName', toTrimmedOrNull(draft.contactName));
    assignIfEditable('contactPhone', toTrimmedOrNull(draft.contactPhone));
    assignIfEditable('contactEmail', toTrimmedOrNull(draft.contactEmail));
    assignIfEditable('contactPosition', toTrimmedOrNull(draft.contactPosition));
    assignIfEditable('contactRemark', toTrimmedOrNull(draft.contactRemark));
    if (contactsDirty.value && draft.otherContacts.length) {
      payload.otherContacts = draft.otherContacts;
    }
    assignIfEditable('address', toTrimmedOrNull(draft.address));
    assignIfEditable('otherAddress', toTrimmedOrNull(draft.otherAddress));
    assignIfEditable('wechat', toTrimmedOrNull(draft.wechat));
    assignIfEditable('qq', toTrimmedOrNull(draft.qq));
    assignIfEditable('creditCode', toTrimmedOrNull(draft.creditCode));
    assignIfEditable('fax', toTrimmedOrNull(draft.fax));
    assignIfEditable('purchasePeriod', draft.purchasePeriod);
    assignIfEditable('deliveryType', draft.deliveryType ?? null);
    assignIfEditable('deliveryCycle', toTrimmedOrNull(draft.deliveryCycle));
    assignIfEditable('minimumOrderQuantity', toTrimmedOrNull(draft.minimumOrderQuantity));
    assignIfEditable('placeOrigin', toTrimmedOrNull(draft.placeOrigin));
    assignIfEditable('isSpecified', draft.isSpecified);
    assignIfEditable('isProviderBarcode', draft.isProviderBarcode);
    assignIfEditable('bindType', draft.bindType ?? null);
    assignIfEditable('payee', toTrimmedOrNull(draft.payee));
    assignIfEditable('bankName1', toTrimmedOrNull(draft.bankName1));
    assignIfEditable('bankCode', toTrimmedOrNull(draft.bankCode));
    assignIfEditable('bankNumber', toTrimmedOrNull(draft.bankNumber));
    assignIfEditable('bankAccount1', toTrimmedOrNull(draft.bankAccount1));
    assignIfEditable('bankAccount2', toTrimmedOrNull(draft.bankAccount2));
    assignIfEditable('alipayAccount', toTrimmedOrNull(draft.alipayAccount));
    assignIfEditable('payUnit', toTrimmedOrNull(draft.payUnit));
    if (canEdit('covenantId') && draft.covenantId) payload.covenantId = draft.covenantId;
    if (canEdit('voucherSubjectId') && draft.voucherSubjectId) payload.voucherSubjectId = draft.voucherSubjectId;
    if (canEdit('currencyId')) assignIfEditable('currencyId', draft.currencyId ?? null);
    if (canEdit('exchangeRate')) assignIfEditable('exchangeRate', draft.exchangeRate ?? null);
    assignIfEditable('orderCompanyIds', draft.orderCompanyIds ?? null);
    assignIfEditable('countryId', draft.countryId ?? null);
    assignIfEditable('payTypeId', draft.payTypeId ?? null);
    assignIfEditable('discountRate', draft.discountRate);
    assignIfEditable('invoiceTypeId', draft.invoiceTypeId ?? null);
    assignIfEditable('invoiceTax', draft.invoiceTax);
    assignIfEditable('isInvoice', draft.isInvoice);
    assignIfEditable('taxRate', draft.taxRate);
    assignIfEditable('enterpriseTaxNumber', toTrimmedOrNull(draft.enterpriseTaxNumber));
    assignIfEditable('taxpayerNumber', toTrimmedOrNull(draft.taxpayerNumber));
    assignIfEditable('vatRegNumber', toTrimmedOrNull(draft.vatRegNumber));
    assignIfEditable('trade', draft.trade ?? null);
    assignIfEditable('payTaxType', draft.payTaxType ?? null);
    assignIfEditable('taxCreditEvaluation', draft.taxCreditEvaluation ?? null);
    assignIfEditable('cspVsPsConsistency', draft.cspVsPsConsistency);
    assignIfEditable('isSpecify', draft.isSpecify ?? null);
    assignIfEditable('developmentCapability', draft.developmentCapability ?? null);
    assignIfEditable('cooperationDegree', draft.cooperationDegree ?? null);
    assignIfEditable('qualityGrade', draft.qualityGrade);
    assignIfEditable('priceTier', draft.priceTier);
    assignIfEditable('score', draft.score);
    assignIfEditable('grade', draft.grade ?? null);
    assignIfEditable('imageFileId1', draft.imageFileId1);
    assignIfEditable('imageFileId2', draft.imageFileId2);
    assignIfEditable('imageFileId3', draft.imageFileId3);
    assignIfEditable('attachmentFileId', draft.attachmentFileId);
    assignIfEditable('pcRoleIds', draft.pcRoleIds);
    assignIfEditable('extendStr1', toTrimmedOrNull(draft.extendStr1));
    assignIfEditable('extendStr2', toTrimmedOrNull(draft.extendStr2));
    assignIfEditable('extendStr3', toTrimmedOrNull(draft.extendStr3));
    assignIfEditable('remark', toTrimmedOrNull(draft.remark));
    return payload;
  }

  /** 组装编辑差异载荷：仅提交相对原值真正发生变化的受控字段，支持显式清空 */
  function buildUpdateDiffPayload(origin: PartnerSupplierVO): PartnerSupplierUpdateDTO {
    const payload: PartnerSupplierUpdateDTO = {
      id: origin.id,
      version: origin.version,
      extensionVersion: origin.extensionVersion,
    };
    const putIfChanged = <K extends keyof PartnerSupplierAddDTO>(
      field: K,
      beforeVal: unknown,
      afterVal: PartnerSupplierAddDTO[K],
      requireRename = false
    ) => {
      if (!canEdit(field)) return;
      if (requireRename && !canRename.value) return;
      if (JSON.stringify(beforeVal ?? null) !== JSON.stringify(afterVal ?? null)) {
        const diffTarget: PartnerSupplierAddDTO = payload;
        diffTarget[field] = afterVal;
      }
    };

    putIfChanged('code', origin.code ?? null, toTrimmedOrNull(draft.code));
    putIfChanged('externalCode', origin.externalCode ?? null, toTrimmedOrNull(draft.externalCode));
    putIfChanged('name', origin.name ?? null, toTrimmedOrNull(draft.name), true);
    putIfChanged('shortName', origin.shortName ?? null, toTrimmedOrNull(draft.shortName), true);
    putIfChanged('supplierType', origin.supplierType ?? null, draft.supplierType ?? null);
    putIfChanged('supplierCategory', origin.supplierCategory ?? null, draft.supplierCategory ?? null);
    putIfChanged('categoryIds', origin.categoryIds ?? [], draft.categoryIds);
    putIfChanged('sortOrder', origin.sortOrder ?? null, draft.sortOrder);
    if (props.configuration.useIntl) {
      putIfChanged('nameTw', origin.nameTw ?? null, toTrimmedOrNull(draft.nameTw), true);
      putIfChanged('nameEn', origin.nameEn ?? null, toTrimmedOrNull(draft.nameEn), true);
      putIfChanged('nameVi', origin.nameVi ?? null, toTrimmedOrNull(draft.nameVi), true);
      putIfChanged('nameJa', origin.nameJa ?? null, toTrimmedOrNull(draft.nameJa), true);
    }
    putIfChanged('email', origin.email ?? null, toTrimmedOrNull(draft.email));
    putIfChanged('contactName', origin.contactName ?? null, toTrimmedOrNull(draft.contactName));
    putIfChanged('contactPhone', origin.contactPhone ?? null, toTrimmedOrNull(draft.contactPhone));
    putIfChanged('contactEmail', origin.contactEmail ?? null, toTrimmedOrNull(draft.contactEmail));
    putIfChanged('contactPosition', origin.contactPosition ?? null, toTrimmedOrNull(draft.contactPosition));
    putIfChanged('contactRemark', origin.contactRemark ?? null, toTrimmedOrNull(draft.contactRemark));
    if (contactsDirty.value) {
      payload.otherContacts = draft.otherContacts;
    }
    putIfChanged('address', origin.address ?? null, toTrimmedOrNull(draft.address));
    putIfChanged('otherAddress', origin.otherAddress ?? null, toTrimmedOrNull(draft.otherAddress));
    putIfChanged('wechat', origin.wechat ?? null, toTrimmedOrNull(draft.wechat));
    putIfChanged('qq', origin.qq ?? null, toTrimmedOrNull(draft.qq));
    putIfChanged('creditCode', origin.creditCode ?? null, toTrimmedOrNull(draft.creditCode));
    putIfChanged('fax', origin.fax ?? null, toTrimmedOrNull(draft.fax));
    putIfChanged('purchasePeriod', normalizeDecimalForDraft(origin.purchasePeriod), draft.purchasePeriod);
    putIfChanged('deliveryType', origin.deliveryType ?? null, draft.deliveryType ?? null);
    putIfChanged('deliveryCycle', origin.deliveryCycle ?? null, toTrimmedOrNull(draft.deliveryCycle));
    putIfChanged('minimumOrderQuantity', origin.minimumOrderQuantity ?? null, toTrimmedOrNull(draft.minimumOrderQuantity));
    putIfChanged('placeOrigin', origin.placeOrigin ?? null, toTrimmedOrNull(draft.placeOrigin));
    putIfChanged('isSpecified', origin.isSpecified ?? 0, draft.isSpecified);
    putIfChanged('isProviderBarcode', origin.isProviderBarcode ?? 0, draft.isProviderBarcode);
    putIfChanged('bindType', origin.bindType ?? null, draft.bindType ?? null);
    putIfChanged('payee', origin.payee ?? null, toTrimmedOrNull(draft.payee));
    putIfChanged('bankName1', origin.bankName1 ?? null, toTrimmedOrNull(draft.bankName1));
    putIfChanged('bankCode', origin.bankCode ?? null, toTrimmedOrNull(draft.bankCode));
    putIfChanged('bankNumber', origin.bankNumber ?? null, toTrimmedOrNull(draft.bankNumber));
    putIfChanged('payUnit', origin.payUnit ?? null, toTrimmedOrNull(draft.payUnit));
    putIfChanged('covenantId', origin.covenantId ?? null, draft.covenantId ?? null);
    if (canEdit('voucherSubjectId')) putIfChanged('voucherSubjectId', origin.voucherSubjectId ?? null, draft.voucherSubjectId ?? null);
    putIfChanged('currencyId', origin.currencyId ?? null, draft.currencyId ?? null);
    putIfChanged('exchangeRate', origin.exchangeRate ?? null, draft.exchangeRate ?? null);
    putIfChanged('orderCompanyIds', origin.orderCompanyIds ?? [], draft.orderCompanyIds ?? null);
    putIfChanged('countryId', origin.countryId ?? null, draft.countryId ?? null);
    putIfChanged('payTypeId', origin.payTypeId ?? null, draft.payTypeId ?? null);
    putIfChanged('discountRate', normalizeDecimalForDraft(origin.discountRate), draft.discountRate);
    putIfChanged('invoiceTypeId', origin.invoiceTypeId ?? null, draft.invoiceTypeId ?? null);
    putIfChanged('invoiceTax', normalizeDecimalForDraft(origin.invoiceTax), draft.invoiceTax);
    putIfChanged('isInvoice', origin.isInvoice ?? 0, draft.isInvoice);
    putIfChanged('taxRate', normalizeDecimalForDraft(origin.taxRate), draft.taxRate);
    putIfChanged('enterpriseTaxNumber', origin.enterpriseTaxNumber ?? null, toTrimmedOrNull(draft.enterpriseTaxNumber));
    putIfChanged('taxpayerNumber', origin.taxpayerNumber ?? null, toTrimmedOrNull(draft.taxpayerNumber));
    putIfChanged('vatRegNumber', origin.vatRegNumber ?? null, toTrimmedOrNull(draft.vatRegNumber));
    putIfChanged('trade', origin.trade ?? null, draft.trade ?? null);
    putIfChanged('payTaxType', origin.payTaxType ?? null, draft.payTaxType ?? null);
    putIfChanged('taxCreditEvaluation', origin.taxCreditEvaluation ?? null, draft.taxCreditEvaluation ?? null);
    putIfChanged('cspVsPsConsistency', origin.cspVsPsConsistency ?? 0, draft.cspVsPsConsistency);
    putIfChanged('isSpecify', origin.isSpecify ?? null, draft.isSpecify ?? null);
    putIfChanged('developmentCapability', origin.developmentCapability ?? null, draft.developmentCapability ?? null);
    putIfChanged('cooperationDegree', origin.cooperationDegree ?? null, draft.cooperationDegree ?? null);
    putIfChanged('qualityGrade', origin.qualityGrade ?? [], draft.qualityGrade);
    putIfChanged('priceTier', origin.priceTier ?? [], draft.priceTier);
    putIfChanged('score', normalizeDecimalForDraft(origin.score), draft.score);
    putIfChanged('grade', origin.grade ?? null, draft.grade ?? null);
    putIfChanged('imageFileId1', origin.imageFileId1 ?? null, draft.imageFileId1);
    putIfChanged('imageFileId2', origin.imageFileId2 ?? null, draft.imageFileId2);
    putIfChanged('imageFileId3', origin.imageFileId3 ?? null, draft.imageFileId3);
    putIfChanged('attachmentFileId', origin.attachmentFileId ?? null, draft.attachmentFileId);
    putIfChanged('pcRoleIds', origin.pcRoleIds ?? [], draft.pcRoleIds);
    putIfChanged('extendStr1', origin.extendStr1 ?? null, toTrimmedOrNull(draft.extendStr1));
    putIfChanged('extendStr2', origin.extendStr2 ?? null, toTrimmedOrNull(draft.extendStr2));
    putIfChanged('extendStr3', origin.extendStr3 ?? null, toTrimmedOrNull(draft.extendStr3));
    putIfChanged('remark', origin.remark ?? null, toTrimmedOrNull(draft.remark));
    return payload;
  }

  /** 保存基本资料（在异步表单校验前置位 saving 防连点，结果未明或冲突时冻结保存按钮） */
  async function handleSaveBasic() {
    if (!open.value || !canSubmitBasic.value || !hasWritableBasic.value || childrenBusy.value || saving.value || profileForm.value?.open) return false;
    const session = captureSession();
    const seq = detailSeq;
    const current = () => mounted && open.value && seq === detailSeq && isCurrentSession(session);
    const before = original.value;
    const restore = panelRef.value?.captureScroll?.();
    let targetId = before?.id;
    let committed = false;
    let dynamicOnly = false;
    saving.value = true;
    try {
      if (detailLoading.value || !extra.validate()) return;
      if (!original.value && canEdit('code')) {
        const issue = supplierCodeIssue(draft.code);
        if (issue) {
          message.warning(issue);
          return;
        }
      }
      if (!original.value || !extra.dirty.value || JSON.stringify(draft) !== baselineJson.value) await formRef.value?.validate();
      if (!current() || !canSubmitBasic.value || !hasWritableBasic.value || before !== original.value) return false;
      if (!before) {
        const res = await supplierApi.create(extra.attach(buildCreatePayload()));
        targetId = res?.data;
      } else {
        const diffPayload = buildUpdateDiffPayload(before);
        dynamicOnly = Object.keys(diffPayload).length <= 3;
        if (dynamicOnly && !extra.dirty.value) {
          message.info('基本信息未发生变化');
          return false;
        }
        if (dynamicOnly) await extra.saveOnly();
        else await supplierApi.update(extra.attach(diffPayload));
      }
      if (!current()) return false;
      committed = true;
      message.success(before ? '供应商档案保存成功' : '供应商档案新建成功');
      emit('reloadList', targetId);
      if (!savedKey(targetId) || !canDetail.value) throw new Error('无可用的供应商主键或查询权限');
      const { data } = await supplierApi.queryDetail(targetId);
      if (!current()) return false;
      if (!canDetail.value || !savedArchive(before, data, targetId, dynamicOnly) || (data.archiveType != null && data.archiveType !== 1)) {
        throw new Error('供应商详情版本不可用');
      }
      original.value = data;
      applyDetailToDraft(data);
      await Promise.all([extra.load(targetId, data.version, false, undefined, undefined, true), loadRoles(draft.pcRoleIds.length > 0)]);
      if (!current()) return false;
      if (!extra.ready.value || extra.problem.value) throw new Error('供应商扩展资料不可用');
      await nextTick();
      if (!current()) return false;
      formRef.value?.clearValidate();
      panelRef.value?.resetChanges?.();
      await restore?.();
      return true;
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (committed) {
        savedLocked.value = submitBlocked.value = true;
        submitBlockMessage.value = '供应商档案已保存，未能读取最新资料。请关闭窗口并刷新核对。';
        await nextTick();
        if (current()) panelRef.value?.resetChanges?.();
        return false;
      }
      if (error && typeof error === 'object' && 'errorFields' in error) return;
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) {
        submitBlocked.value = true;
        submitBlockMessage.value = '保存结果未明或请求重复提交，已禁止继续提交，请刷新列表核对最新数据后再操作';
      } else if (code === 30038) {
        submitBlocked.value = true;
        submitBlockMessage.value = '当前供应商已被他人修改或状态已变化，请关闭并刷新最新数据后再编辑';
      } else if (code === 30002) {
        submitBlocked.value = true;
        submitBlockMessage.value = '当前供应商档案不存在或已被删除，请刷新列表';
      } else if (code === 30005) {
        submitBlocked.value = true;
        submitBlockMessage.value = '当前账号缺少必要操作或字段修改权限，已禁止继续保存';
      }
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === detailSeq) {
        saving.value = false;
      }
    }
  }

  async function requestClose(destination?: string | Event): Promise<boolean> {
    return !open.value || !!(await panelRef.value?.requestClose(destination));
  }

  async function closeChildren(): Promise<boolean> {
    if (saving.value || refreshingChild.value) return false;
    if (profileForm.value?.open && !(await profileForm.value.requestClose())) return false;
    if (accountManageRef.value && !(await accountManageRef.value.requestClose())) {
      return false;
    }
    return true;
  }

  function close() {
    detailSeq += 1;
    profileRefreshId = undefined;
    saving.value = false;
    savedLocked.value = false;
    refreshingChild.value = false;
    detailLoading.value = false;
    open.value = false;
    original.value = null;
    Object.assign(draft, createEmptyDraft());
    imageFileList1.value = [];
    imageFileList2.value = [];
    imageFileList3.value = [];
    attachmentFileList.value = [];
    baselineJson.value = '';
    contactsDirty.value = false;
    submitBlocked.value = false;
    submitBlockMessage.value = '';
  }

  watch(() => [userStore.loginStamp, userStore.permissionVersion] as const, () => {
    if (open.value) close();
  });

  onBeforeUnmount(() => {
    mounted = false;
    detailSeq += 1;
  });

  defineExpose({
    open,
    saving,
    openCreate,
    openDetail,
    requestClose,
    close,
  });
</script>

<style scoped lang="less">
  @import '../archive/form-sections.less';

  .supply-type {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .supply-type :deep(.ant-select) {
    flex: 1 1 104px;
    min-width: 0;
  }

  .field-hint {
    margin: 4px 0 0;
    color: var(--di-secondary);
    font-size: 12px;
  }

  .readonly-archive .field-readonly-tip {
    display: none;
  }

  .bank-picker-group {
    display: flex;
    width: 100%;
  }

  .bank-picker-input {
    flex: 1;
  }

  .contacts-section {
    margin: 8px 0 16px;
    padding: 12px;
    border: 1px dashed var(--record-border);
    border-radius: 6px;
  }

  .contacts-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
    font-weight: 500;
  }

  .contact-card {
    padding: 8px 10px;
    margin-bottom: 8px;
    background: var(--di-muted);
    border-radius: 4px;
  }

  .contact-card-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
    font-size: 13px;
    color: var(--di-secondary);
  }

  .supplier-form-footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
