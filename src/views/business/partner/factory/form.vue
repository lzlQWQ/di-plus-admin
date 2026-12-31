<!--
  * 加工厂档案详情与新建/编辑多页签面板（托管基本信息、收款账户、生产线、操作日志四页签）
  *
  * @author lzl
  * @since 2026-12-23
-->
<template>
  <RecordPanel
    :dialog-width="1200"
    ref="panelRef"
    :open="open"
    :draft="refreshedBaseline ?? trackedDraft"
    :change-labels="CHANGE_LABELS"
    :tracking-ready="open && !loadingDetail"
    :save-changes="activeTab === 'basic' && canSubmitBasic && !childError && !linesRef?.isDirty() ? handleSave : undefined"
    :title="panelTitle"
    :navigation="original ? navigation : undefined"
    :dirty="isPanelDirty"
    :busy="saving || loadingDetail || refreshingChild || linesRef?.busy"
    @close="close"
  >
    <a-spin :spinning="loadingDetail || refreshingChild">
      <a-alert v-if="childError" type="warning" show-icon :message="childError" style="margin-bottom: 12px" />
      <PrimaryRelation
        v-if="open && original?.id && userStore.hasPermission('srm:relation:query') && userStore.canViewField('srmRelation','archiveId')"
        ref="primaryRelation" :key="original.id" :archive-id="original.id"
      />
      <a-tabs
        v-model:activeKey="activeTab"
        :class="{ 'partner-archive-tabs': !!original?.id, 'partner-basic-tab': activeTab === 'basic' }"
        :destroy-inactive-tab-pane="false"
      >
        <a-tab-pane key="basic" tab="基本信息">
          <a-alert v-if="blocked" type="warning" show-icon :message="blocked" style="margin-bottom: 12px" />
          <a-alert v-if="loadFailed" type="error" show-icon message="加工厂详情加载失败，请关闭重试或刷新列表" style="margin-bottom: 12px" />

          <a-form v-if="open && !loadFailed" ref="formRef" :model="draft" layout="vertical" :inert="saving || refreshingChild || undefined"
            :disabled="saving || refreshingChild || !!childError || formReadonly" class="factory-form partner-form">
            <!-- 板块一：基础身份与分类类型 -->
            <div v-if="visibleSections.basic" class="form-section-card">
              <div class="form-section-title">基本资料</div>
              <a-row :gutter="16">
                <a-col v-if="canView('code')" :xs="24" :md="8">
                  <a-form-item label="编码" name="code" :rules="codeRules">
                    <a-input
                      v-model:value="draft.code"
                      :disabled="isFieldReadonly('code') || saving"
                      :maxlength="original ? 64 : undefined"
                      allow-clear
                      :placeholder="isFieldReadonly('code') ? '—' : original ? '请输入加工厂编码' : '留空自动生成 PF 编号'"
                    />
                    <p v-if="customerCodeLocked" class="field-readonly-tip">修改关联客户编码需要客户档案编辑权和编码修改权</p>
                    <p v-else-if="original?.codeWritable === false" class="field-readonly-tip">当前档案不能直接修改编码</p>
                    <p v-else-if="!formReadonly && isFieldReadonly('code')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('externalCode')" :xs="24" :md="8">
                  <a-form-item label="外部编码" name="externalCode">
                    <a-input
                      v-model:value="draft.externalCode"
                      :disabled="isFieldReadonly('externalCode') || saving"
                      :maxlength="100"
                      allow-clear
                      :placeholder="isFieldReadonly('externalCode') ? '—' : '选填'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('externalCode')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('status') && original" :xs="24" :md="8">
                  <a-form-item label="状态">
                    <a-tag v-if="original.status === PARTNER_FACTORY_STATUS_ENUM.ENABLED.value" :color="PARTNER_FACTORY_STATUS_ENUM.ENABLED.color">
                      {{ PARTNER_FACTORY_STATUS_ENUM.ENABLED.desc }}
                    </a-tag>
                    <a-tag v-else :color="PARTNER_FACTORY_STATUS_ENUM.DISABLED.color">
                      {{ PARTNER_FACTORY_STATUS_ENUM.DISABLED.desc }}
                    </a-tag>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('name')" :xs="24" :md="8">
                  <a-form-item label="名称" name="name" :rules="nameRules">
                    <a-input
                      v-model:value="draft.name"
                      :disabled="isNameFieldReadonly('name') || saving"
                      :maxlength="160"
                      allow-clear
                      :placeholder="isNameFieldReadonly('name') ? '—' : '请输入加工厂名称（不可重名）'"
                    />
                    <p v-if="isNameFieldReadonly('name') && (!formReadonly || customerNameLocked || original?.nameWritable === false)" class="field-readonly-tip">
                      {{ customerNameLocked || original?.nameWritable === false ? '当前档案不能直接修改名称' : !canEdit('name') ? '【无修改权限】' : '【无改名权限】' }}
                    </p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('shortName')" :xs="24" :md="8">
                  <a-form-item label="简称" name="shortName" :rules="editableRequiredRules('shortName', '请输入加工厂简称')">
                    <a-input
                      v-model:value="draft.shortName"
                      :disabled="isNameFieldReadonly('shortName') || saving"
                      :maxlength="100"
                      allow-clear
                      :placeholder="isNameFieldReadonly('shortName') ? '—' : '请输入加工厂简称'"
                    />
                    <p v-if="!formReadonly && isNameFieldReadonly('shortName')" class="field-readonly-tip">
                      {{ !canEdit('shortName') ? '【无修改权限】' : '【无改名权限】' }}
                    </p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('typeIds')" :xs="24" :md="8">
                  <a-form-item label="加工类型" name="typeIds">
                    <a-select
                      v-model:value="draft.typeIds"
                      mode="multiple"
                      allow-clear
                      show-search
                      option-filter-prop="label"
                      :options="factoryTypeOptions"
                      :disabled="isFieldReadonly('typeIds') || saving"
                      :placeholder="isFieldReadonly('typeIds') ? '—' : '请选择加工类型（按选择顺序保存）'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('typeIds')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('categoryIds')" :xs="24" :md="12">
                  <a-form-item label="加工厂分类" name="categoryIds">
                    <a-tree-select
                      v-model:value="draft.categoryIds"
                      multiple
                      allow-clear
                      show-search
                      tree-default-expand-all
                      tree-node-filter-prop="title"
                      :tree-data="categoryTreeOptions"
                      v-bind="treeScrollProps(categoryTreeOptions)"
                      :disabled="isFieldReadonly('categoryIds') || saving || !categoryTreeOptions.length"
                      :placeholder="isFieldReadonly('categoryIds') ? '—' : '请选择加工厂分类（可多选）'"
                      style="width: 100%"
                      tree-node-label-prop="title"
                      @dropdown-visible-change="categoryOpen = $event"
                    >
                      <template #title="{ value, title }">
                        <ArchiveOption :label="title" :extra="categoryText(value)" />
                      </template>
                    </a-tree-select>
                    <ArchiveValues
                      source="partnerFactoryCategory" label="加工厂分类" :ids="draft.categoryIds"
                      :enabled="showCategory"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('categoryIds')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('handoverPoint')" :xs="24" :md="12">
                  <a-form-item label="交接点" name="handoverPoint">
                    <a-select
                      v-model:value="draft.handoverPoint"
                      allow-clear
                      :options="handoverSelectOptions"
                      :disabled="isFieldReadonly('handoverPoint') || saving"
                      :placeholder="isFieldReadonly('handoverPoint') ? '—' : '手工可选：裁片加工 / 外发加工 / 洗水 / 成衣外购'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('handoverPoint')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('isGenCustomer')" :xs="24" :md="8">
                  <a-form-item label="是否生成客户" name="isGenCustomer">
                    <a-switch
                      :checked="draft.isGenCustomer === 1"
                      checked-children="是"
                      un-checked-children="否"
                      :disabled="isGenCustomerReadonly() || saving"
                      @change="handleGenCustomerChange"
                    />
                    <p v-if="!formReadonly && isGenCustomerReadonly()" class="field-readonly-tip">
                      {{ !canEdit('isGenCustomer') ? '【无修改权限】' : '【无生成客户权限】' }}
                    </p>
                  </a-form-item>
                </a-col>

                <a-col v-if="original && canViewCustomerCode" :xs="24" :md="8">
                  <a-form-item label="关联客户编码">
                    <a-input :value="original.customerCode || '—'" disabled />
                  </a-form-item>
                </a-col>

                <a-col v-if="original && canViewCustomerName" :xs="24" :md="8">
                  <a-form-item label="关联客户名称">
                    <a-input :value="original.customerName || '—'" disabled />
                    <ReferenceValues
                      v-if="original.customerId && canView('customerId')"
                      source="customer" label="关联客户" :id="original.customerId"
                      :enabled="basicReferences"
                    />
                  </a-form-item>
                </a-col>
              </a-row>
            </div>

            <!-- 板块二：联系与地址 -->
            <div v-if="visibleSections.contact" class="form-section-card">
              <div class="form-section-title">联系与地址</div>
              <a-row :gutter="16">
                <a-col v-if="canView('email')" :xs="24" :md="8">
                  <a-form-item label="档案邮箱" name="email" :rules="editableRequiredRules('email', '请输入档案邮箱地址')">
                    <a-input
                      v-model:value="draft.email"
                      :disabled="isFieldReadonly('email') || saving"
                      :maxlength="255"
                      allow-clear
                      :placeholder="isFieldReadonly('email') ? '—' : '必填，与主联系人邮箱独立'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('email')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('contactName')" :xs="24" :md="8">
                  <a-form-item label="主联系人" name="contactName" :rules="editableRequiredRules('contactName', '请输入主联系人姓名')">
                    <a-input
                      v-model:value="draft.contactName"
                      :disabled="isFieldReadonly('contactName') || saving"
                      :maxlength="100"
                      allow-clear
                      :placeholder="isFieldReadonly('contactName') ? '—' : '请输入主联系人姓名'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('contactName')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('contactPhone')" :xs="24" :md="8">
                  <a-form-item label="联系电话" name="contactPhone" :rules="editableRequiredRules('contactPhone', '请输入联系电话')">
                    <a-input
                      v-model:value="draft.contactPhone"
                      :disabled="isFieldReadonly('contactPhone') || saving"
                      :maxlength="64"
                      allow-clear
                      :placeholder="isFieldReadonly('contactPhone') ? '—' : '请输入主联系人电话'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('contactPhone')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('contactEmail')" :xs="24" :md="8">
                  <a-form-item label="主联系人邮箱" name="contactEmail">
                    <a-input
                      v-model:value="draft.contactEmail"
                      :disabled="isFieldReadonly('contactEmail') || saving"
                      :maxlength="255"
                      allow-clear
                      :placeholder="isFieldReadonly('contactEmail') ? '—' : '选填'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('contactEmail')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('contactPosition')" :xs="24" :md="8">
                  <a-form-item label="主联系人职务" name="contactPosition">
                    <a-input
                      v-model:value="draft.contactPosition"
                      :disabled="isFieldReadonly('contactPosition') || saving"
                      :maxlength="100"
                      allow-clear
                      :placeholder="isFieldReadonly('contactPosition') ? '—' : '选填'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('contactPosition')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('contactRemark')" :xs="24" :md="8">
                  <a-form-item label="主联系人备注" name="contactRemark">
                    <a-input
                      v-model:value="draft.contactRemark"
                      :disabled="isFieldReadonly('contactRemark') || saving"
                      :maxlength="500"
                      allow-clear
                      :placeholder="isFieldReadonly('contactRemark') ? '—' : '选填'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('contactRemark')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('address')" :xs="24" :md="12">
                  <a-form-item label="联系地址" name="address" :rules="editableRequiredRules('address', '请输入联系地址')">
                    <a-input
                      v-model:value="draft.address"
                      :disabled="isFieldReadonly('address') || saving"
                      :maxlength="500"
                      allow-clear
                      :placeholder="isFieldReadonly('address') ? '—' : '请输入联系地址'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('address')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('otherAddress')" :xs="24" :md="12">
                  <a-form-item label="其他地址" name="otherAddress">
                    <a-input
                      v-model:value="draft.otherAddress"
                      :disabled="isFieldReadonly('otherAddress') || saving"
                      :maxlength="255"
                      allow-clear
                      :placeholder="isFieldReadonly('otherAddress') ? '—' : '选填'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('otherAddress')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('countryRegion')" :xs="24" :md="12" :xl="8">
                  <a-form-item label="国家地区" name="countryRegion">
                    <a-form-item-rest
                      ><CommonSelect
                        v-if="regionSource"
                        type="basicCountry"
                        :value="draft.countryId ?? undefined"
                        :exclude-values="['1']"
                        :historical-label="original?.countryName"
                        :disabled="isFieldReadonly('countryRegion') || saving"
                        :placeholder="isFieldReadonly('countryRegion') ? '—' : '选择地区档案'"
                        @change="chooseRegion"
                    /></a-form-item-rest>
                    <a-input
                      v-if="!draft.countryId"
                      v-model:value="draft.countryRegion"
                      :style="{ marginTop: regionSource ? '8px' : '0' }"
                      :placeholder="isFieldReadonly('countryRegion') ? '—' : '或填写历史地区文字'"
                      :maxlength="200"
                      :disabled="isFieldReadonly('countryRegion') || saving"
                    />
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('wechat')" :xs="24" :md="6">
                  <a-form-item label="微信" name="wechat">
                    <a-input v-model:value="draft.wechat" :disabled="isFieldReadonly('wechat') || saving" :maxlength="100" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('wechat')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('qq')" :xs="24" :md="6">
                  <a-form-item label="QQ" name="qq">
                    <a-input v-model:value="draft.qq" :disabled="isFieldReadonly('qq') || saving" :maxlength="50" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('qq')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('fax')" :xs="24" :md="6">
                  <a-form-item label="传真" name="fax">
                    <a-input v-model:value="draft.fax" :disabled="isFieldReadonly('fax') || saving" :maxlength="64" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('fax')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>
              </a-row>

              <!-- 其他联系人按槽位维护，保留历史空位 -->
              <div v-if="canViewContact('otherContactSlot')" class="contacts-block">
                <div class="contacts-block__header">
                  <span class="contacts-block__title">其他联系人（按原始位置号保存，保留历史空位）</span>
                  <a-button v-if="canEditContact('otherContactSlot') && !formReadonly" :disabled="saving" @click="handleAddContact">
                    <template #icon><PlusOutlined /></template>
                    添加联系人
                  </a-button>
                </div>
                <a-empty v-if="!draftContacts.length" description="暂无其他联系人" />
                <div v-else class="contacts-list">
                  <div v-for="(contact, idx) in draftContacts" :key="contact.slot" class="contacts-row">
                    <span class="contacts-row__slot">位置 #{{ contact.slot }}</span>
                    <a-input
                      v-if="canViewContact('otherContactName')"
                      v-model:value="contact.name"
                      :disabled="!canEditContact('otherContactName') || formReadonly || saving"
                      :maxlength="100"
                      aria-label="姓名"
                      :placeholder="formReadonly || !canEditContact('otherContactName') ? '—' : '姓名'"
                    />
                    <a-input
                      v-if="canViewContact('otherContactPhone')"
                      v-model:value="contact.phone"
                      :disabled="!canEditContact('otherContactPhone') || formReadonly || saving"
                      :maxlength="64"
                      aria-label="电话"
                      :placeholder="formReadonly || !canEditContact('otherContactPhone') ? '—' : '电话'"
                    />
                    <a-input
                      v-if="canViewContact('otherContactEmail')"
                      v-model:value="contact.email"
                      :disabled="!canEditContact('otherContactEmail') || formReadonly || saving"
                      :maxlength="255"
                      aria-label="邮箱"
                      :placeholder="formReadonly || !canEditContact('otherContactEmail') ? '—' : '邮箱'"
                    />
                    <a-input
                      v-if="canViewContact('otherContactPosition')"
                      v-model:value="contact.position"
                      :disabled="!canEditContact('otherContactPosition') || formReadonly || saving"
                      :maxlength="100"
                      aria-label="职务"
                      :placeholder="formReadonly || !canEditContact('otherContactPosition') ? '—' : '职务'"
                    />
                    <a-input
                      v-if="canViewContact('otherContactRemark')"
                      v-model:value="contact.remark"
                      :disabled="!canEditContact('otherContactRemark') || formReadonly || saving"
                      :maxlength="500"
                      aria-label="备注"
                      :placeholder="formReadonly || !canEditContact('otherContactRemark') ? '—' : '备注'"
                    />
                    <a-button v-if="canEditContact('otherContactSlot') && !formReadonly" danger :disabled="saving" @click="handleRemoveContact(idx)">
                      删除
                    </a-button>
                  </div>
                </div>
              </div>
            </div>

            <!-- 板块三：财务、银行与税票 -->
            <div v-if="visibleSections.finance" class="form-section-card">
              <div class="form-section-title">财务与银行资料（不自动建立收款账户）</div>
              <a-row :gutter="16">
                <a-col v-if="canView('creditCode')" :xs="24" :md="8">
                  <a-form-item label="统一社会信用代码" name="creditCode">
                    <a-input v-model:value="draft.creditCode" :disabled="isFieldReadonly('creditCode') || saving" :maxlength="64" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('creditCode')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('payee')" :xs="24" :md="8">
                  <a-form-item label="档案收款人" name="payee">
                    <a-input v-model:value="draft.payee" :disabled="isFieldReadonly('payee') || saving" :maxlength="160" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('payee')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('alipayAccount')" :xs="24" :md="8">
                  <a-form-item label="支付宝账号" name="alipayAccount">
                    <a-input
                      v-model:value="draft.alipayAccount"
                      :disabled="isFieldReadonly('alipayAccount') || saving"
                      :maxlength="100"
                      allow-clear
                    />
                    <p v-if="!formReadonly && isFieldReadonly('alipayAccount')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('bankName1')" :xs="24" :md="6">
                  <a-form-item label="开户银行" name="bankName1">
                    <a-input v-model:value="draft.bankName1" :disabled="isFieldReadonly('bankName1') || saving" :maxlength="160" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('bankName1')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('bankAccount1')" :xs="24" :md="6">
                  <a-form-item label="银行账号" name="bankAccount1">
                    <a-input v-model:value="draft.bankAccount1" :disabled="isFieldReadonly('bankAccount1') || saving" :maxlength="100" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('bankAccount1')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('bankName2')" :xs="24" :md="6">
                  <a-form-item label="开户银行2" name="bankName2">
                    <a-input v-model:value="draft.bankName2" :disabled="isFieldReadonly('bankName2') || saving" :maxlength="160" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('bankName2')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('bankAccount2')" :xs="24" :md="6">
                  <a-form-item label="银行账号2" name="bankAccount2">
                    <a-input v-model:value="draft.bankAccount2" :disabled="isFieldReadonly('bankAccount2') || saving" :maxlength="100" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('bankAccount2')" class="field-readonly-tip">【无修改权限】</p>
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
                <a-col v-if="canView('payCompanyId') && companySource" :xs="24" :md="12" :xl="6">
                  <a-form-item label="付款公司" name="payCompanyId">
                    <CommonSelect
                      type="basicCompany"
                      :value="draft.payCompanyId ?? undefined"
                      :historical-label="original?.payCompanyName"
                      :placeholder="isFieldReadonly('payCompanyId') ? '—' : undefined"
                      :disabled="formReadonly || !canEdit('payCompanyId') || saving"
                      @update:value="draft.payCompanyId = Array.isArray($event) ? undefined : $event"
                    />
                  </a-form-item>
                </a-col>
                <a-col v-if="canView('payTypeId')" :xs="24" :md="6">
                  <a-form-item label="付款方式" name="payTypeId">
                    <DictSelect
                      v-model:value="draft.payTypeId"
                      :dict-code="PARTNER_FACTORY_DICT_CODES.PAY_TYPE"
                      :use-id="true"
                      width="100%"
                      :disabled="isFieldReadonly('payTypeId') || saving"
                      :placeholder="isFieldReadonly('payTypeId') ? '—' : '请选择付款方式'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('payTypeId')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('invoiceTypeId')" :xs="24" :md="6">
                  <a-form-item label="发票类型" name="invoiceTypeId">
                    <DictSelect
                      v-model:value="draft.invoiceTypeId"
                      :dict-code="PARTNER_FACTORY_DICT_CODES.INVOICE_TYPE"
                      :use-id="true"
                      width="100%"
                      :disabled="isFieldReadonly('invoiceTypeId') || saving"
                      :placeholder="isFieldReadonly('invoiceTypeId') ? '—' : '请选择发票类型'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('invoiceTypeId')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('taxNumber')" :xs="24" :md="6">
                  <a-form-item label="税号" name="taxNumber">
                    <a-input v-model:value="draft.taxNumber" :disabled="isFieldReadonly('taxNumber') || saving" :maxlength="100" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('taxNumber')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('vatRegNumber')" :xs="24" :md="6">
                  <a-form-item label="增值税登记号" name="vatRegNumber">
                    <a-input v-model:value="draft.vatRegNumber" :disabled="isFieldReadonly('vatRegNumber') || saving" :maxlength="50" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('vatRegNumber')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('taxRate')" :xs="24" :md="6">
                  <a-form-item label="税率(%)" name="taxRate">
                    <a-input-number
                      v-model:value="draft.taxRate"
                      :string-mode="true"
                      :min="'0'"
                      :formatter="decimalInput"
                      :precision="4"
                      :disabled="isFieldReadonly('taxRate') || saving"
                      :placeholder="isFieldReadonly('taxRate') ? '—' : '如 13'"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('taxRate')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('invoiceTax')" :xs="24" :md="6">
                  <a-form-item label="票点(%)" name="invoiceTax">
                    <a-input-number
                      v-model:value="draft.invoiceTax"
                      :string-mode="true"
                      :min="'0'"
                      :formatter="decimalInput"
                      :precision="4"
                      :disabled="isFieldReadonly('invoiceTax') || saving"
                      :placeholder="isFieldReadonly('invoiceTax') ? '—' : '如 13'"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('invoiceTax')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('discountRate')" :xs="24" :md="6">
                  <a-form-item label="折扣率(%)" name="discountRate">
                    <a-input-number
                      v-model:value="draft.discountRate"
                      :string-mode="true"
                      :min="'0'"
                      :formatter="decimalInput"
                      :precision="4"
                      :disabled="isFieldReadonly('discountRate') || saving"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('discountRate')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('isInvoice')" :xs="24" :md="6">
                  <a-form-item label="是否开票" name="isInvoice">
                    <EnumSelect
                      v-model:value="draft.isInvoice"
                      enum-name="PARTNER_FACTORY_YES_NO_ENUM"
                      :options="PARTNER_FACTORY_YES_NO_OPTIONS"
                      :disabled="isFieldReadonly('isInvoice') || saving"
                      :placeholder="isFieldReadonly('isInvoice') ? '—' : '请选择'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('isInvoice')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('trade')" :xs="24" :md="8">
                  <a-form-item label="贸易条件" name="trade">
                    <a-select
                      v-model:value="draft.trade"
                      allow-clear
                      show-search
                      :options="tradeOptions"
                      :disabled="isFieldReadonly('trade') || saving"
                      :placeholder="isFieldReadonly('trade') ? '—' : '请选择贸易条件'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('trade')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('payTaxType')" :xs="24" :md="8">
                  <a-form-item label="纳税类型" name="payTaxType">
                    <a-select
                      v-model:value="draft.payTaxType"
                      allow-clear
                      show-search
                      :options="payTaxTypeOptions"
                      :disabled="isFieldReadonly('payTaxType') || saving"
                      :placeholder="isFieldReadonly('payTaxType') ? '—' : '请选择纳税类型'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('payTaxType')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>
              </a-row>
            </div>

            <!-- 板块四：生产、产能与排产参数 -->
            <div v-if="visibleSections.production" class="form-section-card">
              <div class="form-section-title">生产与排产参数</div>
              <a-row :gutter="16">
                <a-col v-if="canView('produceEfficiency')" :xs="24" :md="6">
                  <a-form-item label="生产效率" name="produceEfficiency" :rules="efficiencyRules">
                    <a-input-number
                      v-model:value="draft.produceEfficiency"
                      :string-mode="true"
                      :formatter="decimalInput"
                      :precision="2"
                      :disabled="isFieldReadonly('produceEfficiency') || saving"
                      :placeholder="isFieldReadonly('produceEfficiency') ? '—' : '大于 0 且不超过 2'"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('produceEfficiency')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('dailyQty')" :xs="24" :md="6">
                  <a-form-item label="日产量" name="dailyQty">
                    <a-input-number
                      v-model:value="draft.dailyQty"
                      :min="0"
                      :precision="0"
                      :disabled="isFieldReadonly('dailyQty') || saving"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('dailyQty')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('produceUnit')" :xs="24" :md="6">
                  <a-form-item label="生产单位" name="produceUnit">
                    <a-select
                      v-model:value="draft.produceUnit"
                      allow-clear
                      show-search
                      :options="produceUnitOptions"
                      :disabled="isFieldReadonly('produceUnit') || saving"
                      :placeholder="isFieldReadonly('produceUnit') ? '—' : '按字典显示文字存储'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('produceUnit')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('cpm')" :xs="24" :md="6">
                  <a-form-item label="CPM" name="cpm">
                    <a-input-number
                      v-model:value="draft.cpm"
                      :string-mode="true"
                      :min="'0'"
                      :formatter="decimalInput"
                      :precision="4"
                      :disabled="isFieldReadonly('cpm') || saving"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('cpm')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('workLineQty')" :xs="24" :md="6">
                  <a-form-item label="生产线数量（独立手填）" name="workLineQty">
                    <a-input-number
                      v-model:value="draft.workLineQty"
                      :min="0"
                      :precision="0"
                      :disabled="isFieldReadonly('workLineQty') || saving"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('workLineQty')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('latheOperatorQty')" :xs="24" :md="6">
                  <a-form-item label="车工人数" name="latheOperatorQty">
                    <a-input-number
                      v-model:value="draft.latheOperatorQty"
                      :min="0"
                      :precision="0"
                      :disabled="isFieldReadonly('latheOperatorQty') || saving"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('latheOperatorQty')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('otherStaffQty')" :xs="24" :md="6">
                  <a-form-item label="其他人员数量" name="otherStaffQty">
                    <a-input-number
                      v-model:value="draft.otherStaffQty"
                      :min="0"
                      :precision="0"
                      :disabled="isFieldReadonly('otherStaffQty') || saving"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('otherStaffQty')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('totalStaffQty')" :xs="24" :md="6">
                  <a-form-item label="总人数（独立手填）" name="totalStaffQty">
                    <a-input-number
                      v-model:value="draft.totalStaffQty"
                      :min="0"
                      :precision="0"
                      :disabled="isFieldReadonly('totalStaffQty') || saving"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('totalStaffQty')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('outsourceType')" :xs="24" :md="6">
                  <a-form-item label="外发模式" name="outsourceType">
                    <EnumSelect
                      v-model:value="draft.outsourceType"
                      enum-name="PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM"
                      :options="PARTNER_FACTORY_OUTSOURCE_TYPE_OPTIONS"
                      :disabled="isFieldReadonly('outsourceType') || saving"
                      :placeholder="isFieldReadonly('outsourceType') ? '—' : 'CMT / FOB'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('outsourceType')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('isMaterial')" :xs="24" :md="6">
                  <a-form-item label="是否向总部买料" name="isMaterial">
                    <EnumSelect
                      v-model:value="draft.isMaterial"
                      enum-name="PARTNER_FACTORY_YES_NO_ENUM"
                      :options="PARTNER_FACTORY_YES_NO_OPTIONS"
                      :disabled="isFieldReadonly('isMaterial') || saving"
                      :placeholder="isFieldReadonly('isMaterial') ? '—' : '请选择'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('isMaterial')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('certificationRequire')" :xs="24" :md="6">
                  <a-form-item label="认证要求" name="certificationRequire">
                    <a-select
                      v-model:value="draft.certificationRequire"
                      mode="multiple"
                      allow-clear
                      :options="certRequireOptions"
                      :disabled="isFieldReadonly('certificationRequire') || saving"
                      :placeholder="isFieldReadonly('certificationRequire') ? '—' : '可多选认证要求'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('certificationRequire')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('qualityRequirement')" :xs="24" :md="6">
                  <a-form-item label="品质情况" name="qualityRequirement">
                    <a-select
                      v-model:value="draft.qualityRequirement"
                      mode="multiple"
                      allow-clear
                      :options="qualityReqOptions"
                      :disabled="isFieldReadonly('qualityRequirement') || saving"
                      :placeholder="isFieldReadonly('qualityRequirement') ? '—' : '可多选品质情况'"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('qualityRequirement')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('scheduleCount')" :xs="24" :md="6">
                  <a-form-item label="排产人数" name="scheduleCount">
                    <a-input-number
                      v-model:value="draft.scheduleCount"
                      :min="0"
                      :precision="0"
                      :disabled="isFieldReadonly('scheduleCount') || saving"
                      :placeholder="isFieldReadonly('scheduleCount') ? '—' : '新档可空'"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('scheduleCount')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('apsIdx')" :xs="24" :md="6">
                  <a-form-item label="排产顺序" name="apsIdx">
                    <a-input-number
                      v-model:value="draft.apsIdx"
                      :min="0"
                      :precision="0"
                      :disabled="isFieldReadonly('apsIdx') || saving"
                      :placeholder="isFieldReadonly('apsIdx') ? '—' : '新档默认 0'"
                      style="width: 100%"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('apsIdx')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('isAutoAps')" :xs="24" :md="4">
                  <a-form-item label="参与自动排产" name="isAutoAps">
                    <EnumSelect
                      v-model:value="draft.isAutoAps"
                      enum-name="PARTNER_FACTORY_YES_NO_ENUM"
                      :options="PARTNER_FACTORY_YES_NO_OPTIONS"
                      :placeholder="isFieldReadonly('isAutoAps') ? '—' : undefined"
                      :disabled="isFieldReadonly('isAutoAps') || saving"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('isAutoAps')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('sendRefuse')" :xs="24" :md="4">
                  <a-form-item label="发出超期拒收" name="sendRefuse">
                    <EnumSelect
                      v-model:value="draft.sendRefuse"
                      enum-name="PARTNER_FACTORY_YES_NO_ENUM"
                      :options="PARTNER_FACTORY_YES_NO_OPTIONS"
                      :placeholder="isFieldReadonly('sendRefuse') ? '—' : undefined"
                      :disabled="isFieldReadonly('sendRefuse') || saving"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('sendRefuse')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('returnRefuse')" :xs="24" :md="4">
                  <a-form-item label="返工超期拒收" name="returnRefuse">
                    <EnumSelect
                      v-model:value="draft.returnRefuse"
                      enum-name="PARTNER_FACTORY_YES_NO_ENUM"
                      :options="PARTNER_FACTORY_YES_NO_OPTIONS"
                      :placeholder="isFieldReadonly('returnRefuse') ? '—' : undefined"
                      :disabled="isFieldReadonly('returnRefuse') || saving"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('returnRefuse')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('isGroupSchedule')" :xs="24" :md="6">
                  <a-form-item label="集团排产" name="isGroupSchedule">
                    <EnumSelect
                      v-model:value="draft.isGroupSchedule"
                      enum-name="PARTNER_FACTORY_YES_NO_ENUM"
                      :options="PARTNER_FACTORY_YES_NO_OPTIONS"
                      :disabled="isFieldReadonly('isGroupSchedule') || saving"
                      placeholder="未设置（存量空值）"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('isGroupSchedule')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('isFactorySchedule')" :xs="24" :md="6">
                  <a-form-item label="工厂排产" name="isFactorySchedule">
                    <EnumSelect
                      v-model:value="draft.isFactorySchedule"
                      enum-name="PARTNER_FACTORY_YES_NO_ENUM"
                      :options="PARTNER_FACTORY_YES_NO_OPTIONS"
                      :disabled="isFieldReadonly('isFactorySchedule') || saving"
                      placeholder="未设置（存量空值）"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('isFactorySchedule')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('pcRoleIds')" :xs="24" :md="12">
                  <a-form-item label="PC 端角色" name="pcRoleIds">
                    <a-select
                      v-if="canEditPcRoles()"
                      v-model:value="draft.pcRoleIds"
                      mode="multiple"
                      allow-clear
                      show-search
                      option-filter-prop="label"
                      :options="roleOptions"
                      :loading="rolesLoading"
                      :disabled="saving || loadingDetail"
                      @dropdown-visible-change="loadRoles"
                      placeholder="仅登记档案关联角色，不直接授权账号"
                    />
                    <a-input v-else :value="pcRoleDisplayText" disabled />
                    <p v-if="!formReadonly && isFieldReadonly('pcRoleIds')" class="field-readonly-tip">【无修改权限】</p>
                    <p v-else-if="!hasRoleManagePermission()" class="field-readonly-tip">【缺少角色查询权限，仅展示已关联角色】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canViewOutsourceProcess" :xs="24" :md="12">
                  <a-form-item label="外发工序" name="processIds">
                    <CommonSelect
                      v-if="canEditOutsourceProcess"
                      type="processOutsource"
                      multiple
                      :params="OUTSOURCE_ENABLED_PARAMS"
                      :value="activeProcessIds"
                      :disabled="saving"
                      placeholder="请选择外发工序（按选择顺序保存）"
                      @update:value="handleProcessIdsChange"
                    />
                    <a-input v-else :value="outsourceProcessDisplayText" disabled />
                    <ArchiveValues
                      v-if="!canEditOutsourceProcess || disabledProcessItems.length"
                      source="processOutsource" label="外发工序"
                      :ids="canEditOutsourceProcess ? disabledProcessItems.map((item) => item.id) : draft.processIds"
                      :enabled="basicReferences"
                    />
                    <div v-if="canEditOutsourceProcess && disabledProcessItems.length" class="disabled-ref-tags">
                      <span class="disabled-ref-label">历史已停用外发工序：</span>
                      <a-tag
                        v-for="item in disabledProcessItems"
                        :key="item.id"
                        :closable="!saving"
                        @close="handleRemoveDisabledProcess(item.id)"
                      >
                        {{ item.label }}
                      </a-tag>
                    </div>
                    <p v-if="!formReadonly && isFieldReadonly('processIds')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canViewApsNode" :xs="24" :md="12">
                  <a-form-item label="生产节点" name="nodeIds">
                    <CommonSelect
                      v-if="canEditApsNode"
                      type="apsNode"
                      multiple
                      :value="draft.nodeIds"
                      :historical-labels="apsNodeLabelMap"
                      :disabled="saving"
                      placeholder="请选择可承接的生产节点"
                      @update:value="handleNodeIdsChange"
                    />
                    <a-input v-else :value="apsNodeDisplayText" disabled />
                    <ArchiveValues
                      v-if="!canEditApsNode"
                      source="apsNode" label="生产节点" :ids="draft.nodeIds" :enabled="basicReferences"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('nodeIds')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>
              </a-row>
            </div>

            <!-- 板块五：基本图片与扩展备注 -->
            <div v-if="visibleSections.media" class="form-section-card">
              <div class="form-section-title">基本图片与备注</div>
              <a-row :gutter="16">
                <a-col v-if="canView('imageFileId1')" :xs="24" :md="8">
                  <a-form-item label="基本图片一" name="imageFileId1">
                    <FileUpload
                      :folder="FILE_FOLDER_TYPE_ENUM.PARTNER_ARCHIVE.value"
                      :default-file-list="imageFileList1"
                      :max-upload-size="1"
                      accept="image/*"
                      button-text="上传图片一"
                      :disabled="isFieldReadonly('imageFileId1') || saving"
                      @change="handleImageChange(1, $event)"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('imageFileId1')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('imageFileId2')" :xs="24" :md="8">
                  <a-form-item label="基本图片二" name="imageFileId2">
                    <FileUpload
                      :folder="FILE_FOLDER_TYPE_ENUM.PARTNER_ARCHIVE.value"
                      :default-file-list="imageFileList2"
                      :max-upload-size="1"
                      accept="image/*"
                      button-text="上传图片二"
                      :disabled="isFieldReadonly('imageFileId2') || saving"
                      @change="handleImageChange(2, $event)"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('imageFileId2')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('imageFileId3')" :xs="24" :md="8">
                  <a-form-item label="基本图片三" name="imageFileId3">
                    <FileUpload
                      :folder="FILE_FOLDER_TYPE_ENUM.PARTNER_ARCHIVE.value"
                      :default-file-list="imageFileList3"
                      :max-upload-size="1"
                      accept="image/*"
                      button-text="上传图片三"
                      :disabled="isFieldReadonly('imageFileId3') || saving"
                      @change="handleImageChange(3, $event)"
                    />
                    <p v-if="!formReadonly && isFieldReadonly('imageFileId3')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('extendStr1')" :xs="24" :md="8">
                  <a-form-item label="备用字段1" name="extendStr1">
                    <a-input v-model:value="draft.extendStr1" :disabled="isFieldReadonly('extendStr1') || saving" :maxlength="255" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('extendStr1')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('extendStr2')" :xs="24" :md="8">
                  <a-form-item label="备用字段2" name="extendStr2">
                    <a-input v-model:value="draft.extendStr2" :disabled="isFieldReadonly('extendStr2') || saving" :maxlength="255" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('extendStr2')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('extendStr3')" :xs="24" :md="8">
                  <a-form-item label="备用字段3" name="extendStr3">
                    <a-input v-model:value="draft.extendStr3" :disabled="isFieldReadonly('extendStr3') || saving" :maxlength="255" allow-clear />
                    <p v-if="!formReadonly && isFieldReadonly('extendStr3')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>

                <a-col v-if="canView('remark')" :xs="24" :md="24">
                  <a-form-item label="备注" name="remark">
                    <a-textarea v-model:value="draft.remark" :disabled="isFieldReadonly('remark') || saving" :maxlength="500" :rows="3" show-count />
                    <p v-if="!formReadonly && isFieldReadonly('remark')" class="field-readonly-tip">【无修改权限】</p>
                  </a-form-item>
                </a-col>
              </a-row>
            </div>
            <InlineFields :unsaved="isPanelDirty" v-if="!loadingDetail && !loadFailed" :disabled="formReadonly || saving || refreshingChild || !!childError || !!blocked" />
          </a-form>
        </a-tab-pane>

        <a-tab-pane v-if="userStore.hasPermission('partner:factory:accountQuery')" key="account" tab="收款账户" :disabled="!savedId">
          <AccountList
            ref="accountListRef"
            archive-type="factory"
            :archive-id="savedId"
            :readonly="saving || refreshingChild || !!blocked || !!childError"
            :archive-version="original?.version"
            :extension-version="original?.extensionVersion"
            @updated="handleChildReload"
          />
        </a-tab-pane>

        <a-tab-pane v-if="userStore.hasPermission('partner:factory:lineQuery')" key="lines" tab="生产线" :disabled="!savedId">
          <FactoryLines
            ref="linesRef"
            :capture-scroll="captureChildScroll"
            :parent-busy="saving || refreshingChild || !!blocked || !!childError"
            :archive-id="savedId"
            :archive-version="original?.version"
            :extension-version="original?.extensionVersion"
            @changed="handleChildReload"
          />
        </a-tab-pane>

        <a-tab-pane v-if="open && original?.id && userStore.hasPermission('srm:relation:query') && userStore.canViewField('srmRelation','archiveId')" key="relations" tab="供货分类">
          <ArchiveRelations :key="original.id" :archive-id="original.id" archive-type="FACTORY" @changed="primaryRelation?.refresh()"/>
        </a-tab-pane>
        <a-tab-pane v-if="open && original?.id && userStore.hasPermission('srm:score:query') && userStore.canViewField('srmScore', 'archiveId')" key="scores" tab="分类评分">
          <ArchiveScores @changed="primaryRelation?.refresh()" :key="original.id" :archive-id="original.id" archive-type="FACTORY"/>
        </a-tab-pane>
        <a-tab-pane v-if="open && original?.id && userStore.hasPermission('srm:review:query') && userStore.canViewField('srmReview', 'archiveId') && canView('name')" key="reviews" tab="评估任务">
          <ArchiveReviews :key="original.id" :archive-id="original.id" />
        </a-tab-pane>
        <a-tab-pane v-if="open && original?.id && userStore.hasPermission('srm:profile:query')" key="changes" tab="变更记录">
          <ArchiveChanges :key="original.id" :archive-id="original.id" :archive-type="2"/>
        </a-tab-pane>
        <a-tab-pane v-if="userStore.hasPermission('partner:factory:logQuery')" key="logs" tab="操作日志" :disabled="!savedId">
          <ArchiveLog archive-type="factory" :archive-id="savedId" />
        </a-tab-pane>
      </a-tabs>
    </a-spin>

    <template #footer="{ close: closePanel }">
      <div class="factory-form-footer">
        <a-space>
          <a-button :disabled="saving || refreshingChild" @click="closePanel">取消</a-button>
          <a-button
            v-if="activeTab === 'basic' && canSubmitBasic"
            type="primary"
            :loading="saving"
            :disabled="!!blocked || !!childError || loadFailed || loadingDetail || refreshingChild || !extra.ready.value || (!!original && !basicDirty && !extra.dirty.value)"
            data-design-button="保存" @click="handleSave"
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
  import { displayDecimal } from '/@/lib/decimal';
  import { usePartnerBasic } from '../basic-references';
  import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
  import { partnerRequest } from '/@/components/business/partner-options';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { decimalInput } from '/@/lib/decimal';
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import type { Rule } from 'ant-design-vue/es/form';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import AccountList from '/@/views/business/partner/account/list.vue';
  import ArchiveLog from '/@/views/business/partner/archive/components/archive-log.vue';
  import FactoryLines from './components/lines.vue';
  import { factoryApi } from '/@/api/business/partner/factory/factory-api';
  import type {
    PartnerConfigurationVO,
    PartnerContactModel,
    PartnerFactoryAddDTO,
    PartnerFactoryFileVO,
    PartnerFactoryUpdateDTO,
    PartnerFactoryVO,
  } from '/@/api/business/partner/factory/factory-model';
  import { categoryApi } from '/@/api/business/partner/category/category-api';
  import {
    buildCategoryTree,
    formatCategoryLabel,
    getCategoryResourceCode,
    type PartnerCategoryTreeNode,
    type PartnerFactoryTypeVO,
  } from '/@/api/business/partner/category/category-model';
  import { useArchiveRoleOptions } from '/@/views/business/partner/archive/role-options';
  import { archiveDraftChanges, matchesArchive, savedArchive } from '/@/views/business/partner/archive/child-refresh';
  import { savedKey, type ArchivePanel } from '../archive/saved-record';
  import {
    PARTNER_FACTORY_DICT_CODES,
    PARTNER_FACTORY_HANDOVER_POINT_OPTIONS,
    PARTNER_FACTORY_LEGACY_HANDOVER_POINTS,
    PARTNER_FACTORY_OUTSOURCE_TYPE_OPTIONS,
    PARTNER_FACTORY_STATUS_ENUM,
    PARTNER_FACTORY_YES_NO_OPTIONS,
  } from '/@/constants/business/partner/factory/factory-const';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const RESOURCE_CODE = 'partnerFactory';
  const OUTSOURCE_DISABLED_SUFFIX = '（已停用）';
  const OUTSOURCE_ENABLED_PARAMS = { onlyEnabled: true };
  const ROLE_LIST_PERMISSIONS = [
    'system:role:query',
    'system:role:add',
    'system:role:update',
    'system:role:delete',
    'system:user:add',
    'system:user:update',
  ] as const;

  const CHANGE_LABELS: Record<string, string> = {
    code: '编码',
    externalCode: '外部编码',
    name: '名称',
    shortName: '简称',
    typeIds: '加工类型',
    categoryIds: '加工厂分类',
    handoverPoint: '交接点',
    email: '档案邮箱',
    contactName: '主联系人',
    contactPhone: '联系电话',
    contactEmail: '主联系人邮箱',
    contactPosition: '主联系人职务',
    contactRemark: '主联系人备注',
    otherContacts: '其他联系人',
    address: '联系地址',
    otherAddress: '其他地址',
    countryRegion: '国家地区',
    wechat: '微信',
    qq: 'QQ',
    creditCode: '统一社会信用代码',
    fax: '传真',
    payee: '档案收款人',
    covenantId: '合同条款',
    currencyId: '币种',
    exchangeRate: '汇率',
    orderCompanyIds: '接单公司',
    countryId: '国家地区',
    payCompanyId: '付款公司',
    payTypeId: '付款方式',
    discountRate: '折扣率',
    bankName1: '开户银行',
    bankAccount1: '银行账号',
    bankName2: '开户银行2',
    bankAccount2: '银行账号2',
    alipayAccount: '支付宝账号',
    taxNumber: '税号',
    invoiceTypeId: '发票类型',
    invoiceTax: '票点',
    taxRate: '税率',
    isInvoice: '是否开票',
    vatRegNumber: '增值税登记号',
    trade: '贸易条件',
    payTaxType: '纳税类型',
    produceEfficiency: '生产效率',
    scheduleCount: '排产人数',
    apsIdx: '排产顺序',
    isAutoAps: '参与自动排产',
    sendRefuse: '发出超期拒收',
    returnRefuse: '返工超期拒收',
    isGroupSchedule: '集团排产',
    isFactorySchedule: '工厂排产',
    dailyQty: '日产量',
    produceUnit: '生产单位',
    cpm: 'CPM',
    outsourceType: '外发模式',
    isMaterial: '是否向总部买料',
    certificationRequire: '认证要求',
    qualityRequirement: '品质情况',
    workLineQty: '生产线数量',
    latheOperatorQty: '车工人数',
    otherStaffQty: '其他人员数量',
    totalStaffQty: '总人数',
    pcRoleIds: 'PC端角色',
    processIds: '外发工序',
    nodeIds: '生产节点',
    imageFileId1: '基本图片一',
    imageFileId2: '基本图片二',
    imageFileId3: '基本图片三',
    extendStr1: '备用字段1',
    extendStr2: '备用字段2',
    extendStr3: '备用字段3',
    remark: '备注',
    isGenCustomer: '是否生成客户',
  };

  type FactoryEditableField = keyof PartnerFactoryAddDTO;

  const SCALAR_EDITABLE_FIELDS: FactoryEditableField[] = [
    'code',
    'externalCode',
    'name',
    'shortName',
    'email',
    'contactName',
    'contactPhone',
    'contactEmail',
    'contactPosition',
    'contactRemark',
    'address',
    'otherAddress',
    'countryRegion',
    'wechat',
    'qq',
    'creditCode',
    'fax',
    'payee',
    'covenantId',
    'currencyId',
    'countryId',
    'exchangeRate',
    'payCompanyId',
    'payTypeId',
    'discountRate',
    'bankName1',
    'bankAccount1',
    'bankName2',
    'bankAccount2',
    'alipayAccount',
    'taxNumber',
    'invoiceTypeId',
    'invoiceTax',
    'taxRate',
    'isInvoice',
    'vatRegNumber',
    'trade',
    'payTaxType',
    'handoverPoint',
    'produceEfficiency',
    'scheduleCount',
    'apsIdx',
    'isAutoAps',
    'sendRefuse',
    'returnRefuse',
    'isGroupSchedule',
    'isFactorySchedule',
    'dailyQty',
    'produceUnit',
    'cpm',
    'outsourceType',
    'isMaterial',
    'workLineQty',
    'latheOperatorQty',
    'otherStaffQty',
    'totalStaffQty',
    'imageFileId1',
    'imageFileId2',
    'imageFileId3',
    'extendStr1',
    'extendStr2',
    'extendStr3',
    'remark',
    'isGenCustomer',
  ];

  const ARRAY_EDITABLE_FIELDS: FactoryEditableField[] = [
    'typeIds',
    'categoryIds',
    'certificationRequire',
    'qualityRequirement',
    'orderCompanyIds',
    'pcRoleIds',
    'processIds',
  ];

  type FactoryFormDraft = Omit<
    Partial<PartnerFactoryAddDTO>,
    | 'payTypeId'
    | 'invoiceTypeId'
    | 'isInvoice'
    | 'outsourceType'
    | 'isMaterial'
    | 'isAutoAps'
    | 'sendRefuse'
    | 'returnRefuse'
    | 'isGroupSchedule'
    | 'isFactorySchedule'
    | 'isGenCustomer'
  > & {
    payTypeId?: Id;
    invoiceTypeId?: Id;
    isInvoice?: number;
    outsourceType?: number;
    isMaterial?: number;
    isAutoAps?: number;
    sendRefuse?: number;
    returnRefuse?: number;
    isGroupSchedule?: number;
    isFactorySchedule?: number;
    isGenCustomer?: number;
  };

  const props = withDefaults(
    defineProps<{
      configuration?: PartnerConfigurationVO | null;
      factoryTypes?: PartnerFactoryTypeVO[];
      navigation?: RecordNavigation;
    }>(),
    {
      configuration: null,
      navigation: undefined,
    }
  );

  const emit = defineEmits<{
    reloadList: [savedId?: Id];
  }>();

  const PrimaryRelation = defineAsyncComponent(() => import('/@/views/business/srm/profile/components/primary-relation.vue'));
  const primaryRelation = ref<{ refresh: () => void }>();
  const ArchiveRelations = defineAsyncComponent(() => import('/@/views/business/srm/relation/list.vue'));
  const ArchiveScores = defineAsyncComponent(() => import('/@/views/business/srm/score/components/archive-scores.vue'));
  const ArchiveReviews = defineAsyncComponent(() => import('/@/views/business/srm/review/list.vue'));
  const ArchiveChanges = defineAsyncComponent(() => import('/@/views/business/srm/profile/list.vue'));
  const userStore = useUserStore();
  const dictStore = useDictStore();

  const open = ref(false);
  const activeTab = ref<'basic' | 'account' | 'lines' | 'logs' | 'relations' | 'scores' | 'reviews' | 'changes'>('basic');
  const loadingDetail = ref(false);
  const refreshingChild = ref(false);
  const refreshedBaseline = shallowRef<FactoryFormDraft>();
  const childError = ref('');
  const loadFailed = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const savedLocked = ref(false);
  const extra = useInlineFields('partnerFactory');
  const detailOnlyMode = ref(false);

  const panelRef = ref<ArchivePanel>();
  const formRef = ref<FormInstance>();
  const accountListRef = ref<{ requestClose: () => Promise<boolean>; refresh: () => Promise<void> }>();
  const linesRef = ref<{ busy?: boolean; requestClose: () => Promise<boolean>; isDirty: () => boolean; refresh: () => Promise<void> }>();
  const captureChildScroll = () => panelRef.value?.captureScroll?.();

  const original = shallowRef<PartnerFactoryVO | null>(null);
  const draft = ref<FactoryFormDraft>({});
  const draftContacts = ref<PartnerContactModel[]>([]);
  const imageFileList1 = ref<UploadPreviewFile[]>([]);
  const imageFileList2 = ref<UploadPreviewFile[]>([]);
  const imageFileList3 = ref<UploadPreviewFile[]>([]);

  const localFactoryTypes = shallowRef<PartnerFactoryTypeVO[]>([]);
  const categoryTreeOptions = shallowRef<PartnerCategoryTreeNode[]>([]);
  const disabledProcessItems = ref<Array<{ id: Id; label: string }>>([]);

  let mounted = true;
  let openSeq = 0;

  const savedId = computed<Id | null>(() => original.value?.id ?? null);
  const canCreate = computed(() => userStore.hasPermission('partner:factory:create'));
  const canUpdate = computed(() => userStore.hasPermission('partner:factory:update'));
  const canRename = computed(() => userStore.hasPermission('partner:factory:rename'));
  const canGenCustomer = computed(() => userStore.hasPermission('partner:factory:genCustomer'));
  const canQueryCustomer = computed(() => userStore.hasPermission('customer:archive:query'));
  const canViewCustomerCode = computed(() => canQueryCustomer.value && userStore.canViewField('customer', 'code'));
  const canViewCustomerName = computed(() => canQueryCustomer.value && userStore.canViewField('customer', 'name'));
  const canQueryOutsource = computed(() => userStore.hasPermission('process:outsource:query'));
  const canViewOutsourceSource = computed(
    () => userStore.canViewField('processOutsource', 'code') || userStore.canViewField('processOutsource', 'name')
  );
  const canQueryApsNode = computed(() => userStore.hasPermission('aps:node:query'));
  const canViewApsNodeName = computed(() => userStore.canViewField('apsNode', 'name'));
  const hasRoleManagePermission = () => ROLE_LIST_PERMISSIONS.some((perm) => userStore.hasPermission(perm));
  const canView = (field: keyof PartnerFactoryVO) => userStore.canViewField(RESOURCE_CODE, field);
  // 保留已有客户绑定时，编码与名称需同步修改。关联不可见时使用服务端针对当前字段的判定。
  const customerCodeLocked = computed(() =>
    canView('isGenCustomer') && original.value?.isGenCustomer === 1 && draft.value.isGenCustomer === 1 &&
    (!userStore.hasPermission('customer:archive:update') || !userStore.canEditField('customer', 'code'))
  );
  const customerNameLocked = computed(() =>
    canView('isGenCustomer') && original.value?.isGenCustomer === 1 && draft.value.isGenCustomer === 1 &&
    (!userStore.hasPermission('customer:archive:update') || !userStore.canEditField('customer', 'name'))
  );
  const canEdit = (field: FactoryEditableField) =>
    field === 'covenantId' || field === 'currencyId' || field === 'exchangeRate' ? referenceWritable(field) :
    !(field === 'code' && original.value && (original.value.codeWritable !== true || customerCodeLocked.value)) &&
    !(field === 'name' && original.value && (original.value.nameWritable !== true || customerNameLocked.value)) &&
    !(original.value && ['bankAccount1', 'bankAccount2', 'alipayAccount'].includes(field)) &&
    userStore.canEditField(RESOURCE_CODE, field === 'countryId' ? 'countryRegion' : field);
  const canViewContact = (field: string) => userStore.canViewField(RESOURCE_CODE, field);
  const canEditContact = (field: string) => userStore.canEditField(RESOURCE_CODE, field);

  const formReadonly = computed(() => {
    if (detailOnlyMode.value || !!blocked.value) return true;
    return original.value ? !canUpdate.value : !canCreate.value;
  });

  const canEditPcRoles = () => !formReadonly.value && canView('pcRoleIds') && canEdit('pcRoleIds') && hasRoleManagePermission();
  const { roleOptions, rolesLoading, loadRoles, resetRoles } = useArchiveRoleOptions(open, canEditPcRoles);
  const canViewOutsourceProcess = computed(() => canView('processIds') && canQueryOutsource.value && canViewOutsourceSource.value);
  const canEditOutsourceProcess = computed(() => !formReadonly.value && canViewOutsourceProcess.value && canEdit('processIds'));
  const canViewApsNode = computed(() => canView('nodeIds') && canQueryApsNode.value && canViewApsNodeName.value);
  const canEditApsNode = computed(() => !formReadonly.value && canViewApsNode.value && canEdit('nodeIds'));

  const pcRoleDisplayText = computed(() => {
    const names = original.value?.pcRoleNames;
    return Array.isArray(names) && names.length ? names.join('、') : '—';
  });

  const outsourceProcessDisplayText = computed(() => {
    const names = original.value?.processNames;
    if (Array.isArray(names) && names.length) return names.join('、');
    const ids = original.value?.processIds;
    if (Array.isArray(ids) && ids.length) return `已关联 ${ids.length} 项`;
    return '—';
  });

  const apsNodeDisplayText = computed(() => {
    const names = original.value?.nodeNames;
    return Array.isArray(names) && names.length ? names.join('、') : '—';
  });

  /** 仅按服务端授权返回的可见节点名称构造初始标签映射，避免加载中闪现主键 ID */
  const apsNodeLabelMap = computed<Record<Id, string>>(() => {
    const ids = original.value?.nodeIds ?? [];
    const names = original.value?.nodeNames ?? [];
    const map: Record<Id, string> = {};
    for (let idx = 0; idx < ids.length; idx += 1) {
      const label = names[idx];
      if (ids[idx] && label) map[ids[idx]] = label;
    }
    return map;
  });

  const disabledProcessIdSet = computed(() => new Set(disabledProcessItems.value.map((item) => item.id)));
  const activeProcessIds = computed<Id[]>(() => (draft.value.processIds ?? []).filter((id) => !disabledProcessIdSet.value.has(id)));

  const basicReferences = computed(() => open.value && activeTab.value === 'basic' && userStore.hasPermission('partner:factory:query'));
  const { opened: categoryOpen, allowed: showCategory, describe: categoryText } = useCategoryOptions(
    () => 'partnerFactoryCategory', () => categoryTreeOptions.value, () => basicReferences.value && canView('categoryIds')
  );
  const { referenceWritable, covenantSource, companySource, currencySource, regionSource, rateSource, selectMoney, seedCurrency, loadingRate } = usePartnerBasic(
    RESOURCE_CODE,
    () => draft.value,
    () => !formReadonly.value && open.value,
    () => openSeq,
    () => original.value
  );
  function browsePartner(field: 'currencyId' | 'covenantId') {
    if (!basicReferences.value || saving.value || refreshingChild.value || formReadonly.value || !canEdit(field) ||
        loadingDetail.value || loadFailed.value || childError.value || savedLocked.value) return;
    return partnerRequest(RESOURCE_CODE, field, !original.value);
  }
  function choosePartner(field: 'currencyId' | 'covenantId', id: Id) {
    if (!browsePartner(field) || draft.value[field] === id) return;
    draft.value[field] = id;
    if (field === 'currencyId') void selectMoney(id);
  }
  const anyVisible = (...fields: (keyof PartnerFactoryVO)[]) => fields.some(canView);
  const visibleSections = computed(() => ({
    basic: anyVisible('code', 'externalCode', 'name', 'shortName', 'typeIds', 'categoryIds', 'handoverPoint', 'isGenCustomer') ||
      (!!original.value && (canView('status') || canViewCustomerCode.value || canViewCustomerName.value)),
    contact: anyVisible('email', 'contactName', 'contactPhone', 'contactEmail', 'contactPosition', 'contactRemark',
      'address', 'otherAddress', 'countryRegion', 'wechat', 'qq', 'fax') || canViewContact('otherContactSlot'),
    finance: anyVisible('creditCode', 'payee', 'alipayAccount', 'bankName1', 'bankAccount1', 'bankName2', 'bankAccount2',
      'payTypeId', 'invoiceTypeId', 'taxNumber', 'vatRegNumber', 'taxRate', 'invoiceTax', 'discountRate', 'isInvoice', 'trade', 'payTaxType') ||
      (canView('covenantId') && covenantSource.value) || (canView('currencyId') && currencySource.value) ||
      (canView('exchangeRate') && rateSource.value) || (anyVisible('orderCompanyIds', 'payCompanyId') && companySource.value),
    production: anyVisible('produceEfficiency', 'dailyQty', 'produceUnit', 'cpm', 'workLineQty', 'latheOperatorQty',
      'otherStaffQty', 'totalStaffQty', 'outsourceType', 'isMaterial', 'certificationRequire', 'qualityRequirement',
      'scheduleCount', 'apsIdx', 'isAutoAps', 'sendRefuse', 'returnRefuse', 'isGroupSchedule', 'isFactorySchedule', 'pcRoleIds') ||
      canViewOutsourceProcess.value || canViewApsNode.value,
    media: anyVisible('imageFileId1', 'imageFileId2', 'imageFileId3', 'extendStr1', 'extendStr2', 'extendStr3', 'remark'),
  }));

  function chooseRegion(value: Id | Id[] | undefined) {
    if (Array.isArray(value)) return;
    draft.value.countryId = value;
    draft.value.countryRegion = value ? null : original.value?.countryId ? null : original.value?.countryRegion ?? null;
  }
  function isFieldReadonly(field: FactoryEditableField): boolean {
    if (formReadonly.value) return true;
    return !canEdit(field);
  }

  function canEditNameField(field: 'name' | 'shortName'): boolean {
    if (!canEdit(field)) return false;
    if (original.value && !canRename.value) return false;
    return true;
  }

  function isNameFieldReadonly(field: 'name' | 'shortName'): boolean {
    if (formReadonly.value) return true;
    return !canEditNameField(field);
  }

  function canEditGenCustomer(): boolean {
    return canEdit('isGenCustomer') && canGenCustomer.value;
  }

  function isGenCustomerReadonly(): boolean {
    if (formReadonly.value) return true;
    return !canEditGenCustomer();
  }

  function handleGenCustomerChange(checked: boolean | string | number) {
    draft.value.isGenCustomer = checked ? 1 : 0;
  }

  function canEditArrayField(field: FactoryEditableField): boolean {
    if (!canEdit(field)) return false;
    if (field === 'processIds') return canQueryOutsource.value && canViewOutsourceSource.value;
    return true;
  }

  /** 从详情有序返回的外发工序中识别历史停用项（后端统一追加“（已停用）”后缀） */
  function extractDisabledProcessItems(vo: PartnerFactoryVO): Array<{ id: Id; label: string }> {
    const ids = Array.isArray(vo.processIds) ? vo.processIds : [];
    const names = Array.isArray(vo.processNames) ? vo.processNames : [];
    if (!ids.length || names.length !== ids.length) return [];
    const items: Array<{ id: Id; label: string }> = [];
    for (let idx = 0; idx < ids.length; idx += 1) {
      const label = names[idx];
      if (typeof label === 'string' && label.endsWith(OUTSOURCE_DISABLED_SUFFIX)) {
        items.push({ id: ids[idx], label });
      }
    }
    return items;
  }

  /** 变更启用态外发工序时按原相对位置保留未移除的历史停用项，并按新选择顺序保存启用项 */
  function handleProcessIdsChange(val: Id | Id[] | undefined) {
    const nextActive = normalizeStringArray(Array.isArray(val) ? val : []);
    if (!disabledProcessItems.value.length) {
      draft.value.processIds = nextActive;
      return;
    }
    const disabledSet = disabledProcessIdSet.value;
    const merged: Id[] = [];
    let activeCursor = 0;
    for (const id of draft.value.processIds ?? []) {
      if (disabledSet.has(id)) {
        merged.push(id);
      } else if (activeCursor < nextActive.length) {
        merged.push(nextActive[activeCursor]);
        activeCursor += 1;
      }
    }
    while (activeCursor < nextActive.length) {
      merged.push(nextActive[activeCursor]);
      activeCursor += 1;
    }
    draft.value.processIds = normalizeStringArray(merged);
  }

  function handleRemoveDisabledProcess(processId: Id) {
    disabledProcessItems.value = disabledProcessItems.value.filter((item) => item.id !== processId);
    draft.value.processIds = (draft.value.processIds ?? []).filter((id) => id !== processId);
  }

  function handleNodeIdsChange(val: Id | Id[] | undefined) {
    draft.value.nodeIds = normalizeStringArray(Array.isArray(val) ? val : []);
  }

  /** 计算可见生产节点相对初始详情的增删差异，避免整量覆盖跨部门隐藏节点 */
  function computeNodeIdDiff(): { addedNodeIds: Id[]; removedNodeIds: Id[] } {
    const baseIds = normalizeStringArray(original.value?.nodeIds);
    const currentIds = normalizeStringArray(draft.value.nodeIds);
    const baseSet = new Set(baseIds);
    const currentSet = new Set(currentIds);
    return {
      addedNodeIds: currentIds.filter((id) => !baseSet.has(id)),
      removedNodeIds: baseIds.filter((id) => !currentSet.has(id)),
    };
  }

  const canSubmitBasic = computed(() => {
    if (formReadonly.value || loadFailed.value) return false;
    // 关联选择器必须在本档可用。不能用已隐藏的来源或只读的历史名称判断表单可编辑。
    const anyScalarWritable = SCALAR_EDITABLE_FIELDS.some((field) => {
      if (field === 'name' || field === 'shortName') return canEditNameField(field);
      if (field === 'isGenCustomer') return canEditGenCustomer();
      if (field === 'covenantId' && (!canView(field) || !covenantSource.value)) return false;
      if (field === 'currencyId' && !currencySource.value) return false;
      if (field === 'exchangeRate' && !rateSource.value) return false;
      if (field === 'payCompanyId' && !companySource.value) return false;
      if ((field === 'countryId' || field === 'countryRegion') && draft.value.countryId && !regionSource.value) return false;
      return canEdit(field);
    });
    const anyArrayWritable = ARRAY_EDITABLE_FIELDS.some((field) => {
      if (field === 'pcRoleIds') return canEditPcRoles();
      if (field === 'orderCompanyIds' && !companySource.value) return false;
      return canEditArrayField(field);
    });
    const anyContactWritable = canViewContact('otherContactSlot') && (
      canEditContact('otherContactSlot') || (draftContacts.value.length > 0 &&
        ['otherContactName', 'otherContactPhone', 'otherContactEmail', 'otherContactPosition', 'otherContactRemark'].some(canEditContact))
    );
    return extra.writable.value || anyScalarWritable || anyArrayWritable || canEditApsNode.value || anyContactWritable;
  });

  const panelTitle = computed(() => {
    if (savedLocked.value) return '加工厂档案已保存';
    if (loadingDetail.value || loadFailed.value) return '加工厂档案详情';
    if (!original.value) return '新增加工厂';
    const title = canSubmitBasic.value && !childError.value ? '编辑加工厂档案' : '加工厂档案详情';
    const label = (canView('name') && original.value.name) || (canView('code') && original.value.code);
    return label ? `${title} · ${label}` : title;
  });

  const factoryTypeOptions = computed(() => {
    const source = props.factoryTypes ?? localFactoryTypes.value;
    return source.map((item) => ({
      value: item.id,
      label: item.name || item.id,
    }));
  });

  /** 交接点下拉：手工仅开放 2/4/7/8；若存量档案原值为历史 1/3/5，以禁用项回显防止丢失 */
  const handoverSelectOptions = computed(() => {
    const legacySet = new Set<number>(PARTNER_FACTORY_LEGACY_HANDOVER_POINTS);
    const currentOrigin = original.value?.handoverPoint;
    return PARTNER_FACTORY_HANDOVER_POINT_OPTIONS.filter((opt) => {
      if (!legacySet.has(opt.value)) return true;
      return currentOrigin === opt.value || draft.value.handoverPoint === opt.value;
    }).map((opt) => ({
      value: opt.value,
      label: legacySet.has(opt.value) ? `${opt.desc}（历史只读）` : opt.desc,
      disabled: legacySet.has(opt.value),
    }));
  });

  function dictLabelOptions(dictCode: string) {
    return dictStore
      .getDictData(dictCode)
      .filter((item: { disabledFlag?: boolean }) => !item.disabledFlag)
      .map((item: { dataLabel: string }) => ({ value: item.dataLabel, label: item.dataLabel }));
  }

  const tradeOptions = computed(() => dictLabelOptions(PARTNER_FACTORY_DICT_CODES.TRADE));
  const payTaxTypeOptions = computed(() => dictLabelOptions(PARTNER_FACTORY_DICT_CODES.PAY_TAX_TYPE));
  const produceUnitOptions = computed(() => dictLabelOptions(PARTNER_FACTORY_DICT_CODES.PRODUCE_UNIT));
  const certRequireOptions = computed(() => dictLabelOptions(PARTNER_FACTORY_DICT_CODES.CERT_REQUIRE));
  const qualityReqOptions = computed(() => dictLabelOptions(PARTNER_FACTORY_DICT_CODES.QUALITY_REQ));

  const codeRules = computed<Rule[]>(() => {
    if (formReadonly.value || !canEdit('code')) return [];
    // 新建时若未开启平台自动编号，或编辑态，则要求编码非空；新建允许留空走平台 PF 自动发号
    if (original.value || props.configuration?.autoCodeEnabled === false) {
      return [{ required: true, whitespace: true, message: '请输入加工厂编码' }];
    }
    return [];
  });

  const nameRules = computed<Rule[]>(() => {
    if (formReadonly.value || !canEditNameField('name')) return [];
    return [{ required: true, whitespace: true, message: '请输入加工厂名称' }];
  });

  /**
   * 构造简称/邮箱/主联系人/联系电话/联系地址 5 项标星字段规则：
   * 新建保持强制必填；编辑态下原值本就为空（导入或历史缺项）且未修改时不阻断局部保存，
   * 原值非空或用户主动键入空白则仍强制非空。
   */
  function editableRequiredRules(field: 'shortName' | 'email' | 'contactName' | 'contactPhone' | 'address', messageText: string): Rule[] {
    if (formReadonly.value) return [];
    const editable = field === 'shortName' ? canEditNameField('shortName') : canEdit(field);
    if (!editable) return [];
    if (!original.value) {
      return [{ required: true, whitespace: true, message: messageText }];
    }
    const origVal = normalizeText(original.value[field]);
    if (origVal !== null) {
      return [{ required: true, whitespace: true, message: messageText }];
    }
    return [
      {
        validator: async (_rule: unknown, value: unknown) => {
          if (value === undefined || value === null || value === '') return Promise.resolve();
          if (typeof value === 'string' && !value.trim()) {
            return Promise.reject(new Error(messageText));
          }
          return Promise.resolve();
        },
      },
    ];
  }

  const efficiencyRules = computed<Rule[]>(() => {
    if (formReadonly.value || !canEdit('produceEfficiency')) return [];
    return [
      {
        validator: async (_rule: unknown, value: unknown) => {
          if (value === undefined || value === null || value === '') return Promise.resolve();
          const num = Number(value);
          // 旧档案存在百分数口径，编辑其他字段不改变原值，也不替用户推断换算比例。
          if (original.value?.produceEfficiency != null && num === Number(original.value.produceEfficiency)) return Promise.resolve();
          if (!Number.isFinite(num) || num <= 0 || num > 2) {
            return Promise.reject(new Error('生产效率必须大于 0 且不超过 2'));
          }
          return Promise.resolve();
        },
      },
    ];
  });

  const trackedDraft = computed(() => ({
    ...draft.value,
    otherContacts: draftContacts.value,
  }));

  function toPreviewFiles(file?: PartnerFactoryFileVO | null): UploadPreviewFile[] {
    if (!file?.id) return [];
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

  function handleImageChange(slot: 1 | 2 | 3, files: UploadPreviewFile[]) {
    const nextFile = Array.isArray(files) && files.length ? files[0] : null;
    const nextId = (nextFile?.id as Id | undefined) ?? null;
    if (slot === 1) {
      imageFileList1.value = nextFile ? [nextFile] : [];
      draft.value.imageFileId1 = nextId;
    } else if (slot === 2) {
      imageFileList2.value = nextFile ? [nextFile] : [];
      draft.value.imageFileId2 = nextId;
    } else {
      imageFileList3.value = nextFile ? [nextFile] : [];
      draft.value.imageFileId3 = nextId;
    }
  }

  function handleAddContact() {
    const maxSlot = draftContacts.value.reduce((max, item) => Math.max(max, Number(item.slot || 0)), 0);
    draftContacts.value = [...draftContacts.value, { slot: maxSlot + 1, name: null, phone: null, email: null, position: null, remark: null }];
  }

  function handleRemoveContact(index: number) {
    draftContacts.value = draftContacts.value.filter((_, idx) => idx !== index);
  }

  function normalizeText(val: unknown): string | null {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed ? trimmed : null;
  }

  function normalizeDecimalText(val: unknown): string | null {
    if (val === undefined || val === null || val === '') return null;
    return String(val).trim() || null;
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

  function normalizeContacts(list: PartnerContactModel[]): PartnerContactModel[] {
    return list
      .map((item) => ({
        slot: Number(item.slot),
        name: normalizeText(item.name),
        phone: normalizeText(item.phone),
        email: normalizeText(item.email),
        position: normalizeText(item.position),
        remark: normalizeText(item.remark),
      }))
      .sort((a, b) => a.slot - b.slot);
  }

  function contactsChanged(): boolean {
    const current = normalizeContacts(draftContacts.value);
    const base = normalizeContacts(original.value?.otherContacts ?? []);
    return JSON.stringify(current) !== JSON.stringify(base);
  }

  const DECIMAL_FIELDS = new Set<FactoryEditableField>(['exchangeRate', 'discountRate', 'invoiceTax', 'taxRate', 'produceEfficiency', 'cpm']);
  const INT_FIELDS = new Set<FactoryEditableField>([
    'isInvoice',
    'handoverPoint',
    'scheduleCount',
    'apsIdx',
    'isAutoAps',
    'sendRefuse',
    'returnRefuse',
    'isGroupSchedule',
    'isFactorySchedule',
    'dailyQty',
    'outsourceType',
    'isMaterial',
    'workLineQty',
    'latheOperatorQty',
    'otherStaffQty',
    'totalStaffQty',
    'isGenCustomer',
  ]);

  function normalizeFieldValue(field: FactoryEditableField, raw: unknown): unknown {
    if (DECIMAL_FIELDS.has(field)) return normalizeDecimalText(raw);
    if (INT_FIELDS.has(field)) return normalizeInt(raw);
    if (ARRAY_EDITABLE_FIELDS.includes(field)) return normalizeStringArray(raw);
    return normalizeText(raw);
  }

  function isFieldChanged(field: FactoryEditableField): boolean {
    if (!original.value) return true;
    const current = draft.value[field];
    const base = (original.value as unknown as Record<string, unknown>)[field];
    if (ARRAY_EDITABLE_FIELDS.includes(field)) {
      return !sameStringArray(current, base);
    }
    const left = normalizeFieldValue(field, current);
    const right = normalizeFieldValue(field, base);
    if (field === 'exchangeRate') return displayDecimal(String(left ?? '')) !== displayDecimal(String(right ?? ''));
    if (DECIMAL_FIELDS.has(field) && left !== null && right !== null) {
      return Number(left) !== Number(right);
    }
    return left !== right;
  }

  function buildCreatePayload(): PartnerFactoryAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of SCALAR_EDITABLE_FIELDS) {
      if (field === 'isGenCustomer') {
        if (!canEditGenCustomer()) continue;
      } else if (!canEdit(field)) {
        continue;
      }
      const val = normalizeFieldValue(field, draft.value[field]);
      if (val !== null && val !== undefined) {
        payload[field] = val;
      }
    }
    for (const field of ARRAY_EDITABLE_FIELDS) {
      if (!canEditArrayField(field)) continue;
      const arr = normalizeStringArray(draft.value[field]);
      if (arr.length) {
        payload[field] = arr;
      }
    }
    if (canEditApsNode.value) {
      const nodeIds = normalizeStringArray(draft.value.nodeIds);
      if (nodeIds.length) {
        payload.nodeIds = nodeIds;
      }
    }
    if (draftContacts.value.length && canEditContact('otherContactSlot')) {
      payload.otherContacts = normalizeContacts(draftContacts.value);
    }
    return payload as PartnerFactoryAddDTO;
  }

  function buildUpdatePayload(): { payload: PartnerFactoryUpdateDTO; hasChange: boolean } {
    const base = original.value!;
    const payload: Record<string, unknown> = {
      id: base.id,
      version: base.version,
      extensionVersion: base.extensionVersion,
    };
    let hasChange = false;
    for (const field of SCALAR_EDITABLE_FIELDS) {
      if (field === 'name' || field === 'shortName') {
        if (!canEditNameField(field)) continue;
      } else if (field === 'isGenCustomer') {
        if (!canEditGenCustomer()) continue;
      } else if (!canEdit(field)) {
        continue;
      }
      if (isFieldChanged(field)) {
        payload[field] = normalizeFieldValue(field, draft.value[field]);
        hasChange = true;
      }
    }
    for (const field of ARRAY_EDITABLE_FIELDS) {
      if (!canEditArrayField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = normalizeStringArray(draft.value[field]);
        hasChange = true;
      }
    }
    if (canEditApsNode.value) {
      const { addedNodeIds, removedNodeIds } = computeNodeIdDiff();
      if (addedNodeIds.length) {
        payload.addedNodeIds = addedNodeIds;
        hasChange = true;
      }
      if (removedNodeIds.length) {
        payload.removedNodeIds = removedNodeIds;
        hasChange = true;
      }
    }
    if (contactsChanged()) {
      const anyContactEditable =
        canEditContact('otherContactSlot') ||
        ['otherContactName', 'otherContactPhone', 'otherContactEmail', 'otherContactPosition', 'otherContactRemark'].some((key) =>
          canEditContact(key)
        );
      if (anyContactEditable) {
        payload.otherContacts = normalizeContacts(draftContacts.value);
        hasChange = true;
      }
    }
    return { payload: payload as unknown as PartnerFactoryUpdateDTO, hasChange };
  }

  const basicDirty = computed(() => {
    if (!open.value || loadFailed.value) return false;
    if (!original.value) {
      return Boolean(
        normalizeText(draft.value.name) ||
          normalizeText(draft.value.shortName) ||
          normalizeText(draft.value.code) ||
          normalizeText(draft.value.email) ||
          normalizeText(draft.value.contactName) ||
          normalizeText(draft.value.contactPhone) ||
          normalizeText(draft.value.address) ||
          draft.value.isGenCustomer === 1 ||
          (draft.value.processIds?.length ?? 0) > 0 ||
          (draft.value.nodeIds?.length ?? 0) > 0
      );
    }
    return buildUpdatePayload().hasChange;
  });

  const isPanelDirty = computed(() => (!savedLocked.value && (basicDirty.value || extra.dirty.value)) || Boolean(linesRef.value?.isDirty()));

  function buildCreateDefaults(seedTypeId?: Id | null): FactoryFormDraft {
    return {
      code: null,
      externalCode: null,
      name: null,
      shortName: null,
      typeIds: seedTypeId ? [seedTypeId] : [],
      categoryIds: [],
      email: null,
      contactName: null,
      contactPhone: null,
      contactEmail: null,
      contactPosition: null,
      contactRemark: null,
      address: null,
      otherAddress: null,
      countryRegion: null,
      wechat: null,
      qq: null,
      creditCode: null,
      fax: null,
      payee: null,
      covenantId: undefined,
      currencyId: undefined,
      exchangeRate: null,
      orderCompanyIds: [],
      countryId: undefined,
      payCompanyId: undefined,
      payTypeId: undefined,
      discountRate: null,
      bankName1: null,
      bankAccount1: null,
      bankName2: null,
      bankAccount2: null,
      alipayAccount: null,
      taxNumber: null,
      invoiceTypeId: undefined,
      invoiceTax: null,
      taxRate: null,
      isInvoice: undefined,
      vatRegNumber: null,
      trade: null,
      payTaxType: null,
      handoverPoint: null,
      produceEfficiency: null,
      scheduleCount: null,
      apsIdx: 0,
      isAutoAps: 0,
      sendRefuse: 0,
      returnRefuse: 0,
      isGroupSchedule: 0,
      isFactorySchedule: 0,
      dailyQty: null,
      produceUnit: null,
      cpm: null,
      outsourceType: undefined,
      isMaterial: undefined,
      certificationRequire: [],
      qualityRequirement: [],
      workLineQty: null,
      latheOperatorQty: null,
      otherStaffQty: null,
      totalStaffQty: null,
      pcRoleIds: [],
      processIds: [],
      nodeIds: [],
      imageFileId1: null,
      imageFileId2: null,
      imageFileId3: null,
      extendStr1: null,
      extendStr2: null,
      extendStr3: null,
      remark: null,
      isGenCustomer: 0,
    };
  }

  function factoryDraft(vo: PartnerFactoryVO): FactoryFormDraft {
    return {
      code: vo.code ?? null,
      externalCode: vo.externalCode ?? null,
      name: vo.name ?? null,
      shortName: vo.shortName ?? null,
      typeIds: vo.typeIds ? [...vo.typeIds] : [],
      categoryIds: vo.categoryIds ? [...vo.categoryIds] : [],
      email: vo.email ?? null,
      contactName: vo.contactName ?? null,
      contactPhone: vo.contactPhone ?? null,
      contactEmail: vo.contactEmail ?? null,
      contactPosition: vo.contactPosition ?? null,
      contactRemark: vo.contactRemark ?? null,
      address: vo.address ?? null,
      otherAddress: vo.otherAddress ?? null,
      countryRegion: vo.countryRegion ?? null,
      wechat: vo.wechat ?? null,
      qq: vo.qq ?? null,
      creditCode: vo.creditCode ?? null,
      fax: vo.fax ?? null,
      payee: vo.payee ?? null,
      covenantId: vo.covenantId ?? undefined,
      currencyId: vo.currencyId ?? undefined,
      exchangeRate: vo.exchangeRate ?? null,
      orderCompanyIds: vo.orderCompanyIds ? [...vo.orderCompanyIds] : [],
      countryId: vo.countryId ?? undefined,
      payCompanyId: vo.payCompanyId ?? undefined,
      payTypeId: vo.payTypeId ?? undefined,
      discountRate: vo.discountRate ?? null,
      bankName1: vo.bankName1 ?? null,
      bankAccount1: vo.bankAccount1 ?? null,
      bankName2: vo.bankName2 ?? null,
      bankAccount2: vo.bankAccount2 ?? null,
      alipayAccount: vo.alipayAccount ?? null,
      taxNumber: vo.taxNumber ?? null,
      invoiceTypeId: vo.invoiceTypeId ?? undefined,
      invoiceTax: vo.invoiceTax ?? null,
      taxRate: vo.taxRate ?? null,
      isInvoice: vo.isInvoice ?? undefined,
      vatRegNumber: vo.vatRegNumber ?? null,
      trade: vo.trade ?? null,
      payTaxType: vo.payTaxType ?? null,
      handoverPoint: vo.handoverPoint ?? null,
      produceEfficiency: vo.produceEfficiency ?? null,
      scheduleCount: vo.scheduleCount ?? null,
      apsIdx: vo.apsIdx ?? null,
      isAutoAps: vo.isAutoAps ?? undefined,
      sendRefuse: vo.sendRefuse ?? undefined,
      returnRefuse: vo.returnRefuse ?? undefined,
      isGroupSchedule: vo.isGroupSchedule ?? undefined,
      isFactorySchedule: vo.isFactorySchedule ?? undefined,
      dailyQty: vo.dailyQty ?? null,
      produceUnit: vo.produceUnit ?? null,
      cpm: vo.cpm ?? null,
      outsourceType: vo.outsourceType ?? undefined,
      isMaterial: vo.isMaterial ?? undefined,
      certificationRequire: vo.certificationRequire ? [...vo.certificationRequire] : [],
      qualityRequirement: vo.qualityRequirement ? [...vo.qualityRequirement] : [],
      workLineQty: vo.workLineQty ?? null,
      latheOperatorQty: vo.latheOperatorQty ?? null,
      otherStaffQty: vo.otherStaffQty ?? null,
      totalStaffQty: vo.totalStaffQty ?? null,
      pcRoleIds: vo.pcRoleIds ? [...vo.pcRoleIds] : [],
      processIds: vo.processIds ? [...vo.processIds] : [],
      nodeIds: vo.nodeIds ? [...vo.nodeIds] : [],
      imageFileId1: vo.imageFileId1 ?? null,
      imageFileId2: vo.imageFileId2 ?? null,
      imageFileId3: vo.imageFileId3 ?? null,
      extendStr1: vo.extendStr1 ?? null,
      extendStr2: vo.extendStr2 ?? null,
      extendStr3: vo.extendStr3 ?? null,
      remark: vo.remark ?? null,
      isGenCustomer: vo.isGenCustomer ?? undefined,
      otherContacts: (vo.otherContacts ?? []).map((item) => ({ ...item })),
    };
  }

  function hydrateFromDetail(vo: PartnerFactoryVO, changes: Partial<FactoryFormDraft> = {}) {
    const { otherContacts, ...basic } = { ...factoryDraft(vo), ...changes };
    original.value = vo;
    draft.value = basic;
    draftContacts.value = otherContacts ?? [];
    if (!Object.hasOwn(changes, 'imageFileId1')) imageFileList1.value = toPreviewFiles(vo.imageFile1);
    if (!Object.hasOwn(changes, 'imageFileId2')) imageFileList2.value = toPreviewFiles(vo.imageFile2);
    if (!Object.hasOwn(changes, 'imageFileId3')) imageFileList3.value = toPreviewFiles(vo.imageFile3);
    disabledProcessItems.value = extractDisabledProcessItems(vo);
  }

  async function loadReferenceOptions(seq: number, session: ReturnType<typeof captureSession>) {
    const tasks: Promise<void>[] = [];
    // 空数组表示上层已取到空结果。仅未提供类型数据时由本表单读取。
    if (props.factoryTypes === undefined && canView('typeIds') && userStore.hasPermission('partner:factoryType:query')) {
      tasks.push(
        categoryApi
          .queryTypes()
          .then((res) => {
            if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
            localFactoryTypes.value = Array.isArray(res.data) ? res.data : [];
          })
          .catch((error) => {
            if (!mounted || seq !== openSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
            errorReporter.captureError(error);
          })
      );
    }
    if (canView('categoryIds') && userStore.hasPermission('partner:factoryCategory:query')) {
      tasks.push(
        categoryApi
          .queryTree('factory')
          .then((res) => {
            if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
            const catResource = getCategoryResourceCode('factory');
            const canViewCatCode = userStore.canViewField(catResource, 'code');
            const canViewCatName = userStore.canViewField(catResource, 'name');
            const canViewCatParent = userStore.canViewField(catResource, 'parentId');
            categoryTreeOptions.value = buildCategoryTree(
              Array.isArray(res.data) ? res.data : [],
              (row) => formatCategoryLabel(row, canViewCatCode, canViewCatName),
              canViewCatParent
            );
          })
          .catch((error) => {
            if (!mounted || seq !== openSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
            errorReporter.captureError(error);
          })
      );
    }
    await Promise.all(tasks);
  }

  /** 打开新建加工厂面板，须自动带入左侧已选加工类型 */
  async function showCreate(seedTypeId?: Id | null) {
    if (saving.value) return;
    savedLocked.value = false;
    const seq = ++openSeq;
    clearChildState();
    resetRoles();
    const session = captureSession();
    blocked.value = '';
    loadFailed.value = false;
    detailOnlyMode.value = false;
    original.value = null;
    activeTab.value = 'basic';
    draft.value = buildCreateDefaults(seedTypeId);
    draftContacts.value = [];
    disabledProcessItems.value = [];
    imageFileList1.value = [];
    imageFileList2.value = [];
    imageFileList3.value = [];
    open.value = true;
    await Promise.all([extra.load(undefined, undefined), loadReferenceOptions(seq, session), seedCurrency(() => seq === openSeq && !original.value)]);
    await nextTick();
    if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
    panelRef.value?.resetChanges?.();
  }

  /** 仅复用准入页本次读取的同一加工厂原档。其他入口按主键读取最新详情。 */
  async function showDetail(id: Id, detailOnly = false, initial?: PartnerFactoryVO) {
    if (saving.value) return;
    savedLocked.value = false;
    const seq = ++openSeq;
    clearChildState();
    resetRoles();
    const session = captureSession();
    blocked.value = '';
    loadFailed.value = false;
    detailOnlyMode.value = detailOnly;
    activeTab.value = 'basic';
    open.value = true;
    loadingDetail.value = true;
    try {
      const request = initial?.id === id && initial.archiveType === 2 && initial.admitted === false
        ? Promise.resolve({ data: initial })
        : factoryApi.queryDetail(id);
      const detail = request.then(async ({ data }) => {
        if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
        if (data.id !== id || !userStore.hasPermission('partner:factory:detail')) {
          loadFailed.value = true;
          return;
        }
        hydrateFromDetail(data);
        await Promise.all([extra.load(id, data.version), loadRoles(!!draft.value.pcRoleIds?.length)]);
      });
      await Promise.all([detail, loadReferenceOptions(seq, session)]);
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
    if (!open.value || saving.value || linesRef.value?.busy || loadingDetail.value || refreshingChild.value || childError.value || !canSubmitBasic.value) return false;
    saving.value = true;
    const session = captureSession();
    const seq = openSeq;
    const before = original.value;
    const current = () => mounted && open.value && seq === openSeq && isCurrentSession(session);
    const canRead = () => userStore.hasPermission('partner:factory:detail');
    const restore = panelRef.value?.captureScroll?.();
    let targetId = before?.id;
    let committed = false;
    try {
      if (!extra.validate()) return false;
      if (!original.value && canEdit('code')) {
        const issue = supplierCodeIssue(draft.value.code);
        if (issue) {
          message.warning(issue);
          return false;
        }
      }
      const onlyExtra = !!original.value && extra.dirty.value && !basicDirty.value;
      if (!onlyExtra) await formRef.value?.validate();
      if (!mounted || !open.value || seq !== openSeq || childError.value || !canSubmitBasic.value || !isCurrentSession(session)) return false;
      // 防御性校验交接点不可手工新选历史值 1/3/5
      const legacySet = new Set<number>(PARTNER_FACTORY_LEGACY_HANDOVER_POINTS);
      const nextHandover = draft.value.handoverPoint;
      if (nextHandover !== undefined && nextHandover !== null && legacySet.has(nextHandover)) {
        if (!original.value || original.value.handoverPoint !== nextHandover) {
          message.warning('手工仅允许选择裁片加工、外发加工、洗水或成衣外购');
          return false;
        }
      }

      if (!before) {
        const result = await factoryApi.create(extra.attach(buildCreatePayload()));
        targetId = result?.data;
      } else {
        const { payload, hasChange } = buildUpdatePayload();
        if (!hasChange && !extra.dirty.value) {
          message.info('当前没有未保存的基本信息修改');
          return true;
        }
        if (hasChange) await factoryApi.update(extra.attach(payload));
        else await extra.saveOnly();
      }
      if (!current()) return false;
      committed = true;
      message.success(before ? '加工厂信息已保存' : '加工厂已创建');
      emit('reloadList', targetId);
      if (!savedKey(targetId) || !canRead()) throw new Error('无可用的加工厂主键或查询权限');
      const { data } = await factoryApi.queryDetail(targetId);
      if (!current()) return false;
      if (!canRead() || !savedArchive(before, data, targetId, onlyExtra) || (data.archiveType != null && data.archiveType !== 2)) {
        throw new Error('加工厂详情版本不可用');
      }
      hydrateFromDetail(data);
      await Promise.all([extra.load(targetId, data.version, false, undefined, undefined, true), loadRoles(!!draft.value.pcRoleIds?.length)]);
      if (!current()) return false;
      if (!extra.ready.value || extra.problem.value) throw new Error('加工厂扩展资料不可用');
      await nextTick();
      if (!current()) return false;
      panelRef.value?.resetChanges?.();
      await restore?.();
      return true;
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (committed) {
        savedLocked.value = true;
        blocked.value = '加工厂档案已保存，未能读取最新资料。请关闭窗口并刷新核对。';
        await nextTick();
        if (current()) panelRef.value?.resetChanges?.();
        return false;
      }
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return false;
      }
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请刷新核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        blocked.value = msg || '加工厂数据或权限已发生变化，请关闭窗口后刷新核对';
      }
      return false;
    } finally {
      if (mounted && seq === openSeq) {
        saving.value = false;
      }
    }
  }

  function clearChildState() {
    refreshingChild.value = false;
    refreshedBaseline.value = undefined;
    childError.value = '';
  }

  async function handleChildReload() {
    emit('reloadList', original.value?.id);
    const before = original.value;
    if (!before || !open.value || loadingDetail.value || blocked.value || childError.value || saving.value) return;
    const restore = panelRef.value?.captureScroll?.();
    const seq = ++openSeq;
    const session = captureSession();
    const current = () => mounted && open.value && seq === openSeq && original.value === before && isCurrentSession(session);
    const canRead = () => userStore.hasPermission('partner:factory:detail');
    const block = (reason: string) => {
      if (current()) childError.value = reason + '。已保留本次输入并暂停保存，请核对后重新打开档案。';
    };
    refreshingChild.value = true;
    try {
      if (!canRead()) return block('加工厂详情权限已变化');
      const { data: latest } = await factoryApi.queryDetail(before.id);
      if (!current()) return;
      if (!canRead() || !matchesArchive(before, latest)) return block('无法核对加工厂的最新版本');
      const ready = await extra.refreshVersion(before.id, before.version, latest.version, () => current() && canRead());
      if (!current()) return;
      if (!ready || !canRead()) return block('动态字段已变化或暂时无法核对');
      const baseline = factoryDraft(latest);
      const changes = archiveDraftChanges<FactoryFormDraft>(factoryDraft(before), trackedDraft.value, baseline, [
        ['currencyId', 'exchangeRate'],
        ['countryId', 'countryRegion'],
        ['code', 'isGenCustomer'],
      ]);
      if (!changes) return block('其他人或外部系统也修改了正在编辑的资料');
      if (('code' in changes && latest.codeWritable !== true) || ('name' in changes && latest.nameWritable !== true)) {
        return block('部分已修改的加工厂资料现在仅供查看');
      }
      // 仅以服务器回读值重置离开提示，保留未提交输入及其变更字段名。
      refreshedBaseline.value = baseline;
      hydrateFromDetail(latest, changes);
      await nextTick();
      if (mounted && seq === openSeq && isCurrentSession(session)) {
        panelRef.value?.resetChanges?.();
        await restore?.();
      }
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      block('读取最新加工厂资料失败');
      errorReporter.captureError(error);
    } finally {
      if (seq === openSeq) {
        refreshedBaseline.value = undefined;
        refreshingChild.value = false;
      }
    }
  }

  async function requestClose(): Promise<boolean> {
    if (!open.value) return true;
    if (saving.value || loadingDetail.value || refreshingChild.value) return false;
    const accountOk = accountListRef.value ? await accountListRef.value.requestClose() : true;
    if (!accountOk) return false;
    const linesOk = linesRef.value ? await linesRef.value.requestClose() : true;
    if (!linesOk) return false;
    if (panelRef.value) {
      return panelRef.value.requestClose();
    }
    close();
    return true;
  }

  function close() {
    openSeq += 1;
    savedLocked.value = false;
    saving.value = false;
    loadingDetail.value = false;
    clearChildState();
    open.value = false;
    blocked.value = '';
    loadFailed.value = false;
    original.value = null;
    draft.value = {};
    draftContacts.value = [];
    disabledProcessItems.value = [];
    imageFileList1.value = [];
    imageFileList2.value = [];
    imageFileList3.value = [];
  }

  watch(() => [userStore.loginStamp, userStore.permissionVersion] as const, () => {
    if (open.value) close();
  });

  onBeforeUnmount(() => {
    mounted = false;
    openSeq += 1;
  });

  defineExpose({
    open,
    saving,
    draft,
    showCreate,
    showDetail,
    handleSave,
    requestClose,
    close,
  });
</script>

<style scoped lang="less">
  @import '../archive/form-sections.less';

  .contacts-block {
    margin-top: 8px;
    margin-bottom: 12px;
    padding-top: 12px;
    border-top: 1px dashed #e8e8e8;
  }

  .contacts-block__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .contacts-block__title {
    font-size: 13px;
    font-weight: 500;
    color: var(--di-secondary);
  }

  .contacts-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .contacts-row {
    display: grid;
    grid-template-columns: 76px repeat(5, minmax(0, 1fr)) auto;
    gap: 8px;
    align-items: center;
  }

  @container partner (max-width: 920px) {
    .contacts-row {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
      padding-block: 10px;
      border-bottom: 1px solid var(--record-border);
    }
    .contacts-row__slot { grid-column: 1 / -1; }
  }

  .contacts-row__slot {
    font-size: 12px;
    color: var(--di-secondary);
  }

  .factory-form-footer {
    display: flex;
    justify-content: flex-start;
  }

  .disabled-ref-tags {
    margin-top: 6px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .disabled-ref-label {
    font-size: 12px;
    color: var(--di-secondary);
  }
</style>
