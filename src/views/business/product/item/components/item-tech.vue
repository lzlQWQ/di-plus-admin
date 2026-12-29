<template>
  <section v-if="available.length" class="item-tech">
    <a-tabs :active-key="group" size="small" @change="switchGroup">
      <a-tab-pane v-for="key in available" :key="key" :tab="techTitles[key]" />
    </a-tabs>
    <div class="tech-bar">
      <a-space wrap>
        <a-tag v-if="reviewable && rights.statusVisible && original?.approvedFlag != null" :color="approved ? 'success' : 'default'">{{
          approved ? '已审核' : '未审核'
        }}</a-tag>
        <template v-if="rights.save && !item.disabledFlag && unlocked">
          <a-button
            type="primary"
            :data-design-button="label + '·保存'"
            :loading="posting && !reviewing"
            :disabled="!editable || !dirty"
            @click="save"
          >
            保存{{ label }}
          </a-button>
          <a-button v-if="canAdd" :data-design-button="label + '·添加'" :disabled="!editable || full || noSource" @click="add()">添加</a-button>
          <a-button
            v-if="canExpandParts"
            data-design-button="标准包装·按套装拆分"
            :disabled="!editable || !list.single || !!list.single.packPartId || full"
            @click="expandParts"
          >
            按套装拆分
          </a-button>
          <a-button
            v-if="canLinkPapers"
            data-design-button="图样·匹配同号纸样"
            :disabled="!editable || !list.targets.length || !paperOptions.length"
            @click="linkPapers"
          >
            匹配同号纸样
          </a-button>
          <a-button v-if="canCopyOther" :data-design-button="label + '·从其他款号带入'" :disabled="!editable || full" @click="copyOpen = !copyOpen">
            {{ copyOpen ? '收起带入' : '从其他款号带入' }}
          </a-button>
          <a-button
            v-if="canAdd"
            :data-design-button="label + '·复制'"
            :disabled="!editable || !list.single || full || noSource"
            @click="add(list.single)"
            >复制所选</a-button
          >
          <template v-if="canAdd && group === 'consumption'">
            <a-button
              v-for="axis in axes"
              :key="axis.key"
              :data-design-button="'配色分码·展开' + axis.label"
              :disabled="!editable || !list.single?.materialLineId || full"
              @click="expand(axis.key)"
              >展开{{ axis.label }}</a-button
            >
          </template>
          <a-button v-if="rights.canRemove" :data-design-button="label + '·上移'" :disabled="!mayMove(-1)" @click="move(-1)">上移</a-button>
          <a-button v-if="rights.canRemove" :data-design-button="label + '·下移'" :disabled="!mayMove(1)" @click="move(1)">下移</a-button>
          <a-button danger :data-design-button="label + '·移除'" :disabled="!editable || !removable" @click="remove">移除所选</a-button>
        </template>
        <PrintPreview
          v-if="group === 'standard' && original && rights.visible"
          :key="item.id + ':' + original.version"
          module="productItem"
          label="预览全部标准包装"
          :ids="[item.id]"
          :disabled="busy || !!blocked || dirty || stale || !rows.length"
          :subset="printStandard"
        />
        <a-button
          v-if="mayReview"
          :data-design-button="label + '·' + reviewText"
          :loading="reviewing"
          :disabled="busy || !!blocked || dirty || stale || !rows.length || item.disabledFlag"
          @click="review"
          >{{ reviewText }}</a-button
        >
        <a-button
          v-if="design.callable(hook) || (design.designing.value && design.schema.value?.appearance.flows?.[hook])"
          :data-design-button="'发送所选' + label"
          :data-design-key="hook"
          :disabled="!list.targets.length || busy || design.designing.value"
          :loading="design.busy.value"
          @click="send"
          >发送所选</a-button
        >
        <a-button v-if="table?.hasQuery" @click="table.reset()">重置筛选</a-button>
      </a-space>
      <a-space wrap>
        <span v-if="dirty" class="pending">本页未保存</span>
        <RowSettings :key="section" :group="section" :disabled="busy || !original || stale || blocked" />
        <a-button :loading="loading" :disabled="saving" @click="reload">刷新</a-button>
      </a-space>
    </div>
    <div v-if="batchPapers" class="copy-source">
      <a-input
        v-if="canAdd"
        v-model:value="paperCategory"
        class="paper-category"
        aria-label="新纸样统一分类"
        placeholder="新纸样统一分类（可选）"
        :disabled="!editable"
        :maxlength="120"
        allow-clear
      />
      <FileUpload
        v-for="slot in paperSlots"
        :key="slot.key"
        :data-design-button="slot.title"
        :disabled="posting || blocked || stale || copying || reviewing || prompting"
        :max-upload-size="20"
        :max-size="20"
        :accept="slot.key === 'picture' ? '.jpg,.jpeg,.png,.webp' : ''"
        multiple
        single-slot
        list-type="text"
        :button-text="slot.title"
        @pending="batchPending"
        @uploaded="matchPaper(slot.key, $event)"
      />
      <span>文件名应与纸样编号一致。只补空位，已有分类和文件保持不变。</span>
      <span v-if="paperCount">本批已绑定 {{ paperCount }} 个文件，请核对后保存。</span>
    </div>
    <div class="copy-source" v-if="canCopyOther && copyOpen && !approved">
      <span>来源款号</span>
      <div class="tech-picker">
        <ItemPicker
          kind="productionOrder"
          show-code
          show-name
          :value="picked?.id"
          :label="picked?.label"
          :disabled="!editable || full"
          @pick="pickSource"
        />
      </div>
      <a-checkbox v-if="copyFiles" v-model:checked="pictures" :disabled="!editable">带入图片</a-checkbox>
      <a-button :disabled="!editable || full || !picked || picked.id === item.id" :loading="copying" @click="copyFromItem"> 追加到本页 </a-button>
      <span>只带入可新增的字段，核对后保存。</span>
    </div>
    <a-alert v-if="stale" type="warning" show-icon message="保存结果待核对，请刷新本页，确认最新资料后再操作。" />
    <a-alert v-else-if="blocked" type="info" show-icon message="请先保存款号资料或放弃主表修改，再维护本页。" />
    <a-alert v-else-if="item.disabledFlag" type="info" show-icon message="已停用款号仅可查看。" />
    <a-alert v-else-if="!original && !loading" type="warning" show-icon message="读取失败，请刷新本页重试。" />
    <a-alert
      v-else-if="reviewable && original && (!rights.statusVisible || original.approvedFlag == null)"
      type="info"
      show-icon
      message="审核状态不可见，本页仅可查看。"
    />
    <a-alert v-else-if="noSource" type="info" show-icon message="请先在「面辅料」中添加并保存本款用料，确认有来源查询权后再配色分码。" />
    <div v-else class="tech-caption">
      <span>{{ approved ? '已审核的资料需先撤审才能修改' : techTitles[group] + '单独保存' }}</span>
      <span v-if="group === 'consumption'">款色和款码至少选一项。选中用料行后，可按本款颜色或尺码批量补齐。</span>
      <span v-if="group === 'paper'">保存后可独立审核。已被图样引用的纸样须先解除关联才能撤审。</span>
      <span v-if="group === 'pattern' && rights.view('paperId')">可选择本款已审纸样，或按所选图样的编号匹配空白关联。</span>
      <span v-if="canExpandParts">选中主包装后按套装组成补齐子款。配发件数按每套用量预填，成品价单独填写。</span>
      <span v-if="group === 'wash'">同一洗唛可按图示顺序添加多行。</span>
      <span v-if="!rights.save" class="denied">无修改权限</span>
    </div>
    <div ref="host" class="tech-grid">
      <RecordTable
        :table-id="TABLE_ID_CONST.ITEM_TECH[group]"
        v-if="original"
        ref="table"
        :key="section"
        size="small"
        bordered
        :pagination="false"
        v-bind="list.table"
        :columns="columns"
        :row-key="rowKey"
        :data-source="rows"
        :scroll="{ y: 'clamp(228px, 47vh, 760px)' }"
        :local-value="localValue"
        @rows-change="visible = $event"
      >
        <template #bodyCell="{ record: row, column }">
          <RowCell v-if="column.dynamic" :rows="[row]" :item="column.dynamic" :group="section" :editable="editable" />
          <template v-else>
            <ProductPhoto
              v-if="column.kind === 'image'"
              :file="row.pictureFile"
              :editable="!posting && !copying && !stale && !blocked && !item.disabledFlag && canWrite(row, column.key)"
              @pending="pending"
              @change="setPicture(row, $event)"
            />
            <FileUpload
              v-else-if="column.kind === 'file'"
              :default-file-list="row.paperFileInfo ? [row.paperFileInfo] : []"
              :disabled="!editable || !canWrite(row, column.key)"
              :show-upload-btn="canWrite(row, column.key) && user.hasPermission('support:file:upload') && !row.paperFileInfo"
              :max-upload-size="1"
              :max-size="20"
              list-type="text"
              button-text="上传纸样"
              @pending="pending"
              @change="setPaperFile(row, $event)"
            />
            <span v-else-if="!canWrite(row, column.key) || !rights.save || item.disabledFlag || (row.id && column.key === 'packPartId')" class="tech-text">{{
              localValue(row, column.key) || '—'
            }}</span>
            <a-date-picker
              v-else-if="column.kind === 'date'"
              v-model:value="row.paperDate"
              value-format="YYYY-MM-DD"
              :aria-label="column.title"
              :disabled="!editable"
            />
            <a-select
              v-else-if="column.kind === 'select'"
              show-search
              option-filter-prop="label"
              :aria-label="column.title"
              :options="options(row, column.key)"
              :dropdown-match-select-width="column.key === 'materialLineId' ? false : true"
              :dropdown-style="column.key === 'materialLineId' ? { maxWidth: 'min(640px, 90vw)' } : undefined"
              :value="selectValue(row, column.key)"
              :allow-clear="!column.required"
              :disabled="!editable || !options(row, column.key).length"
              :placeholder="selectHint(row, column.key)"
              @update:value="setSelection(row, column.key, $event)"
            />
            <a-auto-complete
              v-else-if="column.key === 'country' && countrySource"
              v-model:value="row.country"
              :options="countries"
              :disabled="!editable"
              :filter-option="filterCountry"
              :aria-label="column.title"
              @focus="loadCountries"
            >
              <a-input allow-clear placeholder="选择或填写地区" />
            </a-auto-complete>
            <a-input
              v-else
              v-model:value="row[column.key]"
              :aria-label="column.title"
              :maxlength="column.maxlength || 25"
              :inputmode="column.kind === 'decimal' ? 'decimal' : 'text'"
              :disabled="!editable"
            />
            <div v-if="rights.save && !item.disabledFlag && !approved && !canWrite(row, column.key)" class="denied">
              {{ row.id ? '无修改权限' : '无新增填写权限' }}
            </div>
          </template>
        </template>
      </RecordTable>
      <a-spin v-else-if="loading" />
    </div>
    <div v-if="original" class="tech-count">共 {{ rows.length }} 条，已选 {{ list.selected.length }} 条</div>
  </section>
</template>

<script lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import { techGroups, techRights } from '/@/api/business/product/item/item-tech-model';
  export function techVisible() {
    const user = useUserStore();
    return techGroups.some((key) => techRights(user, key).visible);
  }
</script>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import Decimal from 'decimal.js';
  import { itemTechApi } from '/@/api/business/product/item/item-tech-api';
  import PrintPreview from '/@/components/business/print/print-preview.vue';
  import { standardPackPage, type PrintPreviewVO } from '/@/api/business/print/print-model';
  import { basicCountryApi } from '/@/api/business/basic/country/country-api';
  import {
    canAddTech,
    duplicateConsumption,
    techColumns,
    techIssue,
    techOptions,
    techPatch,
    techSection,
    techTitles,
    type TechGroup,
    type TechKey,
    type TechRow,
    type TechSheet,
  } from '/@/api/business/product/item/item-tech-model';
  import type { Item } from '/@/api/business/product/item/item-model';
  import { useRecordList } from '/@/components/framework/record-list';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import { useDesign } from '/@/components/business/design/page-design';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';

  const props = defineProps<{ item: Item; blocked: boolean }>();
  const user = useUserStore();
  const design = useDesign();
  const dynamic = useRowColumns();
  const available = computed(() => techGroups.filter((key) => techRights(user, key).visible));
  const group = ref<TechGroup>(available.value[0] || 'consumption');
  const label = computed(() => (group.value === 'consumption' ? '配色分码' : techTitles[group.value]));
  const section = computed(() => techSection(group.value));
  const hook = computed(() => '明细·' + section.value);
  const rights = computed(() => techRights(user, group.value));
  const baseColumns = computed(() =>
    techColumns(group.value).filter((c) => rights.value.view(c.key) && (c.key !== 'packPartId' || packParts.value.length > 0 || rows.value.some((r) => r.packPartId)))
  );
  const columns = computed(() => [...baseColumns.value, ...dynamic.columns(section.value)]);
  const original = shallowRef<TechSheet>();
  const rows = ref<TechRow[]>([]);
  const visible = shallowRef<TechRow[]>([]);
  const table = ref<{ hasQuery: boolean; reset: () => void }>();
  const host = ref<HTMLElement>();
  const posting = ref(false),
    loading = ref(false),
    stale = ref(false),
    uploads = ref(0),
    prompting = ref(false);
  const copying = ref(false),
    reviewing = ref(false),
    copyOpen = ref(false),
    pictures = ref(false);
  const picked = ref<{ id: string; label: string }>();
  const paperOptions = shallowRef<{ value: string; label: string }[]>([]);
  const approvedPapers = shallowRef(new Map<string, string>());
  const paperCategory = ref('');
  const paperCount = ref(0);
  const reviewable = computed(() => group.value === 'pack' || group.value === 'fee' || group.value === 'paper');
  const approved = computed(() => reviewable.value && rights.value.statusVisible && original.value?.approvedFlag === true);
  const unlocked = computed(() => !reviewable.value || (rights.value.statusVisible && original.value?.approvedFlag === false));
  const mayReview = computed(() => !!original.value && (approved.value ? rights.value.revoke : unlocked.value && rights.value.approve));
  const reviewText = computed(() => (approved.value ? '撤审' : '审核'));
  const saving = computed(() => posting.value || copying.value || reviewing.value || uploads.value > 0 || prompting.value);
  const busy = computed(() => saving.value || loading.value || design.busy.value);
  const editable = computed(
    () => !!original.value && unlocked.value && !busy.value && rights.value.save && !props.item.disabledFlag && !props.blocked && !stale.value
  );
  function sourceField(row: TechRow, key: 'specName' | 'colorNumber') {
    const material = materials.value.find((m) => m.id && m.id === row.materialLineId);
    return (
      !!material &&
      user.canViewField(material.snapshot?.accessory ? 'materialAccessory' : 'materialItem', key === 'specName' ? 'specifications' : 'colors')
    );
  }
  function canWrite(row: TechRow, key: TechKey) {
    if (!unlocked.value || !rights.value.write(key, !row.id)) return false;
    if (key === 'materialLineId' && row.id) {
      return (['specName', 'colorNumber'] as const).every((k) => rights.value.write(k, false) && sourceField(row, k));
    }
    if (key === 'specName' || key === 'colorNumber') return !row.materialLineId || sourceField(row, key);
    return true;
  }
  const canAdd = computed(() => canAddTech(group.value, (key) => rights.value.write(key, true)));
  const canCopyOther = computed(
    () =>
      canAdd.value &&
      group.value !== 'consumption' &&
      user.canViewField('productItem', 'name') &&
      user.canViewField('productItem', 'code') &&
      user.canViewField('productItem', 'disabledFlag')
  );
  const copyFiles = computed(() => group.value !== 'fee' && rights.value.write('picture', true) && user.hasPermission('support:file:upload'));
  function pickSource(id: string, code: string, name: string) {
    if (id === props.item.id) message.info('请选择其他款号，本款请用“复制所选”');
    picked.value = { id, label: code + ' · ' + name };
  }
  async function copyFromItem() {
    const selected = picked.value;
    if (!selected || selected.id === props.item.id || !editable.value || !canCopyOther.value) return;
    const seq = request,
      session = captureSession();
    copying.value = true;
    try {
      const { data } = await itemTechApi.read(selected.id, group.value, session);
      if (seq !== request || !isCurrentSession(session) || !canCopyOther.value || props.blocked || !unlocked.value) return;
      if (!data.rows.length) return message.info('来源款号没有可带入的' + label.value);
      // 其他套装的组成主键不可移植，子行更不能误转为主包装。
      const next = data.rows.filter((row) => !row.packPartId).map((row) => {
        const copy = copyRow(row);
        // 不将来源款号的纸样主键及原件绑定到目标款号。
        delete copy.paperId;
        delete copy.paperFile;
        delete copy.paperFileInfo;
        if (!copyFiles.value || !pictures.value) {
          delete copy.picture;
          delete copy.pictureFile;
        }
        return copy;
      });
      if (next.length + rows.value.length > 200) return message.warning('追加后超过每组 200 条上限');
      await append(next);
      copyOpen.value = false;
      picked.value = undefined;
      message.success('已追加 ' + next.length + ' 行，' + (next.length < data.rows.length ? '已跳过来源子包装，请按本款重新拆分' : '请核对后保存'));
    } catch (error) {
      if (seq === request && isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      copying.value = false;
    }
  }
  // 洗唛记录国家地区名称快照。每次打开一组资料按需读取一次，手录历史文字不依赖地区库。
  const countrySource = computed(
    () =>
      (group.value === 'wash' || group.value === 'customs') &&
      rights.value.view('country') &&
      user.hasPermission('basic:country:query') &&
      user.canViewField('basicCountry', 'name')
  );
  const countries = shallowRef<{ value: string }[]>([]);
  const filterCountry = (text: string, option?: { value?: unknown }) =>
    String(option?.value || '')
      .toLowerCase()
      .includes(text.toLowerCase());
  let countryRequest = 0;
  async function loadCountries() {
    if (countryRequest || !editable.value || !countrySource.value) return;
    const seq = (countryRequest = request),
      session = captureSession();
    try {
      const { data } = await basicCountryApi.queryOptions();
      if (request !== seq || !isCurrentSession(session) || !countrySource.value) return;
      countries.value = [...new Set(data.filter((o) => o.label && o.label !== String(o.value) && o.label.length <= 100).map((o) => o.label))].map(
        (value) => ({ value })
      );
    } catch (error) {
      if (seq === request && isCurrentSession(session) && !isStaleSessionError(error)) {
        countryRequest = 0;
        errorReporter.captureError(error);
      }
    }
  }
  const materials = computed(() =>
    (props.item.materials ?? []).filter((row) => {
      const accessory = row.snapshot?.accessory;
      return (
        user.canViewField('productItem', 'materials') &&
        user.hasPermission(accessory ? 'material:accessory:query' : 'material:item:query') &&
        user.canViewField(accessory ? 'materialAccessory' : 'materialItem', 'name')
      );
    })
  );
  const source = computed(() => ({ ...props.item, materials: materials.value }));
  const noSource = computed(() => group.value === 'consumption' && canAdd.value && !options({}, 'materialLineId').length);
  const axes = computed(() =>
    (
      [
        { key: 'styleColor', label: '款色' },
        { key: 'styleSize', label: '款码' },
      ] as const
    ).filter((axis) => rights.value.write(axis.key, true) && options({}, axis.key).length)
  );
  const full = computed(() => rows.value.length >= 200);
  // 组成行来自主档已裁剪明细。禁止用子款 ID 或内建子款的所属主款 ID 作为名称。
  const packParts = computed(() => {
    if (group.value !== 'standard' || !rights.value.view('packPartId')) return [];
    return (props.item.parts || []).flatMap((part) => {
      if (!part.id || !part.childItemId || (part.ownerSetId && part.ownerSetId !== props.item.id)) return [];
      const label = [user.canViewField('productItem', 'code') && part.childCode, user.canViewField('productItem', 'name') && part.childName]
        .filter(Boolean)
        .join(' · ');
      return label ? [{ value: part.id, label, quantity: part.quantity }] : [];
    });
  });
  const canExpandParts = computed(() => canAdd.value && rights.value.write('packPartId', true) && packParts.value.length > 0);
  function expandParts() {
    const parent = list.single;
    if (!canExpandParts.value || !editable.value || !parent || parent.packPartId) return;
    const schemeName = parent.schemeName?.trim();
    if (!schemeName || !parent.styleColor || !parent.name?.trim()) return message.warning('请先填写主包装分类、名称和款色');
    const existing = rows.value.filter((row) => row.schemeName?.trim() === schemeName && row.styleColor === parent.styleColor);
    if (existing.filter((row) => !row.packPartId).length !== 1) return message.warning('当前分类和款色有重复主包装，请先整理');
    const missing = packParts.value.filter((part) => !existing.some((row) => row.packPartId === part.value));
    if (!missing.length) return message.info('当前主包装已包含全部可选子款');
    if (rows.value.length + missing.length > 200) return message.warning('拆分后超过 200 行，请改为逐行添加');
    const qty = rights.value.write('issueQty', true) ? parent.issueQty?.trim() : '';
    if (qty && !/^\d{1,10}$/.test(qty)) return message.warning('主包装配发件数应为非负整数');
    const additions: TechRow[] = [];
    for (const part of missing) {
      const amount = qty ? new Decimal(qty).times(part.quantity) : undefined;
      if (amount?.gt('4294967295')) return message.warning('子款配发件数超过上限，请核对主包装件数和套装组成');
      additions.push({ schemeName, name: parent.name, styleColor: parent.styleColor, packPartId: part.value, issueQty: amount?.toFixed(0) });
    }
    return append(additions);
  }
  const keys = new WeakMap<TechRow, string>();
  let serial = 0,
    request = 0;
  function rowKey(row: TechRow) {
    if (row.id) return row.id;
    if (!keys.has(row)) keys.set(row, 'draft-' + ++serial);
    return keys.get(row)!;
  }
  const list = useRecordList(() => visible.value, { key: rowKey, disabled: () => busy.value });
  const removable = computed(
    () =>
      list.targets.length &&
      list.targets.every(
        (row) =>
          !row.id ||
          (rights.value.canRemove &&
            (!row.packPartId || rights.value.write('packPartId', false)) &&
            dynamic.fields(section.value).every((field) => field.edit) &&
            (group.value !== 'consumption' || (canWrite(row, 'materialLineId') && !!selectValue(row, 'materialLineId'))))
      )
  );

  // 独立的明细工作表，避免导入目标落到款号主表草稿；上下文在切换记录或重载时失效。
  const draft = computed(() => ({ id: props.item.id, [section.value]: rows.value }));
  const initial = computed(() => ({ id: props.item.id, [section.value]: original.value?.rows || [] }));
  const writable = (key: string) => section.value === key && editable.value;
  provideRowSheet(
    () => draft.value,
    writable,
    () => initial.value
  );
  const patches = computed(() => {
    const prior = new Map(original.value?.rows.map((r) => [r.id, r]));
    return rows.value.map((row) => {
      const previous = row.id ? prior.get(row.id) : undefined;
      const patch = techPatch(group.value, row, previous, (key) => canWrite(row, key));
      dynamic.patch(section.value, row, previous, patch);
      return patch;
    });
  });
  const dirty = computed(
    () =>
      !!original.value &&
      (rows.value.length !== original.value.rows.length ||
        patches.value.some((row, index) => !row.id || row.id !== original.value?.rows[index]?.id || Object.keys(row).length > 1))
  );
  const hasUnsavedChanges = () => dirty.value;

  async function printStandard(data: PrintPreviewVO) {
    const sheet = original.value;
    const id = props.item.id;
    const seq = request;
    const session = captureSession();
    const current = () =>
      seq === request && isCurrentSession(session) && props.item.id === id && original.value === sheet && group.value === 'standard' &&
      rights.value.visible && !props.blocked && !busy.value && !dirty.value && !stale.value;
    if (!sheet?.rows.length || !current()) return;
    // 原预览已经重新读取技术资料。再核对当前页版本，换款、切组或保存后不沿用旧结果。
    const latest = (await itemTechApi.read(id, 'standard', session)).data;
    if (!current() || latest.version !== sheet.version || latest.rows.length !== sheet.rows.length) return;
    return standardPackPage(data, sheet.rows.length);
  }

  const choices = computed(() => {
    const item = source.value;
    const linked = new Map(
      item.materials.map((m) => [
        m.id,
        {
          colorNumber: techOptions({ ...item, materials: [m] }, { materialLineId: m.id }, 'colorNumber'),
          specName: techOptions({ ...item, materials: [m] }, { materialLineId: m.id }, 'specName'),
        },
      ])
    );
    return {
      materialLineId: techOptions(item, {}, 'materialLineId'),
      styleColor: techOptions(item, {}, 'styleColor'),
      styleSize: techOptions(item, {}, 'styleSize'),
      linked,
    };
  });
  function options(row: TechRow, key: TechKey) {
    if (key === 'packPartId') return packParts.value;
    if (key === 'paperId') return paperOptions.value;
    if (key === 'materialLineId') return choices.value.materialLineId;
    if (key === 'colorNumber' || key === 'specName') return row.materialLineId ? choices.value.linked.get(row.materialLineId)?.[key] ?? [] : [];
    if (key === 'styleColor' || key === 'styleSize') {
      const values = choices.value[key];
      if (row[key] && !values.some((v) => v.value === row[key])) return techOptions(source.value, row, key);
      return values;
    }
    return [];
  }
  function selectValue(row: TechRow, key: TechKey) {
    return options(row, key).find((option) => option.value === row[key])?.value;
  }
  function selectHint(row: TechRow, key: TechKey) {
    if (key === 'packPartId') return row.packPartId ? '来源不可见' : '主包装';
    if (row[key]) return key === 'materialLineId' || key === 'paperId' ? '来源不可见' : row[key];
    if (options(row, key).length) return '请选择';
    return !row.materialLineId && ['specName', 'colorNumber'].includes(key) ? '先选用料' : '暂无可选项';
  }
  function localValue(row: TechRow, field: string) {
    const key = baseColumns.value.find((column) => column.key === field)?.key;
    if (!key) return '';
    const value = row[key];
    if (!value) return key === 'packPartId' ? '主包装' : '';
    if (key === 'picture') return row.pictureFile?.fileName || '图片';
    if (key === 'paperFile') return row.paperFileInfo?.fileName || '原文件不可用';
    const match = options(row, key).find((option) => option.value === value);
    return match?.label || (key === 'materialLineId' || key === 'paperId' || key === 'packPartId' ? '来源不可见' : value);
  }
  function setSelection(row: TechRow, key: TechKey, value?: string) {
    if (!editable.value || !canWrite(row, key) || row[key] === value) return;
    if (key === 'packPartId' && (row.id || (value && !packParts.value.some((part) => part.value === value)))) return;
    if (key === 'materialLineId') {
      if (row.id && (!sourceField({ materialLineId: value }, 'specName') || !sourceField({ materialLineId: value }, 'colorNumber'))) {
        return message.warning('替换用料需要新旧物料的色号和规格查看权限');
      }
      const dependent = (['specName', 'colorNumber'] as const).filter(
        (k) => row[k] && !options({ ...row, materialLineId: value }, k).some((v) => v.value === row[k])
      );
      if (dependent.some((k) => !canWrite(row, k))) return message.warning('原物料色号或规格无修改权限，无法替换用料');
      for (const child of dependent) row[child] = null;
    }
    row[key] = value ?? null;
  }
  function pending(start: boolean) {
    uploads.value = Math.max(0, uploads.value + (start ? 1 : -1));
  }
  function batchPending(start: boolean) {
    if (start && !uploads.value) paperCount.value = 0;
    pending(start);
  }
  const paperSlots = computed(() =>
    (
      [
        { key: 'paperFile', title: '批量上传纸样原件' },
        { key: 'picture', title: '批量上传纸样图片' },
      ] as const
    ).filter(({ key }) => rights.value.write(key, true) || rights.value.write(key, false))
  );
  const batchPapers = computed(
    () =>
      group.value === 'paper' &&
      !!original.value &&
      unlocked.value &&
      !props.item.disabledFlag &&
      rights.value.view('code') &&
      user.hasPermission('support:file:upload') &&
      user.hasPermission('product:item:paperBatch') &&
      !!paperSlots.value.length
  );
  const canLinkPapers = computed(
    () => group.value === 'pattern' && rights.value.view('code') && (rights.value.write('paperId', true) || rights.value.write('paperId', false))
  );
  function linkPapers() {
    if (!canLinkPapers.value || !editable.value) return;
    let count = 0;
    for (const row of list.targets) {
      if (!row.code || row.paperId || !canWrite(row, 'paperId')) continue;
      const id = approvedPapers.value.get(row.code.trim());
      if (!id) continue;
      row.paperId = id;
      count++;
    }
    if (count) message.success('已匹配 ' + count + ' 行，其他行保持不变，请核对后保存');
    else message.info('没有可匹配的空白关联，请核对编号、审核状态和填写权限');
  }
  function matchPaper(key: 'paperFile' | 'picture', file: UploadPreviewFile) {
    if (!file.id || !batchPapers.value || props.blocked || posting.value || stale.value) return;
    const code = (file.fileName || file.name || '').replace(/\.[^.]+$/, '').trim();
    if (!code || code.length > 80) return message.warning('请使用不超过 80 个字符的纸样编号作为文件名');
    const matches = rows.value.filter((row) => row.code?.trim() === code);
    if (matches.length > 1) return message.warning('纸样编号重复，文件未绑定，请先整理纸样');
    if (!matches.length && full.value) return message.warning('纸样已满 200 行，文件未绑定');
    const row: TechRow = matches[0] || { code, name: code, schemeName: paperCategory.value?.trim() || undefined };
    if (!canWrite(row, key) || (!matches.length && !canAdd.value)) return message.warning('当前没有该纸样的填写权限，文件未绑定');
    if (row[key]) return message.warning('已有同编号的原件或图片，文件未覆盖');
    row[key] = file.id;
    if (key === 'picture') row.pictureFile = file;
    else row.paperFileInfo = file;
    paperCount.value++;
    if (!matches.length) void append([row]);
  }
  function setPaperFile(row: TechRow, files: UploadPreviewFile[]) {
    if (group.value !== 'paper' || !canWrite(row, 'paperFile') || !rows.value.includes(row) || stale.value || props.blocked || posting.value) return;
    row.paperFileInfo = files[0];
    row.paperFile = files[0]?.id ?? null;
  }
  function setPicture(row: TechRow, file?: UploadPreviewFile) {
    if (!canWrite(row, 'picture') || !rows.value.includes(row) || stale.value || props.blocked || posting.value) return;
    row.picture = file?.id ?? null;
    row.pictureFile = file;
  }
  function copyRow(source: TechRow): TechRow {
    const copy = techPatch(group.value, source, undefined, (key) => canWrite({ ...source, id: undefined }, key));
    for (const key of ['styleColor', 'styleSize'] as const) {
      if (copy[key] && !options({}, key).some((option) => option.value === copy[key])) delete copy[key];
    }
    if (copy.picture && copyFiles.value) copy.pictureFile = source.pictureFile;
    else delete copy.picture;
    // 复制草稿不可继承原件，新增引用必须重新选择获准文件。
    delete copy.paperFile;
    dynamic.copy(section.value, source, copy);
    return copy;
  }
  async function append(newRows: TechRow[]) {
    if (rows.value.length + newRows.length > 200) return message.warning('每组最多 200 条，请减少行数后再试');
    table.value?.reset();
    rows.value.push(...newRows);
    await nextTick();
    list.locate(rowKey(rows.value[rows.value.length - newRows.length]));
    await nextTick();
    host.value?.querySelector?.<HTMLElement>('tr[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }
  function add(source?: TechRow) {
    if (!editable.value || !canAdd.value || noSource.value) return;
    return append([source ? copyRow(source) : {}]);
  }
  function expand(axis: 'styleColor' | 'styleSize') {
    const row = list.single;
    if (!editable.value || !row?.materialLineId || !canAdd.value || !rights.value.write(axis, true)) return;
    const other = axis === 'styleColor' ? 'styleSize' : 'styleColor';
    const source = copyRow(row);
    if (!source.materialLineId || (row[other] && !source[other])) return message.warning('无权复制所选配色分码的关联字段');
    const missing = options({}, axis).filter(
      (option) =>
        !rows.value.some(
          (existing) =>
            existing.materialLineId === source.materialLineId &&
            (existing.schemeName || '') === (source.schemeName || '') &&
            (existing[other] || '') === (source[other] || '') &&
            existing[axis] === option.value
        )
    );
    if (!missing.length) return message.info('当前方案已包含全部可用' + (axis === 'styleColor' ? '款色' : '款码'));
    const fill = !row[axis] && canWrite(row, axis);
    if (rows.value.length + missing.length - Number(fill) > 200) return message.warning('展开后超过每组 200 条上限');
    if (fill) row[axis] = missing.shift()!.value;
    if (missing.length) return append(missing.map(({ value }) => ({ ...copyRow(row), [axis]: value })));
  }
  function remove() {
    if (!editable.value || !removable.value) return;
    const seq = request,
      session = captureSession();
    const targets = new Set(list.targets);
    const drop = () => {
      if (
        seq !== request ||
        !isCurrentSession(session) ||
        !removable.value ||
        stale.value ||
        props.blocked ||
        !unlocked.value ||
        list.targets.length !== targets.size ||
        list.targets.some((row) => !targets.has(row))
      )
        return;
      rows.value = rows.value.filter((row) => !targets.has(row));
      list.clear();
      list.locate(undefined);
    };
    if (targets.size === 1 && !list.single?.id) return drop();
    prompting.value = true;
    Modal.confirm({
      title: '移除所选 ' + targets.size + ' 条' + label.value + '？',
      content: '保存本页后生效，放弃修改可恢复已保存的明细。',
      okText: '移除',
      okType: 'danger',
      cancelText: '取消',
      onOk: drop,
      afterClose: () => {
        prompting.value = false;
      },
    });
  }
  function mayMove(offset: number) {
    if (!editable.value || table.value?.hasQuery || !list.single || !rights.value.canRemove || !removable.value) return false;
    if (rows.value.some((row) => row.id && row.packPartId) && !rights.value.write('packPartId', false)) return false;
    const target = rows.value[rows.value.indexOf(list.single) + offset];
    return !!target && (group.value !== 'consumption' || !target.id || canWrite(target, 'materialLineId'));
  }
  function move(offset: number) {
    const current = list.single;
    if (!current || !mayMove(offset)) return;
    const position = rows.value.indexOf(current);
    rows.value.splice(position, 1);
    rows.value.splice(position + offset, 0, current);
    list.locate(rowKey(current));
  }
  function send() {
    if (busy.value || !list.targets.length) return;
    if (props.blocked || dirty.value || stale.value || list.targets.some((row) => !row.id)) return message.info('请先保存款号和当前明细');
    void design.runHook(hook.value, [props.item.id], { section: section.value, ids: list.targets.map((row) => row.id!) });
  }

  function apply(sheet: TechSheet) {
    rows.value = sheet.rows.map((row) => {
      const copy = { ...row };
      for (const key of ['quantity', 'lossRate', 'price', 'tagRate'] as const) if (copy[key] != null) copy[key] = displayDecimal(copy[key]);
      return copy;
    });
    // 金额比较使用同一显示精度，不因服务端补尾零产生虚假修改。
    original.value = { version: sheet.version, approvedFlag: sheet.approvedFlag, rows: rows.value.map((row) => ({ ...row })) };
    paperCategory.value = '';
    paperCount.value = 0;
    picked.value = undefined;
    copyOpen.value = false;
    pictures.value = copyFiles.value && user.hasPermission('support:file:query');
    list.clear();
    list.locate(undefined);
    table.value?.reset();
    stale.value = false;
  }
  async function load() {
    const seq = ++request,
      session = captureSession();
    original.value = undefined;
    rows.value = [];
    visible.value = [];
    copyOpen.value = false;
    countryRequest = 0;
    countries.value = [];
    paperOptions.value = [];
    approvedPapers.value = new Map();
    stale.value = false;
    if (!rights.value.visible) return;
    loading.value = true;
    try {
      const [sheet, papers] = await Promise.all([
        itemTechApi.read(props.item.id, group.value, session),
        group.value === 'pattern' && rights.value.view('paperId') ? itemTechApi.read(props.item.id, 'paper', session) : undefined,
      ]);
      if (seq !== request || !isCurrentSession(session)) return;
      if (papers?.data.approvedFlag && rights.value.view('paperId')) {
        approvedPapers.value = new Map(papers.data.rows.flatMap((row) => row.id && row.code && row.name ? [[row.code, row.id] as const] : []));
        paperOptions.value = papers.data.rows.flatMap((row) =>
          row.id && row.name && row.code ? [{ value: row.id, label: row.code + ' · ' + row.name }] : []
        );
      }
      const data = sheet.data;
      if (seq === request && isCurrentSession(session)) apply(data);
    } catch (error) {
      if (seq === request && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (seq === request) loading.value = false;
    }
  }
  function review() {
    const current = group.value,
      before = original.value;
    if (
      !before ||
      (current !== 'pack' && current !== 'fee' && current !== 'paper') ||
      !mayReview.value ||
      busy.value ||
      dirty.value ||
      stale.value ||
      props.blocked ||
      props.item.disabledFlag ||
      !rows.value.length
    )
      return;
    const seq = request,
      session = captureSession(),
      action = reviewText.value;
    const submit = approved.value ? itemTechApi.revoke : itemTechApi.approve;
    reviewing.value = true;
    Modal.confirm({
      title: action + label.value + '？',
      content: '本款共 ' + rows.value.length + ' 条' + label.value + '。' + (approved.value ? '撤审后可继续维护。' : '审核后将锁定本页内容。'),
      okText: action,
      cancelText: '取消',
      onOk: async () => {
        if (seq !== request || !isCurrentSession(session) || !mayReview.value || dirty.value || props.blocked || props.item.disabledFlag) return;
        try {
          const { data } = await submit(props.item.id, current, before.version, session);
          if (seq !== request || !isCurrentSession(session)) return;
          apply(data);
          message.success(label.value + action + '成功');
        } catch (error) {
          if (seq === request && isCurrentSession(session)) saveError(error);
        }
      },
      afterClose: () => {
        reviewing.value = false;
      },
    });
  }
  function saveError(error: unknown) {
    if (isStaleSessionError(error)) return;
    const { code, msg } = readSaveFailure(error);
    if (!code || code === 30004 || code === 30038 || msg?.includes('技术资料已变化')) stale.value = true;
    errorReporter.captureError(error);
  }
  async function save() {
    if (!editable.value || !dirty.value || !original.value) return false;
    posting.value = true;
    const seq = ++request,
      session = captureSession();
    try {
      if (group.value === 'consumption' && (['schemeName', 'materialLineId', 'styleColor', 'styleSize'] as const).every(rights.value.view)) {
        const duplicate = duplicateConsumption(rows.value);
        if (duplicate) {
          message.warning(duplicate);
          return false;
        }
      }
      for (const [index, row] of rows.value.entries()) {
        const issue = techIssue(group.value, row, (key) => canWrite(row, key));
        if (issue) {
          table.value?.reset();
          list.locate(rowKey(row));
          message.warning('第 ' + (index + 1) + ' 行，' + issue);
          return false;
        }
      }
      if (
        group.value === 'paper' &&
        !user.hasPermission('product:item:paperBatch') &&
        patches.value.filter((row) => row.picture || row.paperFile).length > 1
      ) {
        message.warning('一次为多行绑定文件需要纸样批量上传权限');
        return false;
      }
      const issue = dynamic.missing(draft.value, initial.value, (key) => key === section.value);
      if (issue) {
        message.warning(issue.message);
        return false;
      }
      const { data } = await itemTechApi.save(props.item.id, group.value, { version: original.value.version, rows: patches.value }, session);
      if (seq !== request || !isCurrentSession(session)) return false;
      apply(data);
      message.success(label.value + '已保存');
      return true;
    } catch (error) {
      if (seq === request && isCurrentSession(session)) saveError(error);
      return false;
    } finally {
      posting.value = false;
    }
  }
  async function requestClose() {
    if (saving.value) return false;
    if (!dirty.value) return true;
    const seq = request,
      session = captureSession(),
      canSave = editable.value;
    prompting.value = true;
    try {
      const choice = await confirmChanges([techTitles[group.value]], canSave);
      if (seq !== request || !isCurrentSession(session) || choice === 'stay') return false;
      if (choice === 'discard' && original.value) {
        apply(original.value);
        return true;
      }
    } finally {
      prompting.value = false;
    }
    return save();
  }
  async function switchGroup(next: string | number) {
    const target = next as TechGroup;
    if (target !== group.value && available.value.includes(target) && (await requestClose())) group.value = target;
  }
  async function reload() {
    if (!busy.value && (await requestClose())) await load();
  }
  watch(available, (keys) => {
    if (keys.length && !keys.includes(group.value)) group.value = keys[0];
  });
  watch([group, () => props.item.id, () => props.item.version, () => user.sessionGeneration], load, { immediate: true });
  onBeforeUnmount(() => {
    request++;
  });
  defineExpose({ hasUnsavedChanges, requestClose, saving });
</script>

<style scoped lang="less">
  .item-tech {
    display: grid;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .item-tech :deep(.ant-tabs-nav) {
    margin: 0;
  }
  .tech-bar,
  .copy-source,
  .tech-caption {
    display: flex;
    align-items: center;
    gap: 8px 16px;
    flex-wrap: wrap;
  }
  .tech-bar {
    justify-content: space-between;
  }
  .copy-source {
    padding: 10px 12px;
    background: var(--di-canvas);
    border-radius: 6px;
    color: var(--di-secondary);
  }
  .tech-picker {
    width: min(100%, 320px);
  }
  .paper-category {
    width: min(100%, 230px);
  }
  .tech-caption,
  .tech-count {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .tech-count {
    text-align: right;
  }
  .tech-grid {
    min-width: 0;
  }
  .tech-grid :deep(.ant-select) {
    width: 100%;
  }
  .tech-text {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .denied {
    color: var(--ant-color-error, #d4380d);
    font-size: 12px;
  }
  .pending {
    color: var(--di-link);
  }
</style>
