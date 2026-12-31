<template>
  <RecordPanel
    ref="panel"
    :initial-dock-width="1024"
    :open="open"
    :title="saveNotice ? meta.title : reverseMps && !draft.id ? '独立制单并生成生产订单' : draft.id ? meta.title + ' · ' + (draft.orderNo || '详情') : '新建' + meta.title"
    :draft="{
      ...draft,
      extensions: extensionValues,
      adjustmentDraft: adjustDraft,
      reviewedSupplier: reviewed?.stamp,
      removedMilestoneIds,
      milestoneReschedule: rescheduleSnapshot?.dto ?? null,
    }"
    :change-labels="{
      ...labels,
      periodId: '生产周期方案',
      productionBom: '订单 BOM',
      measurements: '分码尺寸',
      ratioPlans: '配比方案',
      milestones: '周期节点',
      removedMilestoneIds: '移除周期节点',
      milestoneReschedule: '按交期排节点',
      adjustmentDraft: purchase ? '审后调价' : 'PO 调整',
      extensions: '动态字段',
      reviewedSupplier: '采购选商复核',
    }"
    :busy="busy"
    :navigation="!saveNotice && draft.id && navigation?.recordKey === draft.id ? navigation : undefined"
    :tracking-ready="!loading && !saveNotice"
    :save-changes="canSave ? save : undefined"
    @close="close"
  >
    <a-alert v-if="saveNotice" type="warning" show-icon :message="saveNotice" />
    <section v-else ref="body" class="order-body" :inert="saving || undefined">
      <a-alert v-if="production && draft.status === 'DRAFT' && draft.productionReview?.submitted" show-icon type="info"
        message="此生产单已提交，撤回提交后才可编辑。已审核分区需分别撤审。" />
      <a-alert v-if="reverseMps && !draft.id" show-icon :type="reverseUncertain ? 'warning' : 'info'"
        :message="reverseUncertain ? '提交结果未确认，请关闭后核对生产订单和制单。' : '请填写客户、唯一外部单号和单款配码。提交将同时新建并审核生产订单与制单。已有订单请从订单下达。'" />
      <a-alert v-if="processingUncertain" show-icon type="warning" message="提交结果未确认，请关闭并核对采购单和加工进度，再决定是否重新办理。" />
      <a-alert v-else-if="processingSource && editable && !processingWritable" show-icon type="warning" message="加工来源或转采购权限不足，单头和明细业务字段只读。" />
      <a-alert v-if="sampleSource" show-icon :type="sampleUncertain ? 'warning' : 'info'"
        :message="sampleUncertain ? '提交结果未确认，请关闭并刷新样品订单，核对生产单后再操作。'
          : sampleSeed ? samplePrompt
            : '样单转产 · 客户、款号和配码已锁定。删除或作废生产草稿后可重新转产。'" />
      <section v-if="lossChanges.length" class="sample-loss-report" role="status">
        <strong>本次保存有 {{ lossChanges.length }} 行损耗率与样单初值不同</strong>
        <a-button v-if="tab !== 'productionBom'" type="link" size="small" @click="tab = 'productionBom'">查看订单 BOM</a-button>
        <ul>
          <li v-for="change in lossChanges" :key="change.id">{{ change.label }} · {{ change.adjustment }}</li>
        </ul>
      </section>
      <a-alert v-if="warningSource" show-icon :type="warningUncertain ? 'warning' : 'info'"
        :message="warningUncertain ? '提交结果未确认，请关闭并刷新转单历史，核对采购单后再操作。' : '库存预警转采购 · 仓库、物料、颜色、色号、规格、单位和采购数量已锁定。'" />
      <a-alert
        v-if="production && draft.adjustmentStatus === 'PENDING' && tab !== 'adjustment'"
        type="info"
        message="PO 调整待审批，当前展示生效中的数量。"
        ><template #action><a-button type="link" size="small" v-if="view('lines')" @click="tab = 'adjustment'">查看调整</a-button></template></a-alert
      >
      <a-alert v-if="view('reason') && draft.reason" type="warning" :message="'拒绝原因 · ' + draft.reason" show-icon />
      <div v-if="collapsed && headerSummary" class="header-summary">{{ headerSummary }}</div>
      <template v-for="block in ['main', 'more']" :key="block">
        <a-form
          layout="vertical"
          :model="draft"
          :disabled="!editable || busy"
          class="order-grid"
          v-if="block === 'main' ? !collapsed && (mainFields.length || inlineFields.length) : tab === 'more'"
        >
          <a-form-item v-if="block === 'main' && showMainItem" class="wide" label="主款号" data-change-field="lines" :required="manualItem">
            <div class="archive-chooser">
              <a-input
                readonly
                aria-label="主款号"
                :value="mainItemLabel"
                :disabled="busy || !mayChooseItem"
                :placeholder="manualItem ? '双击、按 Enter 或浏览选择款号' : '—'"
                @dblclick.stop="style.open('item')"
                @keydown.enter.stop.prevent="style.open('item')"
                @keydown.f4.stop.prevent="style.open('item')"
              />
              <a-button v-if="manualItem" :disabled="busy || !mayChooseItem" aria-label="浏览款号" @click="style.open('item')">浏览款号</a-button>
              <a-button v-if="manualItem && mainItem" type="link" :disabled="busy || !mayChooseItem" @click="style.choose()">清空</a-button>
            </div>
            <div v-if="manualItem && !mayChooseItem" class="denied">需要款号、款色、款码、规格和启停状态查看权及明细配码新增权</div>
            <div v-else-if="manualItem && !mainItem" class="style-help">先选主款，再按颜色、尺码和 PO 填写数量。</div>
          </a-form-item>
          <a-form-item
            v-for="field in block === 'main' ? mainFields : moreFields"
            :key="field"
            :data-change-field="field"
            :label="
              field === 'orderType'
                ? production
                  ? '订单类型'
                  : '采购类型'
                : field === 'partyId'
                ? party
                : field === 'companyId'
                ? production
                  ? '接单公司'
                  : requisition
                  ? '申请公司'
                  : '付款公司'
                : labels[field]
            "
            :required="required.includes(field) || configured(field)"
            :class="{ wide: ['deliveryAddress', 'takeAddress', 'productionRemark', 'packingRemark'].includes(field) }"
          >
            <a-input v-if="sources[field] && (!available(field) || !write(field) || (sampleSource && field === 'partyId'))" :value="snapshot(field)" disabled placeholder="—" />
            <a-checkbox
              v-else-if="field === 'autoCloseOddments'"
              v-model:checked="draft.autoCloseOddments"
              :disabled="busy || !write(field)"
            >审核时结案来源余量</a-checkbox>
            <template v-else-if="production && field === 'periodName'">
              <a-input v-if="!write('periodName') || !canSelectPeriod" :value="draft.periodName || undefined" :disabled="true" placeholder="—" />
              <CommonSelect
                v-else
                type="apsPeriod"
                :params="apsPeriodParams"
                :value="draft.periodId ?? undefined"
                :historical-labels="periodHistoricalLabels"
                :disabled="busy"
                placeholder="选择启用的大货周期方案"
                @update:value="selectPeriod"
              />
              <div v-if="!draft.periodId && draft.periodName" class="legacy-period-hint">
                <span>历史方案（未绑定档案）：{{ draft.periodName }}</span>
                <a-button v-if="write('periodName') && canSelectPeriod" type="link" size="small" :disabled="busy" @click="clearLegacyPeriod"
                  >清空</a-button
                >
              </div>
              <div v-if="draft.periodId && periodCandidateLoading" class="period-hint">正在展开方案候选节点…</div>
              <div v-else-if="draft.periodId && periodCandidateError" class="denied">{{ periodCandidateError }}</div>
              <div v-else-if="draft.periodId && periodCandidates.length" class="period-hint">
                已展开 {{ periodCandidates.length }} 个候选节点（不自动插行）
              </div>
            </template>
            <EnumSelect
              v-else-if="field === 'requestType'"
              enum-name="ORDER_REQUEST_TYPE_ENUM"
              v-model:value="draft.requestType"
              :disabled="!write(field)"
            />
            <div v-else-if="field === 'partyId' && srm" class="supplier-choice">
              <a-button :disabled="!maySelect || busy" :title="draft.partyName" @click="openSuppliers()">
                {{ draft.partyName || '按供货范围选择' }}
              </a-button>
              <a-button v-if="draft.partyId" type="link" :disabled="busy" @click="selectPartner('partyId')">清空</a-button>
            </div>
            <ArchiveBrowseField v-else-if="field === 'factoryId' || (field === 'partyId' && !production)" v-slot="{ browsing }"
              :request="{ kind: 'partner', field: field === 'partyId' ? 'supplier' : 'factory' }"
              :label="field === 'partyId' ? party : '加工厂'" :context="draft" :value="draft[field]"
              :disabled="busy || !write(field) || !available(field)" @choose="choosePartner(field, $event)">
              <PartnerSelect
                :kind="field === 'partyId' ? 'supplier' : 'factory'"
                :value="draft[field]"
                :label="field === 'partyId' ? draft.partyName : draft.factoryName"
                :disabled="browsing || busy || !write(field)"
                :placeholder="'选择' + (field === 'partyId' ? party : '加工厂')"
                @pick="selectPartner(field, $event)"
              />
            </ArchiveBrowseField>
            <div v-else-if="production && field === 'partyId'" class="archive-chooser">
              <div class="customer-field" @dblclick.capture.stop.prevent="style.open('customer')" @keydown.f4.stop.prevent="style.open('customer')">
                <CommonSelect type="customer" :historical-label="snapshot(field)" :value="draft.partyId"
                  :disabled="!!archiveBrowser || busy || !write(field) || !available(field)" @update:value="set(field, $event)" />
              </div>
              <a-button v-if="mayBrowseCustomer" :disabled="busy" aria-label="浏览客户" @click="style.open('customer')">浏览</a-button>
            </div>
            <CommonSelect
              v-else-if="common[field]"
              :key="field"
              :type="common[field]!"
              :historical-label="snapshot(field)"
              :value="draft[field]"
              :disabled="!write(field) || !available(field)"
              @update:value="set(field, $event)"
            />
            <ArchiveSelect
              v-else-if="choices[field]"
              :source="field === 'contractTitleId' ? 'basicContractTitle' : 'partnerSupplierAddress'"
              :source-label="labels[field]"
              :enabled="open && view(field) && available(field) && (field !== 'supplierAddressId' || (view('partyId') && available('partyId')))"
              :value="choiceValue(field)"
              :options="choices[field]"
              :disabled="!write(field) || !available(field)"
              option-filter-prop="label"
              allow-clear
              show-search
              :placeholder="field === 'supplierAddressId' && !draft.partyId ? '请先选择供应商' : '请选择'"
              @change="set(field, $event)"
            />
            <a-select
              v-else-if="field === 'paymentStages'"
              :value="draft.paymentStages"
              allow-clear
              :disabled="!write(field)"
              :options="[
                { label: '单期', value: '单期' },
                { label: '多期', value: '多期' },
              ]"
              @change="set(field, $event)"
            />
            <a-auto-complete
              v-else-if="choiceCodes[field]"
              :value="draft[field]"
              :options="dictOptions(choiceCodes[field])"
              :disabled="!write(field) || (field === 'sizeUnit' && !!draft.sizeUnit && !!draft.measurements?.length)"
              :filter-option="filterChoice"
              @update:value="set(field, $event)"
            >
              <a-input allow-clear placeholder="选择或填写" />
            </a-auto-complete>
            <a-auto-complete
              v-else-if="field === 'payType'"
              :value="draft.payType"
              :options="dictOptions(supplierDict.PAY_TYPE)"
              :disabled="!write(field)"
              @update:value="set(field, $event)"
            >
              <a-input allow-clear placeholder="选择常用项或填写历史名称" />
            </a-auto-complete>
            <a-auto-complete
              v-else-if="['yearName', 'season', 'purchaseSeason', 'wave', 'purchaseWave'].includes(field)"
              :value="draft[field]"
              :options="
                dictOptions(field === 'yearName' ? MATERIAL_YEAR : field === 'wave' || field === 'purchaseWave' ? 'product_wave' : MATERIAL_SEASON)
              "
              :disabled="!write(field)"
              @update:value="set(field, $event)"
              allow-clear
            />
            <a-textarea
              v-else-if="field === 'productionRemark' || field === 'packingRemark'"
              v-model:value="draft[field]"
              :rows="3"
              :maxlength="2000"
              :disabled="!write(field)"
            />
            <a-input-number v-else-if="field === 'cycleDays'" v-model:value="draft.cycleDays" :precision="0" :min="0" :disabled="!write(field)" />
            <a-date-picker v-else-if="field.endsWith('Date')" v-model:value="draft[field]" :disabled="!write(field)" value-format="YYYY-MM-DD" />
            <a-auto-complete
              v-else-if="field === 'taxRate'"
              :value="draft.taxRate"
              :disabled="!write(field)"
              :options="taxChoices"
              :filter-option="filterChoice"
              @update:value="set(field, $event)"
            >
              <a-input allow-clear placeholder="选择或填写税率" />
            </a-auto-complete>
            <DecimalNumber
              v-else-if="field === 'exchangeRate' || field === 'actualTaxRate'"
              v-model:value="draft[field]"
              :disabled="!write(field)"
              :min="0"
              :max="field === 'actualTaxRate' ? 100 : undefined"
            />
            <ArchiveText v-else-if="field === 'warehouse'" kind="warehouse" :context="draft" :value="draft.warehouse" :disabled="warningSource || !write(field)" :maxlength="100" placeholder="仓库名称" @update:value="set(field,$event)" />
            <a-input
              v-else
              :value="draft[field]"
              allow-clear
              :disabled="!write(field)"
              @update:value="set(field, $event)"
            />
            <ReferenceValues v-if="headerReference(field)" :source="sources[field][1]" :id="headerReference(field)"
              :label="field === 'partyId' ? party : labels[field]" :enabled="open && !saveNotice" inline />
            <ReferenceValues v-if="field === 'periodName' && draft.periodId && !write(field)" source="apsPeriod" label="周期方案"
              :id="draft.periodId" :enabled="open && canSelectPeriod && view('periodName')" inline />
            <div v-if="editable && !write(field)" class="denied">【无修改权限】</div>
            <div v-else-if="editable && production && field === 'periodName' && !canSelectPeriod" class="denied">缺少选择排产方案或来源查看权限</div>
            <div v-else-if="editable && sources[field] && !available(field)" class="denied">缺少来源查询或字段权限</div>
          </a-form-item>
          <template v-if="block === 'main'">
            <a-form-item v-for="f in inlineFields" :key="f.field.code" :label="f.field.name"
              :required="f.field.required && canFillExtension(f)" data-change-field="extensions">
              <FieldInput v-model:value="extensionValues[f.field.code]" :item="f" :disabled="!canFillExtension(f)" />
            </a-form-item>
          </template>
        </a-form>
        <a-alert v-if="block === 'main' && srm && editable && selectionMessage" show-icon
          :type="selectionConflict || priceChange || !maySelect ? 'warning' : 'info'" :message="selectionMessage">
          <template #action>
            <a-space wrap>
              <a-button v-if="purchase && maySelect && draft.partyId" size="small" :disabled="busy" @click="openSuppliers(undefined, true)">复核当前供应商</a-button>
              <a-button v-if="maySelect && write('partyId')" size="small" :disabled="busy" @click="openSuppliers()">查看候选</a-button>
            </a-space>
          </template>
        </a-alert>
        <a-tabs v-if="block === 'main'" v-model:active-key="tab" class="order-tabs" :tab-bar-gutter="16">
          <template #rightExtra>
            <a-button v-if="canReadProductionText" v-privilege="'order:productionorder:import'" :disabled="busy"
              data-design-trigger="saved" data-design-button="从 PDF 文字带入" @click="textOpen = true">从 PDF 文字带入</a-button>
            <ArchiveFill
              v-if="editable"
              ref="archiveFill"
              :address-access="purchase && view('partyId') && available('partyId') && view('supplierAddressId') && available('supplierAddressId')"
              :order="draft"
              :production="production"
              :fabric="isFabric(kind)"
              :busy="busy"
              :party-access="view('partyId') && available('partyId') && (production || user.hasPermission('partner:supplier:detail'))"
              :purchase-title="purchase ? meta.title : undefined"
              :item-access="view('lines') && lineView('itemId') && canPick"
              :item-label="itemLabel"
              :writable="canFill"
              @apply="applyFill"
            />
            <a-button v-if="mainFields.length" type="link" size="small" @click="collapsed = !collapsed">{{
              collapsed ? '展开单头' : '收起单头'
            }}</a-button>
          </template>
          <a-tab-pane key="main" :tab="production ? '订单数据' : requisition ? '申购明细' : '采购明细'" />
          <a-tab-pane v-if="extraFields.length > inlineLimit" key="extensions" :tab="'动态字段 · ' + extraFields.length" />
          <a-tab-pane v-if="production && view('lines') && visibleLine.length" key="vertical" tab="纵向明细" />
          <a-tab-pane v-if="view('lines') && visibleLine.length" key="summary" tab="汇总数据" />
          <a-tab-pane v-if="canReadHistory" key="selectionHistory" tab="选商记录" />
          <a-tab-pane v-if="hasShares" key="shares" tab="需求分摊" />
          <a-tab-pane v-if="purchase && view('installments')" key="installments" tab="分期付款" />
          <a-tab-pane v-if="purchase && view('expenses')" key="expenses" tab="其它费用" />
          <a-tab-pane
            v-if="(production || purchase) && draft.id && view('adjustmentStatus') && view('lines') && (draft.status === 'APPROVED' || draft.adjustmentStatus)"
            key="adjustment"
            :tab="purchase ? '审后调价' : draft.adjustmentStatus === 'PENDING' ? 'PO 调整 · 待审批' : 'PO 调整'"
          />
          <a-tab-pane
            v-for="group in availableSheets"
            :key="group"
            :tab="sheets[group].title + (draft[group]?.length ? ' · ' + draft[group]?.length : '')"
          />
          <a-tab-pane v-if="moreFields.length" key="more" :tab="production ? '生产与交付' : requisition ? '交付信息' : '交付与结算'" />
          <a-tab-pane v-if="purchase && (view('covenantId') || textFields.length)" key="terms" tab="合同条款" />
          <a-tab-pane
            v-if="view('orderPictures')"
            key="pictures"
            :tab="'图片' + (draft.orderPictures?.length ? ' · ' + draft.orderPictures.length : '')"
          />
          <a-tab-pane
            v-if="view('attachmentIds')"
            key="files"
            :tab="'附件' + (draft.attachmentIds?.length ? ' · ' + draft.attachmentIds.length : '')"
          />
        </a-tabs>
      </template>
      <a-form v-if="tab === 'extensions'" layout="vertical" class="order-grid" :model="extensionValues">
        <a-form-item v-for="f in extraFields" :key="f.field.code" :label="f.field.name"
          :required="f.field.required && canFillExtension(f)" data-change-field="extensions">
          <FieldInput v-model:value="extensionValues[f.field.code]" :item="f" :disabled="!canFillExtension(f)" />
        </a-form-item>
      </a-form>
      <template v-if="tab === 'main' || tab === 'vertical'">
        <div v-if="requisition && view('requestType') && draft.requestType" class="source-hint">
          <span v-if="draft.requestType === 'ORDER'">按生产订单 BOM 申购。保存即占用需求，审核后可分批转采购。</span>
          <span v-else-if="draft.requestType === 'SUPPLEMENT'">额外补料不占原订单需求，请在备注中说明补料原因。</span>
          <span v-else>独立申购不绑定生产订单。可直接选物料，或从款号档案带入用料。</span>
        </div>
        <div v-else-if="processingSource" class="source-hint">已关联物料加工单。按采购单位填写本次采购量，保存后占用加工用料额度。</div>
        <div v-else-if="boundCount" class="source-hint">已关联申购 {{ boundCount }} 行。物料、规格及来源已锁定，可调整本次采购量和交期。</div>
        <a-modal v-if="open && textOpen && canReadProductionText" open title="从 PDF 文字带入生产配码"
          :width="730" :mask-closable="false" @cancel="clearProductionText">
          <a-space direction="vertical" :size="12" style="width: 100%">
            <a-alert show-icon type="info" message="先在订单中选择款号，再粘贴 PDF 的表头和明细。仅在本机解析文字，扫描件请先转为文字。" />
            <span>支持每行一个尺码或多个尺码列。用制表符、竖线、^ 或连续空格分列。PO、款号可逐行填写，也可在表头前各写一行，如“PO：A01”。</span>
            <span v-if="write('productionRemark') || write('packingRemark')">可在表头前逐行粘贴“生产要求：…”“包装要求：…”或“说明1：…”至“说明10：…”。已有说明不会被覆盖。</span>
            <a-textarea v-model:value="orderText" :maxlength="120000" :rows="8" aria-label="订单表格文字"
              :placeholder="lineWrite('colorNameEn', {}) ? 'PO | Style | Color | 英文颜色 | S | M | Total\nA01 | DEMO-KH-01 | 藏蓝 | Navy Blue | 2 | 4 | 6' : 'PO | Style | Color | S | M | Total\nA01 | DEMO-KH-01 | 藏蓝 | 2 | 4 | 6'" />
            <a-checkbox v-model:checked="replaceText">更新相同款号、PO、颜色和尺码的数量，保留未匹配明细</a-checkbox>
            <a-alert v-if="orderText.trim()" show-icon :type="textPlan.result ? 'success' : 'warning'" :message="textPlan.message" />
          </a-space>
          <template #footer>
            <div style="text-align: left">
              <a-space>
                <a-button @click="clearProductionText">取消</a-button>
                <a-button type="primary" :disabled="busy || !textPlan.result" @click="applyText">写入草稿</a-button>
              </a-space>
            </div>
          </template>
        </a-modal>
        <PoMatrix
          @saved-action="design.queue"
          v-if="production && tab === 'main' && view('lines') && visibleLine.length"
          :key="style.matrixRevision.value"
          :create-line="style.newLine"
          :allows-size="style.accepts"
          :lines="draft.lines || []"
          @update:lines="draft.lines = $event"
          :busy="busy"
          :editable="write('lines')"
          :can-add="canAdd"
          :can-pick="canPick && !sampleSource"
          :fixed-variants="sampleSource"
          :line-view="lineView"
          :line-write="matrixWrite"
          :duplicate="duplicate"
          :describe="describe"
          :delivery-date="draft.deliveryDate"
        />
        <template v-else-if="view('lines') && visibleLine.length">
          <div class="line-title">
            <div>
              <strong>{{ production ? '款色与尺码' : requisition ? '申购明细' : '采购明细' }}</strong
              ><span>{{ draft.lines?.length || 0 }} 行</span>
            </div>
            <a-radio-group v-model:value="lineGroup" button-style="solid" class="line-groups">
              <a-radio-button v-for="group in enabledGroups" :key="group.key" :value="group.key">{{ group.title }}</a-radio-button>
            </a-radio-group>
            <RowSettings v-if="!referenceOnly" group="lines" :disabled="busy" />
            <a-space wrap v-if="editable && write('lines')">
              <a-button v-if="lineSelection && checkedLines.length" type="link" :disabled="busy" @click="checkedLines = []">清空已选（{{ checkedLines.length }}）</a-button>
              <a-button v-if="canReviewRate" :disabled="busy || !filteredLines.length" @click="openLineReview('rate')">{{
                requisition ? '按申购量换算' : '按采购量换算'
              }}</a-button>
              <a-button v-if="purchase && !fixedSource && canAdd && canTransfer(kind, user, !!draft.id)" :disabled="busy" @click="picker?.open()">选申购单</a-button>
              <a-button v-if="canDemand" :disabled="busy" @click="demandPicker?.open()">选待采购物料</a-button>
              <a-button v-if="!production && !fixedSource && canAdd && canBom" :disabled="busy" @click="reviewSource()">{{
                fromOrderOnly ? '选生产订单' : '导入款 BOM'
              }}</a-button>
              <a-button v-if="canReviewPrice" :disabled="busy || !filteredLines.length" data-design-trigger="saved" data-design-button="更新单价" @click="openLineReview('price')">更新单价</a-button>
              <a-button v-if="!fixedSource && !fromOrderOnly" :disabled="!canAdd || busy" data-design-button="明细·添加明细" data-design-trigger="saved" @click="add()"><PlusOutlined />添加明细</a-button></a-space
            >
          </div>
          <a-alert v-if="!production && minWarning" type="warning" show-icon :message="minWarning" style="margin-bottom: 8px" />
          <RecordTable
            @column-visibility="rowAnchors.changed"
            ref="lineTable"
            :table-id="TABLE_ID_CONST.ORDER_LINES[kind]"
            class="line-grid"
            size="small"
            bordered
            :columns="[...lineColumns, ...itemFields, ...suggestedFields]"
            :data-source="draft.lines || []"
            :row-key="production ? keyOf : reviewLineKey"
            :row-selection="lineSelection"
            :pagination="false"
            :scroll="{ y: 'max(330px, 54vh)' }"
            @local-rows="syncLineScope"
          >
            <template #bodyCell="{ column, record: line }">
              <RowCell v-if="column.dynamic" group="lines" :item="column.dynamic" :rows="[line]" :editable="write('lines') && !busy" />
              <template v-else-if="column.dataIndex === 'position'">{{ linePositions.get(line) }}</template>
              <template v-else-if="column.dataIndex === 'srmSupply'">{{ supplyDetails.get(line) || '—' }}</template>
              <template v-else-if="column.dataIndex === 'tools'">
                <a-space :size="8">
                  <a-button v-if="production && !sampleSource && !line.id" type="link" size="small" :disabled="!canAdd || busy || !line.itemId" data-design-trigger="saved" data-design-button="明细·配码" @click="matrix(line)"
                    >配码</a-button
                  >
                  <a-button
                    v-if="
                      !production &&
                      !fixedSource && !line.requisitionLineId &&
                      line.sourceOrderId &&
                      lineGroup === 'source' &&
                      canBom &&
                      canAdd &&
                      lineWrite('productionNo', line)
                    "
                    type="link"
                    size="small"
                    :disabled="busy"
                    @click="reviewSource(line)"
                    >核对</a-button
                  >
                  <a-button
                    v-if="!fixedSource && !line.requisitionLineId && !fromOrderOnly"
                    type="link"
                    size="small"
                    :disabled="!canAdd || busy"
                    data-design-button="明细·复制" data-design-trigger="saved" @click="add(line)"
                    >复制</a-button
                  >
                  <a-button v-if="!sampleSource" danger type="text" size="small" :disabled="busy || (!!line.id && !lineWrite('quantity', line))" data-design-button="明细·移除" data-design-trigger="saved" @click="remove(line)"
                    >移除</a-button
                  >
                </a-space>
              </template>
              <template v-else-if="executionKeys.includes(column.dataIndex)">{{ displayDecimal(line[column.dataIndex]) || '—' }}</template>
              <template v-else-if="column.dataIndex === 'remainingQty'">{{ displayDecimal(remainingQty(line)) || '—' }}</template>
              <template v-else-if="column.dataIndex === 'requisitionClosed'">{{ line.requisitionClosed ? '是' : '否' }}</template>
              <template v-else-if="column.dataIndex === 'cuttingPlanId'">{{ line.cuttingPlanNo || '—' }}</template>
              <template v-else-if="column.dataIndex === 'suggestedSupplierId'">
                <div v-if="srm && lineWrite('suggestedSupplierId', line) && available('partyId')" class="supplier-choice">
                  <a-button :disabled="!maySelect || busy" :title="line.suggestedSupplierName" @click="openSuppliers(line)">
                    {{ line.suggestedSupplierName || '默认用单头供应商' }}
                  </a-button>
                  <a-button v-if="line.suggestedSupplierId" type="link" :disabled="busy" @click="suggestSupplier(line)">清空</a-button>
                </div>
                <ArchiveBrowseField v-else-if="lineWrite('suggestedSupplierId', line) && available('partyId')" v-slot="{ browsing }"
                  :request="{ kind: 'partner', field: 'supplier' }" label="建议供应商" :context="line"
                  :value="line.suggestedSupplierId" :disabled="busy || srm" @choose="chooseSuggested(line, $event)">
                  <PartnerSelect
                    kind="supplier"
                    :value="line.suggestedSupplierId"
                    :label="line.suggestedSupplierName"
                    :disabled="browsing || busy"
                    placeholder="默认用单头供应商"
                    @pick="suggestSupplier(line, $event)"
                  />
                </ArchiveBrowseField>
                <span v-else class="readonly">{{ line.suggestedSupplierName || '—' }}</span>
              </template>
              <template v-else-if="column.dataIndex === 'plannedQty'">{{ planText(line) }}</template>
              <template v-else-if="column.dataIndex === 'amount'">{{ displayDecimal(amount(line)) }}</template>
              <div v-else-if="purchase && column.dataIndex === 'price' && showPrice" class="line-pricing" data-change-field="lines">
                <DecimalNumber v-if="priceWritable(line)" v-model:value="line.price" :min="0" :disabled="busy" :aria-label="labels.price" :controls="false" :placeholder="line.id ? '' : '保存时取价'" @update:value="priceDefaults.forget(line)" />
                <span v-else class="readonly">{{ displayDecimal(line.price) }}</span>
                <a-button type="link" size="small" :disabled="busy || !line.itemId" title="试算供应商价、查询历史采购价" @click="previewPrice(line)">查价</a-button>
              </div>
              <div v-else data-change-field="lines">
                <template v-if="column.dataIndex === 'skuId'">
                  <a-select
                    v-if="!reverseMps && style.mayEditSku(line)"
                    show-search
                    allow-clear
                    label-in-value
                    option-filter-prop="label"
                    aria-label="订单规格"
                    :disabled="busy || !line.itemId || !line.color || !line.sizeName"
                    :value="line.skuId ? { value: line.skuId, label: line.skuBarcode } : undefined"
                    :placeholder="line.id && line.skuRecorded === false ? '未记录 SKU' : '选填，按条码选规格'"
                    :options="style.skuChoices(line)"
                    :dropdown-match-select-width="320"
                    not-found-content="暂无匹配的已授权规格，请核对品牌和色码"
                    style="width: 100%"
                    @focus="loadDetails(line)"
                    @change="style.chooseSku(line, $event)"
                  />
                  <span v-else class="readonly">{{ lineText(line, 'skuId') }}</span>
                </template>
                <template v-else-if="!lineWrite(column.dataIndex, line) || sourceLocked(line, column.dataIndex)">
                  <span class="readonly" :class="{ 'wrap-code': column.dataIndex === 'colorCode' }" :title="lineText(line, column.dataIndex)">{{ lineText(line, column.dataIndex) }}</span>
                </template>
                <a-auto-complete
                  v-else-if="choiceCodes[column.dataIndex]"
                  v-model:value="line[column.dataIndex]"
                  :disabled="busy"
                  :options="dictOptions(choiceCodes[column.dataIndex])"
                  :filter-option="filterChoice"
                  allow-clear
                  :aria-label="labels[column.dataIndex]"
                />
                <a-input
                  v-else-if="column.dataIndex === 'productionNo'"
                  v-model:value="line.productionNo"
                  :maxlength="100"
                  :disabled="busy"
                  aria-label="生产单号"
                  placeholder="历史单号"
                  @change="detach(line)"
                />
                <ArchiveBrowseField v-else-if="column.dataIndex === 'itemId'" v-slot="{ browsing }" :context="line"
                  :request="materialRequest(line)" :label="isFabric(kind) ? '面料' : '辅料'" :value="line.itemId"
                  :disabled="busy || !canPick || !lineWrite('itemId', line) || sourceLocked(line, 'itemId')" @choose="chooseMaterial(line, $event)">
                  <ItemPicker
                    :kind="kind"
                    :supply-archive-id="srm && maySelect ? supplyParty(line) : undefined"
                    :value="line.itemId"
                    :label="itemLabel(line)"
                    :disabled="browsing || busy || !canPick"
                    @pick="(id: string, code: string, name: string) => pick(line, id, code, name)"
                    :show-code="lineView('itemCode')"
                    :show-name="lineView('itemName')"
                  />
                </ArchiveBrowseField>
                <DecimalNumber
                  v-else-if="decimalKeys.includes(column.dataIndex)"
                  v-model:value="line[column.dataIndex]"
                  :min="0"
                  :disabled="busy"
                  :aria-label="labels[column.dataIndex]"
                  :controls="false"
                />
                <a-input-number
                  v-else-if="['rolls', 'ratioQty'].includes(column.dataIndex)"
                  v-model:value="line[column.dataIndex]"
                  :disabled="busy"
                  :precision="0"
                  :min="0"
                  :aria-label="labels[column.dataIndex]"
                  :controls="false"
                />
                <a-date-picker
                  v-else-if="column.dataIndex.endsWith('Date')"
                  v-model:value="line[column.dataIndex]"
                  value-format="YYYY-MM-DD"
                  :disabled="busy"
                />
                <ArchiveText v-else-if="column.dataIndex === 'part'" kind="part" :context="line" v-model:value="line.part" :disabled="busy" :maxlength="160" placeholder="使用部位" />
                <PoInput v-else-if="column.dataIndex === 'po'" v-model:value="line.po" :disabled="busy" :maxlength="production ? 120 : 500" />
                <VariantInput
                  v-else-if="['color', 'colorCode', 'spec', 'sizeName'].includes(column.dataIndex)"
                  :lines="[line]"
                  :field="column.dataIndex"
                  :line-write="lineWrite"
                  :catalog="canPick && lineView('itemId') && line.itemId ? lookup[line.itemId] : undefined"
                  :disabled="busy"
                  @focus="loadDetails(line)"
                />
                <a-auto-complete
                  v-else-if="['unitName', 'supplierUnit', 'countryName', 'transportName'].includes(column.dataIndex)"
                  v-model:value="line[column.dataIndex]"
                  :options="optionsFor(column.dataIndex, line)"
                  :dropdown-match-select-width="180"
                  :title="line[column.dataIndex]"
                  :disabled="busy"
                  :placeholder="labels[column.dataIndex]"
                  :aria-label="labels[column.dataIndex]"
                />
                <a-input
                  v-else
                  v-model:value="line[column.dataIndex]"
                  :maxlength="maxLength[column.dataIndex] || 500"
                  :disabled="busy"
                  :aria-label="labels[column.dataIndex]"
                />
              </div>
            </template>
          </RecordTable>
        </template>
        <a-form layout="vertical" class="order-grid lower" v-if="view('remark')">
          <a-form-item label="备注" :required="configured('remark')" data-change-field="remark" class="wide"
            ><a-input v-model:value="draft.remark" :maxlength="1000" :disabled="!write('remark')" allow-clear
          /></a-form-item>
        </a-form>
        <ArchiveSummary v-if="draft.id && audit.length" :fields="audit" />
      </template>
      <PurchaseDemandPicker
        v-if="open && canDemand && !busy"
        ref="demandPicker"
        :kind="kind"
        :editing="!!draft.id"
        :existing="draft.lines || []"
        :remaining="500 - (draft.lines?.filter((line: Line) => line.itemId).length || 0)"
        :party-id="draft.partyId"
        @append="appendDemand"
      />
      <BomPicker
        v-if="open && !production && canBom"
        ref="bom"
        :kind="kind"
        :order-only="fromOrderOnly"
        :style-only="requisition && draft.requestType === 'INDEPENDENT'"
        :supplement="requisition && draft.requestType === 'SUPPLEMENT'"
        :remaining="500 - (draft.lines?.filter((r: Line) => r.itemId).length || 0)"
        @append="appendBom"
      />
      <DemandShares :kind="kind" v-if="tab === 'shares' && hasShares" :rows="initial.lines || []" :line-view="lineView" />
      <OrderSummary v-if="tab === 'summary'" :rows="draft.lines || []" :production="production" :line-view="lineView" :view="view" />
      <SelectionReport v-if="canReadHistory && tab === 'selectionHistory'" :key="draft.id" embedded :params="historyParams" />
      <Adjustment
        v-if="open && (production || purchase) && draft.id && (draft.status === 'APPROVED' || draft.adjustmentStatus) && view('lines') && view('adjustmentStatus')"
        :key="draft.id"
        v-show="tab === 'adjustment'"
        :active-tab="tab === 'adjustment'"
        :price-kind="kind === 'fabricPurchase' || kind === 'accessoryPurchase' ? kind : undefined"
        :order="draft"
        @draft="adjustDraft = $event"
        @saving="adjustSaving = $event"
        :busy="busy"
        :can="can"
        :view="view"
        :line-view="lineView"
        @saved="afterAdjustment"
      />
      <a-space v-if="activeSheet === 'ratioPlans' && canApplyPlan && planOptions.length" wrap style="margin-bottom: 12px">
        <a-select v-model:value="selectedPlan" :options="planOptions" placeholder="选择配比方案" style="width: min(320px, 70vw)" />
        <a-button :disabled="busy || !selectedPlan" data-design-trigger="saved" data-design-button="按方案填订单数量" @click="applyPlan">按方案填订单数量</a-button>
        <a-button v-if="canAdd" :disabled="busy || !selectedPlan" data-design-trigger="saved" data-design-button="按整套方案生成配码" @click="generateSizes">按整套方案生成配码</a-button>
      </a-space>
      <ProductionSheets
        @saved-action="design.queue"
        v-if="activeSheet"
        :key="activeSheet"
        :order="draft"
        :group="activeSheet"
        :rows="draft[activeSheet] || []"
        :initial-rows="initial[activeSheet] || []"
        :editable="write(activeSheet)"
        :sample-fixed="sampleFixed(activeSheet)"
        :sample-losses="activeSheet === 'productionBom' ? changedLosses : undefined"
        :busy="busy"
        :period-candidates="activeSheet === 'milestones' ? periodCandidates : []"
        :period-candidate-loading="activeSheet === 'milestones' && periodCandidateLoading"
        :period-candidate-error="activeSheet === 'milestones' ? periodCandidateError : ''"
        :removed-milestone-ids="activeSheet === 'milestones' ? removedMilestoneIds : []"
        :reschedule-snapshot="activeSheet === 'milestones' ? rescheduleSnapshot : null"
        @change="changeSheet"
        @remove-milestone="handleRemoveMilestone"
        @manual-milestone-edit="handleManualMilestoneEdit"
        @apply-reschedule="handleApplyReschedule"
        @revert-reschedule="invalidateReschedule('已撤销未保存的重排预览')"
      />
      <Settlement
        @saved-action="design.queue"
        :reference-only="referenceOnly"
        v-if="tab === 'expenses' || tab === 'installments'"
        :key="tab"
        :group="tab"
        :resource="childResource(tab)"
        :rows="draft[tab] || []"
        :editable="write(tab) && !busy"
        :total="view('totalAmount') ? total('amount') : undefined"
        @update:rows="
          (rows: SettlementRow[]) => {
            if (tab === 'expenses' || tab === 'installments') draft[tab] = rows;
          }
        "
      />
      <a-form v-if="tab === 'terms'" layout="vertical" class="terms">
        <a-form-item label="条款模板" :required="configured('covenantId')" v-if="view('covenantId')">
          <a-input v-if="!write('covenantId') || !available('covenantId')" :value="draft.covenantName" disabled placeholder="—" />
          <ArchiveSelect
            v-else
            source="basicCovenant"
            source-label="条款模板"
            :enabled="open && view('covenantId') && available('covenantId')"
            style="width: min(460px, 100%)"
            :value="draft.covenantId"
            :options="choices.covenantId"
            :disabled="!write('covenantId') || !available('covenantId')"
            allow-clear
            placeholder="选择适用条款，带入正文"
            @change="set('covenantId', $event)"
          />
          <ReferenceValues v-if="draft.covenantId" source="basicCovenant" label="条款模板" :id="draft.covenantId"
            :enabled="open && can('query') && available('covenantId')" inline />
        </a-form-item>
        <a-form-item v-for="k in textFields" :key="k" :label="labels[k]" :required="configured(k)" :data-change-field="k"
          ><a-textarea
            v-model:value="draft[k]"
            :disabled="!write(k)"
            :rows="k === 'notice' ? 4 : 6"
            :maxlength="k === 'notice' ? 2000 : 8000"
            show-count
        /></a-form-item>
      </a-form>
      <OrderPictures
        v-if="view('orderPictures') && open"
        v-show="tab === 'pictures'"
        :key="draft.id || 'new'"
        v-model:order="draft"
        :write="write"
        :view="view"
        :saving="saving"
        @pending="pending += $event ? 1 : -1"
      />
      <FileUpload
        v-if="view('attachmentIds') && open"
        v-show="tab === 'files'"
        :default-file-list="attachments"
        :disabled="!write('attachmentIds') || saving"
        :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
        :max-upload-size="10"
        :max-size="30"
        multiple
        @pending="pending += $event ? 1 : -1"
        @change="filesChanged"
        list-type="text"
        button-text="上传附件"
      />
    </section>
    <template #footer="{ close: leavePanel }">
      <a-space wrap
        ><a-button @click="leavePanel" :disabled="busy">关闭</a-button>
        <a-button v-if="saveNotice && reverseRead && can('query')" :loading="saving" :disabled="busy" @click="retryReverseRead">
          重试读取
        </a-button>
        <a-button
          v-if="canSave"
          type="primary"
          :loading="saving"
          :disabled="busy"
          data-design-button="保存" @click="save(true)"
          >{{ reverseMps ? '确认审核制单及生产订单' : '保存' }}</a-button
        >
        <template v-if="!saveNotice && !referenceOnly && (design.rights.value.fields || design.rights.value.required || design.rights.value.layout)">
          <a-button type="dashed" :disabled="busy || !design.schema.value" @click="fieldEditor?.openEditor()">字段管理</a-button>
        </template>
        <DesignTools v-if="!saveNotice && !referenceOnly" ref="fieldEditor"
          :id="draft.id" :disabled="busy || !!panel?.dirty" :anchors="[{ value: 'record', label: '单头 · 动态字段' }]" />
        <a-button
          v-if="!saveNotice && !referenceOnly && requisition && ['APPROVED', 'FINANCED'].includes(draft.status || '') && canTransfer(kind, user)"
          type="primary"
          :disabled="busy"
          @click="emit('transfer', draft)"
        >
          转采购单
        </a-button>
        <TransferDialog
          v-if="!saveNotice && !referenceOnly && open && draft.id && !requisition"
          ref="transferDialog"
          :kind="kind"
          :source="draft"
          :disabled="busy || !!panel?.dirty"
          @refresh="refreshSource"
        />
        <template v-if="!saveNotice && draft.id && !panel?.dirty"
          ><a-button v-for="op in operations" :key="op" :data-design-button="actions[op]" :data-design-key="op === 'approve' ? '审核' : undefined" :disabled="busy" @click="emit('action', draft, op)">{{ actions[op] }}</a-button></template
        >
      </a-space>
      <div v-if="!saveNotice" class="totals">
        <span
          v-if="localFeedback && (canSave || saving || savedHere)"
          class="order-save-result"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          :style="savedHere ? { color: token.colorText, background: token.colorSuccessBg } : undefined"
          >{{ savedHere ? '保存成功' : '' }}</span
        >
        <a-tag v-if="draft.status">{{ statusNames[draft.status] }}</a-tag
        ><span v-if="view('totalQty')"
          >数量 <b>{{ total('quantity') }}</b></span
        ><span v-if="view('totalAmount')"
          >金额
          <b>{{ panel?.dirty && (!lineView('price') || !lineView('quantity') || !lineView('amount')) ? '保存后重算' : total('amount') }}</b></span
        >
      </div>
    </template>
  </RecordPanel>
  <LinePriceReview v-if="lineReview && lineReview.active()" :source="lineReview" @cancel="lineReview = undefined" @confirm="applyLineReview" />
  <PricingPreview v-if="purchase && open && showPrice" ref="pricingPreview" />
  <RequisitionPicker v-if="!referenceOnly && purchase && !fixedSource" ref="picker" :kind="kind" :draft="draft" :creating="!open" @append="appendTransfer" @saved="emit('saved')" />
  <SupplierPicker v-if="open && srm && maySelect" ref="suppliers" @select="applySupplier" />
  <OrderArchiveBrowser v-if="open && archiveBrowser"
    :kind="archiveBrowser"
    :disabled="busy || (archiveBrowser === 'item' ? !mayChooseItem : !mayBrowseCustomer)"
    :customer-id="customerFilter"
    @close="archiveBrowser = undefined"
    @item="style.choose"
    @customer="style.chooseCustomer"
  />
  <a-modal v-model:open="showMatrix" title="按颜色和尺码配量" width="min(960px,94vw)" ok-text="带入明细" @ok="applyMatrix">
    <RecordTable
      class="line-grid"
      size="small"
      bordered
      :columns="[...matrixColumns, ...matrixColorFields]"
      :data-source="matrixRows"
      row-key="index"
      :pagination="false"
      :scroll="{ y: '55vh' }"
    >
      <template #action>
        <div v-if="matrixSizeFields.length" class="matrix-size-references">
          <div v-for="size in matrixSizeOptions" :key="size.sizeId">
            <strong>{{ size.name || size.code }}</strong>
            <span v-for="column in matrixSizeFields" :key="column.key">{{ column.title }} · {{ column.companyDisplay(size) }}</span>
          </div>
        </div>
      </template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'color'">{{ record.color }}</template>
        <a-input-number
          v-else
          v-model:value="matrixQty[record.index][column.position]"
          :disabled="!availableMatrixCell(record.index, column.position)"
          :aria-label="record.color + ' ' + column.title"
          :min="0"
          :precision="0"
          :controls="false"
        />
      </template>
    </RecordTable>
  </a-modal>
</template>
<script setup lang="ts">
  import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
  import type { ArchiveOption, ArchiveRequest } from '/@/components/business/archive-options';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ArchiveSelect from '/@/components/business/order/components/archive-select.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useLineItems, useOrderColumns } from '/@/components/business/order/reference-columns';
  import { warningPurchaseApi, type WarningPurchase } from '/@/api/business/stock/warning-purchase-api';
  import { canCreateWarning, warningLine } from '/@/components/business/stock/warning-purchase';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { designKey, provideDesign, fieldIssue, type Visible } from '/@/components/business/design/page-design';
  import { isRequired, missingRequired as missingHeader } from '/@/components/business/design/required-fields';
  import FieldInput from '/@/components/business/design/field-input.vue';
  import DesignTools from '/@/components/business/design/design-tools.vue';
  import ArchiveFill from './components/archive-fill.vue';
  import { applyDefaultCovenant, type FillRow } from './components/archive-fill';
  import ArchiveText from '/@/components/business/archive-text.vue';
  import OrderArchiveBrowser from '/@/components/business/order/components/order-archive-browser.vue';
  import { useProductionStyle } from '/@/components/business/order/components/use-production-style';
  import { onlyStyle } from '/@/components/business/order/components/production-item';
  import { canReadSalesSku, orderSkuPatch, orderSkuText } from '/@/api/business/order/production-sku';
  import { canReadItem, itemStageAccess, type Item } from '/@/api/business/product/item/item-model';
  import { ref, shallowRef, computed, reactive, nextTick, watch, inject, onBeforeUnmount, toRaw } from 'vue';
  import { message, Modal, theme } from 'ant-design-vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import dayjs from 'dayjs';
  import Decimal from 'decimal.js';
  import {
    orderApi,
    canTransferSample,
    transferSampleOrder,
    type SampleOrigin,
    kinds,
    actions,
    workflow,
    purchaseActionAllowed,
    isRequisition,
    isFabric,
    labels,
    headerKeys,
    lineKeys,
    type Kind,
    type SettlementRow,
    type Order,
    type Line,
    type ProductionMilestonePreviewVO,
  } from '/@/api/business/order/order-api';
  import type { Id } from '/@/types/id';
  import { apsPeriodApi } from '/@/api/business/aps/period/period-api';
  import type { ApsPeriodRowVO } from '/@/api/business/aps/period/period-model';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import DemandShares from '/@/components/business/order/components/demand-shares.vue';
  import PricingPreview from '/@/components/business/material/pricing/preview.vue';
  import { pricingAccess, purchaseMatch, canChangePrice } from '/@/components/business/material/pricing/rules';
  import { usePriceDefaults } from '/@/components/business/material/pricing/defaults';
  import { materialPricingApi } from '/@/api/business/material/pricing/pricing-api';
  import RequisitionPicker from '/@/components/business/order/components/requisition-picker.vue';
  import LinePriceReview from '/@/components/business/order/components/line-price-review.vue';
  import { reviewLine, type LinePatch, type LineReview, type ReviewMode } from '/@/components/business/order/components/line-price-review';
  import SupplierPicker from '/@/components/business/srm/supplier-picker.vue';
  import { selectionApi } from '/@/api/business/srm/selection/selection-api';
  import { canReadReport, canSelect, gradeLabel, stateLabel, type SelectionQuery, type SupplierChoice } from '/@/api/business/srm/selection/selection-model';
  import SelectionReport from '/@/views/business/srm/selection/components/report-table.vue';
  import TransferDialog from '/@/components/business/order/components/transfer-dialog.vue';
  import {
    canTransfer,
    selectionFields,
    sourceKeys as bindingKeys,
    boundFields,
    remainingQty,
    type Transfer,
  } from '/@/components/business/order/components/requisition-transfer';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { MATERIAL_UNIT, MATERIAL_YEAR, MATERIAL_SEASON } from '/@/constants/support/dict-const';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { PARTNER_SUPPLIER_DICT_CODE as supplierDict } from '/@/constants/business/partner/supplier/supplier-const';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import OrderPictures from '/@/components/business/order/components/order-pictures.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { CommonSelectType } from '/@/components/system/common-select/loaders';
  import PartnerSelect from '../partner/reference-select.vue';
  import {
    changeVariant,
    retainedLines,
    defaultVariants,
    materialVariants,
    productVariants,
    type ArchiveVariant,
  } from '/@/components/business/order/components/po-grid';
  import PoInput from '/@/components/business/order/components/po-input.vue';
  import VariantInput from '/@/components/business/order/components/variant-input.vue';
  import PoMatrix from './components/po-matrix.vue';
  import Settlement from './components/settlement.vue';
  import Adjustment from './components/adjustment.vue';
  import OrderSummary from './components/order-summary.vue';
  import { canBringSample, sameSavedSection, sampleLossChanges, sampleSelection, sampleSnapshot, validSampleBody, validSampleUnit,
    type SampleLossChange, type SampleTechnical } from '/@/api/business/order/sample-transfer';
  import ProductionSheets from './components/production-sheets.vue';
  import { planKey, previewPlan, generatePlan } from './components/plan-quantities';
  import { sandboxSource } from '/@/api/business/order/production-files';
  import { applyProductionText } from './components/production-text';
  import {
    sheets,
    sheetKeys,
    sheetPayload,
    cloneForDisplay,
    canViewBomChild,
    milestoneBasisKey,
    milestoneChangesPayload,
    applyMilestonePreview,
    isRescheduleAddedRow,
    revertMilestonePreview,
    type MilestoneRescheduleSnapshot,
    type SheetRow,
  } from './components/production-sheets';
  import BomPicker from './components/bom-picker.vue';
  import PurchaseDemandPicker from './components/purchase-demand-picker.vue';
  import { canPickDemand, sameDemand } from './components/purchase-demand';
  import { canPurchase, validProcessingPurchase } from '/@/components/business/cooperation/components/processing';
  import { basicCountryApi } from '/@/api/business/basic/country/country-api';
  import { basicTransportApi } from '/@/api/business/basic/transport/transport-api';
  import ItemPicker from './item-picker.vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
  import { basicCovenantApi } from '/@/api/business/basic/covenant/covenant-api';
  import type { BasicCovenantVO } from '/@/api/business/basic/covenant/covenant-model';
  import { basicDeliveryAddressApi } from '/@/api/business/basic/delivery-address/delivery-address-api';
  import { contractApi } from '/@/api/business/basic/contract/contract-api';
  import { partnerSupplierAddressApi } from '/@/api/business/partner/supplier-address/supplier-address-api';
  import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
  const { token } = theme.useToken();
  const body = ref<HTMLElement>(),
    wide = ref(false);
  watch(body, (node, _, cleanup) => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => (wide.value = entry.contentRect.width >= 1020));
    observer.observe(node);
    cleanup(() => observer.disconnect());
  });
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  const props = defineProps<{
    kind: Kind;
    referenceOnly?: boolean;
    navigation?: RecordNavigation;
    reverseMps?: (input: Record<string, unknown>, config?: { params: { pageActions: string } }) => Promise<unknown>;
    canReverseMps?: () => boolean;
  }>();
  const reverseUncertain = ref(false);
  // 从物料计划开单或从申购转采购时，必须使用目标单据自己的授权定义。
  const parentDesign = inject(designKey, null);
  const design = parentDesign?.resource === props.kind ? parentDesign : provideDesign(props.kind, true);
  const rowColumns = useRowColumns(design);
  const fieldEditor = ref<InstanceType<typeof DesignTools>>();
  const extensionValues = design.values;
  const configured = (key: string) => isRequired(design.schema.value?.appearance, key);
  const emit = defineEmits<{ saved: []; transfer: [row: Order]; action: [row: Order, op: string] }>();
  const user = useUserStore(),
    dict = useDictStore(),
    meta = kinds[props.kind],
    api = orderApi(props.kind),
    production = props.kind === 'productionOrder',
    requisition = isRequisition(props.kind),
    purchase = !production && !requisition,
    party = production ? '客户' : requisition ? '建议供应商' : '供应商';
  const { statusNames, transitions } = workflow(props.kind);
  const picker = ref<InstanceType<typeof RequisitionPicker>>();
  const archiveFill = ref<InstanceType<typeof ArchiveFill>>();
  const panel = ref<InstanceType<typeof RecordPanel>>(),
    open = ref(false),
    saveNotice = ref(''),
    saving = ref(false),
    loading = ref(false),
    pending = ref(0),
    tab = ref('main');
  const reverseRead = shallowRef<{ id: Id; token: number; restore?: () => Promise<void> }>();
  const activeSheet = computed(() => sheetKeys.find((k) => k === tab.value && production && view(k)));
  const availableSheets = computed(() => (production ? sheetKeys.filter((k) => view(k)) : []));
  const grant = (resource: string, key: string) =>
    (key !== 'childItemId' || canViewBomChild(user)) && user.canViewField(resource.replace(/Create$/, ''), key) && user.canEditField(resource, key);
  const apsPeriodParams = { orderType: 0, onlyEnabled: true };
  const periodCandidates = ref<ApsPeriodRowVO[]>([]);
  const periodCandidateLoading = ref(false);
  const periodCandidateError = ref('');
  let periodLoadToken = 0;
  const removedMilestoneIds = ref<Id[]>([]);
  const rescheduleSnapshot = ref<MilestoneRescheduleSnapshot | null>(null);
  function changeSheet(rows: SheetRow[]) {
    const key = activeSheet.value;
    if (key && write(key) && !busy.value) draft.value[key] = rows;
  }
  function invalidateReschedule(notice?: string) {
    if (!rescheduleSnapshot.value) return;
    draft.value.milestones = revertMilestonePreview(draft.value.milestones || [], rescheduleSnapshot.value);
    rescheduleSnapshot.value = null;
    if (notice) message.info(notice);
  }
  function handleRemoveMilestone(id: Id) {
    if (!production || !write('milestones') || busy.value) return;
    invalidateReschedule('节点草稿已变更，原重排预览已作废，请重新点击“按交期排节点”预览');
    if (!removedMilestoneIds.value.includes(id)) removedMilestoneIds.value = [...removedMilestoneIds.value, id];
  }
  function handleManualMilestoneEdit() {
    if (!production || !write('milestones') || busy.value) return;
    invalidateReschedule('节点草稿已变更，原重排预览已作废，请重新点击“按交期排节点”预览');
  }
  function handleApplyReschedule(preview: ProductionMilestonePreviewVO, basisKey: string) {
    if (!production || !write('milestones') || busy.value) return;
    const applied = applyMilestonePreview(draft.value.milestones || [], preview, basisKey, rescheduleSnapshot.value);
    draft.value.milestones = applied.rows;
    rescheduleSnapshot.value = applied.snapshot;
  }
  const adjustDraft = ref(''),
    adjustSaving = ref(false),
    collapsed = ref(false);
  const transferDialog = ref<InstanceType<typeof TransferDialog>>();
  const lineReview = shallowRef<LineReview>();
  const busy = computed(() => !!lineReview.value || adjustSaving.value || loading.value || saving.value || pending.value > 0 || !!transferDialog.value?.locked);
  let initial: Order = {};
  let openingSession: ReturnType<typeof captureSession> | undefined;
  const draft = ref<Order>({}),
    attachments = ref<UploadPreviewFile[]>([]);
  // 供货物料页签只读回查原单。即使本人有采购办理权，也只能在原采购入口操作。
  const can = (op: string) => (!props.referenceOnly || op === 'query') && user.hasPermission(meta.perm + ':' + op);
  const view = (k: string) => user.canViewField(props.kind, k);
  const canSelectPeriod = computed(
    () =>
      production &&
      can('apsSelect') &&
      user.hasPermission('aps:period:query') &&
      user.hasPermission('aps:workflow:query') &&
      user.canViewField('apsPeriod', 'name')
  );
  const canExpandPeriod = computed(
    () =>
      production &&
      (can('apsSelect') || can('milestonePreview')) &&
      user.hasPermission('aps:period:query') &&
      user.hasPermission('aps:workflow:query') &&
      user.hasPermission('aps:node:query') &&
      ['name', 'workflowId', 'disabledFlag', 'rows'].every((k) => user.canViewField('apsPeriod', k)) &&
      ['name', 'orderType', 'rows'].every((k) => user.canViewField('apsWorkflow', k)) &&
      ['nodeId', 'scheduleType', 'sortOrder'].every((k) => user.canViewField('apsWorkflowRow', k)) &&
      ['name', 'nodeType'].every((k) => user.canViewField('apsNode', k))
  );
  const canSelectApsNode = computed(() => production && user.hasPermission('aps:node:query') && user.canViewField('apsNode', 'name'));
  const periodHistoricalLabels = computed<Record<Id, string> | undefined>(() =>
    draft.value.periodId && draft.value.periodName ? { [draft.value.periodId]: draft.value.periodName } : undefined
  );
  watch(
    () => (production ? milestoneBasisKey(draft.value) : ''),
    (nextKey) => {
      if (production && rescheduleSnapshot.value && rescheduleSnapshot.value.basisKey !== nextKey) {
        invalidateReschedule('排期依据（方案、日期或周期天数）已变更，原重排预览已作废，请重新点击“按交期排节点”预览');
      }
    }
  );
  watch(canExpandPeriod, (allowed) => {
    if (!production) return;
    if (!allowed) {
      periodLoadToken++;
      periodCandidates.value = [];
      periodCandidateLoading.value = false;
      invalidateReschedule('排产方案或节点查看权限已变化，原重排预览已作废');
    }
  });
  const fromOrderOnly = computed(() => requisition && view('requestType') && draft.value.requestType === 'ORDER');
  const boundCount = computed(() =>
    purchase && view('lines') && lineView('requisitionNo') ? draft.value.lines?.filter((r) => r.requisitionNo).length : 0
  );
  const processingLimits = ref(new Map<string, string>());
  const processingUncertain = ref(false);
  const processingSource = computed(() =>
    purchase && view('lines') && lineView('processingLineId') &&
    (processingLimits.value.size > 0 || (!!draft.value.id && !!initial.lines?.some((line) => line.processingLineId || line.processingNo)))
  );
  const processingWritable = computed(() => !processingSource.value || canPurchase(user, props.kind, !!draft.value.id));
  const warningSeed = ref<WarningPurchase[]>();
  const warningUncertain = ref(false);
  const warningSource = computed(() => purchase && !!(warningSeed.value || draft.value.warningLinked));
  const sampleSeed = ref<SampleOrigin>();
  const sampleSnapshotRows = shallowRef<SampleTechnical>();
  const sampleUnit = ref('');
  const sampleLossReport = shallowRef<SampleLossChange[]>([]);
  const lossChanges = computed(() => sampleLossReport.value.length && canTransferSample(user) && canBringSample('productionBom', user)
    ? sampleLossReport.value : []);
  const changedLosses = computed(() => new Map(lossChanges.value.map(row => [row.id, row.adjustment])));
  const selectedSections = computed(() => sampleSelection(sampleSeed.value));
  const sampleFixed = (key: string) => selectedSections.value.some(group => group === key);
  const samplePrompt = computed(() => {
    const missing = draft.value.lines?.some(line => !line.quantity);
    const sections = selectedSections.value.map(key => sheets[key].title).join('、');
    return '样单转产 · 客户、款号和配码已锁定。' + (missing ? '请补齐各行正整数件数。' : '请核对生产批量与交期。') +
      (sections ? sections + '按样单整组带入，请核对生产单专用项和必填字段。' : '') + '保存草稿即占用样单。';
  });
  function sampleReady(input: Record<string, unknown>) {
    if (!sampleSeed.value?.sampleSections) return true;
    if (!selectedSections.value.length || !sampleSnapshotRows.value) return false;
    if (sampleFixed('measurements') && (!validSampleUnit(input.sizeUnit) || input.sizeUnit !== sampleUnit.value)) return false;
    return selectedSections.value.every(group => Array.isArray(input[group]) &&
      validSampleBody(group, sampleSnapshotRows.value?.[group], input[group] as SheetRow[], user));
  }
  const sampleUncertain = ref(false);
  const sampleSource = computed(() => production && !!(sampleSeed.value || draft.value.sampleLinked));
  const fixedSource = computed(() => warningSource.value || processingSource.value || sampleSource.value);
  // 留页保存的反馈放在面板内，避免视口顶部的全局消息遮住单号。退出、转单及双单审核沿用原消息。
  const localFeedback = computed(() => production && !props.referenceOnly && !props.reverseMps && !fixedSource.value);
  const savedHere = ref(false);
  watch([open, busy, () => panel.value?.dirty], ([visible, working, dirty]) => {
    if (!visible || working || dirty) savedHere.value = false;
  });
  watch(savedHere, (saved, _, cleanup) => {
    if (!saved) return;
    const timer = setTimeout(() => { savedHere.value = false; }, 3000);
    cleanup(() => clearTimeout(timer));
  });
  const sourceLocked = (line: Line, key: string) =>
    (production && key === 'itemId') ||
    (sampleSource.value && ['itemId', 'color', 'colorCode', 'sizeName'].includes(key)) ||
    (fixedSource.value && ['itemId', 'unitName', 'productionNo'].includes(key)) ||
    (warningSource.value && ['quantity', 'color', 'colorCode', 'spec'].includes(key)) ||
    (processingSource.value && ['spec', 'processingNo'].includes(key)) ||
    ((!!line.requisitionLineId || !!line.requisitionNo) && (boundFields as readonly string[]).includes(key)) ||
    (!!line.sourceBomId &&
      ([
        'itemId',
        'unitName',
        'po',
        'styleCode',
        'orderColor',
        'orderColorCode',
        'orderSize',
        'orderQty',
        'singleQty',
        'usageUnit',
        'lossRate',
      ].includes(key) ||
        (key === 'spec' && !!line.spec) ||
        (['color', 'colorCode'].includes(key) && !!line.colorCode)));
  const headerSummary = computed(() =>
    [
      view('partyId') && draft.value.partyName,
      view('externalNo') && draft.value.externalNo,
      view('deliveryDate') && draft.value.deliveryDate && '交货 ' + draft.value.deliveryDate,
    ]
      .filter(Boolean)
      .join('  ·  ')
  );
  watch(tab, async (value) => {
    if (value !== 'main') collapsed.value = true;
    await nextTick();
    body.value?.closest('.record-panel-body')?.scrollTo(0, 0);
  });
  const lineView = (k: string) => k === 'salesSkuBarcode'
    ? production && canReadSalesSku(user)
    : user.canViewField(props.kind + 'Line', k);
  const editable = computed(() => !saveNotice.value && !(props.reverseMps && draft.value.id) && !sampleUncertain.value && !reverseUncertain.value && !warningUncertain.value && !processingUncertain.value && can('query') &&
    !(production && draft.value.productionReview?.submitted) && (draft.value.id ? draft.value.status === 'DRAFT' && can('update') : can('add')));
  const inlineLimit = 5;
  const extraFields = computed(() => design.fields.value.filter(f => design.shown(f.field.code) && (draft.value.id || f.create)));
  const inlineFields = computed(() => extraFields.value.length <= inlineLimit ? extraFields.value : []);
  const canFillExtension = (f: Visible) => editable.value && !busy.value && (draft.value.id ? f.edit : f.create);
  watch(extraFields, (fields) => {
    if (tab.value === 'extensions' && fields.length <= inlineLimit) tab.value = 'main';
  });
  const frozenSection = (k: string) => {
    const stage = production && draft.value.productionReview;
    if (!stage) return false;
    if (k === 'lines') return stage.colors || stage.packing || stage.fabric || stage.accessory;
    if (k === 'milestones') return stage.hours;
    if (k === 'ratioPlans') return stage.packing;
    if (k === 'productionRemark' || k === 'packingRemark') return stage.instructions;
    return k === 'productionBom' && stage.fabric && stage.accessory;
  };
  const write = (k: string) => !frozenSection(k) &&
    editable.value && processingWritable.value && view(k) && user.canEditField(props.kind + (draft.value.id ? '' : 'Create'), k) &&
    (k !== 'autoCloseOddments' || (purchase && user.hasPermission(meta.perm + ':autoClose')));
  const canSave = computed(() => editable.value && processingWritable.value && (headerKeys.some(write) || availableSheets.value.some(write) || design.writable.value));
  const pricing = pricingAccess(user);
  const pricingPreview = ref<InstanceType<typeof PricingPreview>>();
  const canAdjust = (row: Line) => !purchase || canChangePrice(row, pricing.can('adjust'));
  const lineWrite = (k: string, row: Line) => k !== 'salesSkuBarcode' && write('lines') && lineView(k) && user.canEditField(props.kind + 'Line' + (row.id ? '' : 'Create'), k)
    && (k !== 'price' || canAdjust(row))
    && (!production || !row.skuRecorded || !['color', 'colorCode', 'sizeName'].includes(k) ||
      user.canEditField(props.kind + 'Line' + (row.id ? '' : 'Create'), 'skuId'));
  const matrixWrite = (key: string, line: Line) => lineWrite(key, line) && !(sampleSource.value && sourceLocked(line, key));
  const priceWritable = (line: Line) => lineWrite('price', line) && !sourceLocked(line, 'price');
  const showPrice = computed(() => purchase && view('lines') && ['partyId', 'currencyId', 'orderDate'].every(view) &&
    ['itemId', 'unitName', 'quantity', 'price', 'spec', 'colorCode'].every(lineView) &&
    (pricing.match(true, !isFabric(props.kind)) || pricing.history(!isFabric(props.kind))));
  const priceDefaults = usePriceDefaults(
    () => showPrice.value ? draft.value : {},
    line => showPrice.value && pricing.match(true, !isFabric(props.kind)) && !!openingSession && isCurrentSession(openingSession) && priceWritable(line),
    async query => (await materialPricingApi.matches(query)).data?.price
  );
  async function previewPrice(line: Line) {
    if (!showPrice.value || busy.value || !line.itemId) return;
    const row = draft.value;
    if (priceDefaults.hasEntries()) {
      pending.value++;
      try {
        await priceDefaults.settle();
      } finally {
        pending.value--;
      }
      if (row !== draft.value || busy.value || !showPrice.value || !row.lines?.includes(line)) return;
    }
    const query = purchaseMatch(row, line);
    const current = line.price;
    const allowed = () => showPrice.value && !busy.value && draft.value === row && !!row.lines?.includes(line) &&
      current === line.price && JSON.stringify(query) === JSON.stringify(purchaseMatch(row, line));
    pricingPreview.value?.open({
      price: true, accessory: !isFabric(props.kind), title: [itemLabel(line), row.partyName, row.currencyId ? row.currencyName : '未指定币种'].filter(Boolean).join(' · '),
      query, current, allowed,
      apply: priceWritable(line) ? value => {
        if (!allowed() || !priceWritable(line)) return;
        priceDefaults.forget(line);
        line.price = value;
      } : undefined,
    });
  }
  const hasShares = computed(
    () =>
      !production &&
      !!draft.value.id &&
      view('lines') &&
      lineView('demandShares') &&
      lineView('productionNo') &&
      user.hasPermission('order:productionorder:query') &&
      ['lines', 'orderNo'].every((k) => user.canViewField('productionOrder', k)) &&
      initial.lines?.some((r) => r.sourceOrderId && r.productionNo && r.demandShares && Object.keys(r.demandShares).length)
  );
  const selectedPlan = ref<string>();
  const canApplyPlan = computed(
    () =>
      production &&
      view('ratioPlans') &&
      view('lines') &&
      write('lines') &&
      ['itemId', 'sizeName', 'color', 'colorCode', 'dueDate', 'po', 'quantity', 'ratio', 'ratioQty'].every(lineView) &&
      ['itemId', 'sizeName', 'color', 'po', 'planName', 'ratio', 'packCount', 'plannedQty', 'boxCount', 'looseQty'].every((k) =>
        user.canViewField(sheets.ratioPlans.resource, k)
      )
  );
  const planOptions = computed(() => [
    ...new Map(
      (draft.value.ratioPlans || []).map((r) => [
        planKey(r),
        { value: planKey(r), label: [r.planName, r.itemCode, r.po, r.color].filter(Boolean).join(' · ') },
      ])
    ).values(),
  ]);
  const poFieldCodes = () => rowColumns.fields('poRows').map(f => f.field.code);
  const textOpen=ref(false), orderText=ref(''), replaceText=ref(false);
  const canReadProductionText=computed(() => production && tab.value==='main' && can('import') && write('lines') && canAdd.value &&
    ['itemId','itemCode','po','color','colorCode','sizeName','quantity','ratio','ratioQty'].every(lineView));
  function clearProductionText(){
    textOpen.value=false;
    orderText.value='';
    replaceText.value=false;
  }
  watch([()=>user.loginStamp,()=>user.permissionVersion,()=>user.fieldPermissionMap,open],clearProductionText);
  const textPlan=computed(()=>{
    if(!textOpen.value || !canReadProductionText.value || !orderText.value.trim()) return {result:undefined,message:''};
    try {
      const result=applyProductionText(orderText.value,replaceText.value,{
        lines:draft.value.lines || [],canAdd:canAdd.value,write:lineWrite,duplicate:base=>{
          const copy=duplicate(base);
          rowColumns.copy('poRows',base,copy);
          return copy;
        },
      }, poFieldCodes(), { draft: draft.value, write });
      const notes = [result.notes.productionRemark && '生产要求', result.notes.packingRemark && '包装要求'].filter(Boolean);
      return { result, message:'共 '+result.count+' 条配码，'+result.total+' 件，更新 '+result.updated+' 条已有数量。'
        + (notes.length ? '同时带入' + notes.join('、') + '。' : '') + '保存前请核对单价、交期和色号。' };
    } catch(error) {
      return { result:undefined,message:(error as Error).message };
    }
  });
  function applyText(){
    if (busy.value || !textOpen.value || !canReadProductionText.value || !textPlan.value.result || !openingSession || !isCurrentSession(openingSession)) return;
    const { output, notes } = textPlan.value.result;
    draft.value.lines = output;
    Object.assign(draft.value, notes);
    design.queue('详情·从 PDF 文字带入');
    clearProductionText();
  }
  function generateSizes() {
    if (!canApplyPlan.value || !canAdd.value || busy.value) return;
    const token = generation, session = captureSession();
    const preview = () => generatePlan(draft.value.ratioPlans || [], selectedPlan.value || '', {
      lines: draft.value.lines || [], canAdd: canAdd.value, write: lineWrite,
      duplicate: base => {
        const copy = duplicate(base);
        rowColumns.copy('poRows', base, copy);
        return copy;
      },
    }, poFieldCodes());
    try {
      const result = preview();
      const before = JSON.stringify(result);
      Modal.confirm({
        title: '按所选款号的同名方案生成全部 PO 和款色配码？',
        content: '共 ' + result.groups + ' 组，填写 ' + result.assigned + ' 个尺码，其中新增 ' + result.added +
          ' 行。将更新匹配行的数量和配比，未匹配行保留。' +
          (result.freshGroups ? '新建的 ' + result.freshGroups + ' 组请补充色号、交期和单价。' : '') + '请核对草稿后再保存。',
        okText: '更新草稿',
        onOk() {
          if (token !== generation || !isCurrentSession(session) || !canApplyPlan.value || !canAdd.value || busy.value) return;
          try {
            const next = preview();
            if (JSON.stringify(next) !== before) return message.warning('方案、权限或明细已变化，请重新核对');
            draft.value.lines = next.output;
            design.queue('详情·按整套方案生成配码');
            tab.value = 'main';
          } catch (e) {
            message.warning((e as Error).message);
          }
        },
      });
    } catch (e) {
      message.warning((e as Error).message);
    }
  }
  function applyPlan() {
    if (!canApplyPlan.value || busy.value) return;
    const preview = () => previewPlan(draft.value.ratioPlans || [], draft.value.lines || [], selectedPlan.value || '', lineWrite, poFieldCodes());
    try {
      const changes = preview();
      const token = generation,
        session = captureSession();
      const details = changes.map(({ line, quantity }) => line.sizeName + '  ' + displayDecimal(line.quantity) + ' → ' + quantity).join('，');
      const before = JSON.stringify(changes);
      Modal.confirm({
        title: '确认更新订单数量与配比？',
        content: details,
        okText: '更新草稿',
        onOk() {
          if (token !== generation || !isCurrentSession(session) || busy.value || !canApplyPlan.value) return;
          const next = preview();
          if (JSON.stringify(next) !== before) return message.warning('方案或明细已变化，请重新核对');
          next.forEach(({ line, ...patch }) => Object.assign(line, patch));
          if (next.length) design.queue('详情·按方案填订单数量');
          tab.value = 'main';
        },
      });
    } catch (e) {
      message.warning((e as Error).message);
    }
  }
  const style = useProductionStyle({
    production, draft, busy: () => busy.value, fixed: () => fixedSource.value,
    mayPick: () => canPick.value, canFill, view, lineView, lineWrite, catalog: productCatalog,
  });
  const { browser: archiveBrowser, show: showMainItem, manual: manualItem, canChoose: mayChooseItem,
    canBrowseCustomer: mayBrowseCustomer, main: mainItem, label: mainItemLabel, customerFilter } = style;
  const canAdd = computed(() => style.mayAdd.value && !sampleSource.value && canPick.value && lineWrite('quantity', {}) && lineWrite('itemId', {}));
  const operations = computed(() =>
    (draft.value.adjustmentStatus === 'PENDING' ? [] : transitions[draft.value.status || ''] || []).filter(
      (k) => can(k) && purchaseActionAllowed(k, draft.value, view) && (k !== 'reject' || user.canEditField(props.kind, 'reason'))
    )
  );
  const audit = computed(() =>
    [
      ['创建人', draft.value.createByName],
      ['创建时间', draft.value.createTime],
      ['更新人', draft.value.updateByName],
      ['更新时间', draft.value.updateTime],
      ['审核人', draft.value.approvedByName],
      ['审核时间', draft.value.approvedAt],
      ['复审时间', purchase && view('recheckedAt') ? draft.value.recheckedAt : undefined],
      ['工厂财审时间', purchase && view('factoryFinancedAt') ? draft.value.factoryFinancedAt : undefined],
      ['财审人', draft.value.financeByName],
      ['财审时间', draft.value.financeAt],
    ]
      .filter((v) => v[1])
      .map(([title, text]) => ({ key: title!, title: title!, text: text! }))
  );
  const required = [requisition ? 'requestType' : 'partyId', 'orderDate', 'deliveryDate'];
  const mainFields = computed(() =>
    (
      [
        ...(requisition ? (['requestType'] as const) : []),
        ...(purchase && (draft.value.id || write('autoCloseOddments')) ? (['autoCloseOddments'] as const) : []),
        'partyId',
        'orderDate',
        'deliveryDate',
        'companyId',
        'ownerId',
        'externalNo',
        ...(requisition
          ? (['factoryId', 'currencyId', 'exchangeRate'] as const)
          : production
          ? (['orderType', 'customerStyle', 'exFactoryDate', 'merchandiserId'] as const)
          : (['orderType', 'currencyId', 'exchangeRate', 'payType'] as const)),
      ] as const
    ).filter(view)
  );
  const moreFields = computed(() =>
    (
      [
        ...(production
          ? ([
              'salesmanId',
              'brandId',
              'factoryId',
              'currencyId',
              'exchangeRate',
              'standardId',
              'yearName',
              'season',
              'wave',
              'orderClass',
              'sizeUnit',
              'periodName',
              'plannedOfflineDate',
              'cycleDays',
              'difficulty',
              'priority',
              'shipDate',
              'extendedDate',
              'productionRemark',
              'packingRemark',
            ] as const)
          : requisition
          ? ([
              'taxRate',
              'cutDate',
              'deliveryType',
              'purchaseSeason',
              'purchaseWave',
              'takeMan',
              'takePhone',
              'takeAddress',
              'shipPlace',
              'destination',
            ] as const)
          : ([
              'supplierAddressId',
              'bankAccountId',
              'contractTitleId',
              'taxRate',
              'actualTaxRate',
              'invoiceType',
              'paymentStages',
              'payPeriod',
              'payDate',
              'cutDate',
              'deliveryType',
              'onlineOrderNo',
              'purchaseSeason',
              'purchaseWave',
              'takeMan',
              'takePhone',
              'takeAddress',
              'shipPlace',
              'destination',
            ] as const)),
        'transportId',
        'deliveryCompanyId',
        'deliveryAddressId',
        'warehouse',
        'contactName',
        'phone',
        'deliveryAddress',
      ] as const
    ).filter(view)
  );
  const textFields = computed(() => (['terms', 'termsTw', 'termsEn', 'notice'] as const).filter(view));
  const lineGroup = ref('base');
  const executionKeys=production?['scheduledQty', 'finishedQty', 'outsourcedQty', 'acceptedQty']:['receivedQty', 'transitQty', 'qualifiedQty', 'stockInQty', 'rejectedReturnQty', 'returnedQty'];
  const enabledGroups = computed(() =>
    [
      {
        key: 'base',
        title: '基本资料',
        fields: production
          ? ['colorCode', 'sizeName', ...(style.showSku.value && !props.reverseMps ? ['skuId'] : []),
                ...(draft.value.id && draft.value.lines?.some(line => line.salesSkuBarcode) ? ['salesSkuBarcode'] : []),
              'unitName', 'quantity', 'price', 'amount', 'dueDate', 'note']
          : [
              'spec',
              'colorCode',
              'unitName',
              'quantity',
              ...(requisition ? ['suggestedSupplierId'] : []),
              ...(requisition && draft.value.lines?.some((line) => line.cuttingPlanId) ? ['cuttingPlanId'] : []),
              ...(requisition && draft.value.id ? ['purchasedQuantity', 'remainingQty', 'requisitionClosed'] : []),
              ...(boundCount.value ? ['requisitionNo'] : []),
              ...(processingSource.value ? ['processingNo'] : []),
              'price',
              'amount',
              'rolls',
              'dueDate',
              'note',
            ],
      },
      ...(production
        ? [
            {
              key: 'client',
              title: '客户与价格',
              fields: [
                'sizeName',
                'customerColorCode',
                'customerColor',
                'colorNameEn',
                'channel',
                'costPrice',
                'processingPrice',
                'customsPrice',
                'ratio',
                'ratioQty',
              ],
            },
            {
              key: 'ship',
              title: '交付与唛头',
              fields: [
                'sizeName',
                'countryName',
                'transportName',
                'loadPort',
                'arrivalPort',
                'originalDueDate',
                'factoryDueDate',
                'mainMark',
                'sideMark',
              ],
            },
          ]
        : [
            {
              key: 'source',
              title: '来源与交期',
              fields: [
                ...(purchase ? ['requisitionNo'] : []),
                'productionNo',
                'styleCode',
                'po',
                'orderColorCode',
                'orderColor',
                'orderSize',
                'lineSeason',
                'lineWave',
                'plannedDueDate',
                'dueDate',
              ],
            },
            {
              key: 'usage',
              title: '需求与用量',
              fields: [
                'part',
                'purpose',
                'mateSource',
                'orderQty',
                'singleQty',
                'usageUnit',
                'lossRate',
                'plannedQty',
                'minQty',
                'quantity',
                'unitName',
              ],
            },
            {
              key: 'supplier',
              title: '供应商资料',
              fields: ['supplierItemCode', 'supplierColorCode', 'supplierColor', 'batchNo', 'priceType', 'supplierPrice', 'supplierUnit'],
            },
            {
              key: 'supply',
              title: '供应商与换算',
              fields: ['unitName', 'quantity', 'price', 'supplierUnit', 'unitRate', 'supplierQty', 'supplierPrice', 'netPrice', 'overRate'],
            },
            {
              key: 'spec',
              title: '规格与损耗',
              fields: ['spec', 'weight', 'width', 'lossRate', 'paperWeight', 'tareWeight', 'rollWeight', 'metersPerKg'],
            },
          ]),
      ...(!requisition && draft.value.id && ['APPROVED','FINANCED','CLOSED'].includes(draft.value.status||'') && executionKeys.some(k=>lineView(k)&&draft.value.lines?.some(r=>Reflect.get(r,k)!=null))
        ? [{key:'execution',title:production?'排产与外发':'收货与入库',fields:['quantity',...executionKeys]}]:[]),
    ].filter((g) => g.key === 'base' || g.fields.some(lineView))
  );
  const visibleLine = computed(() =>
    [
      'itemId',
      ...(production ? ['po'] : []),
      'color',
      ...(enabledGroups.value.find((g) => g.key === lineGroup.value) || enabledGroups.value[0]).fields,
    ].filter(
      (k) =>
        (k === 'remainingQty'
          ? lineView('quantity') && lineView('purchasedQuantity') && view('status') && ['APPROVED', 'FINANCED'].includes(draft.value.status || '')
          : lineView(k === 'processingNo' ? 'processingLineId' : k)) &&
        (production ||
          isFabric(props.kind) ||
          !['rolls', 'weight', 'width', 'rollWeight', 'tareWeight', 'paperWeight', 'metersPerKg'].includes(k) ||
          draft.value.lines?.some((line) => Reflect.get(line, k) != null))
    )
  );
  const decimalKeys = [
    'purchasedQuantity',
    'quantity',
    'price',
    'costPrice',
    'singleQty',
    'orderQty',
    'minQty',
    'processingPrice',
    'customsPrice',
    'ratio',
    'weight',
    'width',
    'lossRate',
    'overRate',
    'unitRate',
    'supplierQty',
    'supplierPrice',
    'paperWeight',
    'tareWeight',
    'rollWeight',
    'metersPerKg',
    'netPrice',
  ];
  const maxLength: Record<string, number> = {
    po: production ? 120 : 500,
    customerColorCode: 100,
    customerColor: 180,
    colorNameEn: 180,
    colorCode: 100,
    countryName: 160,
    loadPort: 160,
    arrivalPort: 160,
    transportName: 160,
    channel: 120,
    mainMark: 500,
    sideMark: 500,
    supplierColorCode: 100,
    supplierItemCode: 160,
    batchNo: 120,
    supplierUnit: 50,
    part: 160,
    productionNo: 100,
    styleCode: 160,
  };
  const demandPicker = ref<InstanceType<typeof PurchaseDemandPicker>>();
  const canDemand = computed(() => purchase && !fixedSource.value && canAdd.value && write('lines') &&
    canPickDemand(user, props.kind, !!draft.value.id));
  function appendDemand(rows: Line[]) {
    if (!open.value || busy.value || !canDemand.value || !rows.length) return;
    reviewing = undefined;
    appendMaterialLines(rows);
  }
  const bom = ref<InstanceType<typeof BomPicker>>();
  const canBom = computed(
    () => user.hasPermission('product:item:query') && ['materials', 'code', 'name'].every((k) => user.canViewField('productItem', k))
  );
  let reviewing: Line | undefined;
  function detach(row: Line) {
    for (const k of bindingKeys) Reflect.deleteProperty(row, k);
  }
  function reviewSource(line?: Line) {
    if (fixedSource.value) return;
    reviewing = line;
    bom.value?.open(line);
  }
  function appendBom(rows: Line[]) {
    if (fixedSource.value) return;
    if (!write('lines') || !canAdd.value || busy.value || !canBom.value) return;
    if (fromOrderOnly.value && rows.some((r) => !r.sourceBomId || !r.sourceLineIds?.length))
      return message.warning('请先在生产订单中保存 BOM，再按订单申购');
    if (requisition && draft.value.requestType === 'INDEPENDENT' && rows.some((r) => r.sourceOrderId))
      return message.warning('独立申购不绑定生产订单，请先切换为订单申购或补料申购');
    const list = (draft.value.lines ??= []);
    const previous = reviewing;
    reviewing = undefined;
    if (previous) {
      const replacement = rows[0];
      if (
        rows.length !== 1 ||
        !replacement?.sourceOrderId ||
        replacement.sourceOrderId !== previous.sourceOrderId ||
        replacement.itemId !== previous.itemId ||
        (previous.sourceBomId && previous.sourceBomId !== replacement.sourceBomId) ||
        !list.includes(previous)
      )
        return message.warning('请选择原生产单的同一条用料。原用料已删除时，请另加明细核对');
      if (!lineWrite('quantity', previous) || !lineWrite('productionNo', previous)) return message.warning('缺少来源或采购数量修改权限');
      if ((['spec', 'color', 'colorCode', 'unitName'] as const).some((k) => lineView(k) && previous[k] !== replacement[k] && !lineWrite(k, previous)))
        return message.warning('用料规格、颜色或单位已变化且不可修改，请另加明细核对');
      const session = captureSession();
      const original = JSON.stringify(previous);
      const permission = user.permissionVersion;
      Modal.confirm({
        title: '确认更新本行需求？',
        content:
          (['part', 'spec', 'color', 'colorCode', 'unitName'] as const)
            .filter((k) => lineView(k) && previous[k] !== replacement[k])
            .map((k) => labels[k] + ' ' + (previous[k] || '—') + ' → ' + (replacement[k] || '—') + '。')
            .join('') +
          '采购量 ' +
          displayDecimal(previous.quantity) +
          ' → ' +
          displayDecimal(replacement.quantity) +
          '。更新来源、适用款色码与用量，保留协商单价和备注。仅在保存后生效。',
        okText: '更新草稿',
        onOk() {
          if (!isCurrentSession(session) || busy.value || !editable.value || !draft.value.lines?.includes(previous) ||
            !canBom.value || !canAdd.value || permission !== user.permissionVersion || !lineWrite('productionNo', previous) ||
            !lineWrite('quantity', previous) || original !== JSON.stringify(previous)) return;
          if (draft.value.lines.some(line => line !== previous && sameDemand(line, replacement)))
            return message.warning('已有相同来源的物料需求，请重新选取');
          for (const k of bindingKeys) Reflect.set(previous, k, replacement[k]);
          for (const k of [
            'quantity',
            'orderQty',
            'po',
            'styleCode',
            'orderColor',
            'orderColorCode',
            'orderSize',
            'singleQty',
            'usageUnit',
            'lossRate',
            'lineSeason',
            'lineWave',
            'part',
            'spec',
            'color',
            'colorCode',
            'unitName',
          ] as const)
            if (lineWrite(k, previous)) previous[k] = replacement[k];
        },
      });
      return;
    }
    appendMaterialLines(rows);
  }
  function appendMaterialLines(rows: Line[]) {
    const list = (draft.value.lines ??= []);
    // 同一原始配码不因手改部位、颜色或规格变为新的采购额度。一次带入任一冲突均不改草稿。
    if (rows.some((line, index) => list.some(old => sameDemand(old, line)) || rows.slice(0, index).some(other => sameDemand(other, line))))
      return message.warning('已有相同来源的物料需求，请在来源与交期中核对，或分开选择 PO');
    if (list.length === 1 && !list[0].id && Object.values(list[0]).every((v) => v == null || v === '')) list.pop();
    if (list.length + rows.length > 500) return message.warning('单据明细最多 500 行');
    list.push(...rows.map(duplicate));
    lineGroup.value = 'base';
  }
  const canReviewRate = computed(() => !production && lineGroup.value === 'supply' && ['unitRate', 'quantity', 'supplierQty'].every(lineView));
  const canReviewPrice = computed(() => !production && orderVariantAccess('purchasePrice') && lineView('price') && (!purchase || pricing.can('adjust')));
  const reviewFields = computed(() => ['itemId', 'itemCode', 'itemName', 'spec', 'colorCode', 'color', 'unitName', 'supplierUnit',
    'quantity', 'price', 'unitRate', 'supplierQty', 'supplierPrice'].filter(lineView).join(','));
  const linePositions = computed(() => new Map((draft.value.lines || []).map((line, i) => [line, i + 1])));
  const lineTable = shallowRef<{ hasQuery: boolean; reset(): void }>();
  function revealLines() {
    tab.value = production ? 'vertical' : 'main';
    if (lineTable.value?.hasQuery) lineTable.value.reset();
  }
  const reviewLineKey = (line: Line) => line.id || 'draft-' + keyOf(line);
  const filteredLines = shallowRef<readonly Line[]>([]);
  const checkedLines = ref<string[]>([]);
  const lineSelection = computed(() => !production && write('lines') && (canReviewRate.value || canReviewPrice.value) ? {
    selectedRowKeys: checkedLines.value,
    getCheckboxProps: () => ({ disabled: busy.value }),
    onChange(keys: string[]) {
      if (!busy.value) checkedLines.value = keys;
    },
  } : undefined);
  function syncLineScope(rows: readonly Line[]) {
    if (production) return;
    filteredLines.value = rows;
    const visible = new Set(rows.map(reviewLineKey));
    checkedLines.value = checkedLines.value.filter((key) => visible.has(key));
  }
  const scopedLines = computed(() => {
    const selected = new Set(checkedLines.value);
    return filteredLines.value.filter((line) => linePositions.value.has(line) && (!selected.size || selected.has(reviewLineKey(line))));
  });
  watch(() => lineReview.value?.active(), (active) => {
    if (active === false) lineReview.value = undefined;
  });
  function openLineReview(mode: ReviewMode) {
    const kind = props.kind;
    const order = draft.value, token = generation, session = openingSession;
    if (kind === 'productionOrder' || !session || busy.value || !scopedLines.value.length) return;
    const { id, version, currencyId, partyId, orderDate } = order;
    const visible = reviewFields.value;
    const active = () => open.value && token === generation && isCurrentSession(session) && order === draft.value && visible === reviewFields.value &&
      kind === props.kind && write('lines') && (mode === 'rate' ? canReviewRate.value : canReviewPrice.value);
    if (!active()) return;
    const originals = scopedLines.value;
    const snapshot = () => {
      const access = { view: lineView, write: lineWrite, locked: sourceLocked, adjust: !purchase || pricing.can('adjust') };
      return originals.map((line) => reviewLine(reviewLineKey(line), linePositions.value.get(line)!, line, access));
    };
    const rows = snapshot();
    const signature = (values: LineReview['rows']) => JSON.stringify([values, originals.map((line) =>
      [line.requisitionLineId, line.processingLineId, line.cuttingPlanId, line.cuttingPlanVersion, ...bindingKeys.map((key) => line[key])])]);
    const before = signature(rows);
    lineReview.value = {
      kind, mode, rows, active, view: lineView, total: order.lines?.length || 0, fromSelection: !!checkedLines.value.length,
      unchanged: () => active() && order.id === id && order.version === version && order.currencyId === currencyId &&
        order.partyId === partyId && order.orderDate === orderDate && originals.length === scopedLines.value.length &&
        originals.every((line, i) => scopedLines.value[i] === line) && before === signature(snapshot()),
      async checkOrder() {
        if (!id) return true;
        const { data } = await api.detail(id);
        return data.id === id && version != null && data.version === version && data.status === 'DRAFT';
      },
      async load(itemId) {
        // 预览不能刷新选料缓存或修改草稿中的默认单位、颜色和规格。
        return (await (isFabric(kind) ? materialItemApi : materialAccessoryApi).queryDetail(itemId)).data;
      },
    };
  }
  function applyLineReview(changes: LinePatch[]) {
    const review = lineReview.value;
    if (!review || !changes.length || !review.unchanged()) return;
    const targets = new Map(scopedLines.value.map((line) => [reviewLineKey(line), line]));
    const allowed = review.mode === 'price' ? ['price'] : ['supplierQty', 'supplierPrice'];
    for (const { key, values } of changes) {
      const line = targets.get(key);
      if (!line || Object.keys(values).some((field) => !allowed.includes(field) || !lineWrite(field, line) || sourceLocked(line, field))) return;
      if (values.supplierPrice != null && purchase && (line.id || line.supplierPrice) && !pricing.can('adjust')) return;
    }
    for (const { key, values } of changes) {
      const line = targets.get(key)!;
      if (review.mode === 'price') {
        priceDefaults.forget(line);
        // 后续再选同一物料时使用已确认的档案价，不改其他行捕获的默认价快照。
        if (line.itemId && lookup[line.itemId]) lookup[line.itemId] = { ...lookup[line.itemId], price: values.price };
      }
      Object.assign(line, values);
    }
    if (review.mode === 'price') design.queue('详情·更新单价');
    lineReview.value = undefined;
    checkedLines.value = [];
    message.success('已' + (review.mode === 'price' ? '更新单价' : '换算') + ' ' + changes.length + ' 行，请保存单据');
  }
  type Child = 'installments' | 'expenses';
  const childResource = (group: Child) => props.kind + (group === 'expenses' ? 'Expense' : 'Installment');
  function childPayload(group: Child, row: SettlementRow, before?: SettlementRow, copy = false) {
    const resource = childResource(group);
    const target: SettlementRow = !copy && row.id ? { id: row.id } : {};
    rowColumns.patch(group,row,copy ? undefined : before,target);
    const keys = group === 'expenses' ? ['name', 'quantity', 'price', 'remark'] : ['period', 'percentage', 'amount', 'payDate', 'remark'];
    for (const k of keys) {
      if (!user.canViewField(resource, k) || !user.canEditField(resource + (target.id ? '' : 'Create'), k)) continue;
      const val = Reflect.get(row, k);
      if ((before ? Reflect.get(before, k) : null) === val || (!before && val == null)) continue;
      Reflect.set(target, k, val ?? null);
    }
    return target;
  }
  const canPick = computed(() => {
    if (production && !canReadItem(user)) return false;
    if (!lineView('itemCode') && !lineView('itemName')) return false;
    const [resource, permission] = production
      ? ['productItem', 'product:item:query']
      : isFabric(props.kind)
      ? ['materialItem', 'material:item:query']
      : ['materialAccessory', 'material:accessory:query'];
    return user.hasPermission(permission) && ['name', 'code'].every((key) => user.canViewField(resource, key));
  });
  const lineColumns = computed(() => [
    { title: '行', dataIndex: 'position', width: 48, headerQuery: false },
    ...(srm.value && maySelect.value && supplyDetails.value.size ? [{
      title: '供货分类 · 等级 / 状态', dataIndex: 'srmSupply', width: 230,
      headerValue: (line: Line) => supplyDetails.value.get(line) || '',
    }] : []),
    ...visibleLine.value.map((k) => ({
      title: (k === 'itemId' ? (production ? '款号 · 款名' : '编码 · 物料名称') : labels[k]) + (['itemId', 'quantity'].includes(k) ? ' *' : ''),
      dataIndex: k,
      width:
        ['skuId', 'salesSkuBarcode'].includes(k) ? 242 : k === 'price' && showPrice.value ? 178 : k === 'itemId'
          ? 236
          : k.endsWith('Date')
          ? 160
          : k === 'note'
          ? 184
          : k === 'unitName' || k === 'supplierUnit'
          ? 116
          : k === 'sizeName' || k === 'rolls'
          ? 86
          : k === 'requisitionNo' || k === 'processingNo' || k === 'suggestedSupplierId'
          ? 216
          : k === 'po'
          ? 170
          : k === 'colorCode'
          ? 224
          : ['color', 'colorNameEn', 'spec'].includes(k)
          ? 132
          : 114,
        headerValue: (line: Line) => lineText(line, k),
        headerCompare: [...decimalKeys, ...executionKeys, 'rolls', 'amount', 'remainingQty'].includes(k) ? compareNumber : undefined,
    })),
    ...rowColumns.columns('lines'),
    ...(write('lines') && !warningSource.value
      ? [
          {
            title: '操作',
            dataIndex: 'tools',
            width: production || lineGroup.value === 'source' ? 178 : 120,
            headerQuery: false,
            fixed: wide.value ? 'right' : undefined,
          },
        ]
      : []),
  ]);
  const matrixColorOptions = ref<ArchiveVariant['colors']>([]);
  const matrixSizeOptions = ref<ArchiveVariant['sizes']>([]);
  const matrixRows = computed(() => matrixColorOptions.value.map((entry, index) => ({
    color: entry.name || entry.code, colorId: entry.colorId, index,
  })));
  const matrixColumns = computed(() => [
    { title: '颜色 / 尺码', dataIndex: 'color', width: 118, headerQuery: false, fixed: 'left' },
    ...sizes.value.map((s, i) => ({ title: s, dataIndex: 'size' + i, position: i, width: 120, headerQuery: false })),
  ]);
  const itemLabel = (l: Line) => [lineView('itemCode') && l.itemCode, lineView('itemName') && l.itemName].filter(Boolean).join(' · ');
  function lineText(line: Line, k: string) {
    if (k === 'skuId') return style.showSku.value ? orderSkuText(line) : '—';
    if (k === 'salesSkuBarcode') return lineView(k) && line.id && line.salesSkuBarcode || '—';
    if (k === 'itemId') return itemLabel(line) || '—';
    if (k === 'suggestedSupplierId') return line.suggestedSupplierName || '—';
    if (k === 'cuttingPlanId') return line.cuttingPlanNo || '—';
    if (k === 'remainingQty') return displayDecimal(remainingQty(line));
    if (k === 'requisitionClosed') return line.requisitionClosed ? '是' : '否';
    if (k === 'plannedQty') return planText(line);
    if (k === 'amount') return displayDecimal(amount(line));
    const value = Reflect.get(line, k);
    if ([...decimalKeys, ...executionKeys, 'rolls'].includes(k)) return displayDecimal(value);
    return value?.toString() || '—';
  }
  function remove(line: Line) {
    if (warningSource.value || sampleSource.value) return;
    const list = draft.value.lines;
    if (!list || !write('lines')) return;
    const pos = list.indexOf(line);
    if (line.id && !lineWrite('quantity', line)) return;
    if (production && line.id && line.skuRecorded && !style.mayEditSku(line)) {
      return message.warning('请核对原行订单规格修改权限');
    }
    if (pos >= 0) {
      list.splice(pos, 1);
      design.queue('详情·明细·移除');
    }
  }
  function snapshot(field: string) {
    const label = Reflect.get(draft.value, field.replace(/Id$/, 'Name'));
    return typeof label === 'string' ? label : undefined;
  }
  const choiceCodes: Record<string, string> = {
    orderType: production ? 'order_production_type' : 'order_purchase_type',
    orderClass: 'order_class',
    priority: 'order_priority',
    difficulty: 'order_difficulty',
    sizeUnit: 'order_unit_size',
    deliveryType: supplierDict.DELIVERY_TYPE,
    invoiceType: supplierDict.INVOICE_TYPE,
    priceType: 'order_price_type',
    mateSource: 'order_mate_source',
    lineSeason: MATERIAL_SEASON,
    lineWave: 'product_wave',
    usageUnit: MATERIAL_UNIT,
  };
  const filterChoice = (input: string, option?: { value?: unknown }) =>
    String(option?.value || '')
      .toLowerCase()
      .includes(input.toLowerCase());
  const taxChoices = computed(() =>
    dictOptions(supplierDict.TAX_RATE)
      .map((o) => ({ value: o.value.replace(/%$/, '') }))
      .filter((o) => /^\d+(\.\d+)?$/.test(o.value))
  );
  function dictOptions(code: string): { value: string }[] {
    return dict
      .getDictData(code)
      .filter((v: { disabledFlag?: boolean; dictDisabledFlag?: boolean }) => !v.disabledFlag && !v.dictDisabledFlag)
      .map((v: { dataLabel: string }) => ({ value: v.dataLabel }));
  }
  const common: Record<string, CommonSelectType> = {
    transportId: 'basicTransport',
    deliveryAddressId: 'basicDeliveryAddress',
    deliveryCompanyId: 'basicDeliveryCompany',
    bankAccountId: 'basicBankAccount',
    partyId: 'customer',
    companyId: 'basicCompany',
    currencyId: 'basicCurrency',
    ownerId: 'user',
    salesmanId: 'user',
    merchandiserId: 'user',
    brandId: 'productBrand',
    standardId: 'productStandard',
  };
  const sources: Record<string, string[]> = {
    factoryId: ['partner:factory', 'partnerFactory', 'name', 'code'],
    partyId: production ? ['customer:archive', 'customer', 'name'] : ['partner:supplier', 'partnerSupplier', 'name'],
    companyId: ['basic:company', 'basicCompany', 'name'],
    currencyId: ['basic:currency', 'basicCurrency', 'name', 'code'],
    brandId: ['product:brand', 'productBrand', 'name'],
    salesmanId: ['system:user', 'systemUser', 'realName'],
    merchandiserId: ['system:user', 'systemUser', 'realName'],
    ownerId: ['system:user', 'systemUser', 'realName'],
    standardId: ['product:standard', 'productStandard', 'standard'],
    transportId: ['basic:transport', 'basicTransport', 'name'],
    deliveryCompanyId: ['basic:deliverycompany', 'basicDeliveryCompany', 'name'],
    deliveryAddressId: ['basic:deliveryaddress', 'basicDeliveryAddress', 'address'],
    supplierAddressId: ['partner:supplieraddress', 'partnerSupplierAddress', 'supplierId', 'linkAddress'],
    bankAccountId: ['basic:bankaccount', 'basicBankAccount', 'name'],
    contractTitleId: ['basic:contractTitle', 'basicContractTitle', 'name', 'partyId'],
    covenantId: ['basic:covenant', 'basicCovenant', 'name', 'covenantType', 'disabledFlag'],
  };
  function available(k: string) {
    const [permission, res, ...keys] = sources[k];
    return user.hasPermission(permission + ':query') && keys.every((v) => user.canViewField(res, v));
  }
  function headerReference(field: string) {
    if (!sources[field] || sources[field][1] === 'systemUser' || !view(field) || !can('query') || !available(field) ||
        design.shown?.(field) === false) return;
    if (field === 'supplierAddressId' && (!view('partyId') || !available('partyId'))) return;
    // 可编辑的公共选择器已有已选档案预览。此处只补快照、原生选项及选商入口。
    if (write(field) && !choices[field] && !(field === 'partyId' && (sampleSource.value || srm.value))) return;
    const value = Reflect.get(draft.value, field);
    return typeof value === 'string' ? value : undefined;
  }
  function choiceValue(field: keyof Order) {
    return choices[field]?.find((option) => option.value === draft.value[field])?.value;
  }
  const choices = reactive<Record<string, { value: string; label: string }[]>>({
    supplierAddressId: [],
    contractTitleId: [],
    covenantId: [],
  });
  const terms = ref<BasicCovenantVO[]>([]);
  let generation = 0;
  async function collect<T>(fetch: (pageNum: number, pageSize: number) => Promise<{ data: { list: T[]; total: number } }>, active: () => boolean) {
    const entries: T[] = [];
    const pageSize = PAGE_SIZE;
    for (let pageNum = 1; active(); pageNum++) {
      const { data } = await fetch(pageNum, pageSize);
      entries.push(...data.list);
      if (!data.list.length || entries.length >= data.total) break;
    }
    return entries;
  }
  function preserveOption(key: string, rows: { value: string; label: string }[]) {
    const id = Reflect.get(draft.value, key),
      label = snapshot(key);
    if (id && label && !rows.some((v) => v.value === id)) rows.unshift({ value: id, label });
    choices[key] = rows;
  }
  async function loadPeriodCandidates(periodId?: Id | null, orderToken = generation) {
    const loadToken = ++periodLoadToken;
    periodCandidates.value = [];
    periodCandidateError.value = '';
    if (!production || !periodId || !view('periodName') || (!can('apsSelect') && !can('milestonePreview'))) {
      periodCandidateLoading.value = false;
      return;
    }
    if (!canExpandPeriod.value) {
      periodCandidateLoading.value = false;
      periodCandidateError.value = '缺少排产方案、流程或节点的完整查看权限，无法展开候选节点或按交期排节点';
      return;
    }
    const session = captureSession();
    periodCandidateLoading.value = true;
    try {
      const { data } = await apsPeriodApi.queryRows({ periodId, forOrder: true });
      if (
        loadToken !== periodLoadToken ||
        orderToken !== generation ||
        !isCurrentSession(session) ||
        draft.value.periodId !== periodId ||
        !canExpandPeriod.value
      ) {
        return;
      }
      periodCandidates.value = data?.rows || [];
    } catch (err) {
      if (loadToken !== periodLoadToken || orderToken !== generation || !isCurrentSession(session) || draft.value.periodId !== periodId) {
        return;
      }
      periodCandidates.value = [];
      const errMsg =
        err && typeof err === 'object' && 'msg' in err && typeof (err as { msg?: unknown }).msg === 'string'
          ? (err as { msg: string }).msg
          : '';
      periodCandidateError.value = errMsg || '当前排产方案已禁用或缺少来源查看权限，无法展开候选节点（不影响订单其他修改）';
    } finally {
      if (loadToken === periodLoadToken && orderToken === generation) periodCandidateLoading.value = false;
    }
  }
  function selectPeriod(value?: Id | Id[]) {
    if (!production || !write('periodName') || !canSelectPeriod.value) return;
    const nextId = typeof value === 'string' && value ? value : null;
    void set('periodId', nextId);
  }
  function clearLegacyPeriod() {
    if (!production || !write('periodName') || !canSelectPeriod.value) return;
    invalidateReschedule('排产方案已变更，原重排预览已作废，请重新预览');
    periodLoadToken++;
    periodCandidates.value = [];
    periodCandidateError.value = '';
    periodCandidateLoading.value = false;
    draft.value.periodId = null;
    draft.value.periodName = undefined;
  }
  async function options(token: number) {
    choices.contractTitleId = [];
    if (production) {
      if (draft.value.periodId && view('periodName')) void loadPeriodCandidates(draft.value.periodId, token);
      return;
    }
    if (!purchase) return;
    const session = captureSession();
    const active = (key: string) => token === generation && isCurrentSession(session) && write(key) && available(key);
    // 两组独立候选同时加载，任一失败仍保留原单显示值，不影响另一组。
    const [titles, covenants] = await Promise.allSettled([
      active('contractTitleId') ? contractApi.titles() : undefined,
      active('covenantId')
        ? collect(
            (pageNum, pageSize) => basicCovenantApi.queryPage({ pageNum, pageSize, covenantType: meta.title, disabledFlag: false }),
            () => active('covenantId')
          )
        : undefined,
    ]);
    if (active('contractTitleId')) preserveOption('contractTitleId', titles.status === 'fulfilled' ? titles.value?.data ?? [] : []);
    if (active('covenantId')) {
      terms.value = covenants.status === 'fulfilled' ? covenants.value ?? [] : [];
      preserveOption('covenantId', terms.value.map((v) => ({ value: v.id, label: v.name || '—' })));
    }
  }
  watch([draft, () => draft.value.partyId] as const, async ([, id], _, onCleanup) => {
    choices.supplierAddressId = [];
    if (!id || !purchase || !write('supplierAddressId') || !available('supplierAddressId')) return;
    const token = generation,
      session = captureSession();
    let cancelled = false;
    onCleanup(() => (cancelled = true));
    const active = () => !cancelled && token === generation && draft.value.partyId === id && isCurrentSession(session);
    try {
      const addresses = await collect(
        (pageNum, pageSize) => partnerSupplierAddressApi.queryPage({ pageNum, pageSize, supplierId: id, disabledFlag: false }),
        active
      );
      if (active())
        preserveOption(
          'supplierAddressId',
          addresses.map((v) => ({ value: v.id, label: [v.name, v.linkAddress].filter(Boolean).join(' · ') }))
        );
    } catch {
      if (active()) preserveOption('supplierAddressId', []);
    }
  });
  // null 表示手选或明确清空，undefined 表示尚未匹配。
  let autoTerm: BasicCovenantVO | null | undefined;
  function defaultTerms(initial = false) {
    if (!purchase || !view('payType') || !available('covenantId')) return;
    autoTerm = applyDefaultCovenant(draft.value, terms.value, autoTerm, {
      view: (resource, key) => user.canViewField(resource, key), write, initial, title: meta.title,
    });
  }
  // 只自动替换由当前地址带入且用户尚未编辑的派生值。
  const brought = new Map<string, { source: string; value: unknown }>();
  function canFill(key: string) {
    if (srm.value && key === 'partyId') return false;
    if (warningSource.value && key === 'warehouse') return false;
    return write(key) && (!sources[key] || available(key));
  }
  function applyFill(rows: FillRow[]) {
    if (busy.value || !rows.length || !rows.every((row) => canFill(row.field))) return;
    for (const row of rows) {
      brought.delete(row.field);
      if (row.field === 'covenantId') autoTerm = null;
      Reflect.set(draft.value, row.field, row.value);
      if (row.field.endsWith('Id')) Reflect.set(draft.value, row.field.slice(0, -2) + 'Name', row.text);
    }
    message.success('已带入 ' + rows.length + ' 项，保存后生效');
  }
  function clearAddress(source: string) {
    for (const [key, last] of brought) {
      if (last.source !== source) continue;
      if (write(key) && Reflect.get(draft.value, key) === last.value) Reflect.set(draft.value, key, undefined);
      brought.delete(key);
    }
    defaultTerms();
  }
  function bring(k: string, v: unknown, source?: string) {
    if (write(k) && v != null && (Reflect.get(draft.value, k) == null || Reflect.get(draft.value, k) === '')) {
      if (source) brought.set(k, { source, value: v });
      Reflect.set(draft.value, k, v);
      if (k === 'payType') defaultTerms();
    }
  }
  const srm = ref(false);
  const canReadHistory = computed(() => purchase && open.value && !!draft.value.id && can('query') && canPick.value &&
    ['partyId', 'orderNo', 'lines'].every(view) && ['itemId', 'itemCode', 'itemName'].every(lineView) &&
    user.canViewField(isFabric(props.kind) ? 'materialItem' : 'materialAccessory', 'categoryId') &&
    canReadReport('HISTORY', undefined, 'PURCHASE'));
  const historyParams = computed<SelectionQuery>(() => ({
    report: 'HISTORY', scene: 'PURCHASE', sourceId: draft.value.id, pageNum: 1, pageSize: PAGE_SIZE,
  }));
  const suppliers = ref<InstanceType<typeof SupplierPicker>>();
  const canReview = computed(() => canSelect('PURCHASE') &&
    user.canViewField(isFabric(props.kind) ? 'materialItem' : 'materialAccessory', 'categoryId'));
  const maySelect = computed(() => srm.value && editable.value && canReview.value &&
    view('lines') && lineView('itemId') && canPick.value &&
    (view('partyId') || (requisition && lineView('suggestedSupplierId'))));
  const supplyParty = (line: Line) =>
    (requisition && lineView('suggestedSupplierId') && line.suggestedSupplierId) || (view('partyId') ? draft.value.partyId : undefined);
  const supplyDetails = ref(new Map<Line, string>());
  const reviewed = ref<SupplierChoice>();
  const reviewedPrices = ref<string[]>([]);
  const prices = computed(() => purchase && maySelect.value && lineView('price')
    ? (draft.value.lines ?? []).map(r => r.price == null ? '未取价' : displayDecimal(r.price)) : []);
  const priceChange = computed(() => {
    if (!reviewed.value) return '';
    const changes = prices.value.flatMap((price, i) => price === reviewedPrices.value[i] ? [] :
      ['第 ' + (i + 1) + ' 行 ' + reviewedPrices.value[i] + ' → ' + price]);
    return changes.length ? '选商后单价有变化，请复核当前供应商。' + changes.join('，') : '';
  });
  const selectionConflict = ref('');
  const suggestion = ref('');
  const checking = ref(false);
  const selectionMessage = computed(() => {
    if (!maySelect.value) return '缺少选商、物料分类或来源字段查看权限，请核对授权。';
    if (checking.value) return '正在核对各行可供范围…';
    if (selectionConflict.value) return selectionConflict.value;
    if (priceChange.value) return priceChange.value;
    if (requisition) return '行建议优先于单头建议，转采购时须复核供应商。';
    if (!draft.value.partyId) return suggestion.value || '可先选供应商限定物料范围，或先添加物料再按交集选商。';
    if (!draft.value.lines?.some(r => r.itemId)) return '已限定可供物料范围，添加明细后请复核供应商。';
    if (!reviewed.value) return '请复核当前供应商，确认各行等级、合作状态及价格后保存。';
    return '已复核各行供货范围及等级。' + (reviewed.value.limited ? '本次含限制合作。' : '');
  });
  const scope = computed(() => open.value && maySelect.value ? JSON.stringify([
    user.permissionVersion, draft.value.id, draft.value.version, view('partyId') && draft.value.partyId,
    draft.value.lines?.map(r => [r.itemId, supplyParty(r)]),
  ]) : '');
  let picking: { scope: string; line?: Line; archiveId?: string } | undefined;
  function openSuppliers(line?: Line, verify = false) {
    if (!scope.value || busy.value || !openingSession || !isCurrentSession(openingSession)) return;
    if (line ? !requisition || !lineWrite('suggestedSupplierId', line) : !verify && !write('partyId')) return;
    const rows = line ? [line] : draft.value.lines?.filter(r => !requisition || !lineView('suggestedSupplierId') || !r.suggestedSupplierId);
    const itemIds = rows?.map(r => r.itemId).filter(Boolean).join(',');
    const archiveId = verify ? draft.value.partyId : undefined;
    if (verify && !archiveId) return;
    picking = { scope: scope.value, line, archiveId };
    suppliers.value?.showModal({
      scene: 'PURCHASE', itemIds: itemIds || undefined, archiveId,
      canConfirm: write('selectionConfirmed'), canReason: write('selectionReason'), suggestOnly: requisition || !itemIds,
    });
  }
  function applySupplier(choice: SupplierChoice) {
    if (!picking || picking.scope !== scope.value || !scope.value || busy.value || !openingSession || !isCurrentSession(openingSession)) return;
    const { line, archiveId } = picking;
    picking = undefined;
    const selected = { id: choice.archiveId, name: choice.name };
    if (line) {
      if (draft.value.lines?.includes(line)) suggestSupplier(line, selected);
      return;
    }
    if (archiveId) {
      if (choice.archiveId !== archiveId || draft.value.partyId !== archiveId) return;
    } else if (write('partyId')) selectPartner('partyId', selected);
    else return;
    if (purchase && draft.value.lines?.some(r => r.itemId)) {
      useCandidate(choice);
    }
  }
  function useCandidate(choice: SupplierChoice) {
    const rows = draft.value.lines?.filter(r => r.itemId) ?? [];
    if (choice.lines.length !== rows.length || rows.some((r, i) => choice.lines[i].itemId !== r.itemId)) {
      reviewed.value = undefined;
      return;
    }
    reviewed.value = choice;
    reviewedPrices.value = prices.value;
    selectionConflict.value = '';
    supplyDetails.value = new Map(rows.map((r, i) => [r, supplyText(choice.lines[i])]));
  }
  function supplyText(line: SupplierChoice['lines'][number]) {
    return [line.categoryName, gradeLabel(line.grade), stateLabel(line.state),
      user.canViewField('srmScore', 'gradeReason') && line.explanation].filter(Boolean).join(' · ');
  }
  // 选商服务的行号只覆盖本次请求。按传入顺序回到原单，不能用可能重复的物料 ID 反查。
  function supplyConflicts(rows: Line[], conflicts?: string[]) {
    return conflicts?.map((text) => text.replace(/^第\s*(\d+)\s*行/, (prefix, value) => {
      const number = linePositions.value.get(rows[Number(value) - 1]);
      return number ? '原单第 ' + number + ' 行' : prefix;
    })).join('；');
  }
  async function verifySupplier(choice: SupplierChoice) {
    const key = scope.value;
    const session = openingSession;
    const current = () => session && isCurrentSession(session) && scope.value === key && reviewed.value === choice;
    pending.value++;
    try {
      const { data } = await selectionApi.candidates({
        scene: 'PURCHASE', archiveId: choice.archiveId, itemIds: choice.lines.map(l => l.itemId).join(','),
      });
      if (!current()) return false;
      const latest = data.candidates.find(c => c.archiveId === choice.archiveId);
      if (data.enabled && latest?.stamp === choice.stamp) return true;
      const rows = draft.value.lines?.filter(row => row.itemId) ?? [];
      const changes = latest?.lines.flatMap((line, i) => {
        const before = choice.lines[i];
        if (before?.stamp === line.stamp) return [];
        const number = linePositions.value.get(rows[i]);
        return [(number ? '原单第 ' + number + ' 行 ' : '') + (before ? supplyText(before) : '—') + ' → ' + supplyText(line)];
      });
      selectionConflict.value = (changes?.join('；') || supplyConflicts(rows, data.conflicts) || '选商依据已变化') + '，请复核供应商。';
      reviewed.value = undefined;
      supplyDetails.value.clear();
      return false;
    } catch {
      if (current()) selectionConflict.value = '未能核对最新供货状态，请重新复核供应商。';
      return false;
    } finally {
      pending.value--;
    }
  }
  watch(scope, (key, _, cleanup) => {
    const session = openingSession;
    let stale = false;
    const current = () => !stale && key === scope.value && session && isCurrentSession(session);
    checking.value = false;
    reviewed.value = undefined;
    reviewedPrices.value = [];
    supplyDetails.value.clear();
    suggestion.value = selectionConflict.value = '';
    if (!key) return;
    const groups = new Map<string | undefined, Line[]>();
    for (const row of draft.value.lines ?? []) {
      const id = supplyParty(row);
      if (!row.itemId || (requisition && !id)) continue;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id)!.push(row);
    }
    if (!groups.size) return;
    checking.value = true;
    const timer = setTimeout(async () => {
      try {
        for (const [archiveId, rows] of groups) {
          if (!current()) return;
          const { data } = await selectionApi.candidates({ scene: 'PURCHASE', archiveId, itemIds: rows.map(r => r.itemId).join(',') });
          if (!current()) return;
          const match = archiveId ? data.candidates.find(c => c.archiveId === archiveId) : undefined;
          if (!data.enabled) {
            selectionConflict.value = '选商配置已变更，请重新打开单据。';
            return;
          }
          if (!data.candidates.length || (archiveId && !match)) {
            const reason = supplyConflicts(rows, data.conflicts) ||
              '原单第 ' + rows.map(row => linePositions.value.get(row)).join('、') + ' 行没有共同可供的供应商';
            selectionConflict.value = reason +
              (requisition ? '。请更换行建议或清空建议。' : '。请更换供方或分组开单，申购可返回选择“按供应商拆单”。');
            rows.forEach(r => supplyDetails.value.set(r, '需核对可供范围'));
          } else if (match) {
            rows.forEach((r, i) => supplyDetails.value.set(r, supplyText(match.lines[i])));
          } else {
            suggestion.value = data.candidates.length === 1 ? '仅 ' + data.candidates[0].name + ' 可供全部明细，请确认后选择。'
              : '共有 ' + data.candidates.length + ' 家可供全部明细，请按交集选商。';
          }
        }
      } catch {
        if (current()) selectionConflict.value = '核对供货范围失败，请重新选商并核对权限。';
      } finally {
        if (current()) checking.value = false;
      }
    }, 180);
    cleanup(() => {
      stale = true;
      clearTimeout(timer);
    });
  }, { flush: 'sync' });
  function suggestSupplier(line: Line, selection?: { id: string; name: string }) {
    if (!requisition || busy.value || !lineWrite('suggestedSupplierId', line) || !available('partyId')) return;
    line.suggestedSupplierId = selection?.id;
    line.suggestedSupplierName = selection?.name;
  }
  function chooseSuggested(line: Line, choice: ArchiveOption) {
    if (!open.value || !draft.value.lines?.includes(line) || srm.value || !choice.name) return;
    suggestSupplier(line, { id: choice.id, name: choice.name });
  }
  function choosePartner(field: 'partyId' | 'factoryId', choice: ArchiveOption) {
    if (!open.value || busy.value || !write(field) || !available(field) || !choice.name ||
        (field === 'partyId' && (production || srm.value))) return;
    selectPartner(field, { id: choice.id, name: choice.name });
  }
  function materialRequest(line: Line): ArchiveRequest | undefined {
    if (production || !canPick.value || sourceLocked(line, 'itemId') || !lineWrite('itemId', line)) return;
    return { kind: 'material', fabric: isFabric(props.kind), showCode: lineView('itemCode'), showName: lineView('itemName'),
      supplyArchiveId: srm.value && maySelect.value ? supplyParty(line) : undefined };
  }
  function chooseMaterial(line: Line, choice: ArchiveOption) {
    if (busy.value || !open.value || !draft.value.lines?.includes(line) || !materialRequest(line)) return;
    return pick(line, choice.id, choice.code || '', choice.name || '');
  }
  function selectPartner(field: 'partyId' | 'factoryId', selection?: { id: string; name: string }) {
    if (!write(field)) return;
    void set(field, selection?.id);
    draft.value[field === 'partyId' ? 'partyName' : 'factoryName'] = selection?.name;
  }
  async function set(k: string, value: unknown, confirmed = false) {
    if (warningSource.value && k === 'warehouse') return;
    if (k === 'sizeUnit' && sampleFixed('measurements')) return;
    if (k === 'periodId') {
      if (!production || !write('periodName') || !canSelectPeriod.value) return;
      const row = draft.value;
      const nextId = typeof value === 'string' && value ? value : null;
      if ((row.periodId ?? null) === nextId && (nextId !== null || !row.periodName)) return;
      invalidateReschedule('排产方案已变更，原重排预览已作废，请重新预览');
      row.periodId = nextId;
      if (nextId === null) {
        row.periodName = undefined;
        periodLoadToken++;
        periodCandidates.value = [];
        periodCandidateError.value = '';
        periodCandidateLoading.value = false;
      } else {
        row.periodName = nextId === initial.periodId ? initial.periodName : undefined;
        void loadPeriodCandidates(nextId);
      }
      return;
    }
    if (!write(k)) return;
    const row = draft.value;
    const session = captureSession();
    if (k === 'currencyId') {
      if (row.currencyId === value) return;
      if (!confirmed && write('exchangeRate') && row.exchangeRate) {
        const { currencyId, exchangeRate } = row;
        Modal.confirm({
          title: value ? '切换币种并重新带入汇率？' : '清空币种和汇率？',
          content: '当前汇率 ' + displayDecimal(exchangeRate) + ' 将被清除。',
          okText: '确认更改',
          cancelText: '取消',
          onOk: () => {
            if (row === draft.value && isCurrentSession(session) && row.currencyId === currencyId && row.exchangeRate === exchangeRate &&
                write('exchangeRate') && available(k)) return set(k, value, true);
          },
        });
        return;
      }
    }
    if ((k === 'deliveryAddressId' || k === 'supplierAddressId') && Reflect.get(row, k) !== value) clearAddress(k);
    if (k === 'partyId' && production) style.changeCustomer(typeof value === 'string' ? value : undefined);
    if (k === 'partyId' && row.partyId !== value && write('supplierAddressId')) {
      clearAddress('supplierAddressId');
      row.supplierAddressId = undefined;
      row.supplierAddressName = undefined;
    }
    if (k === 'covenantId') {
      const selected = terms.value.find((t) => t.id === value);
      const apply = () => {
        if (row !== draft.value || !isCurrentSession(session) || !write(k) || !available(k)) return;
        row.covenantId = selected?.id;
        row.covenantName = selected?.name ?? undefined;
        autoTerm = null;
        if (selected) {
          if (user.canViewField('basicCovenant', 'payType')) bring('payType', selected.payType);
          if (write('terms') && user.canViewField('basicCovenant', 'covenant') && selected.covenant) row.terms = selected.covenant;
          if (write('termsTw') && user.canViewField('basicCovenant', 'covenantTw')) row.termsTw = selected.covenantTw ?? undefined;
          if (write('termsEn') && user.canViewField('basicCovenant', 'covenantEn')) row.termsEn = selected.covenantEn ?? undefined;
        }
      };
      if (
        selected &&
        ((row.terms && row.terms !== selected.covenant && write('terms')) ||
          (row.termsEn && row.termsEn !== selected.covenantEn && write('termsEn')) ||
          (row.termsTw && row.termsTw !== selected.covenantTw && write('termsTw')))
      ) {
        Modal.confirm({ title: '用所选条款替换当前正文？', onOk: apply });
      } else apply();
      return;
    }
    if (sources[k]) Reflect.set(row, k.replace(/Id$/, 'Name'), undefined);
    Reflect.set(row, k, value);
    if (k === 'payType') defaultTerms();
    if (k === 'currencyId' && write('exchangeRate')) row.exchangeRate = undefined;
    if (typeof value !== 'string' || !value) return;
    const current = () => row === draft.value && isCurrentSession(session) && Reflect.get(row, k) === value;
    if (k === 'currencyId' && write('exchangeRate') && user.canViewField('basicCurrency', 'exchangeRate')) {
      const { data } = await basicCurrencyApi.queryDetail(value);
      if (current() && row.exchangeRate == null && data.exchangeRate != null) row.exchangeRate = displayDecimal(data.exchangeRate);
    }
    if (k === 'deliveryAddressId' || k === 'supplierAddressId') {
      const data =
        k === 'deliveryAddressId'
          ? (await basicDeliveryAddressApi.queryDetail(value)).data
          : (await partnerSupplierAddressApi.queryDetail(value)).data;
      if (!current() || !write(k) || !available(k) || data.id !== value || data.disabledFlag === true) return;
      if (k === 'supplierAddressId' && (!('supplierId' in data) || data.supplierId !== row.partyId)) return;
      bring('contactName', data.linkName, k);
      bring('phone', data.linkTel, k);
      bring('deliveryAddress', 'address' in data ? data.address : Reflect.get(data, 'linkAddress'), k);
      if ('supplierId' in data) {
        bring('payType', data.payType, k);
        bring('taxRate', data.taxRate, k);
        if (available('currencyId')) bring('currencyId', data.currencyId, k);
        if (row.currencyId && row.currencyId === data.currencyId) bring('exchangeRate', data.exchangeRate, k);
        if (data.covenantId) await archiveFill.value?.offerAddress(data);
      }
    }
  }
  function filesChanged(list: UploadPreviewFile[]) {
    if (write('attachmentIds')) {
      attachments.value = list;
      draft.value.attachmentIds = list.map((f) => f.id!).filter(Boolean);
    }
  }
  const locationOptions = reactive<Record<string, { value: string }[]>>({});
  async function deliveryOptions(token: number) {
    if (!production) return;
    const sources = [
      ['countryName', 'basicCountry', 'basic:country:query', basicCountryApi.queryOptions],
      ['transportName', 'basicTransport', 'basic:transport:query', basicTransportApi.queryOptions],
    ] as const;
    await Promise.all(
      sources.map(async ([key, res, perm, fetch]) => {
        locationOptions[key] = [];
        const allowed = () => lineView(key) && user.hasPermission(perm) && user.canViewField(res, 'name');
        if (!allowed()) return;
        const { data } = await fetch();
        if (token !== generation || !openingSession || !isCurrentSession(openingSession) || !allowed()) return;
        locationOptions[key] = data.map((v) => ({ value: v.label }));
      })
    );
  }
  const materialDefaults: Record<string, Partial<Line>> = {};
  const lookup = reactive<Record<string, ArchiveVariant>>({});
  function orderVariantAccess(key: string) {
    const source = production ? 'productItem' : isFabric(props.kind) ? 'materialItem' : 'materialAccessory';
    return canPick.value && lineView('itemId') && user.canViewField(source, key);
  }
  function optionsFor(key: string, l: Line) {
    if (key === 'countryName' || key === 'transportName') return locationOptions[key];
    if (key === 'unitName' || key === 'supplierUnit') return dictOptions(MATERIAL_UNIT);
    const options = l.itemId ? lookup[l.itemId] : null;
    return (options?.[key as 'color' | 'spec' | 'unitName' | 'sizeName'] || []).map((value) => ({ value }));
  }
  function loadDetails(line: Line) {
    if (canPick.value && lineView('itemId') && line.itemId && !lookup[line.itemId]) void describe(line.itemId).catch(() => undefined);
  }
  function productCatalog(data: Item) {
    const units = dict.getDictData(MATERIAL_UNIT) as { id: string; dataLabel: string; disabledFlag?: boolean; dictDisabledFlag?: boolean }[];
    const detail: ArchiveVariant = {
      ...productVariants(data, orderVariantAccess, lineView),
      spec: [], specs: [],
      unitName: orderVariantAccess('unitId') ? units.filter(row => row.id === data.unitId && !row.disabledFlag && !row.dictDisabledFlag).map(row => row.dataLabel) : [],
    };
    if (data.outPrice != null && orderVariantAccess('outPrice') && lineView('price')) detail.price = displayDecimal(data.outPrice);
    lookup[data.id] = detail;
    return detail;
  }
  async function describe(id: string) {
    if (lookup[id] && (!production || sampleSource.value || style.styles.has(id))) return lookup[id];
    const token = generation, revision = style.matrixRevision.value;
    const units = dict.getDictData(MATERIAL_UNIT) as { id: string; dataLabel: string; disabledFlag?: boolean; dictDisabledFlag?: boolean }[];
    const unit = (id?: string | null) => units.filter((x) => x.id === id && !x.disabledFlag && !x.dictDisabledFlag).map((x) => x.dataLabel);
    const detail: ArchiveVariant = {
      colors: [],
      sizes: [],
      specs: [],
      color: [] as string[],
      spec: [] as string[],
      sizeName: [] as string[],
      unitName: [] as string[],
      price: undefined as string | undefined,
    };
    if (production) {
      if (!canReadItem(user)) return detail;
      const { data } = await itemApi.detail(id);
      if (token !== generation || revision !== style.matrixRevision.value || id !== data.id || !canReadItem(user, data) || !canPick.value || !lineView('itemId')) return detail;
      if (sampleSource.value) return productCatalog(data);
      const item = style.remember(data);
      if (item) return productCatalog(item);
      // 历史显示保留原行，不能把失效或无权的档案当作新配码候选。
      return detail;
    } else {
      const { data } = await (isFabric(props.kind) ? materialItemApi : materialAccessoryApi).queryDetail(id);
      if (token === generation) {
        const unitRow = data.units?.find((u) => u.defaultUnit);
        materialDefaults[id] = {
          weight: data.gramWeight ?? undefined,
          width: data.fabricWidth ?? undefined,
          lossRate: data.lossRate ?? undefined,
          netPrice: data.netPrice ?? undefined,
          supplierItemCode: data.supplierCode ?? undefined,
          paperWeight: unitRow?.paperPot ?? undefined,
          tareWeight: unitRow?.spaceDiff ?? undefined,
          rollWeight: unitRow?.clothWeight ?? undefined,
          supplierUnit: unit(unitRow?.unitId)[0],
          unitRate:
            unitRow?.purchaseQty && unitRow.unitQty && new Money(unitRow.unitQty).gt(0)
              ? new Money(unitRow.purchaseQty).div(unitRow.unitQty).toDecimalPlaces(8).toFixed()
              : undefined,
        };
      }
      Object.assign(detail, materialVariants(data, orderVariantAccess, lineView));
      if (orderVariantAccess('purchaseUnitId')) detail.unitName = unit(data.purchaseUnitId);
      if (orderVariantAccess('purchasePrice') && lineView('price') && data.purchasePrice != null) detail.price = displayDecimal(data.purchasePrice);
    }
    if (token === generation) lookup[id] = detail;
    return detail;
  }
  async function pick(line: Line, id: string, code: string, name: string) {
    if (fixedSource.value || line.itemId === id || !canPick.value || !lineWrite('itemId', line)) return;
    if (!production && lineWrite('productionNo', line)) detach(line);
    if (!production && lineWrite('po', line)) line.po = undefined;
    priceDefaults.forget(line);
    line.itemId = id;
    line.itemName = lineView('itemName') ? name : undefined;
    line.itemCode = lineView('itemCode') ? code : undefined;
    for (const k of [
      'spec',
      'color',
      'sizeName',
      'unitName',
      'price',
      'colorCode',
      'customerColorCode',
      'customerColor',
      'colorNameEn',
      'supplierColorCode',
      'supplierItemCode',
      'width',
      'weight',
      'lossRate',
      'styleCode',
      'productionNo',
      'orderQty',
      'orderColor',
      'orderColorCode',
      'orderSize',
      'singleQty',
      'usageUnit',
      'supplierColor',
      'minQty',
      'lineSeason',
      'lineWave',
      'purpose',
      'mateSource',
      'priceType',
      'supplierUnit',
      'supplierPrice',
      'supplierQty',
      'unitRate',
      'rollWeight',
      'tareWeight',
      'paperWeight',
      'metersPerKg',
      'netPrice',
      'part',
      'batchNo',
      'costPrice',
      'processingPrice',
      'customsPrice',
      'ratio',
      'ratioQty',
      'rolls',
      'overRate',
    ] as const)
      if (lineWrite(k, line)) line[k] = undefined;
    const token = generation;
    pending.value++;
    let data;
    try {
      data = await describe(id);
    } finally {
      pending.value--;
    }
    if (line.itemId !== id || token !== generation || !draft.value.lines?.includes(line)) return;
    if (lineWrite('price', line) && line.price == null && !production) line.price = data.price;
    for (const [key, value] of Object.entries(materialDefaults[id] || {})) if (lineWrite(key, line) && value != null) Reflect.set(line, key, value);
    defaultVariants(line, data, lineWrite);
    if (purchase && !line.id && showPrice.value && pricing.match(true, !isFabric(props.kind))) {
      priceDefaults.remember(line, () => {
        const variants = data.specs.filter(v => v.name && v.name === line.spec);
        return (variants.length === 1 && orderVariantAccess('specPrice') ? variants[0].price : undefined)
          ?? (orderVariantAccess('purchasePrice') ? data.price : undefined);
      });
    }
  }
  const keys = new WeakMap<Line, number>();
  let rowKey = 0;
  function keyOf(line: Line) {
    if (!keys.has(line)) keys.set(line, ++rowKey);
    return keys.get(line);
  }
  function duplicate(line: Line) {
    const copy: Line = {};
    rowColumns.copy('lines',line,copy);
    for (const key of lineKeys) if (lineWrite(key, copy)) Reflect.set(copy, key, line[key]);
    if (lineWrite('productionNo', copy) && copy.productionNo && line.sourceOrderId && line.sourceLineIds?.length)
      for (const key of bindingKeys) Reflect.set(copy, key, line[key]);
    if (copy.itemId) {
      if (lineView('itemCode')) copy.itemCode = line.itemCode;
      if (lineView('itemName')) copy.itemName = line.itemName;
    }
    if (copy.requisitionLineId && lineView('requisitionNo')) copy.requisitionNo = line.requisitionNo;
    if (copy.suggestedSupplierId && lineView('suggestedSupplierId')) copy.suggestedSupplierName = line.suggestedSupplierName;
    if (line.cuttingPlanId && lineWrite('cuttingPlanId', copy)) {
      copy.cuttingPlanId = line.cuttingPlanId;
      copy.cuttingPlanVersion = line.cuttingPlanVersion;
      copy.cuttingPlanNo = line.cuttingPlanNo;
    }
    return copy;
  }
  function add(line?: Line, initial = false) {
    if (fixedSource.value) return;
    if (!canAdd.value || pending.value || saving.value) return;
    const list = (draft.value.lines ??= []);
    if (list.length >= 500) return message.warning('每单最多 500 行明细');
    const index = line ? list.indexOf(line) : list.length;
    if (index < 0) return;
    list.splice(line ? index + 1 : index, 0, line ? duplicate(line) : style.newLine());
    if (!initial) design.queue(line ? '详情·明细·复制' : '详情·明细·添加明细');
  }
  const showMatrix = ref(false),
    colors = ref<string[]>([]),
    sizes = ref<string[]>([]),
    matrixQty = ref<number[][]>([]);
  let target: Line;
  async function matrix(line: Line) {
    if (!lineWrite('color', {}) || !lineWrite('sizeName', {})) return message.warning('配码需要颜色和尺码新增权限');
    const token = generation;
    const v = await describe(line.itemId!);
    if (token !== generation || !draft.value.lines?.includes(line)) return;
    if (!v.color.length || !v.sizeName.length) return message.warning('请确认款号已维护款色和款码，并有查看权限');
    if (v.colors.length !== v.color.length) return message.warning('款色重名，请在横向配码中按色号分别选择');
    target = line;
    matrixColorOptions.value = v.colors;
    matrixSizeOptions.value = v.sizes.filter(size => !!size.sizeId);
    colors.value = v.color;
    sizes.value = v.sizeName;
    matrixQty.value = v.color.map(() => v.sizeName.map(() => 0));
    showMatrix.value = true;
  }
  function availableMatrixCell(color: number, size: number) {
    return !!target && style.accepts({ itemId: target.itemId, color: colors.value[color], colorCode: matrixColorOptions.value[color]?.code }, sizes.value[size]);
  }
  function applyMatrix() {
    if (!draft.value.lines || !lineWrite('color', {}) || !lineWrite('sizeName', {}) || !canAdd.value) return;
    const list = draft.value.lines,
      pos = list.indexOf(target),
      items: Line[] = [];
    if (matrixQty.value.some((row, i) => row.some((q, j) => q > 0 && !availableMatrixCell(i, j))))
      return message.warning('当前款色和尺码组合不可用，请重新配码');
    matrixQty.value.forEach((row, i) =>
      row.forEach((q, j) => {
        if (q <= 0) return;
        const copy = duplicate(target);
        const catalog = target.itemId && canPick.value && lineView('itemId') ? lookup[target.itemId] : undefined;
        changeVariant(copy, 'color', colors.value[i], catalog, lineWrite);
        items.push({ ...copy, color: colors.value[i], sizeName: sizes.value[j], quantity: String(q), ratio: undefined, ratioQty: undefined });
      })
    );
    if (!items.length || pos < 0 || list.length + items.length > 501) return message.warning('请检查配码数量，每单最多 500 行');
    list.splice(pos, 1, ...items);
    design.queue('详情·明细·配码');
    showMatrix.value = false;
  }
  const minWarning = computed(() => {
    if (!lineView('minQty') || !lineView('quantity')) return '';
    const rows = (draft.value.lines || []).flatMap((l, i) => (l.minQty && l.quantity && new Money(l.quantity).lt(l.minQty) ? [i + 1] : []));
    return rows.length ? '第 ' + rows.join('、') + ' 行低于起订量，请核对采购单位及数量' : '';
  });
  const Money = Decimal.clone({ precision: 56 });
  function planText(line: Line) {
    if (!['orderQty', 'singleQty', 'lossRate'].every(lineView) || !line.singleQty || !line.orderQty) return displayDecimal(line.plannedQty);
    return new Money(line.orderQty)
      .mul(line.singleQty)
      .mul(new Money(line.lossRate || 0).div(100).add(1))
      .toDecimalPlaces(8)
      .toFixed();
  }
  function amount(line: Line) {
    if (!lineView('quantity') || !lineView('price')) return line.amount;
    if (line.price == null || !line.quantity) return undefined;
    return new Money(line.price).times(line.quantity).toDecimalPlaces(8).toFixed();
  }
  function total(key: 'quantity' | 'amount') {
    if (!view('lines') || !lineView(key)) return displayDecimal(key === 'quantity' ? draft.value.totalQty : draft.value.totalAmount);
    return (draft.value.lines || []).reduce((sum, line) => sum.add((key === 'quantity' ? line.quantity : amount(line)) || 0), new Money(0)).toFixed();
  }
  async function startFromProcessing(lines: Line[]) {
    if (busy.value || open.value || !purchase) return;
    const limits = new Map(lines.map((line) => [line.processingLineId ?? '', line.quantity ?? '']));
    if (lines.length > 500 || !validProcessingPurchase(user, props.kind, lines, limits))
      return message.warning('请重新核对加工来源、权限和可采购量，每单不超过 500 行');
    await start(undefined, false, { lines });
  }
  async function startFromPlan(lines: Line[]) {
    if (
      busy.value ||
      open.value ||
      production ||
      !user.hasPermission('order:materialplan:transfer') ||
      !user.hasPermission('order:materialplan:query')
    )
      return;
    if (
      !lines.length ||
      lines.length > 500 ||
      lines.some(
        (r) => !r.itemId || !r.sourceOrderId || !r.sourceBomId || r.sourceOrderVersion == null || !r.sourceLineIds?.length || !r.productionNo
      )
    )
      return message.warning('请重新选择含生产订单 BOM 的计划行，每单不超过 500 行');
    if (!['productionNo', 'unitName', 'po'].every((k) => grant(props.kind + 'LineCreate', k)))
      return message.warning('缺少生产单号、单位或 PO 新增权限');
    await start(undefined, false, { lines });
  }
  async function startWarning(source: WarningPurchase, additional: WarningPurchase[] = []) {
    const selected = [source, ...additional];
    if (!purchase || busy.value || open.value || !selected.every((row) => canCreateWarning(user, props.kind, row))) return;
    warningSeed.value = selected;
    try {
      await start(undefined, false, { lines: selected.map(warningLine) });
    } finally {
      if (!open.value) warningSeed.value = undefined;
    }
  }
  function startTransfer(id: string) {
    if (fixedSource.value) return;
    if (!purchase || busy.value || open.value || !canTransfer(props.kind, user)) return;
    picker.value?.open(id);
  }
  async function appendTransfer(transfer: Transfer) {
    if (fixedSource.value) return;
    if (!purchase || busy.value || !canTransfer(props.kind, user, !!draft.value.id)) return;
    if (!open.value) {
      await start(undefined, false, transfer);
      return;
    }
    if (!canAdd.value || !openingSession || !isCurrentSession(openingSession)) return;
    const list = (draft.value.lines ??= []);
    if (list.length === 1 && !list[0].id && Object.values(list[0]).every((v) => v == null || v === '')) list.pop();
    if (list.length + transfer.lines.length > 500) return message.warning('单据明细最多 500 行');
    if (transfer.lines.some((r) => list.some((l) => r.requisitionLineId === l.requisitionLineId)))
      return message.warning('该申购行已加入采购，请直接修改本次采购量');
    list.push(...transfer.lines.map(duplicate));
    lineGroup.value = 'base';
  }
  function applySource(source: Order) {
    // 仅在从申购单发起新采购时预填单头。已打开的采购单不因选单而改变供应商或交付信息。
    const today = dayjs().format('YYYY-MM-DD');
    if (write('deliveryDate') && source.deliveryDate && source.deliveryDate >= today) draft.value.deliveryDate = source.deliveryDate;
    for (const key of ['partyId', 'companyId', 'currencyId', 'deliveryAddressId', 'deliveryCompanyId', 'transportId'] as const) {
      if (!source[key] || !write(key) || !available(key)) continue;
      const label = key.replace(/Id$/, 'Name');
      if (!Reflect.get(source, label)) continue;
      draft.value[key] = source[key];
      Reflect.set(draft.value, label, Reflect.get(source, label));
    }
    if (write('exchangeRate') && draft.value.currencyId && draft.value.currencyId === source.currencyId)
      draft.value.exchangeRate = source.exchangeRate;
    for (const key of [
      'deliveryAddress',
      'contactName',
      'phone',
      'deliveryType',
      'purchaseSeason',
      'purchaseWave',
      'warehouse',
      'taxRate',
      'takeMan',
      'takePhone',
      'takeAddress',
      'shipPlace',
      'destination',
    ] as const)
      if (write(key) && source[key]) draft.value[key] = source[key];
  }
  // 新增、复制和首次打开共用相同的原值复制方式。子行的动态字段也要与表单隔离。
  function installRecord(source: Order, creating: boolean) {
    if (production) for (const key in lookup) delete lookup[key];
    style.reset(source);
    initial = creating ? {} : structuredClone(toRaw(source));
    draft.value = creating ? { lines: [] } : source;
    design.reset(source, creating);
    attachments.value = creating ? [] : source.attachmentFiles ?? [];
  }
  async function start(row?: Order, copy = false, seed?: { lines: Line[]; source?: Order; sample?: SampleOrigin }, sandbox = false) {
    if (open.value && (busy.value || !(await leave()))) return;
    if (sandbox && (!production || !copy || !row?.id || !can('sandboxImport') || !can('import'))) return;
    if (busy.value || !can('query') || ((!row || copy) && !can('add'))) return;
    if (props.reverseMps && (!production || row || copy || seed || !props.canReverseMps?.())) return;
    if (seed?.sample && (!production || row || copy || !canTransferSample(user))) return;
    if (!row || copy) {
      if (!canPick.value)
        return message.warning('新单需要' + (production ? '款号' : '物料') + '查询权及编码、名称查看权，并需查看明细的档案编码或名称');
      const missing = [...required, 'lines'].filter((k) => !view(k) || !user.canEditField(props.kind + 'Create', k));
      for (const k of ['itemId', 'quantity']) if (!lineView(k) || !user.canEditField(props.kind + 'LineCreate', k)) missing.push(k);
      if (missing.length) return message.warning('缺少新增权限：' + missing.map((k) => labels[k]).join('、'));
      if (!requisition && !available('partyId')) return message.warning('新单需要' + party + '查询及名称查看权限');
    }
    const itemId = seed?.lines[0]?.itemId;
    const technical = seed?.sample?.sampleSections && itemId ? sampleSnapshot(seed.sample, seed.source, itemId, user) : undefined;
    if (seed?.sample?.sampleSections && (!technical || seed.lines.some(line => line.itemId !== itemId))) {
      return message.warning('样单技术资料、尺寸单位或新增权限已变化，请重新核对来源。');
    }
    sampleSeed.value = seed?.sample ? { ...seed.sample } : undefined;
    sampleSnapshotRows.value = technical;
    sampleLossReport.value = [];
    sampleUnit.value = technical?.measurements ? seed?.source?.sizeUnit?.trim() || '' : '';
    sampleUncertain.value = false;
    reverseUncertain.value = false;
    reverseRead.value = undefined;
    saveNotice.value = '';
    selectedPlan.value = undefined;
    processingUncertain.value = false;
    processingLimits.value.clear();
    periodLoadToken++;
    periodCandidates.value = [];
    periodCandidateError.value = '';
    periodCandidateLoading.value = false;
    removedMilestoneIds.value = [];
    rescheduleSnapshot.value = null;
    const token = ++generation,
      session = captureSession();
    adjustDraft.value = '';
    collapsed.value = false;
    openingSession = session;
    lineReview.value = undefined;
    checkedLines.value = [];
    lineGroup.value = 'base';
    void deliveryOptions(token).catch(() => undefined);
    loading.value = true;
    tab.value = 'main';
    for (const key in lookup) delete lookup[key];
    for (const key in choices) choices[key] = [];
    brought.clear();
    autoTerm = undefined;
    terms.value = [];
    srm.value = false;
    picking = undefined;
    try {
      const source: Order = row?.id ? (await (sandbox ? sandboxSource(row.id) : api.detail(row.id))).data : {};
      if (token !== generation || !isCurrentSession(session) || !can('query') || ((!row || copy) && !can('add'))) return;
      if (row?.id && (!source || source.id !== row.id || (!copy && source.version == null))) return message.warning('单据或版本不匹配，请刷新后重新打开');
      if (!production && (copy || !source.id || (source.status === 'DRAFT' && can('update')))) {
        const { data } = await selectionApi.status('PURCHASE');
        if (token !== generation || !isCurrentSession(session)) return;
        if (data && purchase && (!source.id || copy) && !canReview.value)
          return message.warning('新建采购需要选商、供应商编码和名称、物料分类、供货分类、合作状态及等级查看权限。');
        srm.value = data;
      }
      if (copy && production && source.sampleLinked)
        return message.warning('样单转产订单不可直接复制。请从样品订单发起转产或新建独立生产订单。');
      if (copy && production && !onlyStyle(source.lines))
        return message.warning('历史单包含多款或款号不可见，请按主款分别新建生产订单');
      if (copy && purchase && source.warningLinked)
        return message.warning('预警采购请回库存预警重新测算。独立需求请另建采购单。');
      if (copy && purchase && source.lines?.some((line) => line.processingLineId || line.processingNo))
        return message.warning('关联加工单的采购请从加工进度重新转入');
      if (
        copy &&
        purchase &&
        source.lines?.some((line) => (line.requisitionLineId || line.requisitionNo) && (!line.requisitionLineId || !canTransfer(props.kind, user)))
      )
        return message.warning('来源申购未授权，无法复制关联采购单');
      installRecord(source, !row || copy);
      if (copy)
        for (const key of availableSheets.value)
          if (write(key) && source[key]) {
            const rows = cloneForDisplay(key, source[key]!, grant, (r, k) => user.canViewField(r, k), canSelectApsNode.value);
            rows.forEach((r, i) => rowColumns.copy(key, source[key]![i], r));
            draft.value[key] = rows;
          }
      if (!draft.value.id) {
        if (copy) {
          for (const k of headerKeys)
            if (
              write(k) &&
              !(production && k === 'periodName') &&
              !['autoCloseOddments', 'lines', 'attachmentIds', 'orderPictures', 'orderPictureNotes', 'orderPictureSort'].includes(k)
            )
              Reflect.set(draft.value, k, source[k]);
          if (production && write('periodName') && source.periodId && canSelectPeriod.value) {
            draft.value.periodId = source.periodId;
            draft.value.periodName = source.periodName;
          }
          for (const group of ['expenses', 'installments'] as const) {
            if (write(group)) draft.value[group] = source[group]?.map((r) => childPayload(group, r, undefined, true));
          }
          if (write('lines')) draft.value.lines = (source.lines || []).map(duplicate);
          for (const k of Object.keys(sources)) {
            if (!Reflect.get(draft.value, k)) continue;
            if (!available(k)) {
              Reflect.deleteProperty(draft.value, k);
              continue;
            }
            const key = k.replace(/Id$/, 'Name');
            Reflect.set(draft.value, key, Reflect.get(source, key));
          }
          if (write('deliveryDate') && draft.value.deliveryDate && draft.value.deliveryDate < dayjs().format('YYYY-MM-DD'))
            draft.value.deliveryDate = undefined;
          for (const l of draft.value.lines ?? []) {
            if (l.dueDate && l.dueDate < dayjs().format('YYYY-MM-DD')) l.dueDate = undefined;
          }
        }
        if (requisition && write('requestType') && !draft.value.requestType) draft.value.requestType = seed ? 'ORDER' : 'INDEPENDENT';
        if (seed) {
          if (warningSeed.value) draft.value.warehouse = warningSeed.value[0].warehouseName;
          if (seed.source) applySource(seed.source);
          if (seed.sample && !draft.value.partyId) return message.warning('无法带入样品客户，请检查档案与权限。');
          if (technical) {
            for (const key of selectedSections.value) {
              if (!write(key) || !canBringSample(key, user)) return message.warning('技术资料新增权限已变化，请重新选择样单。');
              draft.value[key] = technical[key]?.map(row => ({ ...row }));
            }
            if (technical.measurements) draft.value.sizeUnit = sampleUnit.value;
          }
          draft.value.lines = seed.lines.map((line) => {
            const copy = duplicate(line);
            if (purchase && line.processingLineId && lineWrite('processingLineId', copy)) {
              copy.processingLineId = line.processingLineId;
              copy.processingNo = line.processingNo;
              processingLimits.value.set(line.processingLineId, line.quantity ?? '');
            }
            return copy;
          });
          for (const line of draft.value.lines) {
            if (seed.source && seed.source.currencyId !== draft.value.currencyId) line.price = undefined;
            if (line.dueDate && line.dueDate < dayjs().format('YYYY-MM-DD')) line.dueDate = undefined;
          }
        }
        if (production && write('sizeUnit') && !draft.value.sizeUnit) draft.value.sizeUnit = 'cm';
        if (write('orderDate')) draft.value.orderDate = dayjs().format('YYYY-MM-DD');
        if (!production && !draft.value.lines?.length) add(undefined, true);
      }
      try {
        await options(token);
      } catch {
        if (token === generation) preserveOption('covenantId', []);
      }
      if (token !== generation || !isCurrentSession(session)) return;
      if (!copy) defaultTerms(true);
      open.value = true;
      if (draft.value.id) design.opened(draft.value.id);
    } finally {
      if (token === generation) {
        loading.value = false;
        await nextTick();
        if (token === generation && isCurrentSession(session) && open.value) panel.value?.resetChanges();
      }
    }
  }
  function clearRecord() {
    style.reset();
    lineReview.value = undefined;
    checkedLines.value = [];
    priceDefaults.clear();
    periodLoadToken++;
    periodCandidates.value = [];
    periodCandidateError.value = '';
    periodCandidateLoading.value = false;
    removedMilestoneIds.value = [];
    rescheduleSnapshot.value = null;
    srm.value = false;
    picking = undefined;
    showMatrix.value = false;
    matrixColorOptions.value = [];
    matrixSizeOptions.value = [];
    draft.value = {};
    design.reset({}, false);
    initial = {};
    adjustDraft.value = '';
    reviewed.value = undefined;
    reviewedPrices.value = [];
    supplyDetails.value.clear();
    for (const key in lookup) delete lookup[key];
    for (const key in choices) choices[key] = [];
    terms.value = [];
    brought.clear();
    autoTerm = undefined;
    processingUncertain.value = false;
    processingLimits.value.clear();
    warningSeed.value = undefined;
    warningUncertain.value = false;
    sampleSeed.value = undefined;
    sampleSnapshotRows.value = undefined;
    sampleUnit.value = '';
    sampleLossReport.value = [];
    sampleUncertain.value = false;
    attachments.value = [];
  }
  function close() {
    generation++;
    open.value = false;
    openingSession = undefined;
    reverseRead.value = undefined;
    saving.value = loading.value = adjustSaving.value = false;
    saveNotice.value = '';
    clearRecord();
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => user.permissionsReady, () => can('query')], () => {
    if (openingSession) close();
  }, { flush: 'sync' });
  if (production) watch(() => JSON.stringify([itemStageAccess(user), canReadItem(user), user.canViewField('productItem', 'designFlag')]), () => {
    for (const key in lookup) delete lookup[key];
    style.reset(draft.value);
  }, { flush: 'sync' });
  onBeforeUnmount(close);
  async function leave() {
    return panel.value?.requestClose();
  }
  function payload() {
    const row = draft.value;
    const data: Record<string, unknown> = row.id ? { id: row.id, version: row.version } : {};
    if (Object.keys(design.patch.value).length) data.extensions = design.patch.value;
    for (const k of headerKeys) {
      if (k === 'lines' || (production && k === 'periodName') || !write(k) || (sources[k] && !available(k))) continue;
      if (row.id && JSON.stringify(initial[k] ?? null) === JSON.stringify(row[k] ?? null)) continue;
      if (!row.id && row[k] == null) continue;
      if (k === 'expenses' || k === 'installments') {
        const old = new Map(initial[k]?.map((r) => [r.id, r]));
        data[k] = (row[k] || []).map((r) => childPayload(k, r, old.get(r.id)));
      } else data[k] = row[k] ?? null;
    }
    if (production && write('periodName') && canSelectPeriod.value) {
      if (!row.id) {
        if (row.periodId) data.periodId = row.periodId;
      } else {
        const periodChanged = (row.periodId ?? null) !== (initial.periodId ?? null);
        const clearedLegacy = initial.periodId == null && !!initial.periodName && !row.periodId && !row.periodName;
        if (periodChanged || clearedLegacy) {
          data.periodId = row.periodId ?? null;
          if (clearedLegacy) data.periodName = null;
        }
      }
    }
    for (const key of availableSheets.value) {
      if (!write(key)) continue;
      if (key === 'milestones') {
        const milestoneChanges = milestoneChangesPayload(row.milestones || [], initial.milestones || [], grant, {
          reschedule: rescheduleSnapshot.value,
          patchExtensions: (curr, before, target) => rowColumns.patch('milestones', curr, before, target),
        });
        if (milestoneChanges.length) data.milestones = milestoneChanges;
        if (row.id && removedMilestoneIds.value.length) data.removedMilestoneIds = [...removedMilestoneIds.value];
        if (rescheduleSnapshot.value) data.milestoneReschedule = rescheduleSnapshot.value.dto;
        continue;
      }
      if (!row[key] || JSON.stringify(initial[key] || []) === JSON.stringify(row[key])) continue;
      const previous = new Map(initial[key]?.map((r) => [r.id, r]));
      const rows = row[key]!;
      const updates = sheetPayload(key, rows, initial[key] || [], grant);
      updates.forEach((r, i) => rowColumns.patch(key, rows[i], previous.get(rows[i].id), r));
      data[key] = updates;
    }
    if (write('lines') && row.lines) {
      // 编辑时只上传发生变化的列。整行列表的主键和顺序用于识别保留与移除。
      const old = new Map(initial.lines?.map((l) => [l.id, l]));
      let changed = !row.id || row.lines.length !== initial.lines?.length;
      const updates = row.lines.map((line, index) => {
        const before = line.id ? old.get(line.id) : undefined;
        const entry: Record<string, unknown> = line.id ? { id: line.id } : {};
        if (!row.id && line.processingLineId && lineWrite('processingLineId', line)) entry.processingLineId = line.processingLineId;
        if (!line.id && line.cuttingPlanId && lineWrite('cuttingPlanId', line)) {
          entry.cuttingPlanId = line.cuttingPlanId;
          entry.cuttingPlanVersion = line.cuttingPlanVersion;
        }
        if (rowColumns.patch('lines',line,before,entry)) changed = true;
        if (production && !props.reverseMps && style.mayEditSku(line)) {
          const sku = orderSkuPatch(line, before);
          if (sku) {
            Object.assign(entry, sku);
            changed = true;
          }
        }
        if (!before || initial.lines?.[index]?.id !== line.id) changed = true;
        for (const key of lineKeys) {
          if (!lineWrite(key, line) || (before?.[key] ?? null) === (line[key] ?? null)) continue;
          entry[key] = line[key] ?? null;
          changed = true;
        }
        if (lineWrite('productionNo', line) && bindingKeys.some((k) => JSON.stringify(line[k] ?? null) !== JSON.stringify(before?.[k] ?? null))) {
          for (const k of bindingKeys) entry[k] = line[k] ?? null;
          changed = true;
        }
        return entry;
      });
      if (changed) data.lines = updates;
    }
    return data;
  }
  async function save(stay = false) {
    if (!open.value || !canSave.value || busy.value || !openingSession || !isCurrentSession(openingSession)) return false;
    if (archiveBrowser.value) return false;
    const row = draft.value;
    const revision = design.schema.value?.revision;
    if (props.reverseMps && !row.externalNo?.trim()) {
      tab.value = 'main';
      return message.warning('独立制单请填写外部单号');
    }
    if (!row.id && (processingLimits.value.size || row.lines?.some((line) => line.processingLineId)) &&
        !validProcessingPurchase(user, props.kind, row.lines ?? [], processingLimits.value)) {
      tab.value = 'main';
      return message.warning('加工转采购需保留同类来源，数量应大于零且不超过可采购量，请核对权限和明细');
    }
    const rowCheckDraft =
      production && rescheduleSnapshot.value?.addedWorkflowRowIds.size
        ? { ...row, milestones: (row.milestones || []).filter((item) => !isRescheduleAddedRow(item, rescheduleSnapshot.value)) }
        : row;
    const requiredRow = rowColumns.missing(rowCheckDraft, initial, write);
    if (requiredRow) {
      if (requiredRow.group === 'lines' && requiredRow.section === 'lines') revealLines();
      else tab.value = requiredRow.group === 'lines' ? 'main' : requiredRow.group;
      return message.warning(requiredRow.message);
    }
    const missing = fieldIssue(extraFields.value, extensionValues.value, design.initial.value, !row.id);
    if (missing) {
      collapsed.value = false;
      tab.value = extraFields.value.length > inlineLimit ? 'extensions' : 'main';
      return message.warning(missing.message);
    }
    if (purchase && priceDefaults.hasEntries()) {
      pending.value++;
      try {
        await priceDefaults.settle();
      } finally {
        pending.value--;
      }
      if (row !== draft.value || busy.value || !editable.value || !openingSession || !isCurrentSession(openingSession)) return;
    }
    // 只改单头扩展时，不要求用户补录旧单的 PO、结算资料或历史明细。
    const input = payload();
    if (row.id && input.extensions && Object.keys(input).length === 3 && !reviewed.value) return persist(input, true, revision, stay);
    const invalid = (s: string) => {
      tab.value = 'main';
      collapsed.value = false;
      message.warning(s);
    };
    if (manualItem.value && (!mainItem.value?.itemId || !mayChooseItem.value)) return invalid('请先选择有权下单的主款号');
    for (const key of required)
      if (write(key) && (!row.id || key in row) && !Reflect.get(row, key)) return invalid('请填写' + (key === 'partyId' ? party : labels[key]));
    const headerCheckRow = production && row.periodId && !row.periodName ? { ...row, periodName: row.periodId } : row;
    const issue = mainViolation(design.schema.value?.appearance, headerCheckRow, row.id ? initial : undefined, write);
    const missingKey = issue?.key ?? missingHeader(design.schema.value?.appearance, headerCheckRow, row.id ? initial : undefined, write);
    if (missingKey) {
      collapsed.value = false;
      tab.value = moreFields.value.some(k => k === missingKey) ? 'more'
        : ['covenantId', 'terms', 'termsTw', 'termsEn', 'notice'].includes(missingKey) ? 'terms' : 'main';
      const label = labels[missingKey] ?? missingKey;
      return message.warning(issue ? label + '，' + issue.message : '请填写' + label);
    }
    if (row.orderDate && row.deliveryDate && (write('orderDate') || write('deliveryDate')) && row.orderDate > row.deliveryDate)
      return invalid('交货日期不能早于开单日期');
    if (!production && row.paymentStages === '单期' && (row.installments?.length || 0) > 1 && write('installments')) {
      tab.value = 'installments';
      return message.warning('单期付款只能保留一期，请调整计划或改为多期');
    }
    if (!production && write('taxRate') && row.taxRate && (!/^\d{1,3}(\.\d{1,8})?$/.test(row.taxRate) || new Money(row.taxRate).gt(100))) {
      tab.value = 'more';
      return message.warning('请选择或填写 0 至 100 的税率');
    }
    if (row.currencyId && write('exchangeRate') && (!row.exchangeRate || !new Money(row.exchangeRate).gt(0))) {
      tab.value = production ? 'more' : 'main';
      return message.warning('选择币种后请填写正数汇率');
    }
    if (write('lines') && (!row.id || row.lines)) {
      if (!row.lines?.length) return invalid('请添加明细');
      const invalidLine = (line: Line, issue: string) => {
        revealLines();
        message.warning('第 ' + linePositions.value.get(line) + ' 行' + issue);
      };
      for (const l of row.lines) {
        if (lineWrite('productionNo', l) && (!l.id || l.sourceOrderId || (write('requestType') && row.requestType !== initial.requestType))) {
          if (fromOrderOnly.value && (!l.sourceOrderId || !l.sourceBomId || !l.sourceLineIds?.length || l.sourceOrderVersion == null))
            return invalidLine(l, '须从生产订单 BOM 选取');
          if (requisition && row.requestType === 'INDEPENDENT' && l.sourceOrderId)
            return invalidLine(l, '带有生产订单来源，请切换申购类型或移除此行');
        }
        if (!l.id && l.requisitionLineId && !canTransfer(props.kind, user, !!row.id)) return invalidLine(l, '申购转采购权限已变化，请重新选单');
        if (!l.id && l.cuttingPlanId && (!lineWrite('cuttingPlanId', l) || !l.sourceBomId || row.requestType !== 'SUPPLEMENT'))
          return invalidLine(l, '超裁来源、申购类型或权限已变化，请重新选单');
        if (!l.itemId && !l.id && lineWrite('itemId', l)) return invalidLine(l, '请选择' + (production ? '款号' : '物料'));
        if (
          lineWrite('quantity', l) &&
          (!l.quantity || !new Money(l.quantity).isPositive() || new Money(l.quantity).isZero() || (production && !new Money(l.quantity).isInteger()))
        )
          return invalidLine(l, '请填写' + (production ? '正整数件数' : '有效数量'));
      }
    }
    for (const k of availableSheets.value) {
      if (!write(k)) continue;
      const requiredCols: Record<string, string[]> = {
        productionBom: ['itemId', 'materialId', 'quantity'],
        measurements: ['itemId', 'position', 'value'],
        ratioPlans: ['itemId', 'planName', 'sizeName', 'ratio'],
        milestones: ['nodeName', 'plannedDate'],
      };
      const index = (row[k] || []).findIndex((r) => {
        if (k === 'milestones' && isRescheduleAddedRow(r, rescheduleSnapshot.value)) return false;
        return requiredCols[k].some((col) => {
          if (!grant(sheets[k].resource + (r.id ? '' : 'Create'), col)) return false;
          if (k === 'milestones' && col === 'nodeName') {
            return !(r.nodeId || (typeof r.nodeName === 'string' && r.nodeName.trim()));
          }
          return !r[col];
        });
      });
      if (index >= 0) {
        tab.value = k;
        return message.warning(sheets[k].title + '第 ' + (index + 1) + ' 行缺少必要信息');
      }
    }
    if (srm.value && (purchase || row.partyId || row.lines?.some(r => r.suggestedSupplierId))) {
      if (!maySelect.value || checking.value || selectionConflict.value || priceChange.value) return invalid(selectionMessage.value);
      if (purchase) {
        const choice = reviewed.value;
        if (!choice || choice.archiveId !== row.partyId) return invalid('请点击“复核当前供应商”，核对供货范围和等级后保存。');
        if (!await verifySupplier(choice) || row !== draft.value || busy.value || !editable.value || priceChange.value) return;
        try {
          Object.assign(input, selectionFields(choice, write));
        } catch (error) {
          return invalid((error as Error).message);
        }
      }
    }
    if (row.id && Object.keys(input).length === 2) {
      message.info('没有可保存的修改');
      return;
    }
    if (production && !sampleSource.value && !props.reverseMps && input.lines) {
      const changed = style.changes(initial);
      if (changed.length) {
        const id = mainItem.value?.itemId;
        if (!id || onlyStyle(row.lines)?.itemId !== id) return invalid('每张生产订单仅能选择一个主款号');
        if (!canPick.value || !lineView('itemId') || !lineView('color') || !lineView('sizeName'))
          return invalid('缺少款号、颜色或尺码查看权限，无法核对配码');
        if (!style.styles.has(id)) {
          const token = generation;
          const before = JSON.stringify(input);
          pending.value++;
          try {
            await describe(id);
          } finally {
            pending.value--;
          }
          if (token !== generation || row !== draft.value || !openingSession || !isCurrentSession(openingSession) || busy.value || !canSave.value) return false;
          if (JSON.stringify(payload()) !== before) return invalid('草稿或权限已变化，请重新核对');
        }
        const selected = style.styles.get(id);
        if (!selected || !canReadItem(user, selected.item)) return invalid('无法核对款号与可用规格，请检查档案或权限');
        for (const line of changed) {
          if (line.skuId && !style.skuChoices(line).some(option => option.value === line.skuId && option.version === line.skuVersion)) {
            tab.value = 'vertical';
            lineGroup.value = 'base';
            return message.warning('第 ' + linePositions.value.get(line) + ' 行订单规格已变化，请核对品牌、色码和权限后重选');
          }
          if (!line.color || !line.sizeName || !selected.accepts(line)) {
            revealLines();
            return message.warning('第 ' + linePositions.value.get(line) + ' 行需要选择该款可用的颜色和尺码组合');
          }
        }
        input.itemVersion = selected.item.version;
      }
    }
    return persist(input, !!row.id, revision, stay);
  }
  function lockAfterSave(notice: string) {
    // 写入已经生效。即使详情不再可读也不能回到可提交的新增态。
    saveNotice.value = notice;
    clearRecord();
    message.warning(notice);
    return false;
  }
  async function readSavedOrder(id: Id | undefined, before: Order, current: () => boolean, requireNewVersion: boolean) {
    if (!id || !can('query')) return false;
    const source = (await api.detail(id)).data;
    if (!current() || !can('query') || !source || source.id !== id || source.version == null ||
        !Number.isSafeInteger(source.version) || source.version < 0 ||
        (requireNewVersion && before.version != null && source.version <= before.version)) return false;
    if ((sampleSource.value && !source.sampleLinked) || (warningSource.value && !source.warningLinked) ||
        (processingSource.value && !source.lines?.some(line => line.processingLineId || line.processingNo))) return false;
    for (const key of selectedSections.value) {
      if (!canBringSample(key, user) || !sameSavedSection(key, sampleSnapshotRows.value?.[key], source[key])) return false;
    }
    if (sampleFixed('measurements') && source.sizeUnit !== sampleUnit.value) return false;
    // 服务端按当前权限回传原生行键。缺键不能当作新行再次提交。
    for (const group of ['lines', 'installments', 'expenses', ...availableSheets.value] as const) {
      const rows = source[group] ?? [];
      if (rows.some(row => !row.id) || new Set(rows.map(row => row.id)).size !== rows.length) return false;
    }
    const checkSelection = !production && source.status === 'DRAFT' && can('update');
    const [status] = await Promise.all([
      checkSelection ? selectionApi.status('PURCHASE') : undefined,
      design.schema.value ? design.refresh() : undefined,
    ]);
    if (!current() || !can('query') || (checkSelection && typeof status?.data !== 'boolean')) return false;

    const selected = new Set(checkedLines.value);
    const matches = selected.size ? retainedLines(before.lines ?? [], source.lines ?? []) : new Map<Line, Line>();
    priceDefaults.clear();
    sampleLossReport.value = sampleSnapshotRows.value?.productionBom && source.productionBom
      ? sampleLossChanges(sampleSnapshotRows.value.productionBom, source.productionBom) : [];
    sampleSeed.value = undefined;
    sampleSnapshotRows.value = undefined;
    sampleUnit.value = '';
    warningSeed.value = undefined;
    processingLimits.value.clear();
    removedMilestoneIds.value = [];
    rescheduleSnapshot.value = null;
    periodLoadToken++;
    periodCandidates.value = [];
    periodCandidateError.value = '';
    periodCandidateLoading.value = false;
    adjustDraft.value = '';
    reviewed.value = undefined;
    reviewedPrices.value = [];
    picking = undefined;
    brought.clear();
    autoTerm = undefined;
    srm.value = status?.data === true;
    installRecord(source, false);
    checkedLines.value = [...matches].flatMap(([line, saved]) => selected.has(reviewLineKey(line)) && saved.id ? [saved.id] : []);
    if (tab.value === 'shares' && !hasShares.value || tab.value === 'selectionHistory' && !canReadHistory.value ||
        tab.value === 'adjustment' && source.status !== 'APPROVED' && !source.adjustmentStatus) tab.value = 'main';
    if (!enabledGroups.value.some(group => group.key === lineGroup.value)) lineGroup.value = enabledGroups.value[0]?.key ?? 'base';
    await options(generation);
    await nextTick();
    if (!current() || !can('query') || draft.value.id !== id) return false;
    panel.value?.resetChanges();
    return true;
  }
  async function syncAfterSave(id: Id | undefined, before: Order, current: () => boolean, requireNewVersion = true) {
    let ready = false;
    try {
      ready = await readSavedOrder(id, before, current, requireNewVersion);
    } catch {
      // 读取失败与保存失败分开处理。不能重试原来的写请求。
    }
    if (!current()) return false;
    if (!ready) lockAfterSave(sampleFixed('productionBom')
      ? '已保存，未能读取或核对最新订单 BOM。请关闭后核对权限、用料和生效损耗率，勿重复提交。'
      : '已保存，未能读取最新单据。请关闭后刷新列表核对，勿重复提交。');
    emit('saved');
    return ready;
  }
  // 反向制单的成功回执给出生产订单主键。只重读该订单，不重新触发双单审核。
  async function retryReverseRead() {
    const receipt = reverseRead.value;
    const session = openingSession;
    if (!receipt || !session || !production || !props.reverseMps || !saveNotice.value || busy.value) return;
    const current = () => receipt === reverseRead.value && receipt.token === generation && open.value &&
      isCurrentSession(session) && can('query');
    if (!current()) return;
    saving.value = true;
    try {
      const ready = await readSavedOrder(receipt.id, {}, current, false);
      if (!current()) return;
      if (!ready) throw new Error('生产订单回读结果不可用');
      saveNotice.value = '';
      reverseRead.value = undefined;
      await nextTick();
      if (receipt.token === generation && open.value && isCurrentSession(session) && can('query')) {
        panel.value?.resetChanges?.();
        await receipt.restore?.();
      }
    } catch {
      if (current()) {
        clearRecord();
        message.warning('仍未能读取已保存的生产订单，请核对权限或稍后重试。');
      }
    } finally {
      if (receipt.token === generation) saving.value = false;
    }
  }
  async function refreshSource(changed = false) {
    const token = generation, session = openingSession, before = draft.value;
    if (!open.value || !session || !isCurrentSession(session) || !before.id || saving.value || saveNotice.value) return;
    const current = () => token === generation && open.value && isCurrentSession(session);
    const restore = panel.value?.captureScroll?.();
    saving.value = true;
    try {
      await syncAfterSave(before.id, before, current, changed);
      if (current()) await restore?.();
    } finally {
      if (token === generation) saving.value = false;
    }
  }
  function afterAdjustment() {
    return refreshSource(true);
  }
  async function persist(input: Record<string, unknown>, update: boolean, revision: number | undefined, stay: boolean) {
    const token = generation, session = openingSession, before = draft.value;
    if (!open.value || !session || !isCurrentSession(session) || busy.value || !canSave.value || update !== !!before.id) return false;
    if (revision !== design.schema.value?.revision) {
      message.warning('页面设置已变化，请核对当前字段后再保存');
      return false;
    }
    const current = () => token === generation && open.value && isCurrentSession(session);
    const restore = panel.value?.captureScroll?.();
    saving.value = true;
    try {
      let result: unknown;
      const config = design.actionConfig();
      try {
        if (props.reverseMps) {
          if (!production || update || fixedSource.value || !props.canReverseMps?.()) return message.warning('独立制单授权或来源已变化，请重新核对');
          result = await props.reverseMps(input, config);
        } else if (sampleSeed.value) {
          if (!production || update || !canTransferSample(user)) return message.warning('样单转产权限已变化，请重新核对');
          if (!sampleReady(input)) return message.warning('样单技术资料、尺寸单位或权限已变化，请返回样单重新核对。');
          result = await transferSampleOrder(sampleSeed.value, input, config);
        } else if (warningSeed.value) {
          if (update || !warningSeed.value.every((row) => canCreateWarning(user, props.kind, row))) return message.warning('预警转采购权限已变化，请重新测算');
          const [first, ...additional] = warningSeed.value;
          result = await warningPurchaseApi.save(first, input, config, additional);
        } else result = config ? await api.save(input, update, config) : await api.save(input, update);
      } catch (error) {
        if (!current()) return false;
        const { code } = readSaveFailure(error);
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (code === 30005 || status === 403) return lockAfterSave('权限已变化，请刷新列表后重新核对。');
        if (code === 30004 || code === 30038 || code == null) {
          if (props.reverseMps) reverseUncertain.value = true;
          else if (sampleSeed.value) sampleUncertain.value = true;
          else if (processingSource.value) processingUncertain.value = true;
          else if (warningSeed.value) warningUncertain.value = true;
          else saveNotice.value = code === 30038 ? '单据或权限已变化，请刷新后重新核对。' : '提交结果未确认，请先核对单据，勿重复提交。';
        }
        return false;
      }
      if (!current()) return false;
      const added = (result as { data?: unknown } | undefined)?.data;
      const id = update ? before.id : typeof added === 'string' && added.trim() ? added : undefined;
      const success = sampleSeed.value ? '已生成生产订单草稿' : '保存成功';
      const inPanel = stay && localFeedback.value;
      const ready = await syncAfterSave(id, before, current);
      if (!current()) return false;
      if (!ready) {
        if (production && props.reverseMps && !update && can('query') && id && /^[1-9]\d{0,18}$/.test(id) &&
            (id.length < 19 || id <= '9223372036854775807')) {
          reverseRead.value = { id, token, restore };
          saveNotice.value = '已保存，未能读取最新生产订单。可重试读取或关闭后核对双单，勿重复提交。';
        }
        return false;
      }
      if (!inPanel) message.success(success);
      await restore?.();
      if (inPanel && current()) savedHere.value = true;
      return current();
    } finally {
      if (token === generation) saving.value = false;
    }
  }
  const activeId = computed(() => draft.value.id);
  defineExpose({ start, startFromProcessing, startFromPlan, startWarning, startTransfer, close, leave, open, activeId });
  import { provideRowSheet } from '/@/components/business/design/row-columns';
  provideRowSheet(()=>draft.value, key=>!busy.value && write(key));
  const matrixVisible = () => open.value && showMatrix.value && production && can('query') && view('lines') &&
    lineView('itemId') && !saveNotice.value && !!target.itemId && !!draft.value.lines?.includes(target);
  const matrixColorFields = useOrderColumns({
    source: 'productColor', label: '颜色', slot: 'matrixColor', rows: () => matrixRows.value, id: row => row.colorId,
    enabled: () => matrixVisible() && orderVariantAccess('colors') && lineView('color') && matrixRows.value.some(row => !!row.colorId),
  });
  const matrixSizeFields = useOrderColumns({
    source: 'productSize', label: '尺码', slot: 'matrixSize', rows: () => matrixSizeOptions.value, id: row => row.sizeId,
    enabled: () => matrixVisible() && orderVariantAccess('sizes') && lineView('sizeName') && !!matrixSizeOptions.value.length,
  });
  const showingLines = () => open.value && !saveNotice.value && view('lines') && design.shown?.('lines') !== false &&
    (tab.value === 'vertical' || (!production && tab.value === 'main'));
  const rowAnchors = useReferenceAnchors();
  const itemFields = useLineItems<Line>(props.kind, () => draft.value.lines || [], line => line.itemId,
    () => showingLines() && visibleLine.value.includes('itemId') && rowAnchors.visible('itemId'));
  const suggestedFields = useOrderColumns<Line>({
    source: 'partnerSupplier', label: '建议供应商', slot: 'suggestedSupplier', rows: () => draft.value.lines || [],
    id: line => line.suggestedSupplierId,
    enabled: () => showingLines() && requisition && can('query') && visibleLine.value.includes('suggestedSupplierId') &&
      lineView('suggestedSupplierId') && rowAnchors.visible('suggestedSupplierId') && available('partyId'),
  });
</script>
<style scoped lang="less">
  .sample-loss-report {
    margin: 6px 0;
    padding: 8px 12px;
    border-inline-start: 3px solid #cf8c10;
    background: var(--ant-color-warning-bg, #fffbe6);
    overflow-wrap: anywhere;
    ul { max-height: 96px; overflow: auto; padding-left: 18px; margin: 3px 0 0; }
  }
  .matrix-size-references {
    display: grid;
    gap: 4px;
    max-height: 132px;
    overflow: auto;
    overflow-wrap: anywhere;
    span {
      margin-inline-start: 14px;
      color: var(--di-secondary);
    }
  }
  .supplier-choice {
    display: flex;
    gap: 8px;
    button:first-child {
      min-width: 0;
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
  .archive-chooser {
    display: flex;
    align-items: center;
    gap: 8px;
    .customer-field, > .ant-input { flex: 1; min-width: 0; }
  }
  .style-help {
    margin-top: 4px;
    color: var(--ant-color-text-secondary, #626a76);
    line-height: 1.5;
  }
  .source-hint {
    color: var(--di-secondary);
    background: var(--di-canvas);
    border-radius: 6px;
    padding: 8px 12px;
  }
  .line-groups {
    display: flex;
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .order-tabs {
    position: sticky;
    top: -16px;
    z-index: 5;
    background: v-bind('token.colorBgContainer');
    flex: none;
    min-width: 0;
  }
  .header-summary {
    color: v-bind('token.colorTextSecondary');
    overflow-wrap: anywhere;
    font-size: 13px;
    margin-bottom: -8px;
  }
  @media (max-width: 760px) {
    .order-tabs {
      top: -8px;
    }
  }
  .order-tabs :deep(.ant-tabs-nav) {
    margin: 0;
  }
  .order-tabs :deep(.ant-tabs-tab) {
    padding: 10px 0;
  }
  .order-body {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
    min-width: 0;
  }
  .order-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(185px, 100%), 1fr));
    gap: 12px 18px;
  }
  @container (min-width: 830px) and (max-width: 1039px) {
    .order-grid {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 8px 12px;
    }
  }
  .order-grid :deep(.ant-form-item) {
    margin: 0;
    min-width: 0;
  }
  .order-grid :deep(.ant-form-item-label) {
    padding-bottom: 5px;
  }
  .order-grid :deep(.ant-picker),
  .order-grid :deep(.ant-input-number) {
    width: 100%;
  }
  @container (min-width:520px) {
    .order-grid .wide {
      grid-column: span 2;
    }
  }
  @container (min-width:1040px) {
    .order-grid {
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }
  }
  .order-tabs :deep(.ant-tabs-nav-wrap) {
    min-width: 0;
  }
  .order-tabs :deep(.ant-tabs-extra-content) {
    margin-left: 12px;
  }
  // 窄屏下页签与更多按钮留在首行，右侧附加操作换到次行，避免页签被挤压到不可见。
  @container record-window (max-width: 760px) {
    .order-tabs :deep(.ant-tabs-nav) {
      flex-wrap: wrap;
    }
    .order-tabs :deep(.ant-tabs-nav-wrap) {
      flex: 1 1 0;
      min-width: 0;
    }
    .order-tabs :deep(.ant-tabs-extra-content) {
      order: 10;
      flex: 1 1 100%;
      max-width: 100%;
      margin-left: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
    }
  }
  .line-title,
  .line-title > div,
  .totals {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  .line-title {
    justify-content: space-between;
    border-top: 1px solid var(--ant-color-border-secondary, #8883);
    padding-top: 14px;
  }
  .line-title strong {
    font-size: 15px;
  }
  .line-title span {
    opacity: 0.78;
    font-size: 13px;
  }
  .order-body :deep(.line-grid) {
    min-width: 0;
    width: 100%;
  }
  .line-pricing {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 4px;
  }
  .order-body .archive-summary {
    margin-block-start: 0;
  }
  .order-body :deep(.line-grid .ant-table-cell) {
    vertical-align: middle;
  }
  .order-body :deep(.line-grid .ant-table-cell .ant-space) {
    white-space: nowrap;
  }
  .order-grid.lower .wide {
    grid-column: 1/-1;
  }
  .terms {
    max-width: 1200px;
  }
  .order-tabs :deep(.ant-tabs-content-holder) {
    display: none;
  }

  .order-body :deep(.line-grid .ant-input-number),
  .order-body :deep(.line-grid .ant-select),
  .order-body :deep(.line-grid .ant-picker) {
    width: 100%;
  }
  .readonly {
    display: block;
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
  }
  .readonly.wrap-code {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .denied {
    font-size: 12px;
    color: v-bind('token.colorError');
  }
  .legacy-period-hint {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
    font-size: 12px;
    color: var(--di-secondary);
  }
  .period-hint {
    margin-top: 4px;
    font-size: 12px;
    color: var(--di-secondary);
  }
  @container (max-width:500px) {
    .order-grid:not(.lower) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .order-grid .wide,
    .order-grid :deep(.ant-form-item:first-child) {
      grid-column: 1/-1;
    }
  }
  .totals {
    margin-left: auto;
    overflow-wrap: anywhere;
    font-size: 13px;
  }
  // 在右对齐的汇总区前端留出四字宽度，成功和清除时不改变按钮或金额的位置。
  .order-save-result {
    display: inline-block;
    box-sizing: content-box;
    min-inline-size: 4em;
    margin-inline-end: 8px;
    padding-inline: 6px;
    border-radius: 4px;
    line-height: 22px;
    min-block-size: 22px;
    font-weight: 500;
    text-align: center;
    vertical-align: middle;
    white-space: nowrap;
  }
  .totals b {
    font-size: 16px;
    font-variant-numeric: tabular-nums;
  }
</style>
