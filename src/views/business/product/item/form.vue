<template>
  <RecordPanel
    page
    ref="panel"
    :open="open"
    :title="title"
    :busy="locked || !!sampleSource"
    :navigation="original && !returnSet && navigation?.recordKey === original.id ? navigation : undefined"
    :dirty="dirty"
    :draft="draft"
    :change-labels="labels"
    :extra-change-labels="extensionLabels"
    :save-label="saveLabel"
    :tracking-ready="ready"
    :before-close="beforeClosePanel"
    :save-changes="!ready || readonly || stale || !allowed() ? undefined : save"
    @locate-change="locate"
    @close="close"
  >
    <template v-if="ready" #extra>
      <strong v-if="stageName" class="item-stage">{{ stageName }}</strong>
      <a-tag v-if="view('approvedFlag') && typeof original?.approvedFlag === 'boolean'" :color="original.approvedFlag ? 'green' : undefined">
        {{ original.approvedFlag ? '款号已审核' : '款号未审核' }}
      </a-tag>
      <a-tag v-if="view('orderAllowedFlag') && typeof original?.orderAllowedFlag === 'boolean'" :color="original.orderAllowedFlag ? 'green' : undefined">
        {{ original.orderAllowedFlag ? '已允许下单' : '未允许下单' }}
      </a-tag>
      <a-button v-if="returnSet" :disabled="locked" @click="backToSet">返回套装</a-button>
    </template>
    <a-spin :spinning="loading">
      <div v-if="ready" ref="editor" class="item-editor">
        <a-alert v-if="readbackNotice" type="warning" show-icon :message="readbackNotice">
          <template v-if="retryTarget && canRead()" #action>
            <a-button :loading="busy" :disabled="locked" @click="refreshSaved">重新读取</a-button>
          </template>
        </a-alert>
        <a-alert v-else-if="stale" type="warning" show-icon message="记录已变化或保存结果未知。请核对修改，关闭后重新查询，避免重复提交。" />
        <a-alert v-else-if="editNotice" type="info" show-icon :message="editNotice" />
        <a-space v-if="filePanel && filePanel.actions.length" wrap class="file-actions">
          <span>{{ filePanel.title }}已选 {{ selectedFiles.length }} {{ filePanel.unit }}</span>
          <a-button v-for="action in filePanel.actions" :key="action.command" :disabled="!!fileBlocked(action.approve) || !!pendingReview"
            :title="fileBlocked(action.approve) || undefined" :data-design-button="action.label" @click="reviewFiles(action.approve)">
            {{ action.label }}
          </a-button>
          <a-button v-if="selectedFiles.length" type="link" :disabled="locked" @click="checkedFiles = new Set()">清空选择</a-button>
          <span v-if="fileHint && !busy" role="status">{{ fileHint }}</span>
        </a-space>
        <a-tabs :active-key="tab" @change="changeTab" :destroy-inactive-tab-pane="false" class="item-tabs">
          <a-tab-pane key="base" tab="基本信息">
            <div class="narrow-links">
              <a-button v-if="view('colors') || view('sizes')" :disabled="locked" @click="changeTab('variants')">款色与款码{{variantCount}}</a-button>
              <a-button v-if="view('images')" :disabled="locked" @click="changeTab('images')">查看款图</a-button>
            </div>
            <a-alert
              v-if="!stale && !editNotice && view('skus') && draft.skus?.length"
              show-icon
              type="info"
              message="已生成规格，类型、品牌规则和尺码组已锁定。默认价格保存后可更新未审核规格。"
            />
            <a-form class="item-profile" layout="vertical" @submit.prevent>
              <ItemFields section="base" v-model="draft" :stage-name="stageName" :readonly="readonly || locked || stale">
                <template #adjacent>
                  <Teleport :disabled="tab !== 'variants' || !variantHost" :to="variantHost || 'body'">
                    <ItemVariants ref="variants" :active="tab === 'base' || tab === 'variants'" :blocked="dirty || stale || locked" :compact="tab !== 'variants'" @expand="toggleVariants" v-model="draft" :original="original" :readonly="readonly || busy || stale" @pending="pendingPhoto" />
                  </Teleport>
                  <a-card v-if="view('images') || original" class="item-overview-card" size="small" title="款号概览">
                    <ItemOverview :active="tab === 'base'" :photo-host="tab === 'images' ? photoHost : undefined" v-model="draft"
                      :original="original" :selection="tab === 'images' ? fileSelection : undefined"
                      :readonly="readonly || busy || stale || !!pendingReview" :existing="!!original" @pending="pendingPhoto" />
                  </a-card>
                </template>
              </ItemFields>
            </a-form>
            <ArchiveSummary :fields="summary" />
          </a-tab-pane>
          <a-tab-pane v-if="view('colors') || view('sizes')" key="variants" :tab="'款色与款码' + variantCount">
            <div ref="variantHost" class="variant-detail"></div>
          </a-tab-pane>
          <a-tab-pane v-if="original && view('skus')" key="skus" :tab="'货品规格 · ' + (original.skus?.length || 0)">
            <ItemSkus
              ref="specs"
              :active="tab === 'skus'"
              :item="original"
              :colors="draft.colors"
              :sku-drafts="draft.skus"
              :editable="!readonly && !locked && !stale && writable('skus')"
              :blocked="dirty || stale || busy || !!uploads"
              :refresh-saved="refreshSaved"
              @navigate="navigate"
              @refresh="refresh"
            />
          </a-tab-pane>
          <a-tab-pane v-if="view('materials')" key="materials" :tab="'面辅料（' + draft.materials.length + '）'">
            <a-alert v-if="original?.ownerSetId" type="info" show-icon message="按一件子款填写单耗，色码以本子款为准。整套共用的物料请在套装主档填写，避免重复计入。" />
            <StyleMaterials
              ref="materialPanel"
              :active="tab === 'materials'"
              :retaining="busy"
              :colors="draft.colors"
              :sizes="draft.sizes"
              v-model="draft.materials"
              :confirmation-blocked="!original || locked || stale || dirty || original.disabledFlag === true"
              @confirm-material="confirmMaterial"
              :readonly="readonly || locked || stale || !edit('materials')"
            />
          </a-tab-pane>
          <a-tab-pane v-if="view('factories') && canReference('factory')" key="factories" :tab="'指定加工厂（' + draft.factories.length + '）'">
            <ItemFactories ref="factories" :active="tab === 'factories'" v-model="draft.factories" :readonly="readonly || locked || stale" />
          </a-tab-pane>
          <a-tab-pane v-for="section in fieldSections" :key="section.key" :tab="section.title">
            <a-form class="item-profile" layout="vertical" @submit.prevent>
              <ItemFields v-model="draft" :section="section.key" :readonly="readonly || locked || stale" />
            </a-form>
          </a-tab-pane>
          <a-tab-pane v-if="view('brands') || canViewCustomers" key="relations" tab="品牌与客户">
            <ItemRelations :active="tab === 'relations'" v-model="draft" :readonly="readonly || locked || stale" />
          </a-tab-pane>
          <a-tab-pane v-if="view('parts') && (draft.setFlag || draft.parts.length || (view('partsApprovedFlag') && original?.partsApprovedFlag))" key="parts" tab="套装组成">
            <SetParts :active="tab === 'parts'" ref="setParts" v-model="draft" :readonly="readonly || locked || stale || !!original?.partsApprovedFlag" />
            <SuitComparison v-if="original && tab === 'parts'" :item="original" :draft-parts="draft.parts" :blocked="locked || stale" @navigate="navigate" />
          </a-tab-pane>
          <a-tab-pane v-if="view('images')" key="images" tab="款图">
            <div ref="photoHost" class="photo-host"></div>
          </a-tab-pane>
          <a-tab-pane v-for="section in techSections" :key="section.key" :tab="section.title">
            <ItemTechnical ref="technicalPanels" :original="original" :retaining="busy" :fields="section.fields" v-model="draft"
              :selection="tab === 'attachments' && section.key === tab ? fileSelection : undefined"
              :readonly="readonly || busy || stale || !!pendingReview || (section.key === 'attachments' && !!original?.attachmentsApprovedFlag)" @pending="pendingPhoto" />
          </a-tab-pane>
          <a-tab-pane v-if="original && !original.ownerSetId && measureVisible()" key="measure" tab="尺寸与充绒">
            <ItemMeasure :active="tab === 'measure'" ref="measurePanel" :capture-scroll="captureScroll" :key="original.id" :item="original" :blocked="dirty || stale || busy || !!uploads" />
          </a-tab-pane>
          <a-tab-pane v-if="original && !original.ownerSetId && packingVisible()" key="packing" tab="箱规">
            <ItemPacking :active="tab === 'packing'" ref="packingPanel" :capture-scroll="captureScroll" :key="original.id" :item="original" :blocked="dirty || stale || busy || !!uploads" />
          </a-tab-pane>
          <a-tab-pane v-if="original && !original.ownerSetId && techVisible()" key="usageAndPack" tab="用料与包装">
            <ItemTech :active="tab === 'usageAndPack'" ref="techPanel" :capture-scroll="captureScroll" :key="original.id" :item="original" :blocked="dirty || stale || busy || !!uploads" />
          </a-tab-pane>
          <a-tab-pane v-if="original && !original.ownerSetId && canReadUsage('productItem', user)" key="usage" tab="关联使用">
            <ArchiveUsage v-if="tab === 'usage'" :key="original.id" source="productItem" :record-id="original.id" :blocked="dirty || locked || stale" />
          </a-tab-pane>
          <a-tab-pane v-for="link in linkedSheets" :key="link" :tab="link === 'quote' ? '报价单' : '样品订单'">
            <SampleList ref="samplePanels" v-if="original && tab === link" :key="link + original.id" :kind="link" :item="original">
              <template #order="{ selected, busy: sheetBusy }">
                <a-button v-if="canCopySample" :disabled="locked || dirty || stale || sheetBusy || selected?.status !== 'APPROVED'"
                  data-design-button="回拷样单用料" @click="selected && previewSample(selected)">回拷样单用料</a-button>
              </template>
              <template #quote="{ selected, busy: sheetBusy }">
                <a-button v-for="field in priceTargets" :key="field" :disabled="locked || sheetBusy || selected?.status !== 'APPROVED' || selected?.amount == null"
                  @click="selected && usePrice(selected,field)">带入{{fieldNames[field]}}</a-button>
              </template>
            </SampleList>
          </a-tab-pane>
          <a-tab-pane v-if="original && user.hasPermission('product:route:query')" key="route" tab="款工艺路线">
            <ItemRoutePanel ref="routePanel" :item-id="original.id" embedded />
          </a-tab-pane>
        </a-tabs>
      </div>
      <a-result v-else-if="!loading" status="warning" :title="readbackNotice || '款号资料已变更或无法加载，请重新打开核对'" />
    </a-spin>
    <a-modal :open="!!sampleSource" title="回拷已审样单用料" :confirm-loading="busy"
      :ok-button-props="{ disabled: !canSaveSample }" :cancel-button-props="{ disabled: busy }"
      :closable="!busy" :keyboard="!busy" :mask-closable="false" :cancel-text="sampleCopied.size || stale ? '关闭' : '取消'"
      :ok-text="sampleFormalize ? '回拷并转正式款' : '回拷并保存款号'" @cancel="closeSample" @ok="copySample">
      <a-space direction="vertical" class="source-list">
        <a-alert v-if="stale" type="warning" show-icon :message="readbackNotice || '记录已变化或保存结果未知，请关闭后核对。'" />
        <span v-else-if="sampleCopied.size">已处理 {{ sampleCopied.size }} 行，剩余 {{ sampleOptions.length }} 行。</span>
        <span v-else>选择要带入当前款号的用料，保存后按款号规则处理确认和分码。</span>
        <a-button v-if="sampleMaterials.failed.value || sampleAccessories.failed.value" size="small"
          :loading="sampleMaterials.loading.value || sampleAccessories.loading.value" @click="retrySampleFields">重新读取面辅料档案字段</a-button>
        <a-checkbox :checked="!!sampleLines.length && sampleLines.length === sampleOptions.length"
          :indeterminate="!!sampleLines.length && sampleLines.length !== sampleOptions.length"
          :disabled="sampleLocked || !sampleOptions.length" @change="toggleSampleLines">
          全选剩余用料（已选 {{ sampleLines.length }} 行，每次最多 200 行）
        </a-checkbox>
        <a-checkbox-group v-model:value="sampleLines" class="source-items" :disabled="sampleLocked">
          <a-checkbox v-for="option in sampleChoices" :key="option.value" :value="option.value" :disabled="sampleLocked || sampleCopied.has(option.value)">
            <a-tag v-if="sampleCopied.has(option.value)" color="green">已处理</a-tag>{{ option.label }}
            <small v-if="option.reference" class="sample-reference">{{ option.reference }}</small>
          </a-checkbox>
        </a-checkbox-group>
        <a-checkbox v-model:checked="replaceExisting" :disabled="sampleLocked || !sampleOptions.length">覆盖同物料、同规格、同部位行的单耗、损耗和备注</a-checkbox>
        <a-checkbox v-model:checked="clearLoss" :disabled="sampleLocked || !sampleOptions.length">清空本次回拷的损耗率</a-checkbox>
        <template v-if="sampleTransfer && !stale && sampleOptions.length">
          <a-checkbox v-model:checked="sampleFormalize" aria-label="回拷时转正式款"
            :disabled="sampleLocked || !!sampleTransfer.blocked">同时转正式款（沿用原款号）</a-checkbox>
          <div v-if="sampleTransfer.blocked">{{ sampleTransfer.blocked }}</div>
          <template v-else-if="sampleFormalize">
            <div>回拷和转正一起保存，任一项失败都不会生效。已有设计号和条码保留。</div>
            <a-alert v-if="sampleLines.length < sampleOptions.length && !itemStageAccess(user).editFormal" show-icon type="warning"
              message="转正后您没有正式款编辑权，请先核对剩余用料，或在最后一批回拷时转正。" />
            <a-checkbox v-if="sampleTransfer.generate" v-model:checked="sampleGenerate" aria-label="回拷时补齐货品规格"
              :disabled="sampleLocked">同时补齐货品规格</a-checkbox>
            <div v-if="sampleGenerate && sampleTransfer.issues.length" role="alert">
              <div v-for="issue in sampleTransfer.issues" :key="issue.field">{{ issue.message }}</div>
              可取消补规格，或关闭此窗口后在款号档案补充资料。
            </div>
          </template>
        </template>
        <div v-if="sampleCopied.size && !canCopySample && sampleOptions.length && !stale">
          本次已保存，当前权限无法继续回拷，请关闭并核对剩余用料。
        </div>
      </a-space>
    </a-modal>
    <a-modal v-if="pendingReview?.files && filePanel && pendingFileAction" open :title="'确认' + pendingFileAction.label" :width="440"
      :mask-closable="false" :closable="!busy" :keyboard="!busy" @cancel="cancelReview">
      <p class="review-subject">
        确认{{ pendingFileAction.approve ? '审核' : '反审核' }}<template v-if="view('code') && original?.code">【{{ original.code }}】</template>
        <template v-else>当前款号的</template>所选{{ filePanel.title }}（共 {{ pendingReview.files.length }} {{ filePanel.unit }}）？
      </p>
      <p>{{ pendingFileAction.approve ? '已审核行将锁定。' : '反审核后仍需具备编辑权限才能修改。' }}本次不改变整组审核状态。</p>
      <a-alert v-if="fileBlocked(pendingFileAction.approve) && !busy" type="warning" :message="fileBlocked(pendingFileAction.approve)" show-icon />
      <template #footer>
        <div style="text-align: left">
          <a-space>
            <a-button :disabled="busy" @click="cancelReview">取消</a-button>
            <a-button type="primary" :loading="busy" :disabled="!!fileBlocked(pendingFileAction.approve)" @click="submitFiles">
              确认{{ pendingFileAction.label }}
            </a-button>
          </a-space>
        </div>
      </template>
    </a-modal>
    <a-modal v-if="pendingReview && !pendingReview.files && review?.permitted" open :title="'确认' + review.label" :width="440"
      :mask-closable="false" :closable="!busy" :keyboard="!busy" @cancel="cancelReview">
      <p class="review-subject">
        确认{{ review.approved ? '反审核' : '审核' }}<template v-if="view('code') && original?.code">【{{ original.code }}】</template>
        <template v-else>当前款号的</template>{{ review.title }}（共 {{ review.count }} {{ review.unit }}）？
      </p>
      <p v-if="!review.count">本组历史明细为空。本次只解除审核锁，不会新增或恢复明细。</p>
      <p v-else-if="review.files">本次会{{ review.approved ? '反审核' : '审核' }}全部{{ review.title }}，包含未勾选的明细。</p>
      <p v-else>{{ review.approved ? '反审核后，仍须具备款号和明细的编辑权限才能修改。' : '审核后，本组明细和动态字段将锁定。' }}</p>
      <a-alert v-if="reviewBlocked && !busy" type="warning" :message="reviewBlocked" show-icon />
      <template #footer>
        <div style="text-align: left">
          <a-space>
            <a-button :disabled="busy" @click="cancelReview">取消</a-button>
            <a-button type="primary" :loading="busy" :disabled="!!reviewBlocked" @click="submitReview">确认{{ review.label }}</a-button>
          </a-space>
        </div>
      </template>
    </a-modal>
    <template #footer="{ close: requestClose }">
      <a-space v-if="review" wrap>
        <a-tag :color="review.approved ? 'green' : 'default'">{{ review.title }}{{ review.approved ? '已审核' : '待审核' }}</a-tag>
        <a-tooltip v-if="review.permitted" :title="reviewBlocked || undefined" :trigger="['hover', 'focus', 'click']">
          <span class="review-button" :aria-label="reviewBlocked ? review.label + '，' + reviewBlocked : undefined" :tabindex="reviewBlocked ? 0 : undefined">
            <a-button :disabled="!!reviewBlocked || !!pendingReview" :data-design-button="review.label" @click="reviewSection">{{ review.label }}</a-button>
          </span>
        </a-tooltip>
      </a-space>
      <a-space wrap>
        <a-button :disabled="locked" @click="requestClose()">关闭</a-button>
        <a-button
          v-if="ready && !readonly && allowed()"
          type="primary"
          :loading="busy"
          :disabled="locked || stale || (!!original && !dirty)"
          data-design-button="保存"
          @click="save"
          >{{ saveLabel }}</a-button
        >
        <DesignTools :snapshot="() => JSON.stringify(draft)" v-if="ready" :anchors="anchors" :id="original?.id" :disabled="dirty || stale || locked || hasTechChanges" />
      </a-space>
      <ItemStateFlow v-if="ready && original && flowVisible" :key="original.id" :targets="[original]" :blocked="flowBlocked" :change-state="changeState" @resolve="resolveRequirement" />
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { mainViolation } from '/@/components/business/design/value-rule';
  import ItemFactories from './components/item-factories.vue';
  import { referenceText } from './components/variant-reference';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';

  import DesignTools from '/@/components/business/design/design-tools.vue';
  import { fieldIssue, useDesign } from '/@/components/business/design/page-design';
  import { missingRequired as missingMainField } from '/@/components/business/design/required-fields';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { archiveSummaryFields } from '/@/components/business/archive-summary';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, toRaw, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import SampleList from '/@/components/business/sample/list.vue';
  import { sampleApi, type DocumentRow } from '/@/api/business/sample/sample-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { buildItemInput, identity, draftOf, fieldNames, itemStageOptions, stageLabel, type Item, type Draft, type Identity } from '/@/api/business/product/item/item-model';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import ItemOverview from './components/item-overview.vue';
  import { linkedFormalization, verifiedLinkedFormalization, type Requirement } from './components/formalization';
  import ItemStateFlow, { itemStateVisible, type ItemStateCheck } from '/@/views/business/product/item/components/item-state-flow.vue';
  import ItemSkus from './detail.vue';
  import { itemGroups, extraSections, technicalSections, sectionOf } from './components/item-sections';
  import ItemFields from './components/item-fields.vue';
  import ItemVariants from './components/item-variants.vue';
  import ItemRelations from './components/item-relations.vue';
  import { canCreateItem, canEditItemStage, canReadItem, canViewFileReviews, copyDraft, fileEditConflict, fileReviewRows, itemStageAccess, materialProblem, technicalGroupLocked,
    type FileGroup, type FileReviewRow, type FileSelection } from '/@/api/business/product/item/item-model';
  import ItemTechnical from './components/item-technical.vue';
  import ItemMeasure, { measureVisible } from './components/item-measure.vue';
  import ItemPacking, { packingVisible } from './components/item-packing.vue';
  import ItemTech, { techVisible } from './components/item-tech.vue';
  import ArchiveUsage from '/@/components/business/product/archive-usage.vue';
  import { canReadUsage } from '/@/components/business/product/usage';

  import { canReference } from '/@/components/business/partner/reference';
  import StyleMaterials from '/@/views/business/product/item/components/style-materials.vue';
  import SetParts from './components/set-parts.vue';
  import SuitComparison from './components/suit-comparison.vue';
  import ItemRoutePanel from '/@/views/business/product/item-route/components/item-route-panel.vue';

  const emit = defineEmits<{ reloadList: [id?: string, nextDesignFlag?: boolean] }>();
  const props = withDefaults(defineProps<{ navigation?: RecordNavigation; initialDesignFlag?: boolean }>(), { initialDesignFlag: undefined });
  const user = useUserStore();
  import { useRowColumns } from '/@/components/business/design/row-columns';
  const rowColumns=useRowColumns();
  const rowGroups=['colors','sizes','materials','factories','customers','parts','brands','measurements','crafts','operations'];
  const design = useDesign();
  const anchors = itemGroups.flatMap(g=>g.fields.map(key=>({value:key, label:g.title+' · '+fieldNames[key]+' 后'})));
  const view = (key: string) => user.canViewField('productItem', key);
  const edit = (key: string, resource = 'productItem') => user.canEditField(resource, key);
  const canViewCustomers = computed(() => view('customers') && user.hasPermission('customer:archive:query'));
  const canEditCustomers = computed(() => edit('customers') && user.hasPermission('customer:archive:query'));
  const fieldWritable = (key: string, resource = 'productItem') =>
    resource === 'productItem' && key === 'customers' ? canEditCustomers.value : edit(key, resource);
  const original = shallowRef<Item>();
  const writable = (key: string, resource = 'productItem') =>
    fieldWritable(key, resource) && (resource !== 'productItem' || !technicalGroupLocked(original.value, key, view));
  const stages = computed(() => itemStageOptions(user));
  // 新建和复制以打开时的入口为准，保存或重新读取以后只认当前记录的服务端状态。
  const creatingDesign = ref<boolean>();
  const stageName = computed(() => {
    const flag = original.value ? original.value.designFlag : creatingDesign.value;
    if (typeof flag !== 'boolean' || stale.value) return '';
    const key = flag ? 'design' : 'formal';
    return stages.value.includes(key) ? stageLabel(key) : '';
  });
  const saveLabel = computed(() => original.value?.approvedFlag ? '强制修改已审款号' : '保存');
  // 动态值单独保存，只把本档可见、已改的字段名交给离开提示。
  const extensionLabels = computed(() => design.fields.value
    .filter(({ field }) => field.active && design.shown(field.code) && Object.hasOwn(design.patch.value, field.code))
    .map(({ field }) => field.name));
  const summary = computed(() => {
    const row = original.value;
    if (!row) return [];
    const audit = [
      ...(view('designFlag') && view('formalTime') && row.formalTime ? [{ key: 'formalTime', title: '转正式款时间', text: row.formalTime }] : []),
      ...archiveSummaryFields(row, view, user.administratorFlag),
    ];
    if (!view('orderAllowedFlag')) return audit;
    const flag = typeof row.orderAllowedFlag === 'boolean' ? (row.orderAllowedFlag ? '是' : '否') : '—';
    const order = [{ key: 'orderAllowedFlag', title: '允许下单', text: flag }];
    if (view('orderAllowedTime')) order.push({
      key: 'orderAllowedTime', title: '允许下单时间', text: row.orderAllowedFlag && row.orderAllowedTime || '—',
    });
    return [...order, ...audit];
  });
  const draft = ref<Draft>(draftOf());
  const open = ref(false);
  const ready = ref(false);
  const loading = ref(false);
  const busy = ref(false);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const captureScroll = () => panel.value?.captureScroll?.();
  const factories = ref<InstanceType<typeof ItemFactories>>();
  const variants = ref<InstanceType<typeof ItemVariants>>();
  const setParts = ref<InstanceType<typeof SetParts>>();
  const specs = ref<InstanceType<typeof ItemSkus>>();
  const routePanel = ref<InstanceType<typeof ItemRoutePanel>>();
  const materialPanel = ref<InstanceType<typeof StyleMaterials>>();
  const technicalPanels = ref<InstanceType<typeof ItemTechnical>[]>([]);
  const techPanel = ref<InstanceType<typeof ItemTech>>();
  const measurePanel = ref<InstanceType<typeof ItemMeasure>>();
  const packingPanel = ref<InstanceType<typeof ItemPacking>>();
  const techPanels = () => [techPanel.value, measurePanel.value, packingPanel.value];
  const hasTechChanges = computed(() => techPanels().some((child) => child?.hasUnsavedChanges()));
  const uploads = ref(0);
  function pendingPhoto(start: boolean) {
    uploads.value += start ? 1 : -1;
  }
  const samplePanels = ref<InstanceType<typeof SampleList>[]>([]);
  const sampleOpen = computed(() => samplePanels.value.some(sheet => sheet.locked));
  const pendingReview = shallowRef<{ row: Item; command: string; files?: FileReviewRow[] }>();
  const processing = computed(() => !!uploads.value || busy.value || !!specs.value?.locked || sampleOpen.value || techPanels().some((child) => child?.saving));
  const locked = computed(() => !!pendingReview.value || processing.value);
  const stale = ref(false);
  const readbackNotice = ref('');
  const labels = {
    ...fieldNames,
    measurements: '尺寸表',
    operations: '二次工艺',
    crafts: '工艺说明',
    attachments: '技术附件',
    factories: '指定加工厂',
    materials: '面辅料',
    colors: '款色',
    sizes: '款码',
    brands: '关联品牌',
    customers: '关联客户',
    images: '款式图片',
    parts: '套装组成',
    skus: '货品规格',
  };
  const readonly = computed(() => !!readbackNotice.value || !allowed() || (!design.writable.value && !Object.keys(labels).some((key) => writable(key))));
  const linkedSheets = computed(() => {
    if (!original.value || original.value.ownerSetId || !view('code') || !view('name') || !user.hasPermission('product:item:query')) return [];
    return (['quote', 'order'] as const).filter(kind =>
      user.hasPermission('sample:' + kind + ':query') && user.canViewField(kind === 'quote' ? 'sampleQuote' : 'sampleOrder', 'styleId'));
  });
  const canCopySample = computed(() => original.value && canEditItemStage(user, original.value) && !original.value.ownerSetId && !original.value.disabledFlag &&
    !original.value.approvedFlag && !original.value.quoteSubmittedFlag && !original.value.orderAllowedFlag &&
    view('materials') && edit('materials') && user.hasPermission('product:item:query') && user.hasPermission('product:item:importSample') && user.hasPermission('product:item:update') &&
    user.hasPermission('sample:order:query') && ['styleId', 'materials', 'status', 'materialId', 'spec', 'quantity', 'usageName', 'lossRate', 'lineRemark']
      .every((key) => user.canViewField('sampleOrder', key)));
  type SampleChoice = { value: string; label: string; materialId?: string };
  const sampleSource = shallowRef<{ target: Item; id: string; version: number; options: SampleChoice[] }>();
  // 样单行主键仅用于回拷。面料和辅料共用物料主键，分别由档案服务验证实际类别及数据范围。
  function sampleFields(accessory: boolean) {
    return useReferenceFields<SampleChoice>({
      source: accessory ? 'materialAccessory' : 'materialItem', label: accessory ? '辅料' : '面料', slot: accessory ? 'accessory' : 'material',
      rows: () => sampleSource.value?.options ?? [], id: (row) => row.materialId,
      enabled: () => !!sampleSource.value && sampleSource.value.target === original.value && !!canCopySample.value &&
        user.hasPermission(accessory ? 'material:accessory:query' : 'material:item:query'),
    });
  }
  const sampleMaterials = sampleFields(false);
  const sampleAccessories = sampleFields(true);
  const sampleChoices = computed(() => {
    const fields = [...sampleMaterials.columns.value, ...sampleAccessories.columns.value];
    return sampleSource.value?.options.map((row) => ({ ...row, reference: referenceText(fields, row) })) ?? [];
  });
  function retrySampleFields() {
    if (sampleMaterials.failed.value) void sampleMaterials.reload();
    if (sampleAccessories.failed.value) void sampleAccessories.reload();
  }
  const sampleFormalize = ref(false);
  const sampleGenerate = ref(false);
  const sampleTransfer = computed(() => sampleSource.value && linkedFormalization(original.value, user));
  watch(sampleFormalize, (enabled) => { if (!enabled) sampleGenerate.value = false; }, { flush: 'sync' });
  const invalidTransfer = computed(() => {
    const plan = sampleTransfer.value;
    if (!sampleFormalize.value) return sampleGenerate.value;
    return !plan || !!plan.blocked || (sampleGenerate.value && (!plan.generate || !!plan.issues.length));
  });
  const sampleLines = ref<string[]>([]);
  const sampleCopied = shallowRef(new Set<string>());
  const sampleOptions = computed(() => sampleSource.value?.options.filter((option) => !sampleCopied.value.has(option.value)) ?? []);
  const sampleLocked = computed(() => locked.value || dirty.value || stale.value || !canCopySample.value || sampleSource.value?.target !== original.value);
  const canSaveSample = computed(() => {
    if (sampleLocked.value || invalidTransfer.value || !sampleLines.value.length || sampleLines.value.length > 200) return false;
    const remaining = new Set(sampleOptions.value.map((row) => row.value));
    return sampleLines.value.every((id) => remaining.delete(id));
  });
  const replaceExisting = ref(false);
  const clearLoss = ref(false);
  function toggleSampleLines() {
    if (sampleLocked.value) return;
    const options = sampleOptions.value;
    sampleLines.value = options.length === sampleLines.value.length ? [] : options.map((row) => row.value);
  }
  function closeSample() {
    if (busy.value) return;
    sampleSource.value = undefined;
    sampleCopied.value = new Set();
    sampleLines.value = [];
  }
  async function previewSample(source: DocumentRow) {
    const current = original.value;
    const request = captureSession();
    if (!current || !source.id || !canCopySample.value || locked.value || dirty.value || stale.value || sampleSource.value) return;
    const requestId = ++seq;
    busy.value = true;
    try {
      const { data } = await sampleApi('order').detail(source.id);
      if (requestId !== seq || !isCurrentSession(request) || current !== original.value || !open.value || !canCopySample.value) return;
      if (data.id !== source.id || data.styleId !== current.id || data.status !== 'APPROVED' || data.version == null || data.version !== source.version) {
        message.warning('样单已变化或不属于当前款号，请重新选择');
        return;
      }
      const options = Array.isArray(data.materials) ? data.materials.flatMap((row, index) =>
        row.id && row.materialId && row.quantity != null
          ? [{ value: row.id, materialId: typeof row.materialId === 'string' ? row.materialId : undefined,
            label: [index + 1, row.materialName, row.spec, row.usageName, '用量 ' + row.quantity,
            row.lossRate != null && '损耗 ' + row.lossRate + '%', row.lineRemark].filter(Boolean).join(' · ') }] : []) : [];
      if (!options.length) return message.info('此样单没有可回拷的用料');
      sampleSource.value = { target: current, id: source.id, version: data.version, options };
      sampleCopied.value = new Set();
      sampleLines.value = [];
      replaceExisting.value = false;
      clearLoss.value = false;
      sampleFormalize.value = false;
    } catch (error) {
      if (requestId === seq && isCurrentSession(request) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (requestId === seq) busy.value = false;
    }
  }
  async function copySample() {
    const selected = sampleSource.value;
    if (!selected || !canSaveSample.value) return;
    const lineIds = [...sampleLines.value];
    const turning = sampleFormalize.value;
    const generate = turning && sampleGenerate.value;
    const restored = await changeState((row) => itemApi.copySample({
      id: row.id, version: row.version, sampleId: selected.id, sampleVersion: selected.version,
      lineIds, replaceExisting: replaceExisting.value, clearLoss: clearLoss.value,
      ...(turning ? { designToItem: true } : {}), ...(generate ? { generateSkus: true } : {}),
    }), turning ? '样单用料已回拷，款号已转正式款' : '样单用料已回拷', turning ? {
      before: selected.target, sample: true, nextDesignFlag: false,
      verify: row => verifiedLinkedFormalization(selected.target, row, generate, user),
    } : undefined);
    if (!restored || sampleSource.value !== selected || original.value?.id !== selected.target.id) return;
    sampleFormalize.value = false;
    sampleSource.value = { ...selected, target: original.value };
    sampleCopied.value = new Set([...sampleCopied.value, ...lineIds]);
    sampleLines.value = [];
  }
  const priceTargets = computed(() => (['developmentPrice', 'bulkPrice'] as const)
    .filter(key => !readonly.value && !stale.value && view(key) && edit(key) && design.shown(key)));
  function usePrice(row: DocumentRow, key: 'developmentPrice' | 'bulkPrice') {
    const current = original.value, session = captureSession();
    if (!current || row.styleId !== current.id || !row.id || row.status !== 'APPROVED' || !priceTargets.value.includes(key)) return;
    const id = row.id, amount = String(row.amount);
    if (!/^\d{1,14}(\.\d{1,4})?$/.test(amount)) return message.warning('报价超出核价精度（14 位整数、4 位小数），请核对后手填');
    const previous = draft.value[key];
    Modal.confirm({
      title: (previous == null || previous === '' ? '填写' : '替换') + fieldNames[key] + '？',
      content: '已审核报价 ' + (row.number || '') + ' · ' + (previous || '未填写') + ' → ' + amount + ' 元。保存款号后生效，不修改货品规格价格。',
      okText: '带入', cancelText: '取消',
      onOk: async () => {
        const { data } = await sampleApi('quote').detail(id);
        if (!isCurrentSession(session) || !open.value || original.value !== current || locked.value || !priceTargets.value.includes(key)) return;
        if (draft.value[key] !== previous || data.styleId !== current.id || data.status !== 'APPROVED' ||
            data.version !== row.version || String(data.amount) !== amount) return message.warning('报价或款号已变化，请刷新后重新选择');
        draft.value[key] = amount;
        await changeTab('prices');
      },
    });
  }
  async function changeTab(key: string | number) {
    if (busy.value || specs.value?.locked || sampleSource.value || pendingReview.value) return;
    if (sampleOpen.value) {
      message.info('请先保存或关闭已打开的关联单据');
      return;
    }
    const nextTab = String(key);
    if (tab.value !== nextTab && !(await leaveTech())) return;
    if (uploads.value && [tab.value, nextTab].some((value) => value === 'variants' || value === 'images')) {
      message.info('请等待图片上传完成');
      return;
    }
    if (tab.value === 'route' && nextTab !== 'route' && routePanel.value?.hasUnsavedChanges()) {
      const ok = await routePanel.value.requestClose();
      if (!ok) return;
    }
    tab.value = nextTab;
    const body = typeof editor.value?.closest === 'function' ? editor.value.closest('.record-panel-body') : null;
    if (body) body.scrollTop = 0;
  }
  const fieldSections = computed(() => extraSections.filter(section => itemGroups.some(group => group.section === section.key && group.fields.some(key=>view(key)||design.fields.value.some(item=>item.field.anchor===key)))));
  const techSections = computed(() => technicalSections.filter(section => section.fields.some(view)));
  const photoHost = ref<HTMLElement>();
  const variantHost = ref<HTMLElement>();
  const editor = ref<HTMLElement>();
  async function toggleVariants(group: 'colors' | 'sizes') {
    if (locked.value) return;
    tab.value = tab.value === 'variants' ? 'base' : 'variants';
    await nextTick();
    const card = editor.value?.querySelector<HTMLElement>('[data-change-field="' + group + '"]');
    card?.scrollIntoView({ block: 'start' });
  }
  async function resolveRequirement({ row, field }: Requirement) {
    if (!open.value || !original.value || !view(field) || !canReadItem(user, original.value) ||
        original.value.id !== row.id || flowBlocked.value || !isCurrentSession(session)) return;
    if (original.value.version !== row.version) {
      message.warning('款号已更新，请先核对最新资料。');
      return;
    }
    const next = field === 'brands' ? 'relations' : 'variants';
    await changeTab(next);
    await nextTick();
    if (tab.value === next && typeof editor.value?.querySelector === 'function') {
      editor.value.querySelector<HTMLElement>('[data-change-field="' + field + '"]')?.scrollIntoView({ block: 'start' });
    }
  }
  function locate(key: string) {
    const section = key === 'images' ? 'images' : sectionOf(key);
    if (section) {
      tab.value = section;
      return;
    }
    tab.value = ['colors', 'sizes'].includes(key)
      ? 'variants'
      : key === 'factories'
      ? 'factories'
      : key === 'materials'
      ? 'materials'
      : key === 'brands' || key === 'customers'
      ? 'relations'
      : key === 'parts' || key === 'skus'
      ? key
      : 'base';
  }
  async function leaveTech(destination = '切换') {
    for (const child of techPanels()) {
      if (child?.saving || (child?.hasUnsavedChanges() && !(await child.requestClose(destination)))) return false;
    }
    return true;
  }
  async function beforeClosePanel(destination: string) {
    if (sampleSource.value || pendingReview.value) return false;
    if (!(await leaveTech(destination))) return false;
    if (routePanel.value?.hasUnsavedChanges()) {
      return await routePanel.value.requestClose(destination);
    }
    return true;
  }
  async function beforeLeave() {
    const destination = props.navigation?.destination || '切换';
    if (locked.value || sampleSource.value) return false;
    if (!(await leaveTech(destination))) return false;
    if (routePanel.value?.hasUnsavedChanges()) {
      const ok = await routePanel.value.requestClose(destination);
      if (!ok) return false;
    }
    if (!dirty.value) return true;
    return (await panel.value?.requestClose(destination)) ?? false;
  }
  // 独立款的返回路径只用于导航，不作为归属传给服务端。
  const fromSet = ref<{ id: string; section: string }>();
  const returnSet = computed(() => fromSet.value?.id || original.value?.ownerSetId);
  async function navigate(id: string, ownerSetId?: string, section?: 'attachments' | 'materials') {
    const current = original.value;
    if (!current || !view('parts') || !current.parts?.some((part) =>
      part.childItemId === id && (part.ownerSetId ?? undefined) === ownerSetId)) return;
    const origin = { id: current.id, section: tab.value };
    if (!(await beforeLeave())) return;
    await showModal({ id, ownerSetId });
    if (ready.value && original.value?.id === id) {
      fromSet.value = origin;
      if (section && view(section)) tab.value = section;
    }
  }
  async function backToSet() {
    const id = returnSet.value;
    const section = fromSet.value?.section ?? 'parts';
    if (!id || !(await beforeLeave())) return;
    await showModal({ id });
    if (ready.value && original.value?.id === id && view(section)) tab.value = section;
  }
  const review = computed(() => {
    const group = tab.value === 'tech' ? 'crafts' : tab.value;
    const row = original.value;
    if ((group !== 'images' && group !== 'parts' && group !== 'attachments' && group !== 'measurements' && group !== 'crafts')
      || !row || !ready.value || !view(group)) return;
    const flag = `${group}ApprovedFlag` as const;
    if (!view(flag) || typeof row[flag] !== 'boolean') return;
    const technical = group === 'measurements' || group === 'crafts';
    const approved = row[flag];
    const title = group === 'images' ? '款图' : labels[group];
    const command = `${group}${approved ? 'Revoke' : 'Approve'}` as const;
    const label = title + (approved ? (technical ? '反审核' : '撤审') : '审核');
    const unit = group === 'images' ? '张' : group === 'attachments' ? '份' : '行';
    const permitted = user.permissionsReady !== false && (technical || edit(group)) &&
      user.hasPermission('product:item:query') && user.hasPermission('product:item:' + command);
    const files: FileGroup | undefined = group === 'images' || group === 'attachments' ? group : undefined;
    return { flag, files, technical, title, approved, command, label, count: row[group]?.length ?? 0, unit, permitted };
  });
  const checkedFiles = shallowRef(new Set<string>());
  const filePanel = computed(() => {
    const group = review.value?.files;
    const row = original.value;
    if (!group || !row || !review.value || !canViewFileReviews(user, group)) return;
    const { title, unit, approved } = review.value;
    const actions = [true, false].map(approve => ({
      command: `${group}Row${approve ? 'Approve' : 'Revoke'}` as const, approve,
      label: (approve ? '审核所选' : '反审核所选') + title,
    })).filter(action => user.hasPermission('product:item:' + action.command));
    return { group, row, title, unit, approved, actions, rows: fileReviewRows(row, group) };
  });
  const selectedFiles = computed(() => [...(filePanel.value?.rows?.values() ?? [])].filter(row => checkedFiles.value.has(row.fileId)));
  const fileHint = computed(() => {
    const panel = filePanel.value;
    if (!panel) return '';
    if (actionBlocked.value) return actionBlocked.value;
    if (panel.row.disabledFlag) return '停用款号不能审核或反审核';
    if (panel.approved) return '请先撤销整组审核';
    if (!panel.rows) return '明细状态不完整，请重新读取款号';
    if (!panel.rows.size) return '请先添加并保存' + panel.title;
    if (!selectedFiles.value.length) return '请勾选已保存的' + panel.title;
    if (selectedFiles.value.some(row => row.approvedFlag !== selectedFiles.value[0].approvedFlag)) return '请分别选择已审核或未审核的明细';
    if (!panel.actions.some(action => action.approve !== selectedFiles.value[0].approvedFlag)) return '所选明细没有可用的操作';
    return '';
  });
  const fileSelection = computed<FileSelection | undefined>(() => {
    const panel = filePanel.value;
    if (!panel?.actions.length) return;
    const disabled = !!actionBlocked.value || !!pendingReview.value || !!panel.row.disabledFlag || panel.approved || !panel.rows;
    return {
      disabled, checked: checkedFiles.value,
      toggle(fileId, checked) {
        if (disabled || locked.value || actionBlocked.value || filePanel.value !== panel || !panel.rows?.has(fileId)) return;
        const next = new Set(checkedFiles.value);
        if (checked) next.add(fileId);
        else next.delete(fileId);
        checkedFiles.value = next;
      },
    };
  });
  function fileBlocked(approve: boolean) {
    const panel = filePanel.value;
    if (!panel?.actions.some(action => action.approve === approve)) return '当前没有操作权限';
    if (fileHint.value) return fileHint.value;
    const rows = selectedFiles.value;
    if (rows.length !== checkedFiles.value.size || !rows.length || rows.some(row => row.approvedFlag === approve)) {
      return approve ? '请选择未审核的明细' : '请选择已审核的明细';
    }
    return '';
  }
  const pendingFileAction = computed(() => filePanel.value?.actions.find(action => action.command === pendingReview.value?.command));
  function reviewFiles(approve: boolean) {
    const panel = filePanel.value;
    const action = panel?.actions.find(entry => entry.approve === approve);
    if (!panel || !action || locked.value || fileBlocked(approve) || !isCurrentSession(session)) return;
    pendingReview.value = { row: panel.row, command: action.command, files: selectedFiles.value.map(row => ({ ...row })) };
  }
  function verifyFiles(row: Item, group: FileGroup, previous: FileReviewRow[], approve: boolean, whole: boolean) {
    const current = fileReviewRows(row, group);
    return !!current && (!whole || current.size === previous.length) && previous.every(before => {
      const next = current.get(before.fileId);
      return next && next.imageId === before.imageId && next.approvedFlag === approve && next.version > before.version;
    });
  }
  async function submitFiles() {
    const pending = pendingReview.value;
    const panel = filePanel.value;
    const action = pendingFileAction.value;
    if (!pending?.files || pending.row !== original.value || !panel || !action || fileBlocked(action.approve) ||
        draftValue(pending.files) !== draftValue(selectedFiles.value)) return;
    const files = pending.files;
    const rows = files.map(({ approvedFlag: _status, ...key }) => key);
    const done = await changeState((row) => itemApi[action.command]({ ...identity(row), rows }), action.label + '成功', {
      before: pending.row, section: true, verify: row => row[`${panel.group}ApprovedFlag`] === false &&
        verifyFiles(row, panel.group, files, action.approve, false),
    });
    if (done !== undefined && pendingReview.value === pending) pendingReview.value = undefined;
  }
  const reviewBlocked = computed(() => {
    const target = review.value;
    if (!target?.permitted) return '当前没有操作权限';
    if (actionBlocked.value) return actionBlocked.value;
    if (original.value?.disabledFlag) return '停用款号不能审核或反审核';
    if (!target.approved && !target.count) return '请先添加并保存' + target.title;
    return '';
  });
  async function reviewSection() {
    const target = review.value;
    if (!target?.permitted || reviewBlocked.value || !original.value || pendingReview.value) return;
    // 图片、附件的整组操作会同步每行状态，明确确认范围后再执行。
    if (target.technical || target.files || !target.count) pendingReview.value = { row: original.value, command: target.command };
    else await changeState((row) => itemApi[target.command](identity(row)), target.label + '成功');
  }
  function cancelReview() {
    if (!busy.value) pendingReview.value = undefined;
  }
  async function submitReview() {
    const pending = pendingReview.value;
    const target = review.value;
    if (!pending || pending.row !== original.value || !target?.permitted ||
      target.command !== pending.command || reviewBlocked.value) return;
    const group = target.files;
    const files = group && canViewFileReviews(user, group) ? fileReviewRows(pending.row, group) : undefined;
    const done = await changeState((row) => itemApi[target.command](identity(row)), target.label + '成功', {
      before: pending.row, section: true, verify: (row) => row[target.flag] === !target.approved &&
        (!group || !files || verifyFiles(row, group, [...files.values()], !target.approved, true)),
    });
    if (done !== undefined && pendingReview.value === pending) pendingReview.value = undefined;
  }
  async function confirmMaterial(lineIds: string[], confirm: boolean, reviewing = false) {
    if (!lineIds.length) return;
    const command = reviewing ? (confirm ? itemApi.materialApprove : itemApi.materialRevoke)
      : (confirm ? itemApi.confirmMaterial : itemApi.unconfirmMaterial);
    await changeState((row) => command(row, lineIds),
      reviewing ? (confirm ? '用料已审核' : '用料已撤审') : (confirm ? '用料已确认' : '已撤回用料确认'));
  }
  type Target = Pick<Identity, 'id' | 'ownerSetId'> & {
    version?: number; expectedDesignFlag?: boolean; verifyFlow?: (row: Item) => boolean;
  };
  const retryTarget = shallowRef<Target>();
  const canRead = () => canReadItem(user);
  function responseMatches(item: Item, target: Target) {
    return item?.id === target.id && canReadItem(user, item) && (item.ownerSetId ?? undefined) === (target.ownerSetId ?? undefined) &&
      (target.expectedDesignFlag === undefined || item.designFlag === target.expectedDesignFlag) &&
      (!target.verifyFlow || target.verifyFlow(item)) &&
      Number.isInteger(item.version) && item.version >= (target.version ?? 0);
  }
  function fill(item?: Item, copying = false) {
    const next = copying && item ? copyDraft(item, fieldWritable) : draftOf(structuredClone(item));
    if (copying) rowColumns.resetCopy(next, rowGroups);
    original.value = copying ? undefined : item;
    design.reset(item, !original.value);
    draft.value = next;
    baseline.value = draftValue(toRaw(draft.value));
    stale.value = false;
    readbackNotice.value = '';
    retryTarget.value = undefined;
    ready.value = true;
  }
  function beginAction() {
    const request = ++seq;
    const snapshot = session;
    const current = () => request === seq && open.value && isCurrentSession(snapshot);
    // 先记录选择再锁定。只读阶段有些明细会暂时撤掉复选框。
    const positions = [variants.value, factories.value, setParts.value, materialPanel.value, specs.value, ...technicalPanels.value]
      .map((child) => child?.capturePosition?.());
    const scroll = captureScroll();
    busy.value = true;
    async function finish(restored: boolean) {
      if (request !== seq) return;
      busy.value = false;
      await nextTick();
      if (!current() || !ready.value) return;
      try {
        for (const restore of positions) restore?.();
        if (!restored) return;
        await nextTick();
        if (current()) await scroll?.();
      } catch (error) {
        // 界面定位故障不能推翻服务端已确认的写入。
        if (current()) errorReporter.captureError(error);
      }
    }
    return { current, finish };
  }
  function readbackFailed(target?: Target) {
    stale.value = true;
    retryTarget.value = target;
    readbackNotice.value = !target ? '款号已保存，未取得新款号标识。请返回列表核对，勿重复建档。'
      : !canRead() ? '款号已保存，当前没有查看权限。'
      : '已保存，但未能核对最新款号资料。可重新读取，勿重复提交。';
    message.warning(readbackNotice.value);
    return false;
  }
  async function reread(target: Target, current: () => boolean, saved = true, verify?: (row: Item) => boolean) {
    if (!current()) return false;
    if (typeof target?.id !== 'string' || !target.id.trim()) return saved ? readbackFailed() : false;
    const failed = () => {
      if (saved) return readbackFailed(target);
      message.warning('未能核对最新款号，请重新读取');
      return false;
    };
    if (!canRead()) return failed();
    try {
      const { data } = await itemApi.detail(target.id, target.ownerSetId);
      if (!current()) return false;
      if (!canRead() || !responseMatches(data, target) || (verify && !verify(data))) return failed();
      // 不经过 showModal：保留套装返回路径、技术分组、工艺路线草稿和已打开的货品规格弹窗。
      fill(data);
      if (tab.value === 'parts' && !draft.value.setFlag && !draft.value.parts.length) tab.value = 'base';
      await nextTick();
      if (!current()) return false;
      panel.value?.resetChanges();
      return true;
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (readSaveFailure(error).code === 30005) {
        forgetRecord(saved ? '已保存，但当前已无权查看该款号。' : '当前已无权查看该款号。');
        return false;
      }
      if (!saved) errorReporter.captureError(error);
      return failed();
    }
  }
  function writeFailed(error: unknown) {
    if (isStaleSessionError(error)) return;
    const { code } = readSaveFailure(error);
    if (code === 30005) {
      forgetRecord('款号操作权限已变化，请重新打开核对。');
      emit('reloadList');
    } else if (code === 30038 || code === 30004 || !code) {
      stale.value = true;
      emit('reloadList');
    }
    errorReporter.captureError(error);
  }
  const flowVisible = computed(() => itemStateVisible(user));
  function blockAction(sample = false) {
    if (stale.value) return '请先核对最新款号资料';
    if (!ready.value || loading.value || processing.value || (!sample && sampleSource.value) || routePanel.value?.saving) return '请等待当前操作完成';
    if (dirty.value) return '请先保存款号修改或放弃修改';
    if (hasTechChanges.value) return '请先处理尺寸、箱规或用料与包装的修改';
    if (routePanel.value?.hasUnsavedChanges()) return '请先处理款工艺路线的修改';
    return '';
  }
  const actionBlocked = computed(() => blockAction());
  const flowBlocked = computed(() => pendingReview.value ? '请先完成当前审核确认' : actionBlocked.value);
  async function changeState(action: (row: Item) => Promise<unknown>, success: string, check?: ItemStateCheck & { section?: boolean; sample?: boolean }) {
    const current = original.value;
    if (!current || !canReadItem(user, current) || current.disabledFlag || dirty.value || processing.value || stale.value || !isCurrentSession(session)) return;
    if (pendingReview.value && !check?.section) return;
    if (check?.sample && !canSaveSample.value) return;
    if (check && (blockAction(check.sample) || (current.ownerSetId && !check.section) || (check.before.ownerSetId ?? null) !== (current.ownerSetId ?? null) ||
      check.before.id !== current.id || check.before.version !== current.version)) return;
    const operation = beginAction();
    let restored = false;
    try {
      await action(current);
      if (!operation.current() || current !== original.value) return;
      if (check?.nextDesignFlag === undefined || returnSet.value) emit('reloadList', returnSet.value || current.id);
      else emit('reloadList', current.id, check.nextDesignFlag);
      const target: Target = { ...identity(current), expectedDesignFlag: check?.nextDesignFlag };
      if (check) target.version = current.version + 1;
      if (check?.section || check?.nextDesignFlag !== undefined) target.verifyFlow = check.verify;
      restored = await reread(target, operation.current, true, target.verifyFlow ? undefined : check?.verify);
      if (restored) message.success(success);
      return restored;
    } catch (error) {
      if (operation.current()) writeFailed(error);
      if (stale.value) return false;
    } finally {
      await operation.finish(restored);
    }
  }
  // 内嵌规格可连续保存。一次读取进行中收到下一次成功事件，等它结束后按最新版本再核对。
  let pendingRead: Promise<boolean> | undefined;
  async function refreshRecord(saved: boolean) {
    const recordId = retryTarget.value?.id ?? original.value?.id;
    const snapshot = session;
    if (!recordId || dirty.value || !open.value || !isCurrentSession(snapshot)) return false;
    while (pendingRead) await pendingRead;
    const target = retryTarget.value ?? (original.value && identity(original.value));
    if (busy.value || !open.value || snapshot !== session || dirty.value || !isCurrentSession(snapshot) || target?.id !== recordId) return false;
    const operation = beginAction();
    emit('reloadList', returnSet.value || recordId);
    let restored = false;
    const reading = async () => {
      try {
        restored = await reread(target, operation.current, saved);
        return restored;
      } finally {
        await operation.finish(restored);
      }
    };
    pendingRead = reading();
    try {
      return await pendingRead;
    } finally {
      pendingRead = undefined;
    }
  }
  const refresh = () => refreshRecord(false);
  const refreshSaved = () => refreshRecord(true);
  const tab = ref('base');
  watch(() => review.value?.permitted && review.value.command, (command) => {
    if (!pendingReview.value?.files && pendingReview.value?.command !== command) pendingReview.value = undefined;
  });
  watch(filePanel, (panel, previous) => {
    if (pendingReview.value?.files && !pendingFileAction.value) pendingReview.value = undefined;
    const keep = new Set<string>();
    if (panel && previous && panel.group === previous.group && panel.row.id === previous.row.id &&
        panel.row.ownerSetId === previous.row.ownerSetId && panel.actions.length && !panel.approved) {
      for (const id of checkedFiles.value) {
        const current = panel.rows?.get(id);
        if (current && previous.rows?.get(id)?.imageId === current.imageId) keep.add(id);
      }
    }
    checkedFiles.value = keep;
  });
  const title = computed(() =>
    !ready.value ? '款号档案' : !original.value ? (readbackNotice.value ? '款号档案' : '新建款号') : '款号档案' + (view('code') && original.value.code ? ' · ' + original.value.code : '')
  );
  const variantCount = computed(() =>
    [view('colors') ? draft.value.colors.length + ' 色' : '', view('sizes') ? draft.value.sizes.length + ' 码' : '']
      .filter(Boolean)
      .join(' / ')
      .replace(/^(.+)$/, '（$1）')
  );
  let seq = 0;
  let session = captureSession();
  const editNotice = computed(() => {
    const row = original.value;
    if (!row) return '';
    if (!user.hasPermission('product:item:update')) return '仅可查看款号主档，没有修改权限。';
    if (!canEditItemStage(user, row)) return view('designFlag') && row.designFlag === false
      ? '正式款正文只读，修改需要正式款编辑权限。' : '无法确认当前款号的编辑权限，正文只读。';
    if (row.quoteSubmittedFlag) return '报价正在送审，请先撤回送审再修改款号。';
    if (row.approvedFlag) {
      if (row.ownerSetId || row.disabledFlag) return '已审核的内建款或停用款不能强制修改。';
      if (!user.hasPermission('product:item:force')) return '款号已审核，请先撤审再修改。';
    } else if (row.orderAllowedFlag) {
      return view('orderAllowedFlag') ? '款号已允许下单，请先取消下单再修改。' : '款号当前不可编辑。';
    }
    return view('code') && edit('code') && view('skus') && row.skus?.length
      ? '已生成规格，类型、品牌规则和尺码组已锁定。更正款号保留原条码和历史单据快照。默认价格保存后可更新未审核规格。'
      : '';
  });
  function allowed() {
    const row = original.value;
    if (!row) return canCreateItem(user, creatingDesign.value);
    if (!canEditItemStage(user, row) || !user.hasPermission('product:item:update') || row.quoteSubmittedFlag) return false;
    // 普通保存和只改动态字段共用此入口。已审强改仍由原条件单独授权。
    if (!row.approvedFlag) return !row.orderAllowedFlag;
    return view('approvedFlag') && !row.ownerSetId && !row.disabledFlag && user.hasPermission('product:item:force');
  }
  function clearRecord() {
    ++seq;
    pendingReview.value = undefined;
    checkedFiles.value = new Set();
    loading.value = false;
    busy.value = false;
    ready.value = false;
    uploads.value = 0;
    draft.value = draftOf();
    original.value = undefined;
    creatingDesign.value = undefined;
    closeSample();
    fromSet.value = undefined;
    retryTarget.value = undefined;
  }
  function close() {
    if (busy.value || pendingReview.value) return;
    open.value = false;
    clearRecord();
  }
  function forgetRecord(notice: string) {
    clearRecord();
    design.reset(undefined, false);
    readbackNotice.value = notice;
  }
  // 查看范围可能随登录和字段授权同步变化。旧请求和旧草稿都不能沿用到新的权限范围。
  function permissionsChanged() {
    if (open.value) forgetRecord('登录或权限已变化，请重新打开款号核对。');
  }
  watch([() => user.id, () => user.sessionGeneration, () => user.permissionVersion, () => user.permissionsReady], permissionsChanged, { flush: 'sync' });
  // 隐藏阶段字段时选项始终为空，仍须响应查询范围和正式款编辑权的撤回。
  watch(() => JSON.stringify(itemStageAccess(user)), permissionsChanged, { flush: 'sync' });
  watch(() => stages.value.join(','), () => {
    if (original.value || loading.value || creatingDesign.value !== undefined) permissionsChanged();
  }, { flush: 'sync' });
  watch(() => user.hasPermission('product:item:query'), (permitted) => {
    if (!permitted && original.value) permissionsChanged();
  }, { flush: 'sync' });
  // 个人资料刷新也会构造新的权限 Map。仅替换等价对象不能清掉未保存的草稿。
  watch(() => user.fieldPermissionMap, (next, previous) => {
    if (!open.value || !previous) return;
    for (const [key, grant] of previous) {
      const latest = next?.get(key);
      if ((grant.canView && !latest?.canView) || (grant.canEdit && !latest?.canEdit)) {
        permissionsChanged();
        return;
      }
    }
  }, { flush: 'sync' });
  onBeforeUnmount(() => { seq++; });
  async function showModal(row?: Pick<Identity, 'id' | 'ownerSetId'>, copying = false,notifyOpen=false) {
    if (locked.value || sampleSource.value || (row && !canRead())) return;
    const creating = !row || copying;
    const initial = creating && stages.value.length ? props.initialDesignFlag ?? (stages.value.length === 1 ? stages.value[0] === 'design' : undefined) : undefined;
    if (!row || copying) {
      if (!canCreateItem(user, initial)) return;
      const missing = (['name'] as const).filter((key) => !edit(key)).map((key) => fieldNames[key]);
      if (missing.length) {
        message.warning('缺少必填字段修改权：' + missing.join('、'));
        return;
      }
    }
    creatingDesign.value = initial;
    session = captureSession();
    const request = ++seq;
    open.value = true;
    stale.value = false;
    readbackNotice.value = '';
    retryTarget.value = undefined;
    ready.value = false;
    loading.value = !!row;
    sampleSource.value = undefined;
    fromSet.value = undefined;
    tab.value = 'base';
    try {
      const item = row ? (await itemApi.detail(row.id, row.ownerSetId)).data : undefined;
      if (request !== seq || !isCurrentSession(session)) return;
      if (row && (!item || !canRead() || !responseMatches(item, row))) {
        forgetRecord('款号资料已变化或当前无权查看，请重新打开核对。');
        return;
      }
      if (creating && !canCreateItem(user, initial)) return forgetRecord('新建权限已变化，请重新打开核对。');
      fill(item, copying);
      await nextTick();
      if (request !== seq || !isCurrentSession(session)) return;
      if (notifyOpen && item?.id && design.callable('详情', 'click')) void design.runHook('详情', [item.id]);
      panel.value?.resetChanges();
      // 列表和跨模块链接按本次读取的阶段定位。复制、内建子款和未授权字段不改变入口。
      if (!copying && item && !item.ownerSetId && stages.value.length && typeof item.designFlag === 'boolean') return item.designFlag;
    } catch (error) {
      if (request === seq && isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (request === seq) loading.value = false;
    }
  }
  function invalid(section: string, reason: string) {
    tab.value = section;
    message.warning(reason);
    return false;
  }
  function validate() {
    const d = draft.value;
    for (const group of ['measurements', 'crafts'] as const) {
      if (technicalGroupLocked(original.value, group, view) && draftValue(d[group]) !== draftValue(original.value?.[group] ?? [])) {
        if (!view(group)) return invalid('base', '明细权限已变化，请重新核对款号');
        return invalid(group === 'crafts' ? 'tech' : group, labels[group] + '当前只读，请先核对审核状态');
      }
    }
    for (const key of ['code', 'name'] as const) {
      // 新增时由服务器根据公司级策略处理空款名，不向建档人员开放配置读取权限。
      if (original.value && edit(key) && !d[key]?.trim()) return invalid('base', '请填写' + fieldNames[key]);
    }
    for (const key of ['colors', 'sizes'] as const) {
      if (!edit(key)) continue;
      const label = key === 'colors' ? '款色' : '款码';
      if (d[key].some((row) => !row.code?.trim() || !row.name?.trim())) return invalid('variants', label + '的编码和名称不能为空');
      if (new Set(d[key].map((row) => row.code.trim())).size !== d[key].length) return invalid('variants', label + '编码不能重复');
    }
    if (edit('colors') && d.colors.some((row) => !!row.liningColorCode?.trim() !== !!row.liningColorName?.trim()))
      return invalid('variants', '内胆色号和色名须同时填写或清空');
    if (view('materials') && (edit('materials') || edit('colors') || edit('sizes'))) {
      const issue = materialProblem(d.materials, view('colors') ? d.colors : undefined, view('sizes') ? d.sizes : undefined, original.value?.materials);
      if (issue) {
        invalid('materials', issue.message);
        void nextTick(() => materialPanel.value?.revealRow(issue.index, issue.field));
        return false;
      }
    }
    if (edit('brands') && d.brands.some((row) => !row.brandId)) return invalid('relations', '请选择关联品牌');
    // 未变更的历史客户不参与其他分组的保存校验，实际提交仍由服务端检查。
    if (canEditCustomers.value && d.customers.length && draftValue(d.customers) !== draftValue(original.value?.customers ?? [])) {
      if (d.customers.some((row) => !row.id && !row.customerId)) return invalid('relations', '请选择关联客户');
      const customerIds = d.customers.map((row) => row.customerId).filter(Boolean);
      if (new Set(customerIds).size !== customerIds.length) return invalid('relations', '关联客户不能重复');
      if (user.canViewField('productItemCustomer', 'primaryFlag') && d.customers.filter((row) => row.primaryFlag).length !== 1)
        return invalid('relations', '已选客户须指定且仅指定一个主客户');
    }
    if (original.value) {
      for (const group of ['images', 'attachments'] as const) {
        if (edit(group) && fileEditConflict(original.value, d, group)) {
          return invalid(group, '已审核的' + (group === 'images' ? '款图' : '技术附件') + '不能移除、替换或重排，请先反审核');
        }
      }
    }
    if (edit('parts') && d.parts.some((row) => !row.childItemId && !row.childName?.trim())) return invalid('parts', '内建子款须填写款名');
    return true;
  }
  async function save() {
    if (stale.value || !ready.value || locked.value || sampleSource.value || readonly.value || !allowed() || !isCurrentSession(session)) return;
    if (hasTechChanges.value) {
      message.info('请先保存或放弃尺寸、箱规或用料与包装中的修改');
      return false;
    }
    const operation = beginAction();
    let restored = false;
    try {
      // 仅更新扩展字段时，旧资料里未维护的客户或款色不参与本次变更。
      const onlyExtensions = original.value && draftValue(draft.value) === baseline.value;
      if (!onlyExtensions && !validate()) return;
      const requiredKey = !onlyExtensions && missingMainField(design.schema.value?.appearance, draft.value, original.value, (key) => view(key) && writable(key));
      if (requiredKey) {
        locate(requiredKey);
        message.warning('请填写' + fieldNames[requiredKey as keyof typeof fieldNames]);
        return;
      }
      const issue = !onlyExtensions && mainViolation(design.schema.value?.appearance, draft.value, original.value, (key) => view(key) && writable(key));
      if (issue) {
        locate(issue.key);
        return message.warning((fieldNames[issue.key as keyof typeof fieldNames] ?? issue.key) + '，' + issue.message);
      }
      const invalidRow=rowColumns.missing(draft.value,original.value,writable);
      if (invalidRow) {
        locate(invalidRow.group);
        if (invalidRow.group === 'materials') {
          await nextTick();
          void materialPanel.value?.revealRow(invalidRow.index, invalidRow.code);
        } else if (['measurements', 'crafts', 'operations'].includes(invalidRow.group)) {
          await nextTick();
          for (const panel of technicalPanels.value) void panel.revealRow(invalidRow.group, invalidRow.index, invalidRow.code);
        }
        return message.warning(invalidRow.message);
      }
      const missing = fieldIssue(design.fields.value, design.values.value, design.initial.value, design.creating.value);
      if (missing) {
        locate(missing.field.anchor);
        message.warning(missing.message);
        return;
      }
      const input = onlyExtensions ? {} as ReturnType<typeof buildItemInput>
        : buildItemInput(draft.value, original.value, writable, user.hasPermission('product:item:status'),rowColumns.prepare);
      if (Object.keys(design.patch.value).length) {
        input.extensions = design.patch.value;
        if (original.value) Object.assign(input,identity(original.value));
      }
      if (!Object.keys(input).length) {
        message.info('没有需要保存的变更');
        return;
      }
      const config = design.actionConfig();
      const record = original.value;
      const options = config ? [config] as const : [] as const;
      let target: Target;
      if (record) {
        if (record.approvedFlag) await itemApi.force(input, ...options);
        else await itemApi.update(input, ...options);
        target = identity(record);
      } else {
        const flag = creatingDesign.value;
        const result = await itemApi.create(flag === undefined ? input : { ...input, initialDesignFlag: flag }, ...options);
        target = { id: result?.data, expectedDesignFlag: flag };
      }
      if (!operation.current() || original.value !== record) return false;
      emit('reloadList', returnSet.value || target.id);
      restored = await reread(target, operation.current);
      if (!restored) return false;
      message.success(routePanel.value?.hasUnsavedChanges() ? '款号已保存，款工艺路线的修改仍待保存' : '款号已保存');
      return true;
    } catch (error) {
      if (operation.current()) writeFailed(error);
      return false;
    } finally {
      await operation.finish(restored);
    }
  }
  const baseline = ref('');
  const dirty = computed(() => open.value && ready.value && !readonly.value && (draftValue(draft.value) !== baseline.value || !!Object.keys(design.patch.value).length));
  defineExpose({ showModal, close, open, busy, dirty, locked, beforeLeave, resolveRequirement });
  import { provideRowSheet } from '/@/components/business/design/row-columns';
  provideRowSheet(()=>draft.value, key=>!locked.value && !stale.value && !readonly.value && writable(key),()=>original.value);
</script>
<style scoped>
  .review-subject { overflow-wrap: anywhere; }
  .review-button[tabindex] { cursor: not-allowed; }
  .review-button[tabindex] > button { pointer-events: none; }
  .item-stage {
    color: var(--di-danger, #d32029);
    font-weight: 700;
    white-space: nowrap;
  }
  .item-editor {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap);
  }
  .item-overview-card {
    container: overview / inline-size;
  }
  .item-profile {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
  }
  .narrow-links {display:none;}
  @container (max-width: 679px) {
    .narrow-links:not(:empty) {display:flex; flex-wrap:wrap;gap:8px;margin-bottom:12px;}
  }
  /* 单栏时在宽表页签编辑款色款码，保留同一份组件和草稿。 */
  @container (max-width: 679px) {
    .item-editor :deep(.archive-columns > [data-change-field="sizes"]),
    .item-editor :deep(.archive-columns > [data-change-field="colors"]) {
      display: none;
    }
  }
  .item-editor :deep(.archive-columns > [data-change-field="sizes"]) {
    order: -1;
  }
  .item-editor :deep(.archive-columns > .ant-card:first-child:not([data-change-field])) {
    order: -2;
  }
  .item-editor :deep([data-change-field]) {
    scroll-margin-top: 60px;
  }
  .item-tabs :deep(.ant-alert + .ant-form) {
    margin-block-start: var(--record-section-gap);
  }
  .photo-host { padding: 16px 6px; }
  .item-tabs :deep(.ant-tabs-tabpane) {
    min-width: 0;
  }
  .item-tabs :deep(> .ant-tabs-nav) {
    position: sticky;
    top: -16px;
    @media (max-width: 540px) {
      top: -8px;
    }
    z-index: 5;
    background: var(--record-panel-bg);
    margin-bottom: 10px;
  }
  .item-tabs :deep(.ant-tabs-tab) {
    padding: 10px 0;
  }
  .item-editor :deep(:not(.archive-columns) > .ant-card + .ant-card) {
    margin-block-start: var(--record-section-gap);
  }
  .item-editor :deep(.ant-form-item) {
    margin-bottom: 12px;
  }
  .item-editor :deep(.denied) {
    color: var(--di-danger);
    font-size: 12px;
  }
  .item-editor :deep(.ant-card-head) {
    flex-wrap: wrap;
    padding-block: 8px;
  }
  .item-editor :deep(.ant-card-head-title) {
    flex: 0 0 auto;
    padding: 0;
  }
  .item-editor :deep(.ant-card-extra) {
    min-width: 0;
    max-width: 100%;
    padding: 0;
  }
  .item-editor :deep(.ant-card-extra .ant-space) {
    max-width: 100%;
  }
  .item-editor :deep(.ant-card-head-wrapper) {
    flex-wrap: wrap;
    padding: 0;
    gap: 8px;
  }
  .source-list { width: 100%; }
  .source-items { display: grid; gap: 8px; max-height: 36vh; overflow: auto; }
  .sample-reference { display: block; overflow-wrap: anywhere; color: var(--ant-color-text-secondary); }
</style>
