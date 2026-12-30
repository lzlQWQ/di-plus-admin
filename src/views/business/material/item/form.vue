<template>
  <RecordPanel
    :page="!inDialog"
    :dialog-width="inDialog ? 1520 : undefined"
    :class="{ 'material-archive-dialog': inDialog }"
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :save-changes="busy || readOnly || blocked ? undefined : save"
    :title="panelTitle"
    :navigation="loading || original.id ? navigation : undefined"
    :dirty="dirty"
    :busy="busy"
    @close="close"
  >
    <template #sections>
      <ArchiveTabBar
        v-if="open && !loading && !unavailable"
        v-model="tab"
        :tabs="usageTabs"
        :counts="{
          规格明细: draft.specs?.length,
          年份季节: draft.seasons?.length,
          辅助单位: draft.units?.length,
          成分明细: draft.elements?.length,
          扩展属性: draft.attributes?.length,
          风险评估: draft.risks?.length,
          图片列表: images.length,
          附件与备注: attachments.length,
        }"
      />
    </template>
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <a-alert v-else-if="lockReason" type="info" :message="lockReason" show-icon />
      <ReferenceValues v-if="open && !loading && !unavailable && original.mergedIntoId" :source="resource"
        :label="accessory ? '合并后辅料档案' : '合并后面料档案'" :id="original.mergedIntoId"
        :enabled="view('mergedIntoId') && view('name')" />
      <a-form v-if="open && !loading && !unavailable" ref="formRef" :model="draft" layout="vertical" :disabled="busy" class="material-form">
        <a-alert
          v-show="tab === '基本信息'"
          v-if="!original.id && !blocked && view('code')"
          type="info"
          show-icon
          message="编码留空时自动生成，也可录入旧编码。"
        />
        <MaterialVariants
          :tab="tab"
          @switch="tab = $event"
          ref="variants"
          :id="original.id"
          :version="original.version"
          :dirty="dirty"
          v-model:specs="draft.specs"
          v-model:units="draft.units"
          v-model:seasons="draft.seasons"
          :purchase="draft.purchaseUnitId"
          :process="draft.processUnitId"
          :busy="busy"
          :view="view" :show-section="showSection"
          :writable="writable"
        >
          <template #basic>
            <a-card
              v-if="
                showSection('imageIds') ||
                showSection('colors') ||
                showSection('code') ||
                showSection('composition') ||
                showSection('gramWeight') ||
                showSection('fabricWidth') ||
                showSection('name') ||
                showSection('categoryId')
              "
              size="small"
              title="基本信息"
              data-section="基本信息"
              ><a-row :gutter="20">
                <a-col v-if="view('imageIds') && design.shown('imageIds')" :span="24" class="front-back">
                  <ProductPhoto label="正面" :width="88" :file="images[0]" />
                  <ProductPhoto label="背面" :width="88" :file="images[1]" />
                  <a-button v-if="tabs.includes('图片列表')" type="link" @click="tab = '图片列表'">图片列表</a-button>
                </a-col>
                <a-col v-if="view('code') && design.shown('code')" data-design-field="code" :span="24"
                  ><a-form-item
                    name="code"
                    label="物料编码"
                    :rules="original.id && writable('code') ? [{ required: true, whitespace: true, message: '请填写物料编码' }] : []"
                    ><a-input
                      v-model:value="draft.code"
                      :maxlength="80"
                      :disabled="!writable('code') || busy"
                      allow-clear
                      :placeholder="original.id ? undefined : '留空自动生成，也可输入旧编码'"
                    />
                    <div v-if="!readOnly && !writable('code') && !blocked" class="denied">无修改权限</div></a-form-item
                ></a-col>
                <FieldSlot after="code" :disabled="readOnly || busy || !!blocked" :full="true" />
                <a-col v-if="view('name') && design.shown('name')" data-design-field="name" :xs="24" :md="24"
                  ><a-form-item name="name" label="物料名称" :rules="writable('name') ? [{ required: true, message: '请填写物料名称' }] : []"
                    ><a-input v-model:value="draft.name" :disabled="!writable('name') || busy" :maxlength="160" allow-clear />
                    <div v-if="!readOnly && !writable('name') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
                <FieldSlot after="name" :disabled="readOnly || busy || !!blocked" :full="true" />
                <a-col v-if="view('categoryId') && design.shown('categoryId')" data-design-field="categoryId" :xs="24" :md="24"
                  ><a-form-item
                    name="categoryId"
                    label="物料分类"
                    :rules="writable('categoryId') ? [{ required: true, message: '请填写物料分类' }] : []"
                    >
                    <a-button v-if="canChooseDirectory" type="link" class="category-mode" :disabled="busy" @click="directoryChoice = !useDirectory">
                      {{ useDirectory ? '按物料分类选择' : '按供货分类选择' }}
                    </a-button>
                    <SupplyCategory v-if="useDirectory" ref="supplyCategory" v-model:value="draft.categoryId"
                      :active="tab === '基本信息' && view('srmCategoryName')"
                      :main-name="accessory ? '辅料' : '面料'" :existing-path="draft.categoryId === original.categoryId ? originalPath : ''"
                      :existing-category-id="view('srmCategoryName') ? original.srmCategoryId : undefined" :version="original.version"
                      :editable="writable('categoryId')" :disabled="busy" :archive-id="!original.id ? archiveId : undefined" />
                    <template v-else>
                      <CategoryTreeSelect :archive="resource" material v-model:value="draft.categoryId" :disabled="!writable('categoryId') || busy" />
                      <small v-if="draft.categoryId === original.categoryId">{{ originalPath }}</small>
                      <ReferenceValues v-if="draft.categoryId && draft.categoryId === original.categoryId && original.srmCategoryId"
                        source="srmDirectory" label="当前供货分类" :id="original.srmCategoryId"
                        :enabled="tab === '基本信息' && view('srmCategoryName')" />
                    </template>
                    <div v-if="view('normalizeIssue') && original.normalizeIssue && draft.categoryId === original.categoryId">
                      {{ original.normalizeIssue }}
                    </div>
                    <div v-if="!readOnly && !writable('categoryId') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
                <FieldSlot after="categoryId" :disabled="readOnly || busy || !!blocked" :full="true" />
                <a-col v-if="view('composition') && design.shown('composition')" data-design-field="composition" :xs="24" :md="24"
                  ><a-form-item name="composition" :required="companyRequired('composition')" label="成分"
                    ><a-input
                      v-if="!draft.elements?.length"
                      v-model:value="draft.composition"
                      :disabled="!writable('composition') || busy"
                      :maxlength="200"
                      allow-clear
                    />
                    <span v-else>{{ compositionSummary || '根据「成分明细」自动汇总' }}</span>
                    <div v-if="!readOnly && !writable('composition') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
                <FieldSlot after="composition" :disabled="readOnly || busy || !!blocked" :full="true" />
                <a-col v-if="view('gramWeight') && design.shown('gramWeight')" data-design-field="gramWeight" :xs="24" :md="24"
                  ><a-form-item name="gramWeight" :required="companyRequired('gramWeight')" label="克重（g/㎡）"
                    ><DecimalNumber
                      v-model:value="draft.gramWeight"
                      :disabled="!writable('gramWeight') || busy"
                      :precision="8"
                      :min="0"
                      style="width: 100%"
                    />
                    <div v-if="!readOnly && !writable('gramWeight') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
                <FieldSlot after="gramWeight" :disabled="readOnly || busy || !!blocked" :full="true" />
                <a-col v-if="view('fabricWidth') && design.shown('fabricWidth')" data-design-field="fabricWidth" :xs="24" :md="24"
                  ><a-form-item name="fabricWidth" :required="companyRequired('fabricWidth')" label="幅宽（cm）"
                    ><DecimalNumber
                      v-model:value="draft.fabricWidth"
                      :disabled="!writable('fabricWidth') || busy"
                      :precision="8"
                      :min="0"
                      style="width: 100%"
                    />
                    <div v-if="!readOnly && !writable('fabricWidth') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
                <FieldSlot after="fabricWidth" :disabled="readOnly || busy || !!blocked" :full="true" />
                <a-col v-if="view('colors') && design.shown('colors')" data-design-field="colors" :span="24">
                  <a-form-item name="colors" :required="companyRequired('colors')" label="颜色及色号">
                    <div v-for="(color, index) in draft.colors" :key="color.id ?? index" class="material-color-row">
                      <a-input v-model:value="color.code" aria-label="色号" :maxlength="100" placeholder="色号" :disabled="!writable('colors') || busy" />
                      <a-input v-model:value="color.name" aria-label="颜色名称" :maxlength="100" placeholder="颜色名称" :disabled="!writable('colors') || busy" />
                      <a-button v-if="writable('colors')" :disabled="busy" type="link" danger @click="draft.colors?.splice(index, 1)">移除</a-button>
                    </div>
                    <a-button v-if="writable('colors')" :disabled="busy || (draft.colors?.length ?? 0) >= 100" type="dashed" @click="draft.colors = [...(draft.colors ?? []), { code: '', name: '' }]">
                      添加颜色
                    </a-button>
                  </a-form-item>
                </a-col>
                <FieldSlot after="colors" :disabled="readOnly || busy || !!blocked" :full="true" />
              </a-row>
            </a-card>
          </template>
          <template #units>
            <a-row :gutter="20">
              <a-col v-if="canPickConversion" :span="24">
                <a-button :disabled="busy" @click="pickingConversion = true">从单位换算带入</a-button>
              </a-col>
              <a-col v-if="view('purchaseUnitId') && design.shown('purchaseUnitId')" data-design-field="purchaseUnitId" :xs="24" :md="24"
                ><a-form-item
                  name="purchaseUnitId"
                  label="采购单位"
                  :rules="writable('purchaseUnitId') ? [{ required: true, message: '请填写采购单位' }] : []"
                  ><DictSelect
                    :value="draft.purchaseUnitId ?? undefined"
                    @update:value="draft.purchaseUnitId = $event"
                    :disabled="!writable('purchaseUnitId') || busy"
                    use-id
                    mode="default"
                    width="100%"
                    :dict-code="MATERIAL_UNIT"
                  />
                  <div v-if="!readOnly && !writable('purchaseUnitId') && !blocked" class="denied">无修改权限</div></a-form-item
                ></a-col
              >
              <FieldSlot after="purchaseUnitId" :disabled="readOnly || busy || !!blocked" :full="true" />
              <a-col v-if="view('processUnitId') && design.shown('processUnitId')" data-design-field="processUnitId" :xs="24" :md="24"
                ><a-form-item
                  name="processUnitId"
                  label="工艺单位"
                  :rules="writable('processUnitId') ? [{ required: true, message: '请填写工艺单位' }] : []"
                  ><DictSelect
                    :value="draft.processUnitId ?? undefined"
                    @update:value="draft.processUnitId = $event"
                    :disabled="!writable('processUnitId') || busy"
                    use-id
                    mode="default"
                    width="100%"
                    :dict-code="MATERIAL_UNIT"
                  />
                  <div v-if="!readOnly && !writable('processUnitId') && !blocked" class="denied">无修改权限</div></a-form-item
                ></a-col
              >
              <FieldSlot after="processUnitId" :disabled="readOnly || busy || !!blocked" :full="true" />
            </a-row>
          </template>
          <template #process>
            <a-card v-if="showSection('shrinkWarp') || showSection('shrinkWeft') || showSection('lossRate')" size="small" data-section="规格与工艺" title="规格与工艺"
              ><a-row :gutter="20">
                <a-col v-if="view('shrinkWarp') && design.shown('shrinkWarp')" data-design-field="shrinkWarp" :xs="24" :md="8"
                  ><a-form-item name="shrinkWarp" :required="companyRequired('shrinkWarp')" label="经缩率（%）"
                    ><DecimalNumber
                      v-model:value="draft.shrinkWarp"
                      :disabled="!writable('shrinkWarp') || busy"
                      :precision="8"
                      :min="0"
                      style="width: 100%"
                    />
                    <div v-if="!readOnly && !writable('shrinkWarp') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
            <FieldSlot after="shrinkWarp" :disabled="readOnly || busy || !!blocked" :full="false" />
                <a-col v-if="view('shrinkWeft') && design.shown('shrinkWeft')" data-design-field="shrinkWeft" :xs="24" :md="8"
                  ><a-form-item name="shrinkWeft" :required="companyRequired('shrinkWeft')" label="纬缩率（%）"
                    ><DecimalNumber
                      v-model:value="draft.shrinkWeft"
                      :disabled="!writable('shrinkWeft') || busy"
                      :precision="8"
                      :min="0"
                      style="width: 100%"
                    />
                    <div v-if="!readOnly && !writable('shrinkWeft') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
            <FieldSlot after="shrinkWeft" :disabled="readOnly || busy || !!blocked" :full="false" />
                <a-col v-if="view('lossRate') && design.shown('lossRate')" data-design-field="lossRate" :xs="24" :md="8"
                  ><a-form-item name="lossRate" :required="companyRequired('lossRate')" label="损耗率（%）"
                    ><DecimalNumber
                      v-model:value="draft.lossRate"
                      :disabled="!writable('lossRate') || busy"
                      :precision="8"
                      :min="0"
                      style="width: 100%"
                    />
                    <div v-if="!readOnly && !writable('lossRate') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
            <FieldSlot after="lossRate" :disabled="readOnly || busy || !!blocked" :full="false" />
              </a-row></a-card
            >
          </template>
        </MaterialVariants>
        <MaterialDetails
          :tab="tab"
          @switch="tab = $event"
          ref="detailEditor"
          :resource="resource"
          :specs="draft.specs"
          :colors="draft.colors"
          v-model:locations="draft.locations"
          :elements="draft.elements"
          @update:elements="
            (rows?: MaterialElement[]) => {
              draft.elements = rows;
              if (!rows?.length && original.elements?.length) draft.composition = null;
            }
          "
          v-model:attributes="draft.attributes"
          v-model:risks="draft.risks"
          :view="view"
          :writable="writable"
          :busy="busy"
        />
        <a-card
          v-if="
            showSection('supplierName') ||
            showSection('supplierCode') ||
            showSection('costPrice') ||
            showSection('purchasePrice') ||
            showSection('netPrice') ||
            showSection('minOrder') ||
            showSection('leadDays') ||
            showSection('safetyStock')
          "
          size="small"
          v-show="tab === '采购与库存'"
          data-section="采购信息"
          title="采购与库存"
          ><a-row :gutter="20">
            <a-col v-if="view('supplierName') && design.shown('supplierName')" data-design-field="supplierName" :xs="24" :md="12" :xl="8"
              ><a-form-item name="supplierName" :required="companyRequired('supplierName')" label="供应商">
                <MaterialSupplier ref="supplier" v-model:value="draft.supplierId" v-model:name="draft.supplierName"
                  :active="tab === '采购与库存' && view('supplierId')" :show-category="view('srmCategoryName')"
                  :editable="writable('supplierName')" :disabled="busy" :accessory="accessory" :library="useDirectory"
                  :category-id="view('categoryId') ? draft.categoryId : undefined"
                  :original-category="view('categoryId') ? original.categoryId : undefined" :original-id="original.supplierId"
                  :fixed="!original.id ? archiveId : undefined" />
                <div v-if="!readOnly && !writable('supplierName') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <FieldSlot after="supplierName" :disabled="readOnly || busy || !!blocked" :full="false" />
            <a-col v-if="view('supplierCode') && design.shown('supplierCode')" data-design-field="supplierCode" :xs="24" :md="12" :xl="8"
              ><a-form-item name="supplierCode" :required="companyRequired('supplierCode')" label="供应商料号"
                ><a-input v-model:value="draft.supplierCode" :disabled="!writable('supplierCode') || busy" :maxlength="80" allow-clear />
                <div v-if="!readOnly && !writable('supplierCode') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <FieldSlot after="supplierCode" :disabled="readOnly || busy || !!blocked" :full="false" />
            <a-col v-if="view('costPrice') && design.shown('costPrice')" data-design-field="costPrice" :xs="24" :md="12" :xl="8"
              ><a-form-item name="costPrice" :required="companyRequired('costPrice')" label="成本价"
                ><DecimalNumber
                  v-model:value="draft.costPrice"
                  :disabled="!writable('costPrice') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!readOnly && !writable('costPrice') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <FieldSlot after="costPrice" :disabled="readOnly || busy || !!blocked" :full="false" />
            <a-col v-if="view('purchasePrice') && design.shown('purchasePrice')" data-design-field="purchasePrice" :xs="24" :md="12" :xl="8"
              ><a-form-item name="purchasePrice" :required="companyRequired('purchasePrice')" label="含税采购价"
                ><DecimalNumber
                  v-model:value="draft.purchasePrice"
                  :disabled="!writable('purchasePrice') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!readOnly && !writable('purchasePrice') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <FieldSlot after="purchasePrice" :disabled="readOnly || busy || !!blocked" :full="false" />
            <a-col v-if="view('netPrice') && design.shown('netPrice')" data-design-field="netPrice" :xs="24" :md="12" :xl="8"
              ><a-form-item name="netPrice" :required="companyRequired('netPrice')" label="未税采购价"
                ><DecimalNumber
                  v-model:value="draft.netPrice"
                  :disabled="!writable('netPrice') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!readOnly && !writable('netPrice') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <FieldSlot after="netPrice" :disabled="readOnly || busy || !!blocked" :full="false" />
            <a-col v-if="view('minOrder') && design.shown('minOrder')" data-design-field="minOrder" :xs="24" :md="12" :xl="8"
              ><a-form-item name="minOrder" :required="companyRequired('minOrder')" label="起订量"
                ><DecimalNumber
                  v-model:value="draft.minOrder"
                  :disabled="!writable('minOrder') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!readOnly && !writable('minOrder') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <FieldSlot after="minOrder" :disabled="readOnly || busy || !!blocked" :full="false" />
            <a-col v-if="view('leadDays') && design.shown('leadDays')" data-design-field="leadDays" :xs="24" :md="12" :xl="8"
              ><a-form-item name="leadDays" :required="companyRequired('leadDays')" label="采购周期（天）"
                ><a-input-number
                  v-model:value="draft.leadDays"
                  :disabled="!writable('leadDays') || busy"
                  :precision="0"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!readOnly && !writable('leadDays') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <FieldSlot after="leadDays" :disabled="readOnly || busy || !!blocked" :full="false" />
            <a-col v-if="view('safetyStock') && design.shown('safetyStock')" data-design-field="safetyStock" :xs="24" :md="12" :xl="8"
              ><a-form-item name="safetyStock" :required="companyRequired('safetyStock')" label="安全库存"
                ><DecimalNumber
                  v-model:value="draft.safetyStock"
                  :disabled="!writable('safetyStock') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!readOnly && !writable('safetyStock') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <FieldSlot after="safetyStock" :disabled="readOnly || busy || !!blocked" :full="false" />
          </a-row></a-card
        >
        <a-card v-if="tab === '业务关联'" data-section="业务关联" size="small" title="业务关联">
          <a-row :gutter="20">
            <template v-for="link in materialLinks" :key="link.key">
              <a-col v-if="view(link.key) && design.shown(link.key)" :data-design-field="link.key" :xs="24" :md="12">
                <a-form-item :name="link.key" :label="link.title" :required="companyRequired(link.key)">
                  <template v-if="!writable(link.key)">
                    <div class="link-label">{{ link.key === 'customerIds' ? draft.customerNames?.join('、') || '—' : draft[link.label] || '—' }}</div>
                    <template v-if="link.key === 'customerIds'">
                      <div v-for="field in customerReferences" :key="field.dataIndex" class="link-label">
                        {{ field.title }} · {{ field.companyDisplay(draft) }}
                      </div>
                    </template>
                    <ReferenceValues v-else :source="link.source" :label="link.title" :id="draft[link.key]"
                      :enabled="view(link.key) && design.shown(link.key)" />
                    <div v-if="!readOnly && !blocked" class="denied">无修改权限</div>
                  </template>
                  <CommonSelect v-else-if="link.key === 'customerIds'" type="customer" multiple :max-tag-count="4"
                    :value="draft.customerIds" :historical-labels="customerLabels" :disabled="busy" width="100%" placeholder="选择适用客户，可多选"
                    @update:value="draft.customerIds = Array.isArray($event) ? $event : []" />
                  <ItemPicker v-else-if="link.key === 'bindItemId'" kind="productionOrder" show-code show-name allow-clear
                    :value="draft.bindItemId ?? undefined" :label="draft.bindItemName ?? undefined" :disabled="busy"
                    @pick="pickItem" @clear="pickItem()" />
                  <CategoryTreeSelect v-else-if="link.key === 'clothingCategoryId'" v-model:value="draft.clothingCategoryId"
                    :historical-label="draft.clothingCategoryId === initial.clothingCategoryId ? initial.clothingCategoryName ?? '' : ''"
                    :disabled="busy" placeholder="选择成衣分类" />
                  <CommonSelect v-else type="supplySubject" :value="draft.voucherSubjectId" width="100%" :disabled="busy"
                    placeholder="选择已审核的凭证科目" :historical-labels="subjectLabels"
                    @update:value="draft.voucherSubjectId = typeof $event === 'string' ? $event : null" />
                </a-form-item>
              </a-col>
              <FieldSlot :after="link.key" :disabled="readOnly || busy || !!blocked" />
            </template>
          </a-row>
        </a-card>
        <a-card v-if="showSection('imageIds')" v-show="tab === '图片列表'" data-section="图片列表" size="small" title="图片列表">
          <a-row :gutter="20">
            <a-col v-if="view('imageIds') && design.shown('imageIds')" data-design-field="imageIds" :xs="24" :md="24"
              ><a-form-item name="imageIds" :required="companyRequired('imageIds')" label="物料图片"
                ><FileUpload
                  :default-file-list="images"
                  :disabled="!writable('imageIds') || saving"
                  :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
                  :max-upload-size="10"
                  :max-size="10"
                  multiple
                  @pending="pending += $event ? 1 : -1"
                  @change="changeFiles('imageIds', $event)"
                  accept=".jpg,.jpeg,.png,.webp"
                  button-text="添加图片"
                />
                <a-form-item-rest>
                  <p>前两张依次为正面和背面。可用“上移”调整顺序。</p>
                  <FileNotes
                    :files="images"
                    v-model:notes="draft.imageNotes"
                    :disabled="busy || !writable('imageIds')"
                    @reorder="changeFiles('imageIds', $event)"
                  />
                </a-form-item-rest>
                <div v-if="!readOnly && !writable('imageIds') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <FieldSlot after="imageIds" :disabled="readOnly || busy || !!blocked" :full="false" />
          </a-row>
        </a-card>
        <a-card v-show="tab === '附件与备注'" data-section="文件列表" v-if="showSection('attachmentIds') || showSection('remark')" size="small" title="附件与备注"
          ><a-row :gutter="20">
            <a-col v-if="view('attachmentIds') && design.shown('attachmentIds')" data-design-field="attachmentIds" :xs="24" :md="24"
              ><a-form-item name="attachmentIds" :required="companyRequired('attachmentIds')" label="附件"
                ><FileUpload
                  :default-file-list="attachments"
                  :disabled="!writable('attachmentIds') || saving"
                  :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
                  :max-upload-size="10"
                  :max-size="10"
                  multiple
                  @pending="pending += $event ? 1 : -1"
                  @change="changeFiles('attachmentIds', $event)"
                  list-type="text"
                  button-text="上传附件"
                />
                <a-form-item-rest>
                  <FileNotes
                    :files="attachments"
                    v-model:notes="draft.attachmentNotes"
                    :disabled="busy || !writable('attachmentIds')"
                    @reorder="changeFiles('attachmentIds', $event)"
                  />
                </a-form-item-rest>
                <div v-if="!readOnly && !writable('attachmentIds') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <FieldSlot after="attachmentIds" :disabled="readOnly || busy || !!blocked" :full="false" />
            <a-col v-if="view('remark') && design.shown('remark')" data-design-field="remark" :xs="24" :md="24"
              ><a-form-item name="remark" :required="companyRequired('remark')" label="备注"
                ><a-textarea v-model:value="draft.remark" :disabled="!writable('remark') || busy" :maxlength="1000" :rows="3" show-count />
                <div v-if="!readOnly && !writable('remark') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <FieldSlot after="remark" :disabled="readOnly || busy || !!blocked" :full="false" />
          </a-row></a-card
        >
      </a-form>
      <a-modal
        v-if="canPickConversion && pickingConversion"
        v-model:open="pickingConversion"
        title="选择单位换算"
        :width="1080"
        :footer="null"
        destroy-on-close
      >
        <ConversionList pick-for-item @pick="previewConversion" />
        <ConversionChange v-if="!busy" ref="replacement" :current="draft" @apply="applyConversion" />
      </a-modal>
      <ReportTable v-if="open && !loading && original.id && tab === '选商记录' && historyVisible" :key="original.id"
        embedded :params="historyParams" />
      <ArchiveUsage
        v-if="open && !loading && original.id && tab === '用料记录' && usageVisible"
        :key="original.id"
        :source="resource"
        :record-id="original.id"
        :blocked="dirty || busy"
      />
      <ArchiveSummary
        v-if="(!tabs.length || tab === tabs[0]) && open && !loading && original.id"
        :key="original.id"
        :fields="auditSummary"
      />
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="busy" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button
          v-if="!readOnly"
          v-privilege="
            accessory
              ? original.id
                ? 'material:accessory:update'
                : 'material:accessory:add'
              : original.id
              ? 'material:item:update'
              : 'material:item:add'
          "
          type="primary"
          :loading="saving"
          :disabled="busy || loading || !!blocked"
          data-design-button="保存"
          @click="save"
          >保存</a-button
        >
        <DesignTools v-if="!referenceDialog" :snapshot="() => JSON.stringify(draft)" :anchors="anchors" :id="original.id" :disabled="dirty || busy || loading || !!blocked" />
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { mainViolation } from '/@/components/business/design/value-rule';
  import DesignTools from '/@/components/business/design/design-tools.vue';
  import { fieldIssue, useDesign } from '/@/components/business/design/page-design';
  import { isRequired, missingRequired as missingMainField } from '/@/components/business/design/required-fields';
  import { message } from 'ant-design-vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import ArchiveUsage from '/@/components/business/product/archive-usage.vue';
  import { canReadUsage } from '/@/components/business/product/usage';
  import { useUserStore } from '/@/store/modules/system/user';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import MaterialDetails from './material-details.vue';
  import FileNotes from './file-notes.vue';
  import { fields, materialLinks } from '/@/constants/business/material/item/item-const';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import { computed, defineAsyncComponent, ref, watch } from 'vue';
  import type { MaterialConversionVO } from '/@/api/business/material/conversion/conversion-model';
  import ConversionChange from '../conversion/components/conversion-change.vue';
  import { materialColorIssue, type MaterialElement } from '/@/api/business/material/item/item-model';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import MaterialVariants from '/@/views/business/material/item/components/material-variants.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useCustomerReferences } from './components/reference-columns';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { canReadReport, type SelectionQuery } from '/@/api/business/srm/selection/selection-model';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import SupplyCategory from '/@/views/business/material/item/components/supply-category.vue';
  import MaterialSupplier from '/@/views/business/material/item/components/material-supplier.vue';
  import { useCatalogEditor } from '/@/components/business/product/catalog';
  import { inject } from 'vue';
  import FieldSlot from '/@/components/business/design/field-slot.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  const rowColumns=useRowColumns();
  const design=useDesign();
  const showSection = (key: string) => view(key as Parameters<typeof view>[0]) || design.fields.value.some(f=>f.field.anchor===key);
  const anchors=['code', 'name', 'categoryId', 'composition', 'gramWeight', 'fabricWidth', 'colors', 'purchaseUnitId', 'processUnitId', 'shrinkWarp', 'shrinkWeft', 'lossRate', 'supplierName', 'supplierCode', 'costPrice', 'purchasePrice', 'netPrice', 'minOrder', 'leadDays', 'safetyStock', ...materialLinks.map(({key}) => key), 'imageIds', 'attachmentIds', 'remark'].map(key=>({value:key,label:(fields.find(f=>f.key===key)?.title ?? key)+' 后'}));
  const accessory = inject('accessoryArchive', false);
  const resource = accessory ? 'materialAccessory' : 'materialItem';

  const props = defineProps<{ navigation?: RecordNavigation; preferDirectory?: boolean; archiveId?: Id; blockCreate?: boolean; referenceDialog?: boolean }>();
  // 从开发单回查时父窗口已经禁用列表区，详情须与它同层挂载。供应商上下文仍由真实供应商主键决定。
  const inDialog = computed(() => !!props.archiveId || !!props.referenceDialog);
  const supplyCategory = ref<InstanceType<typeof SupplyCategory>>();
  const supplier = ref<InstanceType<typeof MaterialSupplier>>();
  const emit = defineEmits<{ reloadList: [id?: Id, updated?: boolean, version?: number] }>();
  const dict = useDictStore();
  const {
    panel,
    requestClose,
    changeLabels,
    trackedDraft,
    onlyExtensions,
    revealField,
    blocked,
    unavailable,
    formRef,
    tab,
    tabs,
    open,
    saving,
    loading,
    panelTitle,
    dirty,
    readOnly,
    details,
    draft,
    original,
    initial,
    writable,
    view,
    save: submit,
    showModal: openCatalog,
    close,
  } = useCatalogEditor(resource, fields, reloadList, design, () => ({
    srmCategoryId: supplyCategory.value?.categoryId,
    selectionConfirmed: supplier.value?.choice?.confirmed,
    selectionReason: supplier.value?.choice?.reason,
    selectionStamp: supplier.value?.choice?.stamp,
  }));
  function reloadList(id?: Id, updated?: boolean) {
    emit('reloadList', id, updated, original.value.version);
  }
  const lockReason = computed(() => {
    if (loading.value || !original.value.id) return '';
    if (view('mergedIntoId') && original.value.mergedIntoId) return '该物料已合并，请到合并后的物料档案中修改。';
    if (view('changeState') && original.value.changeState === 'PENDING') return '变更申请待审核，审批结束后可继续编辑。';
    if (readOnly.value) return props.referenceDialog ? '从开发单查看的面料档案为只读。若需修改，请前往面料档案。' : '当前档案为只读，无法在此修改。';
    return '';
  });
  const directoryChoice = ref<boolean>();
  watch(open, () => { directoryChoice.value = undefined; }, { flush: 'sync' });
  const canChooseDirectory = computed(() => !props.archiveId && writable('categoryId') && view('srmCategoryName')
    && usageUser.canViewField('materialCategory', 'name'));
  const useDirectory = computed(() => props.archiveId ? !original.value.id : canChooseDirectory.value && (directoryChoice.value ?? props.preferDirectory));
  const originalPath = computed(() => view('srmCategoryName')
    ? [original.value.mainName, original.value.firstName, original.value.srmCategoryName].filter(Boolean).join(' / ') : '');
  const sourceFields = [
    ['purchaseUnitText', '原采购单位'], ['categoryAlias', '分类别名'], ['sourceId', '原系统 ID'], ['lastSyncTime', '上次同步时间'],
    ['supplierArchiveCode', '供应商编码'], ['supplierArchiveName', '当前供应商名称'],
  ] as const;
  const auditSummary = computed(() => [
    ...sourceFields.flatMap(([key, title]) => {
      const text = original.value[key];
      return view(key) && text ? [{ key, title, text }] : [];
    }),
    ...details.value.filter((field) => ['disabledFlag', 'createByName', 'createBy', 'createTime', 'updateByName', 'updateBy', 'updateTime'].includes(field.key)),
  ]);
  const customerLabels = computed(() => Object.fromEntries(
    (initial.value.customerIds ?? []).map((id, index) => [id, initial.value.customerNames?.[index] ?? ''])
  ));
  const customerReferences = useCustomerReferences(() => [draft.value], () =>
    open.value && !loading.value && !unavailable.value && tab.value === '业务关联' && view('customerIds') &&
    design.shown('customerIds') && !writable('customerIds'), 'detail'
  );
  const subjectLabels = computed(() => {
    const { voucherSubjectId, voucherSubjectName } = initial.value;
    return voucherSubjectId && voucherSubjectName ? { [voucherSubjectId]: voucherSubjectName } : {};
  });
  function pickItem(id?: Id, code?: string, name?: string) {
    if (!writable('bindItemId') || busy.value) return;
    draft.value.bindItemId = id ?? null;
    draft.value.bindItemName = id ? [code, name].filter(Boolean).join(' · ') : '';
  }
  const usageUser = useUserStore();
  // 比较同一采购单位的多个工艺方向、数量和公式，复用原档案分页表和逐列授权。
  const ConversionList = defineAsyncComponent(() => import('../conversion/list.vue'));
  const pickingConversion = ref(false);
  const canPickConversion = computed(
    () =>
      open.value && !loading.value && !blocked.value && !readOnly.value &&
      writable('purchaseUnitId') && writable('processUnitId') &&
      design.shown('purchaseUnitId') && design.shown('processUnitId') &&
      usageUser.hasPermission('material:conversion:query') &&
      ['purchaseUnitId', 'processUnitId', 'disabledFlag'].every((key) => usageUser.canViewField('materialConversion', key))
  );
  watch([canPickConversion, () => original.value.id], () => {
    pickingConversion.value = false;
  });
  type UnitPair = Pick<MaterialConversionVO, 'purchaseUnitId' | 'processUnitId'>;
  const replacement = ref<InstanceType<typeof ConversionChange>>();
  function checkConversion({ purchaseUnitId, processUnitId }: UnitPair) {
    if (!canPickConversion.value || !pickingConversion.value || busy.value) return false;
    const active = dict.getDictData(MATERIAL_UNIT).filter((unit) => !unit.disabledFlag && !unit.dictDisabledFlag);
    if (!purchaseUnitId || !processUnitId || ![purchaseUnitId, processUnitId].every((id) => active.some((unit) => unit.id === id))) {
      message.warning('计量单位已失效或停用，请刷新后重新选择');
      return false;
    }
    // 工艺单位已经参与档案的多单位换算，不能再写一行相同辅助单位。
    if (view('units') && draft.value.units?.some((unit) => unit.unitId === purchaseUnitId || unit.unitId === processUnitId)) {
      message.warning('采购或工艺单位与已有辅助单位重复，请先核对辅助单位');
      return false;
    }
    return true;
  }
  function previewConversion(pair: UnitPair) {
    if (checkConversion(pair)) replacement.value?.propose(pair);
  }
  function applyConversion(change: UnitPair) {
    const { purchaseUnitId = draft.value.purchaseUnitId, processUnitId = draft.value.processUnitId } = change;
    if (!checkConversion({ purchaseUnitId, processUnitId })) return;
    Object.assign(draft.value, { purchaseUnitId, processUnitId });
    pickingConversion.value = false;
  }
  const usageVisible = computed(() => !!original.value.id && canReadUsage(resource, usageUser));
  const ReportTable = defineAsyncComponent(() => import('/@/views/business/srm/selection/components/report-table.vue'));
  const historyVisible = computed(() => !!original.value.id && view('supplierName') && view('code') && view('name')
    && view('categoryId') && canReadReport('HISTORY', undefined, 'MATERIAL'));
  const historyParams = computed<SelectionQuery>(() => ({
    report: 'HISTORY', scene: 'MATERIAL', sourceId: original.value.id, pageNum: 1, pageSize: PAGE_SIZE,
  }));
  const usageTabs = computed(() => [...tabs.value, ...(usageVisible.value ? ['用料记录'] : []), ...(historyVisible.value ? ['选商记录'] : [])]);
  // 两张联动表由物料编辑器额外挂载，公共档案页签在更新基线时不包含它们。
  let retainedTab: string | undefined;
  watch(tabs, () => {
    if (saving.value && retainedTab && usageTabs.value.includes(retainedTab)) tab.value = retainedTab;
  }, { flush: 'sync' });
  watch(historyVisible, visible => {
    if (!visible && tab.value === '选商记录') tab.value = tabs.value[0] ?? '';
  });
  watch(usageVisible, (visible) => {
    if (!visible && tab.value === '用料记录') tab.value = tabs.value[0] ?? '';
  });
  const compositionSummary = computed(
    () =>
      draft.value.elements
        ?.filter((row) => row.levelName?.trim() && row.name?.trim() && Number(row.ratio) > 0)
        .map((row) => `${row.levelName?.trim()} ${row.name?.trim()}${Number(row.ratio)}%`)
        .join('、')
  );
  const variants = ref<InstanceType<typeof MaterialVariants>>();
  const detailEditor = ref<InstanceType<typeof MaterialDetails>>();
  const companyRequired = (key: Parameters<typeof writable>[0]) => writable(key) && isRequired(design.schema.value?.appearance, key);
  const validating = ref(false);
  async function save() {
    if (busy.value || loading.value || readOnly.value) return;
    validating.value = true;
    try {
      return await validateAndSave();
    } finally {
      validating.value = false;
    }
  }
  async function validateAndSave() {
    if (props.blockCreate && !original.value.id) return message.warning('当前供方暂不能新增物料，请重新核对供货资格');
    if (useDirectory.value && writable('categoryId') && (!original.value.id || draft.value.categoryId !== original.value.categoryId)
      && !supplyCategory.value?.categoryId) {
      revealField('categoryId');
      return message.warning('请选择已对应物料节点的一级、二级分类');
    }
    const supplierIssue = supplier.value?.validate();
    if (supplierIssue || (props.archiveId && !original.value.id && (draft.value.supplierId !== props.archiveId || !supplier.value))) {
      revealField('supplierName');
      return message.warning(supplierIssue || '请核对当前供方及供应商新增权限');
    }
    if (writable('customerIds') && (draft.value.customerIds?.length ?? 0) > 200) {
      revealField('customerIds');
      return message.warning('适用客户最多选择 200 个');
    }
    const invalidRow=rowColumns.missing(draft.value,original.value,key=>writable((key==='elements'?'composition':key) as Parameters<typeof writable>[0]));
    if(invalidRow) {
      revealField(invalidRow.group);
      return message.warning(invalidRow.message);
    }
    if (!onlyExtensions.value) {
      const colorIssue = writable('colors') && materialColorIssue(draft.value.colors ?? []);
      if (colorIssue) {
        revealField('colors');
        return message.warning(colorIssue);
      }
      if ((await variants.value?.validate()) === false) return;
      if (detailEditor.value?.validate() === false) return;
      const values = draft.value.elements?.length ? { ...draft.value, composition: compositionSummary.value } : draft.value;
      const requiredKey = missingMainField(design.schema.value?.appearance, values, original.value.id ? original.value : undefined, (key) =>
        writable(key as Parameters<typeof writable>[0])
      );
      if (requiredKey) {
        revealField(requiredKey);
        message.warning('请填写' + changeLabels[requiredKey]);
        return;
      }
      const issue = mainViolation(design.schema.value?.appearance, values, original.value.id ? original.value : undefined,
        (key) => writable(key as Parameters<typeof writable>[0]));
      if (issue) {
        revealField(issue.key);
        return message.warning((changeLabels[issue.key] ?? issue.key) + '，' + issue.message);
      }
    }
    const missing = fieldIssue(design.fields.value, design.values.value, design.initial.value, design.creating.value);
    if (missing) {
      revealField(missing.field.anchor);
      message.warning(missing.message);
      return;
    }
    retainedTab = ['用料记录', '选商记录'].includes(tab.value) ? tab.value : undefined;
    try {
      return await submit();
    } finally {
      retainedTab = undefined;
    }
  }
  const pending = ref(0);
  const busy = computed(() => saving.value || validating.value || pending.value > 0);

  const images = ref<UploadPreviewFile[]>([]);
  const attachments = ref<UploadPreviewFile[]>([]);
  watch(
    () => (original.value.id ? original.value : draft.value),
    (row) => {
      images.value = row.imageFiles ?? [];
      attachments.value = row.attachmentFiles ?? [];
    },
    { flush: 'sync' }
  );
  watch(
    () => [draft.value.imageFiles, draft.value.attachmentFiles] as const,
    ([photos, docs]) => {
      images.value = photos ?? [];
      attachments.value = docs ?? [];
    },
    { flush: 'sync' }
  );
  function changeFiles(key: 'imageIds' | 'attachmentIds', files: UploadPreviewFile[]) {
    if (!writable(key) || !open.value) return;
    const target = key === 'imageIds' ? images : attachments;
    target.value = [...files];
    const notes = key === 'imageIds' ? 'imageNotes' : 'attachmentNotes';
    if (draft.value[notes]) draft.value[notes] = draft.value[notes].filter((note) => files.some((file) => file.id === note.fileId));
    draft.value[key] = files.flatMap((file) => (file.id ? [file.id] : []));
  }

  async function showModal(...args: Parameters<typeof openCatalog>) {
    // 已有物料继续按物料自身权限处理，转供由 MaterialSupplier 和服务端另行核验。
    if (props.blockCreate && !args[0]?.id) return;
    return openCatalog(...args);
  }
  defineExpose({ showModal, open, dirty, saving: busy, requestClose });
  import { provideRowSheet } from '/@/components/business/design/row-columns';
  provideRowSheet(()=>draft.value, key=>!busy.value && writable((key==='elements'?'composition':key) as Parameters<typeof writable>[0]));
</script>
<style scoped lang="less">
  // 用料、选商记录有分页表。与公共弹窗的最大高度对齐，切页时不要移动页签和保存区。
  :global(.record-panel.material-archive-dialog.centered) {
    min-height: 94dvh;
  }
  :global(.record-panel.material-archive-dialog > .record-panel-body) {
    container-type: size;
  }
  .category-mode {
    padding-inline: 0;
    margin-bottom: 8px;
  }
  .link-label {
    line-height: 32px;
    overflow-wrap: anywhere;
  }
  .front-back {
    flex-wrap: wrap;
    padding-bottom: 8px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .material-form {
    container: material / inline-size;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    background: var(--ant-color-bg-layout, var(--di-muted));
    padding: 12px;
    @media (max-width: 540px) {
      padding: 0;
    }
  }
  .material-form :deep(.ant-card-head-wrapper) {
    flex-wrap: wrap;
    gap: 8px;
    padding-block: 6px;
  }
  .material-form :deep(.ant-card-head-title) {
    padding: 0;
  }
  .material-form :deep(.ant-card-extra) {
    padding: 0;
  }
  .material-form :deep([data-section]) {
    scroll-margin-top: 6px;
    min-width: 0;
  }
  .material-form :deep(.ant-card-body > .ant-row:last-child .ant-form-item) {
    margin-bottom: 10px;
  }
  .denied {
    color: var(--di-danger);
  }
  .material-color-row {
    display: flex;
    gap: 8px;
    margin-bottom: 8px;
  }
</style>
