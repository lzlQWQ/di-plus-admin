<template>
  <RecordPanel
    page
    ref="panel"
    :open="open"
    :title="title"
    :busy="locked"
    :navigation="original && !returnSet ? navigation : undefined"
    :dirty="dirty"
    :draft="draft"
    :change-labels="labels"
    :tracking-ready="ready"
    :before-close="beforeClosePanel"
    :save-changes="readonly || stale || !allowed() ? undefined : save"
    @locate-change="locate"
    @close="close"
  >
    <template v-if="returnSet" #extra>
      <a-button :disabled="locked" @click="backToSet">返回套装</a-button>
    </template>
    <a-spin :spinning="loading">
      <div v-if="ready" ref="editor" class="item-editor">
        <a-alert v-if="stale" type="warning" show-icon message="记录已变化或保存结果未知。请核对修改，关闭后重新查询，避免重复提交。" />
        <a-alert v-else-if="editNotice" type="info" show-icon :message="editNotice" />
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
              <ItemFields section="base" v-model="draft" :readonly="readonly || locked || stale">
                <template #adjacent>
                  <Teleport :disabled="tab !== 'variants' || !variantHost" :to="variantHost || 'body'">
                    <ItemVariants :blocked="dirty || stale || locked" :compact="tab !== 'variants'" @expand="toggleVariants" v-model="draft" :original="original" :readonly="readonly || busy || stale" @pending="pendingPhoto" />
                  </Teleport>
                  <a-card v-if="view('images') || original" class="item-overview-card" size="small" title="款号概览">
                    <ItemOverview :photo-host="tab === 'images' ? photoHost : undefined" v-model="draft" :readonly="readonly || busy || stale" :existing="!!original" @pending="pendingPhoto" />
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
              :item="original"
              :colors="draft.colors"
              :sku-drafts="draft.skus"
              :editable="!readonly && !locked && !stale && writable('skus')"
              :blocked="dirty || stale || busy || !!uploads"
              @navigate="navigate"
              @refresh="refresh"
            />
          </a-tab-pane>
          <a-tab-pane v-if="view('materials')" key="materials" :tab="'面辅料（' + draft.materials.length + '）'">
            <a-alert v-if="original?.ownerSetId" type="info" show-icon message="按一件子款填写单耗，色码以本子款为准。整套共用的物料请在套装主档填写，避免重复计入。" />
            <StyleMaterials
              ref="materialPanel"
              :colors="draft.colors"
              :sizes="draft.sizes"
              v-model="draft.materials"
              :confirmation-blocked="!original || locked || stale || dirty || original.disabledFlag === true"
              @confirm-material="confirmMaterial"
              :readonly="readonly || locked || stale || !edit('materials')"
            />
          </a-tab-pane>
          <a-tab-pane v-if="view('factories') && canReference('factory')" key="factories" :tab="'指定加工厂（' + draft.factories.length + '）'">
            <section data-change-field="factories" class="factory-panel">
              <RowSettings group="factories" />
              <div v-if="factoryEditable && draft.factories.length < 200" class="factory-picker">
                <PartnerSelect
                  :key="selectedFactories.join(',')"
                  kind="factory"
                  placeholder="搜索编码或名称，选择后添加"
                  :exclude="selectedFactories"
                  @pick="addFactory"
                />
              </div>
              <a-empty v-if="!draft.factories.length" description="尚未指定加工厂" />
              <div v-for="(row, index) in draft.factories" :key="row.factoryId" class="factory-row">
                <strong>{{ row.factoryCode }} · {{ row.factoryName }}</strong>
                <label>工厂款号<a-input v-model:value="row.factoryItemCode" :disabled="!factoryEditable" :maxlength="64" placeholder="选填" /></label>
                <a-button v-if="factoryEditable" type="link" danger @click="draft.factories.splice(index, 1)">移除</a-button>
      <RowFields group="factories" :row="row" :editable="factoryEditable" />
              </div>
            </section>
          </a-tab-pane>
          <a-tab-pane v-for="section in fieldSections" :key="section.key" :tab="section.title">
            <a-form class="item-profile" layout="vertical" @submit.prevent>
              <ItemFields v-model="draft" :section="section.key" :readonly="readonly || locked || stale" />
            </a-form>
          </a-tab-pane>
          <a-tab-pane v-if="view('brands') || canViewCustomers" key="relations" tab="品牌与客户">
            <ItemRelations v-model="draft" :readonly="readonly || locked || stale" />
          </a-tab-pane>
          <a-tab-pane v-if="view('parts') && (draft.setFlag || draft.parts.length)" key="parts" tab="套装组成">
            <SetParts v-model="draft" :readonly="readonly || locked || stale || !!original?.partsApprovedFlag" />
            <SuitComparison v-if="original && tab === 'parts'" :item="original" :draft-parts="draft.parts" :blocked="locked || stale" @navigate="navigate" />
          </a-tab-pane>
          <a-tab-pane v-if="view('images')" key="images" tab="款图">
            <div ref="photoHost" class="photo-host"></div>
          </a-tab-pane>
          <a-tab-pane v-for="section in techSections" :key="section.key" :tab="section.title">
            <ItemTechnical ref="technicalPanels" :fields="section.fields" v-model="draft" :readonly="readonly || busy || stale || (section.key === 'attachments' && !!original?.attachmentsApprovedFlag)" @pending="pendingPhoto" />
          </a-tab-pane>
          <a-tab-pane v-if="original && !original.ownerSetId && measureVisible()" key="measure" tab="尺寸与充绒">
            <ItemMeasure ref="measurePanel" :key="original.id" :item="original" :blocked="dirty || stale || busy || !!uploads" />
          </a-tab-pane>
          <a-tab-pane v-if="original && !original.ownerSetId && packingVisible()" key="packing" tab="箱规">
            <ItemPacking ref="packingPanel" :key="original.id" :item="original" :blocked="dirty || stale || busy || !!uploads" />
          </a-tab-pane>
          <a-tab-pane v-if="original && !original.ownerSetId && techVisible()" key="usageAndPack" tab="用料与包装">
            <ItemTech ref="techPanel" :key="original.id" :item="original" :blocked="dirty || stale || busy || !!uploads" />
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
      <a-result v-else-if="!loading" status="warning" title="款号资料已变更或无法加载，请重新打开核对" />
    </a-spin>
    <a-modal :open="!!sampleSource" title="回拷已审样单用料" :confirm-loading="busy" :ok-button-props="{disabled: !sampleLines.length || sampleLines.length > 200}"
      :mask-closable="false" ok-text="回拷并保存款号" @cancel="sampleSource = undefined" @ok="copySample">
      <a-space direction="vertical" class="source-list">
        <span>选择要带入当前款号的用料，保存后按款号规则处理确认和分码。</span>
        <a-checkbox :checked="sampleLines.length === sampleSource?.options.length" :indeterminate="!!sampleLines.length && sampleLines.length !== sampleSource?.options.length"
          @change="toggleSampleLines">全选（已选 {{ sampleLines.length }} 行）</a-checkbox>
        <a-checkbox-group v-model:value="sampleLines" class="source-items">
          <a-checkbox v-for="option in sampleSource?.options" :key="option.value" :value="option.value">{{ option.label }}</a-checkbox>
        </a-checkbox-group>
        <a-checkbox v-model:checked="replaceExisting">覆盖同物料、同规格、同部位行的单耗、损耗和备注</a-checkbox>
        <a-checkbox v-model:checked="clearLoss">清空本次回拷的损耗率</a-checkbox>
      </a-space>
    </a-modal>
    <template #footer="{ close: requestClose }">
      <a-space v-if="review" wrap>
        <a-tag :color="review.approved ? 'green' : 'default'">{{ review.title }}{{ review.approved ? '已审核' : '待审核' }}</a-tag>
        <a-button v-if="review.permitted" :disabled="locked || stale || dirty || original?.disabledFlag || !review.count"
          :data-design-button="review.label" @click="reviewSection">{{ review.label }}</a-button>
      </a-space>
      <a-space>
        <a-button :disabled="locked" @click="requestClose()">关闭</a-button>
        <a-button
          v-if="ready && !readonly && allowed()"
          type="primary"
          :loading="busy"
          :disabled="locked || stale || (!!original && !dirty)"
          data-design-button="保存"
          @click="save"
          >{{ original?.approvedFlag ? '强制修改已审款号' : '保存' }}</a-button
        >
        <DesignTools :snapshot="() => JSON.stringify(draft)" v-if="ready" :anchors="anchors" :id="original?.id" :disabled="dirty || stale || locked || hasTechChanges" />
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { mainViolation } from '/@/components/business/design/value-rule';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';

  import DesignTools from '/@/components/business/design/design-tools.vue';
  import { fieldIssue, useDesign } from '/@/components/business/design/page-design';
  import { missingRequired as missingMainField } from '/@/components/business/design/required-fields';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { archiveSummaryFields } from '/@/components/business/archive-summary';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { computed, nextTick, ref, shallowRef, toRaw } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import SampleList from '/@/components/business/sample/list.vue';
  import { sampleApi, type DocumentRow } from '/@/api/business/sample/sample-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { buildItemInput, identity, draftOf, fieldNames, type Item, type Draft, type Identity, type ItemFactory } from '/@/api/business/product/item/item-model';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import ItemOverview from './components/item-overview.vue';
  import ItemSkus from './detail.vue';
  import { itemGroups, extraSections, technicalSections, sectionOf } from './components/item-sections';
  import ItemFields from './components/item-fields.vue';
  import ItemVariants from './components/item-variants.vue';
  import ItemRelations from './components/item-relations.vue';
  import { copyDraft, materialProblem } from '/@/api/business/product/item/item-model';
  import ItemTechnical from './components/item-technical.vue';
  import ItemMeasure, { measureVisible } from './components/item-measure.vue';
  import ItemPacking, { packingVisible } from './components/item-packing.vue';
  import ItemTech, { techVisible } from './components/item-tech.vue';
  import ArchiveUsage from '/@/components/business/product/archive-usage.vue';
  import { canReadUsage } from '/@/components/business/product/usage';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { canReference } from '/@/components/business/partner/reference';
  import StyleMaterials from '/@/views/business/product/item/components/style-materials.vue';
  import SetParts from './components/set-parts.vue';
  import SuitComparison from './components/suit-comparison.vue';
  import ItemRoutePanel from '/@/views/business/product/item-route/components/item-route-panel.vue';

  const emit = defineEmits<{ reloadList: [] }>();
  defineProps<{ navigation?: RecordNavigation }>();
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
  const writable = (key: string, resource = 'productItem') =>
    resource === 'productItem' && key === 'customers' ? canEditCustomers.value : edit(key, resource);
  const original = shallowRef<Item>();
  const summary = computed(() => original.value ? archiveSummaryFields(original.value, view, user.administratorFlag) : []);
  const draft = ref<Draft>(draftOf());
  const open = ref(false);
  const ready = ref(false);
  const loading = ref(false);
  const busy = ref(false);
  const panel = ref<InstanceType<typeof RecordPanel>>();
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
  const locked = computed(() => !!uploads.value || busy.value || !!specs.value?.locked || sampleOpen.value || techPanels().some((child) => child?.saving));
  const stale = ref(false);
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
  const readonly = computed(() => !allowed() || (!design.writable.value && !Object.keys(labels).some((key) => writable(key))));
  const linkedSheets = computed(() => {
    if (!original.value || original.value.ownerSetId || !view('code') || !view('name') || !user.hasPermission('product:item:query')) return [];
    return (['quote', 'order'] as const).filter(kind =>
      user.hasPermission('sample:' + kind + ':query') && user.canViewField(kind === 'quote' ? 'sampleQuote' : 'sampleOrder', 'styleId'));
  });
  const canCopySample = computed(() => original.value && !original.value.ownerSetId && !original.value.disabledFlag &&
    !original.value.approvedFlag && !original.value.quoteSubmittedFlag &&
    view('materials') && edit('materials') && user.hasPermission('product:item:importSample') && user.hasPermission('product:item:update') &&
    user.hasPermission('sample:order:query') && ['styleId', 'materials', 'status', 'materialId', 'spec', 'quantity', 'usageName', 'lossRate', 'lineRemark']
      .every((key) => user.canViewField('sampleOrder', key)));
  const sampleSource = shallowRef<{ target: Item; id: string; version: number; options: { value: string; label: string }[] }>();
  const sampleLines = ref<string[]>([]);
  const replaceExisting = ref(false);
  const clearLoss = ref(false);
  function toggleSampleLines() {
    const options = sampleSource.value?.options || [];
    sampleLines.value = options.length === sampleLines.value.length ? [] : options.map((row) => row.value);
  }
  async function previewSample(source: DocumentRow) {
    const current = original.value;
    const request = captureSession();
    if (!current || !source.id || !canCopySample.value || locked.value || dirty.value || stale.value) return;
    busy.value = true;
    try {
      const { data } = await sampleApi('order').detail(source.id);
      if (!isCurrentSession(request) || current !== original.value || !open.value || !canCopySample.value) return;
      if (data.id !== source.id || data.styleId !== current.id || data.status !== 'APPROVED' || data.version == null || data.version !== source.version) {
        message.warning('样单已变化或不属于当前款号，请重新选择');
        return;
      }
      const options = Array.isArray(data.materials) ? data.materials.flatMap((row, index) =>
        row.id && row.materialId && row.quantity != null
          ? [{ value: String(row.id), label: [index + 1, row.materialName, row.spec, row.usageName, '用量 ' + row.quantity,
            row.lossRate != null && '损耗 ' + row.lossRate + '%', row.lineRemark].filter(Boolean).join(' · ') }] : []) : [];
      if (!options.length) return message.info('此样单没有可回拷的用料');
      sampleSource.value = { target: current, id: source.id, version: data.version, options };
      sampleLines.value = [];
      replaceExisting.value = false;
      clearLoss.value = false;
    } catch (error) {
      if (isCurrentSession(request) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      busy.value = false;
    }
  }
  async function copySample() {
    const selected = sampleSource.value;
    if (!selected || !canCopySample.value || selected.target !== original.value || !sampleLines.value.length || sampleLines.value.length > 200) return;
    const lineIds = [...sampleLines.value];
    sampleSource.value = undefined;
    await changeState((row) => itemApi.copySample({ id: row.id, version: row.version, sampleId: selected.id, sampleVersion: selected.version,
      lineIds, replaceExisting: replaceExisting.value, clearLoss: clearLoss.value }), '样单用料已回拷');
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
  async function leaveTech() {
    for (const child of techPanels()) {
      if (child?.saving || (child?.hasUnsavedChanges() && !(await child.requestClose()))) return false;
    }
    return true;
  }
  async function beforeClosePanel() {
    if (!(await leaveTech())) return false;
    if (routePanel.value?.hasUnsavedChanges()) {
      return await routePanel.value.requestClose();
    }
    return true;
  }
  async function beforeLeave() {
    if (locked.value) return false;
    if (!(await leaveTech())) return false;
    if (routePanel.value?.hasUnsavedChanges()) {
      const ok = await routePanel.value.requestClose();
      if (!ok) return false;
    }
    if (!dirty.value) return true;
    return (await panel.value?.requestClose()) ?? false;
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
    const group = tab.value;
    const row = original.value;
    if ((group !== 'images' && group !== 'parts' && group !== 'attachments') || !row || !view(group)) return;
    const flag = `${group}ApprovedFlag` as const;
    if (!view(flag) || row[flag] == null) return;
    const approved = row[flag];
    const title = ({ images: '款图', parts: '套装组成', attachments: '技术附件' })[group];
    const command = `${group}${approved ? 'Revoke' : 'Approve'}` as const;
    const label = title + (approved ? '撤审' : '审核');
    return { title, approved, command, label, count: row[group]?.length, permitted: edit(group) &&
      user.hasPermission('product:item:query') && user.hasPermission('product:item:' + command) };
  });
  async function reviewSection() {
    const target = review.value;
    if (target?.permitted && target.count) await changeState((row) => itemApi[target.command](identity(row)), target.label + '成功');
  }
  async function confirmMaterial(lineIds: string[], confirm: boolean, reviewing = false) {
    if (!lineIds.length) return;
    const command = reviewing ? (confirm ? itemApi.materialApprove : itemApi.materialRevoke)
      : (confirm ? itemApi.confirmMaterial : itemApi.unconfirmMaterial);
    await changeState((row) => command(row, lineIds),
      reviewing ? (confirm ? '用料已审核' : '用料已撤审') : (confirm ? '用料已确认' : '已撤回用料确认'));
  }
  async function changeState(action: (row: Item) => Promise<unknown>, success: string) {
    const current = original.value;
    if (!current || current.disabledFlag || dirty.value || locked.value || stale.value || !isCurrentSession(session)) return;
    busy.value = true;
    try {
      await action(current);
      if (!isCurrentSession(session) || current !== original.value) return;
      message.success(success);
      busy.value = false;
      await refresh();
    } catch (error) {
      if (!isCurrentSession(session) || isStaleSessionError(error)) return;
      const { code } = readSaveFailure(error);
      if (!code || code === 30038 || code === 30004) stale.value = true;
      errorReporter.captureError(error);
    } finally {
      busy.value = false;
    }
  }
  async function refresh() {
    if (!original.value || dirty.value) return;
    const current = original.value.id;
    const active = tab.value;
    const origin = fromSet.value;
    emit('reloadList');
    await showModal(original.value);
    if (ready.value && current === original.value?.id) {
      fromSet.value = origin;
      if (['skus', 'materials', 'parts', 'images', 'attachments'].includes(active) && view(active)) tab.value = active;
    }
  }
  const factoryEditable = computed(() => !readonly.value && !locked.value && !stale.value && edit('factories'));
  const selectedFactories = computed(() => draft.value.factories.map(row => row.factoryId));
  function addFactory(row?: { id: ItemFactory['factoryId']; code?: string; name: string }) {
    if (!row || !factoryEditable.value || draft.value.factories.length >= 200 || selectedFactories.value.includes(row.id)) return;
    draft.value.factories.push({ factoryId: row.id, factoryCode: row.code, factoryName: row.name });
  }
  const tab = ref('base');
  const title = computed(() =>
    !ready.value ? '款号档案' : !original.value ? '新建款号' : '款号档案' + (view('code') && original.value.code ? ' · ' + original.value.code : '')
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
    if (row.quoteSubmittedFlag) return '报价正在送审，请先撤回送审再修改款号。';
    if (row.approvedFlag) {
      if (row.ownerSetId || row.disabledFlag) return '已审核的内建款或停用款不能强制修改。';
      if (!user.hasPermission('product:item:force')) return '款号已审核，请先撤审再修改。';
    }
    return view('code') && edit('code') && view('skus') && row.skus?.length
      ? '已生成规格，类型、品牌规则和尺码组已锁定。更正款号保留原条码和历史单据快照。默认价格保存后可更新未审核规格。'
      : '';
  });
  function allowed() {
    return original.value
      ? user.hasPermission('product:item:query') && user.hasPermission('product:item:update')
          && !original.value.quoteSubmittedFlag && (!original.value.approvedFlag || (
            !original.value.ownerSetId && !original.value.disabledFlag && user.hasPermission('product:item:force')
          ))
      : user.hasPermission('product:item:add');
  }
  function close() {
    if (busy.value) return;
    ++seq;
    open.value = false;
    ready.value = false;
    draft.value = draftOf();
    original.value = undefined;
    sampleSource.value = undefined;
    fromSet.value = undefined;
  }
  async function showModal(row?: Pick<Identity, 'id' | 'ownerSetId'>, copying = false,notifyOpen=false) {
    if (locked.value || (row && !user.hasPermission('product:item:query'))) return;
    if (!row || copying) {
      if (!user.hasPermission('product:item:add')) return;
      const missing = (['name'] as const).filter((key) => !edit(key)).map((key) => fieldNames[key]);
      if (missing.length) {
        message.warning('缺少必填字段修改权：' + missing.join('、'));
        return;
      }
    }
    session = captureSession();
    const request = ++seq;
    open.value = true;
    stale.value = false;
    ready.value = false;
    loading.value = !!row;
    sampleSource.value = undefined;
    fromSet.value = undefined;
    tab.value = 'base';
    try {
      const item = row ? (await itemApi.detail(row.id, row.ownerSetId)).data : undefined;
      if (request !== seq || !isCurrentSession(session)) return;
      original.value = copying ? undefined : item;
      design.reset(item, !original.value);
      draft.value = copying && item ? copyDraft(item, writable) : draftOf(structuredClone(item));
      if (copying) rowColumns.resetCopy(draft.value,rowGroups);
      baseline.value = draftValue(toRaw(draft.value));
      ready.value = true;
      await nextTick();
      if(notifyOpen&&item?.id&&request===seq&&design.callable('详情','click'))void design.runHook('详情',[item.id]);
      if (request === seq) panel.value?.resetChanges();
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
    if (edit('parts') && d.parts.some((row) => !row.childItemId && !row.childName?.trim())) return invalid('parts', '内建子款须填写款名');
    return true;
  }
  async function save() {
    if (stale.value || !ready.value || locked.value || readonly.value || !allowed() || !isCurrentSession(session)) return;
    if (hasTechChanges.value) {
      message.info('请先保存或放弃尺寸、箱规或用料与包装中的修改');
      return false;
    }
    busy.value = true;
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
      const config=design.actionConfig();
      if (original.value?.approvedFlag) await itemApi.force(input, ...(config ? [config] as const : []));
      else if (original.value) await itemApi.update(input,...(config?[config] as const:[]));
      else await itemApi.create(input,...(config?[config] as const:[]));
      if (!isCurrentSession(session)) return;
      emit('reloadList');
      if (original.value && routePanel.value?.hasUnsavedChanges()) {
        // 款工艺路线仍有未保存草稿时，仅刷新款号主档基线并保留窗口打开
        const refreshed = (await itemApi.detail(original.value.id, original.value.ownerSetId)).data;
        if (!isCurrentSession(session)) return;
        original.value = refreshed;
        design.reset(refreshed, false);
        draft.value = draftOf(structuredClone(refreshed));
        baseline.value = draftValue(toRaw(draft.value));
        await nextTick();
        panel.value?.resetChanges();
        message.success('款号已保存，款工艺路线尚有未保存修改，已为您保留当前窗口');
        return;
      }
      message.success('款号已保存');
      const origin = fromSet.value;
      if (origin) {
        busy.value = false;
        await showModal({ id: origin.id });
        if (ready.value && original.value?.id === origin.id && view(origin.section)) tab.value = origin.section;
        return;
      }
      open.value = false;
      ready.value = false;
    } catch (error) {
      if (!isCurrentSession(session) || isStaleSessionError(error)) return;
      const { code } = readSaveFailure(error);
      if (code === 30038 || code === 30004 || !code) {
        stale.value = true;
        emit('reloadList');
      }
      errorReporter.captureError(error);
    } finally {
      busy.value = false;
    }
  }
  const baseline = ref('');
  const dirty = computed(() => open.value && ready.value && !readonly.value && (draftValue(draft.value) !== baseline.value || !!Object.keys(design.patch.value).length));
  defineExpose({ showModal, close, open, busy, dirty, locked, beforeLeave });
  import { provideRowSheet } from '/@/components/business/design/row-columns';
  provideRowSheet(()=>draft.value, key=>!locked.value && !stale.value && !readonly.value && writable(key),()=>original.value);
</script>
<style scoped>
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
  .factory-panel {
    display: grid;
    gap: 12px;
  }
  .factory-picker {
    width: min(100%, 360px);
  }
  .factory-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    padding: 10px 0;
    border-bottom: 1px solid var(--ant-color-border-secondary);
  }
  .factory-row strong {
    flex: 1 1 220px;
    overflow-wrap: anywhere;
  }
  .factory-row label {
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
    flex: 1 1 240px;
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
</style>
