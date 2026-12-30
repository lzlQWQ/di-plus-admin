<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :title="title"
    :busy="busy"
    :navigation="doc && !blocked ? navigation : undefined"
    :draft="tracked"
    :dirty="doc || blocked ? false : undefined"
    :tracking-ready="!loading && ready"
    :change-labels="labels"
    :save-changes="canSave ? save : undefined"
    @close="invalidate"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <div v-if="isOpen && ready && (doc || !blocked)" class="sections">
        <RecordSection class="block" :class="{ folded: doc && collapsed }" title="询价需求">
          <template #meta>
            <a-tag v-if="view('status') && doc?.status">{{ SRM_BID_STATUS_ENUM[doc.status]?.desc }}</a-tag>
            <a-tag v-if="view('urgent') && doc?.urgent" color="warning">6 小时内截止</a-tag>
            <dl v-if="doc && collapsed" class="overview">
              <div v-for="key in ['sampleNo', 'teamName', 'designerName'].filter(view)" :key="key">
                <dt>{{ labels[key] }}</dt>
                <dd>{{ text(doc, key) }}</dd>
              </div>
            </dl>
            <a-button v-if="doc" type="link" :aria-expanded="!collapsed" @click="collapsed = !collapsed">{{
              collapsed ? '展开需求' : '收起需求'
            }}</a-button>
          </template>
          <ReferenceValues
            v-if="doc?.sampleId && view('sampleId')" source="sampleOrder" label="样品订单" :id="doc.sampleId"
            :enabled="!loading && view('sampleId')" inline
          />
          <div v-show="!collapsed">
            <a-form v-if="!doc" layout="vertical" :model="draft" class="grid" :disabled="busy">
              <a-form-item v-if="view('sampleId')" label="样品订单" name="sampleId" required class="wide">
                <a-button :disabled="!create('sampleId') || busy" @click="samplePicker = true">{{ sampleLabel || '选择已审核的样品订单' }}</a-button>
                <ReferenceValues
                  v-if="draft.sampleId" source="sampleOrder" label="样品订单" :id="draft.sampleId"
                  :enabled="!loading && view('sampleId')" inline
                />
              </a-form-item>
              <a-form-item v-if="view('designerId')" name="designerId" label="设计师" required>
                <CommonSelect v-if="create('designerId')" v-model:value="draft.designerId" type="user" :disabled="busy" />
              </a-form-item>
              <a-form-item v-if="view('teamName')" name="teamName" label="组别" required
                ><a-input v-model:value.trim="draft.teamName" :maxlength="100" placeholder="填写需求组别"
              /></a-form-item>
              <a-form-item v-if="view('processNo')" name="processNo" label="工序序号" required
                ><a-input v-model:value.trim="draft.processNo" :maxlength="60" placeholder="填写样单上的工序序号"
              /></a-form-item>
              <a-form-item v-if="view('deadline')" name="deadline" label="报价截止" required
                ><a-date-picker v-model:value="draft.deadline" show-time value-format="YYYY-MM-DD HH:mm:ss" placeholder="选择报价截止时间"
              /></a-form-item>
              <a-form-item v-if="view('needSample')" name="needSample" label="需要出样" required
                ><BooleanSelect v-model:value="draft.needSample" :disabled="busy" @change="draft.sampleDate = undefined"
              /></a-form-item>
              <a-form-item v-if="draft.needSample && view('sampleDate')" name="sampleDate" label="需样日" required
                ><a-date-picker v-model:value="draft.sampleDate" :disabled="!create('sampleDate')" value-format="YYYY-MM-DD" /><span
                  v-if="!create('sampleDate')"
                  class="denied"
                  >【无新增权限】</span
                ></a-form-item
              >
              <div v-if="draft.needSample && !view('sampleDate')" class="wide denied">需要出样时必须填写需样日，请联系管理员开通相应权限。</div>
              <a-form-item v-if="view('description')" name="description" label="需求说明" class="wide"
                ><a-textarea v-model:value="draft.description" :disabled="!create('description')" :maxlength="500" :rows="2" /><span
                  v-if="!create('description')"
                  class="denied"
                  >【无新增权限】</span
                ></a-form-item
              >
            </a-form>
            <dl v-else class="grid">
              <div v-for="key in headKeys.filter(view)" :key="key" :class="{ wide: key === 'description' }">
                <dt>{{ labels[key] }}</dt>
                <dd>{{ text(doc, key) }}</dd>
              </div>
            </dl>
            <InlineFields :projection-only="referenceOnly" :disabled="!!doc || busy || !canSave" :unsaved="panel?.dirty" />
          </div>
        </RecordSection>
        <RecordSection v-if="view('lines')" class="block" title="需求明细" :hint="lineHint">
          <DemandGrid
            ref="grid"
            v-model:selected="selected"
            :rows="displayLines"
            :doc-id="doc?.id"
            :editable="canSave && create('lines')"
            :busy="busy || !!workflow?.editing"
            :hidden-kinds="hiddenKinds"
            @kind="resetKind"
            @edit-detail="focusDetail"
          >
            <a-button v-if="canSave && create('lines')" :disabled="busy || draft.lines.length >= 200" @click="addLine">新增需求行</a-button>
            <a-button v-if="canSave && create('lines') && draft.lines.length > 1" danger :disabled="busy || !entry" @click="removeLine"
              >删除当前行</a-button
            >
            <RowSettings v-if="!referenceOnly" group="lines" :disabled="busy || !!panel?.dirty" />
          </DemandGrid>
          <div
            v-if="!doc && entry"
            ref="details"
            class="line-details"
            data-change-field="lines"
            @focusin="grid?.hold()"
            @focusout="grid?.release($event)"
          >
            <strong aria-live="polite">{{ selectedLabel }}</strong>
            <a-form layout="vertical" :model="entry" :disabled="busy || !canSave" class="grid">
              <a-form-item v-if="view('categoryId')" name="categoryId" data-demand-field="categoryId" label="供货分类" required class="wide">
                <CategorySelect v-if="entry && create('categoryId')" :value="entry.categoryId" hide-selected :disabled="busy || !canSave" @change="pickCategory" />
              </a-form-item>
              <template v-if="entry?.kind === 'EMBROIDERY' && editableKind('EMBROIDERY')">
                <a-form-item name="part" data-demand-field="part" label="绣花部位" required
                  ><a-input v-model:value.trim="entry.part" :maxlength="128"
                /></a-form-item>
                <a-form-item name="stitches" data-demand-field="stitches" label="针数" required
                  ><a-input-number v-model:value="entry.stitches" :min="1" :precision="0" :max="2147483647"
                /></a-form-item>
                <a-form-item name="artworkId" data-demand-field="artworkId" label="对应图稿" required extra="上传 1 张图片，须小于 10 MB">
                  <a-form-item-rest>
                    <FileUpload
                      :key="entry.key"
                      :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
                      :disabled="busy || !canSave"
                      :default-file-list="entry.artwork ? [entry.artwork] : []"
                      :max-upload-size="1"
                      :max-size="10"
                      accept=".png,.jpg,.jpeg,.webp"
                      list-type="text"
                      @pending="uploading = $event"
                      @change="artwork"
                    />
                  </a-form-item-rest>
                </a-form-item>
              </template>
              <template v-else-if="entry?.kind === 'METAL' && editableKind('METAL')">
                <a-form-item name="spec" data-demand-field="spec" label="规格" required
                  ><a-input v-model:value.trim="entry.spec" :maxlength="128"
                /></a-form-item>
                <a-form-item name="material" data-demand-field="material" label="材质" required
                  ><a-input v-model:value.trim="entry.material" :maxlength="128"
                /></a-form-item>
                <a-form-item name="mold" data-demand-field="mold" label="模具" required
                  ><a-input v-model:value.trim="entry.mold" :maxlength="128"
                /></a-form-item>
              </template>
              <template v-else-if="entry?.kind === 'TRIM' && editableKind('TRIM')">
                <a-form-item name="width" data-demand-field="width" label="宽度" required
                  ><DecimalNumber v-model:value="entry.width" :controls="false" :min="0"
                /></a-form-item>
                <a-form-item name="technique" data-demand-field="technique" label="工艺" required
                  ><a-input v-model:value.trim="entry.technique" :maxlength="128"
                /></a-form-item>
              </template>
            </a-form>
          </div>
        </RecordSection>
        <BidWorkflow
          v-if="doc && (!view('lines') || !displayLines.length || line)"
          ref="workflow"
          :key="selected"
          class="block"
          :doc="doc"
          :reference-only="referenceOnly"
          :line="line"
          :line-label="selectedLabel"
          :disabled="busy || !!blocked || !extra.ready.value || !!extra.problem.value"
          :refresh-document="reload"
          @reload="reload"
          @blocked="uncertain"
        />
      </div>
    </a-spin>
    <template #footer>
      <a-space wrap
        ><a-button :disabled="busy" @click="requestClose">{{ doc || blocked ? '关闭' : '取消' }}</a-button>
        <a-button v-if="canSave" type="primary" :loading="saving" :disabled="busy" @click="save">保存</a-button>
        <HookRows v-if="doc && !referenceOnly" :id="doc.id" :disabled="busy || !!blocked" />
      </a-space>
    </template>
  </RecordPanel>
  <DocumentPicker v-if="samplePicker && create('sampleId')" @cancel="samplePicker = false" @pick="pickSample" />
</template>
<script setup lang="ts">
  import { ref, shallowRef, computed, nextTick, onBeforeUnmount, watch } from 'vue';
  import { readSaved, useSaveReceipt } from '../retained';
  import dayjs from 'dayjs';
  import { message } from 'ant-design-vue';
  import { bidApi } from '/@/api/business/srm/bid/bid-api';
  import type { DirectoryVO } from '/@/api/business/srm/directory/directory-model';
  import { directoryLabel } from '/@/constants/business/srm/directory/directory-const';
  import {
    bidAccess,
    createPayload,
    missingField,
    validateDemand,
    type BidVO,
    type BidLine,
    type Demand,
    type BidAdd,
    type Kind,
  } from '/@/api/business/srm/bid/bid-model';
  import {
    labels,
    requiredHeader,
    requiredLine,
    processFields,
    SRM_BID_STATUS_ENUM,
    SRM_BID_KIND_ENUM,
    lineStates,
  } from '/@/constants/business/srm/bid/bid-const';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { compareNumber } from '/@/lib/decimal';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { fieldIssue } from '/@/components/business/design/page-design';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import HookRows from '/@/components/business/design/hook-rows.vue';
  import CategorySelect from '/@/views/business/srm/directory/components/category-select.vue';
  import DocumentPicker from '/@/views/business/srm/bid/components/document-picker.vue';
  import BidWorkflow from '/@/views/business/srm/bid/components/bid-workflow.vue';
  import DemandGrid from '/@/views/business/srm/bid/components/demand-grid.vue';

  const props = defineProps<{ navigation?: RecordNavigation; referenceOnly?: boolean }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const { view, can, create, missingCreation, editableKind, initialLine } = bidAccess(user);
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields('srmBid'),
    rowFields = useRowColumns(extra.design);
  const doc = shallowRef<BidVO>();
  const grid = shallowRef<InstanceType<typeof DemandGrid>>();
  const details = shallowRef<HTMLElement>();
  const workflow = shallowRef<InstanceType<typeof BidWorkflow>>();
  type NewLine = Demand & { key: string; categoryName?: string };
  const draft = ref<Omit<BidAdd, 'lines'> & { lines: NewLine[] }>({ lines: [] });
  const isOpen = ref(false),
    loading = ref(false),
    saving = ref(false),
    uploading = ref(false),
    ready = ref(false),
    collapsed = ref(false);
  const samplePicker = ref(false),
    sampleLabel = ref(''),
    blocked = ref(''),
    selected = ref('');
  const busy = computed(() => loading.value || saving.value || uploading.value);
  const { capture } = useSaveReceipt(panel, blocked);
  const canSave = computed(() => !props.referenceOnly && isOpen.value && ready.value && !doc.value && !blocked.value && can('add'));
  const tracked = computed(() => (doc.value ? {} : { ...draft.value, extensions: extra.patch.value }));
  const title = computed(() =>
    doc.value ? ['内部询价', view('bidNo') && doc.value.bidNo].filter(Boolean).join(' · ') : loading.value || blocked.value ? '内部询价' : '新建询价需求'
  );
  const hiddenKinds = computed(() => Object.keys(processFields).filter((k) => !editableKind(k as Kind)));
  const headKeys = [
    'sampleNo',
    'styleCode',
    'styleName',
    'designerName',
    'teamName',
    'processNo',
    'needSample',
    'sampleDate',
    'deadline',
    'createByName',
    'createTime',
    'description',
  ];
  const displayLines = computed(() => (doc.value ? (doc.value.lines ?? []).map((row) => ({ ...row, key: row.id })) : draft.value.lines));
  const lineHint = computed(() => {
    if (!doc.value) return '表内填写工艺、数量和单位，选中行后在下方补充分类和工艺参数。保存时提交全部需求行。';
    if (view('status') && doc.value.status === 'VOID') return '整单已作废，以下仅供核对历史记录';
    return displayLines.value.length > 1 ? '选中需求行，在下方查看供方分配、报价和审批。' : undefined;
  });
  const entry = computed(() => draft.value.lines.find((r) => r.key === selected.value));
  const line = computed(() => (view('lines') ? doc.value?.lines?.find((r) => r.id === selected.value) : undefined));
  const selectedLabel = computed(() => {
    if (!view('lines')) return '';
    const index = displayLines.value.findIndex((row) => row.key === selected.value);
    return index < 0 ? '' : lineLabel(displayLines.value[index], index);
  });
  function text(row: object, key: string) {
    const v = Reflect.get(row, key);
    return v == null ? '—' : typeof v === 'boolean' ? (v ? '是' : '否') : v;
  }
  function lineLabel(row: Demand & Partial<BidLine>, index: number) {
    return [
      '第 ' + (index + 1) + ' 行',
      view('kind') && row.kind && SRM_BID_KIND_ENUM[row.kind]?.desc,
      view('lineStatus') && row.lineStatus && lineStates[row.lineStatus],
    ]
      .filter(Boolean)
      .join(' · ');
  }
  function pickSample(id: Id, name: string) {
    if (!create('sampleId') || busy.value) return;
    draft.value.sampleId = id;
    sampleLabel.value = name;
    samplePicker.value = false;
  }
  function artwork(files: UploadPreviewFile[]) {
    if (!canSave.value || !entry.value || entry.value.kind !== 'EMBROIDERY' || !create('artworkId')) return;
    entry.value.artwork = files[0];
    entry.value.artworkId = files[0]?.id;
  }
  function pickCategory(id: Id | Id[] | undefined, choices: DirectoryVO[]) {
    if (busy.value || !canSave.value || !entry.value || !create('categoryId') || Array.isArray(id)) return;
    const choice = choices.find((row) => row.id === id);
    if (id && !choice) return;
    entry.value.categoryId = id;
    entry.value.categoryName = choice && directoryLabel(choice);
  }
  function resetKind(key: string, kind?: Kind) {
    if (busy.value || !canSave.value || !create('kind') || (kind && !editableKind(kind))) return;
    const row = draft.value.lines.find((item) => item.key === key);
    if (!row || row.kind === kind) return;
    selected.value = key;
    if (row.kind) {
      for (const k of [...Object.values(processFields).flat(), 'artwork', 'categoryId', 'categoryName']) Reflect.deleteProperty(row, k);
    }
    row.kind = kind;
  }
  async function focusDetail(field: string) {
    await nextTick();
    const key = field === 'process' && entry.value?.kind ? processFields[entry.value.kind][0] : field;
    const item = details.value?.querySelector?.<HTMLElement>('[data-demand-field="' + key + '"]');
    item?.querySelector<HTMLElement>('input:not([type=file]),button,[role=button]')?.focus({ preventScroll: true });
    (item ?? details.value)?.scrollIntoView?.({ block: 'nearest' });
  }
  let localKey = 0;
  function appendLine() {
    const key = 'draft-' + ++localKey;
    draft.value.lines.push({ key });
    selected.value = key;
  }
  function addLine() {
    if (!canSave.value || busy.value || !create('lines') || draft.value.lines.length >= 200) return;
    appendLine();
    grid.value?.reveal(draft.value.lines.length - 1, 'kind');
  }
  function removeLine() {
    if (!canSave.value || busy.value || !create('lines') || !entry.value || draft.value.lines.length < 2) return;
    const index = draft.value.lines.indexOf(entry.value);
    if (index < 0) return;
    const next = grid.value?.neighborBeforeRemoval() ?? '';
    draft.value.lines.splice(index, 1);
    selected.value = next;
  }
  let token = 0,
    session = captureSession();
  function invalidate() {
    token++;
    isOpen.value = false;
    ready.value = false;
    loading.value = saving.value = uploading.value = false;
    doc.value = undefined;
    draft.value = { lines: [] };
    samplePicker.value = false;
    sampleLabel.value = '';
    selected.value = '';
    blocked.value = '';
  }
  const requestClose = () => panel.value?.requestClose() ?? Promise.resolve(true);
  async function showModal(id?: Id, focus?: Id) {
    if (!can('query') || (!id && (props.referenceOnly || !can('add')))) return;
    if (!id) {
      const missing = missingCreation();
      if (hiddenKinds.value.length === 3) missing.push('至少一种工艺的完整填写权限');
      if (missing.length) return message.warning('缺少新增或来源权限，请核对' + missing.join('、'));
    }
    if (isOpen.value && !focus && !(await requestClose())) return;
    invalidate();
    const seq = ++token;
    session = captureSession();
    isOpen.value = true;
    loading.value = true;
    // 已有单据先显示摘要，给审批和报价留出空间。办理后刷新当前行时保留用户的展开状态。
    if (!focus) collapsed.value = !!id;
    try {
      const record = id ? (await bidApi.detail(id)).data : undefined;
      if (seq !== token || !isCurrentSession(session)) return;
      if (id && record?.id !== id) throw new Error('询价记录已变化');
      doc.value = record;
      if (record) selected.value = initialLine(record, focus) ?? '';
      else appendLine();
      await extra.load(record?.id, record?.version, false, record, !record && can('add'));
      if (seq !== token || !isCurrentSession(session)) return;
      ready.value = true;
    } catch (error) {
      if (seq !== token || !isCurrentSession(session)) return;
      blocked.value = '询价记录读取失败，请关闭后重试';
      errorReporter.captureError(error);
    } finally {
      if (seq === token) loading.value = false;
    }
  }
  // 新单没有服务器行键。只在可见需求唯一匹配时延续选中行，不能用页面序号推测主键。
  function matchLine(record: BidVO, source: Demand) {
    if (!source.kind || !view('lines')) return;
    const keys = [...requiredLine, ...processFields[source.kind]];
    if (!keys.every(view)) return;
    const matches = record.lines?.filter((line) => keys.every((key) => {
      const from = Reflect.get(source, key);
      const to = key === 'artworkId' ? line.artworkId ?? line.artwork?.id : Reflect.get(line, key);
      if (key === 'quantity' || key === 'width') return compareNumber(from, to) === 0;
      return typeof from === 'string' && typeof to === 'string' ? from.trim() === to.trim() : from === to;
    }));
    if (matches?.length === 1) return matches[0].id;
  }
  const active = (seq: number) => seq === token && isOpen.value && isCurrentSession(session);
  async function refreshDocument(seq: number, id: Id, source?: Demand) {
    if (!active(seq) || !can('query')) return false;
    const previous = doc.value;
    const record = await readSaved(id, bidApi.detail, previous?.version);
    if (!record || !active(seq) || !can('query') || (previous && record.version === previous.version)) return false;
    await extra.load(record.id, record.version, false, record, false, true);
    if (!active(seq) || !can('query') || !extra.ready.value || extra.problem.value) return false;
    const focus = source ? matchLine(record, source) : selected.value;
    selected.value = initialLine(record, focus) ?? '';
    doc.value = record;
    draft.value = { lines: [] };
    await nextTick();
    if (!active(seq)) return false;
    if (!workflow.value?.editing) grid.value?.retainSelection?.();
    return true;
  }
  async function reload() {
    const seq = token;
    const id = doc.value?.id;
    if (!id || busy.value || blocked.value || !active(seq)) return false;
    const retain = capture(() => active(seq));
    saving.value = true;
    try {
      emit('reloadList', id);
      return await retain(() => refreshDocument(seq, id), '操作已完成');
    } finally {
      if (seq === token) saving.value = false;
    }
  }
  function uncertain(warning: string) {
    blocked.value = warning;
    emit('reloadList');
  }
  async function save() {
    if (!canSave.value || busy.value || !isCurrentSession(session)) return;
    const seq = token;
    saving.value = true;
    try {
      const data = createPayload(draft.value, create);
      if (data.needSample && !create('sampleDate')) return message.warning('需要出样时必须填写需样日，请联系管理员开通相应权限');
      const issue = missingField(data, [...requiredHeader, ...(data.needSample ? ['sampleDate'] : [])]);
      if (issue) return message.warning(issue);
      if (!data.deadline || !dayjs(data.deadline).isAfter(dayjs())) return message.warning('报价截止时间须晚于当前时间');
      if (!data.lines.length) return message.warning('请至少添加一行需求');
      if (!extra.validate()) return;
      const fields = rowFields.fields('lines');
      for (const [index, detail] of data.lines.entries()) {
        const row = draft.value.lines[index];
        const error = validateDemand(detail);
        const dynamic = !error ? fieldIssue(fields, row.rowExtensions ?? {}, {}, true) : undefined;
        if (error || dynamic) {
          selected.value = row.key;
          const process = detail.kind ? processFields[detail.kind] : [];
          const missing = [...requiredLine, ...process].find((key) => missingField(detail, [key]));
          const key =
            dynamic?.field.code ??
            missing ??
            ((compareNumber(detail.quantity, '0') ?? 0) <= 0 ? 'quantity' : detail.kind === 'TRIM' ? 'width' : 'stitches');
          const below = !dynamic && (key === 'categoryId' || process.includes(key));
          grid.value?.reveal(index, below ? undefined : key);
          if (below) void focusDetail(key);
          return message.warning('第 ' + (index + 1) + ' 行，' + (error ?? dynamic?.message));
        }
        rowFields.patch('lines', row, undefined, detail);
      }
      if (seq !== token || !canSave.value || !isCurrentSession(session)) return;
      const retain = capture(() => active(seq));
      const source = entry.value;
      const id = (await bidApi.add(extra.attach(data), extra.design.actionConfig()))?.data;
      if (!active(seq)) return false;
      message.success('询价需求已保存');
      emit('reloadList', id);
      return await retain(() => refreshDocument(seq, id, source));
    } catch (error) {
      if (seq !== token || !isCurrentSession(session)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) uncertain('请求结果未知，请关闭窗口并刷新核对后再操作');
      else if ([30002, 30005, 30038].includes(code)) uncertain('数据或权限已变化，请关闭后重新查询');
    } finally {
      if (seq === token) saving.value = false;
    }
  }
  // 代录后行状态可能不再匹配当前筛选，先让用户查看报价回执，关闭子窗后再调整选中行。
  watch(() => workflow.value?.editing, (editing, before) => {
    if (before && !editing && !busy.value && !blocked.value && doc.value) grid.value?.retainSelection?.();
  }, { flush: 'post' });
  watch([() => user.fieldPermissions, () => user.permissionVersion, () => user.loginStamp, () => props.referenceOnly], invalidate);
  onBeforeUnmount(invalidate);
  defineExpose({ showModal, isOpen, requestClose, invalidate });
</script>
<style scoped>
  .sections {
    display: grid;
    gap: var(--record-section-gap);
    background: var(--di-canvas);
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  .block {
    padding: var(--record-section-gap);
    border-radius: var(--ant-border-radius-lg, 8px);
    background: var(--di-surface);
    min-width: 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(205px, 100%), 1fr));
    gap: 8px 16px;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .wide {
    grid-column: 1/-1;
  }
  .line-details {
    margin-top: var(--record-section-gap);
    padding-top: 12px;
    border-top: 1px solid var(--di-line);
  }
  .line-details > strong {
    display: block;
    margin-bottom: 8px;
  }
  .overview {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin: 0;
    max-width: 100%;
    color: var(--di-text);
    font-size: 14px;
  }
  .folded :deep(.record-section-heading) {
    margin-bottom: 0;
  }
  @container (max-width: 620px) {
    .folded .overview {
      order: 1;
    }
  }
  .overview > div {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    max-width: 100%;
  }
  .overview dt {
    flex: none;
  }
  .overview dd {
    min-width: 0;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .grid :deep(.ant-form-item) {
    margin-bottom: 8px;
    min-width: 0;
  }
  .grid :deep(.ant-input-number),
  .grid :deep(.ant-select),
  .grid :deep(.ant-picker) {
    width: 100% !important;
  }
  .grid :deep(.ant-btn) {
    max-width: 100%;
    white-space: normal;
    height: auto;
  }
  .denied {
    color: var(--ant-color-error);
  }
  dt {
    color: var(--di-secondary);
    font-size: 13px;
  }
  dd {
    margin: 4px 0 8px;
  }
</style>
