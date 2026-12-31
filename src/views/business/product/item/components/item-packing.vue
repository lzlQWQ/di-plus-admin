<template>
  <section v-if="rights.visible" class="packing">
    <div class="tools">
      <a-space wrap>
        <a-tag v-if="rights.statusVisible && original?.approvedFlag != null" :color="approved ? 'success' : 'default'">{{
          approved ? '已审核' : '未审核'
        }}</a-tag>
        <a-radio-group v-if="showMatrix" v-model:value="mode" button-style="solid" :disabled="busy">
          <a-radio-button value="detail">箱规明细</a-radio-button>
          <a-radio-button value="sizes">分码件数</a-radio-button>
        </a-radio-group>
        <template v-if="!matrixMode && rights.save && unlocked && !item.disabledFlag">
          <a-button type="primary" data-design-button="箱规·保存" :disabled="!editable || !dirty" :loading="posting" @click="save">保存箱规</a-button>
          <a-button v-if="rights.add" data-design-button="箱规·添加" :disabled="!editable || full" @click="add">添加箱规</a-button>
          <a-button v-if="rights.copy" data-design-button="箱规·复制模板" :disabled="!editable || full || !templates.length" @click="openCopy(false)"
            >复制模板</a-button
          >
          <a-button v-if="rights.fromOther" data-design-button="箱规·从其他款号带入" :disabled="!editable || full" @click="openCopy(true)"
            >从其他款号带入</a-button
          >
          <a-button
            v-if="rights.copy && sizes.length"
            data-design-button="箱规·展开款码"
            :disabled="!canExpand"
            :title="expandHint"
            @click="openSizes"
          >
            展开款码
          </a-button>
          <a-button v-if="rights.remove" data-design-button="箱规·上移" :disabled="!canMove(-1)" @click="move(-1)">上移</a-button>
          <a-button v-if="rights.remove" data-design-button="箱规·下移" :disabled="!canMove(1)" @click="move(1)">下移</a-button>
          <a-button danger data-design-button="箱规·移除" :disabled="!editable || !removable" @click="remove">移除所选</a-button>
        </template>
        <a-button v-if="mayReview" :data-design-button="'箱规·' + reviewText" :disabled="busy || !reviewReady" :loading="reviewing" @click="review">{{
          reviewText
        }}</a-button>
        <a-button
          v-if="!matrixMode && (design.callable(hook) || (design.designing.value && design.schema.value?.appearance.flows?.[hook]))"
          data-design-button="发送所选箱规"
          :data-design-key="hook"
          :disabled="!list.targets.length || busy || design.designing.value"
          :loading="design.busy.value"
          @click="send"
          >发送所选</a-button
        >
        <a-button v-if="!matrixMode && table?.hasQuery" @click="table.reset()">重置筛选</a-button>
      </a-space>
      <a-space wrap>
        <span v-if="dirty" class="pending">本页未保存</span>
        <RowSettings v-if="!matrixMode" group="techBox" :disabled="busy || !original || stale || blocked" />
        <a-button :loading="loading" :disabled="busy" @click="reload">刷新</a-button>
      </a-space>
    </div>
    <div v-if="!matrixMode && copyOpen && rights.copy && unlocked" class="source">
      <label v-if="fromOther && rights.fromOther"
        >来源款号
        <ItemPicker kind="productionOrder" show-code show-name :value="picked?.id" :label="picked?.label" :disabled="!editable" @pick="pickSource" />
      </label>
      <label
        >来源模板
        <a-select
          :value="sourceName"
          show-search
          option-filter-prop="label"
          :options="sourceOptions"
          :disabled="!editable || !sourceOptions.length"
          :loading="copying"
          placeholder="请选择模板"
          @update:value="chooseTemplate"
        />
      </label>
      <label
        >新模板名
        <a-input v-model:value="targetName" placeholder="请填写新模板名" :maxlength="120" :disabled="!editable || !sourceName" />
      </label>
      <a-space wrap>
        <a-button type="primary" :disabled="!editable || !!copyIssue || !sourceName" @click="appendTemplate">{{
          preview.copies.length ? '追加' + preview.copies.length + '行' : '追加到本款'
        }}</a-button>
        <a-button :disabled="copying" @click="cancelCopy">取消</a-button>
      </a-space>
      <span :class="{ denied: !!copyIssue }">{{
        copyIssue || (fromOther ? '仅带入来源款已审核的模板。' : '复制当前模板。') + '只追加可新增的基础字段，核对后保存。'
      }}</span>
      <ReferenceValues
        v-if="fromOther && picked && rights.fromOther"
        source="productItem"
        label="来源款号"
        :id="picked.id"
        :enabled="active && available && rights.fromOther"
        inline
      />
    </div>
    <a-alert v-if="readbackWarning" type="warning" show-icon :message="readbackWarning" />
    <a-alert v-else-if="stale" type="warning" show-icon message="保存结果待核对，请刷新本页确认最新资料。" />
    <a-alert v-else-if="!original && !loading" type="warning" show-icon message="读取失败，请刷新本页重试。" />
    <a-alert v-else-if="blocked" type="info" show-icon message="请先保存款号资料或放弃主表修改，再维护箱规。" />
    <a-alert v-else-if="item.disabledFlag" type="info" show-icon message="已停用款号仅可查看。" />
    <a-alert
      v-else-if="original && (!rights.statusVisible || original.approvedFlag == null)"
      type="info"
      show-icon
      message="审核状态不可见，本页仅可查看。"
    />
    <div v-else class="caption">
      <span v-if="matrixMode">按模板和箱型查看全部款码的每箱件数，请在箱规明细中编辑。</span>
      <span v-else-if="approved">所有模板已锁定，撤审后可修改。</span>
      <span v-else-if="rights.save">同名行归入一个模板，所有模板整组保存、审核。{{ rights.view('styleSize') ? '款码留空适用全码。' : '' }}</span>
      <span v-else>箱规只读</span>
    </div>
    <div ref="host" class="grid">
      <RecordTable
        :table-id="TABLE_ID_CONST.EMBEDDED.ITEM_PACK_PREVIEW"
        v-if="matrixMode && original"
        key="matrix"
        size="small"
        bordered
        :pagination="false"
        row-key="key"
        :columns="matrix.columns"
        :data-source="matrix.rows"
        :scroll="scroll"
      />
      <RecordTable
        :table-id="TABLE_ID_CONST.EMBEDDED.ITEM_PACK_LINES"
        v-if="original && !matrixMode"
        key="detail"
        ref="table"
        size="small"
        bordered
        :pagination="false"
        v-bind="list.table"
        :columns="columns"
        :row-key="rowKey"
        :data-source="rows"
        :scroll="scroll"
        :local-value="localValue"
        @rows-change="visible = $event"
      >
        <template #bodyCell="{ record: row, column }">
          <RowCell v-if="column.dynamic" :rows="[row]" :item="column.dynamic" group="techBox" :editable="editable" />
          <template v-else>
            <span v-if="!canWrite(row, column.key)" class="value">{{ localValue(row, column.key) || '—' }}</span>
            <a-select
              v-else-if="column.key === 'styleSize'"
              v-model:value="row.styleSize"
              show-search
              allow-clear
              option-filter-prop="label"
              :aria-label="column.title"
              :options="sizeOptions(row)"
              :dropdown-style="sizeSource.columns.value.length ? optionWidth : undefined"
              :disabled="!editable"
              placeholder="全码"
              @dropdown-visible-change="sizeMenu = $event"
            >
              <template #option="entry"><SheetOption :entry="entry" /></template>
            </a-select>
            <a-auto-complete
              v-else-if="column.key === 'schemeName'"
              v-model:value="row.schemeName"
              :options="templates"
              :filter-option="filterTemplate"
              :disabled="!editable"
              :aria-label="column.title"
              ><a-input :maxlength="120" :aria-label="column.title" :disabled="!editable" placeholder="选择或填写模板"
            /></a-auto-complete>
            <a-input
              v-else
              v-model:value="row[column.key]"
              :disabled="!editable"
              :maxlength="column.maxlength"
              :aria-label="column.title"
              :inputmode="column.decimal ? 'decimal' : column.key === 'pieces' ? 'numeric' : 'text'"
            />
            <div v-if="unlocked && rights.save && !item.disabledFlag && column.key !== 'volume' && !canWrite(row, column.key)" class="denied">
              {{ row.id ? '无修改权限' : '无新增填写权限' }}
            </div>
          </template>
        </template>
      </RecordTable>
      <a-spin v-else-if="loading" />
    </div>
    <div v-if="original" class="count">
      <span v-if="rights.view('schemeName')">{{ templates.length }} 个模板</span>
      <span>共 {{ rows.length }} 条箱规</span>
      <span v-if="!matrixMode">已选 {{ list.selected.length }} 条</span>
    </div>
    <PackingSizeBrowser
      v-if="expansion && canExpand"
      :choices="expansion.choices"
      :reference-columns="sizeSource.columns.value"
      @column-visibility="sizeAnchors.changed"
      :caption="expansion.caption"
      :source-code="expansion.sourceCode"
      :remaining="expansion.remaining"
      @cancel="expansion = undefined"
      @confirm="expandSizes"
    >
      <template #reference-retry>
        <a-button v-if="sizeSource.failed.value" :loading="sizeSource.loading.value" @click="sizeSource.reload()">重新读取档案字段</a-button>
      </template>
    </PackingSizeBrowser>
  </section>
</template>
<script lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import { boxRights } from '/@/api/business/product/item/item-packing-model';
  export function packingVisible() {
    return boxRights(useUserStore()).visible;
  }
</script>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { itemPackingApi as api } from '/@/api/business/product/item/item-packing-api';
  import {
    boxColumns,
    boxPatch,
    boxVolume,
    normalizeBox,
    boxConflict,
    boxIssue,
    boxTemplates,
    copyTemplate,
    boxMatrix,
    type BoxRow,
    type BoxSheet,
    type BoxKey,
  } from '/@/api/business/product/item/item-packing-model';
  import { techOptions } from '/@/api/business/product/item/item-tech-model';
  import type { Item } from '/@/api/business/product/item/item-model';
  import { optionWidth, SheetOption, useSheetVariants, useSheetView, watchSheetSource } from '/@/views/business/product/item/components/tech-sheet-view';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import { useDesign } from '/@/components/business/design/page-design';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import PackingSizeBrowser from '/@/views/business/product/item/components/packing-size-browser.vue';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = withDefaults(defineProps<{ item: Item; blocked: boolean; active?: boolean; captureScroll?: () => (() => Promise<void>) | undefined }>(), {
    active: true,
  });
  const user = useUserStore();
  const rights = computed(() => boxRights(user, props.item));
  const design = useDesign();
  const dynamic = useRowColumns();
  const hook = '明细·techBox';
  const original = shallowRef<BoxSheet>();
  const rows = ref<BoxRow[]>([]);
  const visible = shallowRef<BoxRow[]>([]);
  const host = ref<HTMLElement>();
  const table = ref<{ hasQuery: boolean; reset: () => void }>();
  const scroll = { y: 'clamp(228px, 47vh, 760px)' };
  const posting = ref(false),
    reviewing = ref(false),
    loading = ref(false),
    stale = ref(false),
    prompting = ref(false),
    copying = ref(false);
  const saving = computed(() => posting.value || reviewing.value || prompting.value || copying.value);
  const busy = computed(() => saving.value || loading.value || design.busy.value);
  const approved = computed(() => rights.value.statusVisible && original.value?.approvedFlag === true);
  const unlocked = computed(() => rights.value.statusVisible && original.value?.approvedFlag === false);
  const available = computed(() => unlocked.value && rights.value.save && !props.item.disabledFlag && !props.blocked && !stale.value);
  const editable = computed(() => available.value && !busy.value);
  const canWrite = (row: BoxRow, key: BoxKey) => unlocked.value && !props.item.disabledFlag && rights.value.write(key, !row.id);
  const create = (key: BoxKey) => rights.value.write(key, true);
  const full = computed(() => rows.value.length >= 200);
  const columns = computed(() => [...boxColumns.filter((c) => rights.value.view(c.key)), ...dynamic.columns('techBox')]);
  const mode = ref('detail');
  const showMatrix = computed(() => (['schemeName', 'name', 'styleSize', 'pieces'] as const).every(rights.value.view));
  const matrixMode = computed(() => showMatrix.value && mode.value === 'sizes');
  const matrix = computed(() => boxMatrix(rows.value));
  const sizes = computed(() => (rights.value.view('styleSize') ? techOptions(props.item, {}, 'styleSize') : []));
  const sizeOptions = (row: BoxRow) =>
    row.styleSize && !sizes.value.some((s) => s.value === row.styleSize)
      ? sizeSource.withHistorical(row.styleSize)
      : sizeSource.options.value;
  function localValue(row: BoxRow, field: string) {
    const key = boxColumns.find((c) => c.key === field)?.key;
    if (!key || !rights.value.view(key)) return '';
    if (key === 'volume') return boxVolume(row);
    if (key === 'styleSize') return sizeOptions(row).find((s) => s.value === row.styleSize)?.label || row.styleSize || '全码';
    return String(row[key] ?? '');
  }
  let request = 0;
  const { list, rowKey, capture, readbackWarning } = useSheetView<BoxRow>(props, {
    rows, visible, busy, stale, apply,
    version: () => original.value?.version,
    fields: (row) => boxPatch(row, undefined, () => true),
  });
  const draft = computed(() => ({ id: props.item.id, techBox: rows.value }));
  const initial = computed(() => ({ id: props.item.id, techBox: original.value?.rows || [] }));
  provideRowSheet(
    () => draft.value,
    (key) => key === 'techBox' && editable.value,
    () => initial.value
  );
  const patches = computed(() => {
    const prior = new Map(original.value?.rows.map((r) => [r.id, r]));
    return rows.value.map((row) => {
      const before = row.id ? prior.get(row.id) : undefined;
      const patch = boxPatch(row, before, (key) => canWrite(row, key));
      dynamic.patch('techBox', row, before, patch);
      return patch;
    });
  });
  const dirty = computed(
    () =>
      !!original.value && !readbackWarning.value &&
      (rows.value.length !== original.value.rows.length ||
        patches.value.some((p, index) => !p.id || p.id !== original.value?.rows[index]?.id || Object.keys(p).length > 1))
  );
  const hasUnsavedChanges = () => dirty.value;

  async function locate(row: BoxRow) {
    table.value?.reset();
    await nextTick();
    list.clear();
    list.locate(rowKey(row));
    await nextTick();
    host.value?.querySelector?.<HTMLElement>('tr[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }
  function append(next: BoxRow[]) {
    if (!editable.value || !rights.value.add || !next.length) return;
    if (rows.value.length + next.length > 200) return message.warning('每款最多 200 条箱规');
    const index = rows.value.length;
    rows.value.push(...next);
    void locate(rows.value[index]);
  }
  function add() {
    append([{ schemeName: list.single?.schemeName?.trim() || templates.value[0]?.value || '' }]);
  }
  const templates = computed(() => (rights.value.view('schemeName') ? boxTemplates(rows.value) : []));
  const filterTemplate = (input: string, option?: { value?: unknown }) =>
    String(option?.value || '')
      .toLowerCase()
      .includes(input.toLowerCase());
  const copyOpen = ref(false),
    fromOther = ref(false);
  const picked = ref<{ id: string; label: string }>();
  const otherRows = shallowRef<BoxRow[]>([]);
  const sourceName = ref<string>();
  const targetName = ref('');
  const sourceRows = computed(() => (fromOther.value ? otherRows.value : rows.value));
  const sourceOptions = computed(() => boxTemplates(sourceRows.value));
  const preview = computed(() =>
    copyTemplate(sourceRows.value, sourceName.value || '', targetName.value, create, new Set(sizes.value.map((s) => s.value)))
  );
  const copyIssue = computed(() => {
    if (!sourceName.value) return '';
    if (!targetName.value.trim()) return '请填写新模板名';
    if (templates.value.some((t) => t.value === targetName.value.trim())) return '新模板名已存在，请换个名称';
    if (preview.value.invalid.length) return '本款没有以下可用款码，无法带入：' + preview.value.invalid.join('、');
    if (!preview.value.copies.length) return '来源模板已变化，请重新选择';
    if (preview.value.copies.length + rows.value.length > 200) return '追加后超过每款 200 条上限';
    return boxConflict(preview.value.copies)?.message || '';
  });
  function chooseTemplate(name?: string) {
    sourceName.value = name;
    targetName.value = name ? (templates.value.some((t) => t.value === name) ? name.slice(0, 116) + '（副本）' : name) : '';
  }
  function cancelCopy() {
    copyOpen.value = false;
    picked.value = undefined;
    otherRows.value = [];
    chooseTemplate();
  }
  function openCopy(other: boolean) {
    if (!editable.value || !rights.value.copy || (other && !rights.value.fromOther)) return;
    cancelCopy();
    fromOther.value = other;
    copyOpen.value = true;
    if (!other) chooseTemplate(list.single?.schemeName?.trim() || templates.value[0]?.value);
  }
  async function pickSource(id: string, code: string, name: string) {
    if (!editable.value || !rights.value.fromOther || !fromOther.value || !copyOpen.value) return;
    picked.value = undefined;
    otherRows.value = [];
    chooseTemplate();
    if (id === props.item.id) return message.info('请选择其他款号，本款请用“复制模板”');
    picked.value = { id, label: code + ' · ' + name };
    const seq = request,
      session = captureSession();
    copying.value = true;
    try {
      const { data } = await api.templates(props.item.id, id, session);
      if (seq !== request || !isCurrentSession(session) || !rights.value.fromOther || !available.value) return;
      if (data.version !== original.value?.version) {
        stale.value = true;
        return message.warning('本款箱规已变化，请刷新后重新带入');
      }
      if (!data.rows.length) return message.info('来源款号没有已审核的箱规');
      otherRows.value = data.rows.map(normalizeBox);
      chooseTemplate(sourceOptions.value[0]?.value);
    } catch (error) {
      if (seq === request && isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      copying.value = false;
    }
  }
  function appendTemplate() {
    if (!editable.value || !rights.value.copy || !sourceName.value || copyIssue.value || (fromOther.value && !rights.value.fromOther)) return;
    append(preview.value.copies);
    cancelCopy();
  }
  const expandHint = computed(() => {
    if (!list.single) return '请选择一条箱规作为来源';
    if (!list.single.styleSize?.trim() && !canWrite(list.single, 'styleSize')) return '展开全码行需要适用款码修改权';
    if (!user.canViewField('productItemSize', 'disabledFlag')) return '需要款码停用状态查看权才能核对启用款码';
    return '';
  });
  const canExpand = computed(() => !matrixMode.value && editable.value && rights.value.copy && !!sizes.value.length && !expandHint.value);
  function expansionPlan(row: BoxRow) {
    const scheme = row.schemeName?.trim(),
      name = row.name?.trim(),
      sourceCode = row.styleSize?.trim();
    if (!scheme || !name) return { issue: '请先填写包装模板和箱型' } as const;
    const active = (props.item.sizes ?? []).filter((s) => s.code && s.disabledFlag === false);
    const allowed = new Set(active.map((s) => s.code));
    if (allowed.size !== active.length) return { issue: '本款有重复的款码编码，请先核对款码' } as const;
    const { copies, invalid } = copyTemplate([row], scheme, scheme, create, allowed);
    if (invalid.length) return { issue: '款码 ' + invalid.join('、') + ' 已不可用，请改选启用的款码后再展开' } as const;
    if (!active.length) return { issue: '没有可确认启用状态的款码，请先核对款码' } as const;
    const used = new Set<string>();
    for (const entry of rows.value) {
      if (entry === row || entry.schemeName?.trim() !== scheme || entry.name?.trim() !== name) continue;
      const code = entry.styleSize?.trim();
      if (!code) return { issue: '同箱型已有全码行，请先移除重复行' } as const;
      if (code === sourceCode || used.has(code)) return { issue: '同一模板和箱型已有重复款码，请先核对箱规' } as const;
      used.add(code);
    }
    const choices = active.map((size) => ({
      code: size.code,
      name: size.name,
      referenceId: size.sizeId,
      state: size.code === sourceCode ? '来源行' : used.has(size.code) ? '已有箱规' : '可选',
    }));
    return { caption: scheme + ' · ' + name, sourceCode, choices, copy: copies[0], remaining: 200 - rows.value.length };
  }
  type Plan = Exclude<ReturnType<typeof expansionPlan>, { readonly issue: string }>;
  const expansion = shallowRef<Plan & { row: BoxRow; seq: number; session: ReturnType<typeof captureSession> }>();
  const sizeMenu = ref(false);
  const sizeAnchors = useReferenceAnchors();
  const sizeSource = useSheetVariants(
    () => props.item, 'styleSize',
    () => props.active && !matrixMode.value && editable.value && rights.value.view('styleSize') &&
      (sizeMenu.value || (!!expansion.value && canExpand.value && sizeAnchors.visible('code', 'name'))),
    { visibleCandidates: () => expansion.value?.choices }
  );
  watch([matrixMode, () => props.active, () => user.permissionVersion], () => { sizeMenu.value = false; });
  function openSizes() {
    const row = list.single;
    if (!row || !canExpand.value) return;
    const plan = expansionPlan(row);
    if (plan.issue !== undefined) return message.warning(plan.issue);
    expansion.value = { ...plan, row, seq: request, session: captureSession() };
  }
  function expandSizes(codes: string[]) {
    const before = expansion.value;
    expansion.value = undefined;
    if (!before || !codes.length || before.seq !== request || !isCurrentSession(before.session) || !canExpand.value) return;
    const { row } = before;
    if (row !== list.single || !rows.value.includes(row)) return;
    // 浏览期间不改草稿。确认前重新检查整单，同一模板和箱型的其他行可能被主表筛选隐藏。
    const plan = expansionPlan(row);
    if (plan.issue !== undefined) return message.warning(plan.issue);
    const selected = new Set(codes);
    const chosen = plan.choices.filter((size) => size.state === '可选' && selected.has(size.code));
    if (
      chosen.length !== codes.length ||
      plan.remaining !== before.remaining ||
      JSON.stringify(plan.copy) !== JSON.stringify(before.copy) ||
      JSON.stringify(plan.choices) !== JSON.stringify(before.choices)
    )
      return message.warning('箱规或款码已变化，请重新选择');
    const reuse = !plan.sourceCode;
    const additions = chosen.slice(reuse ? 1 : 0).map((size) => ({ ...plan.copy, styleSize: size.code }));
    if (additions.length > plan.remaining) return message.warning('展开后超过每款 200 条上限');
    if (reuse) row.styleSize = chosen[0].code;
    if (additions.length) append(additions);
    else void locate(row);
  }
  watch([canExpand, () => list.single], ([enabled, row]) => {
    if (!enabled || expansion.value?.row !== row) expansion.value = undefined;
  });
  const mayReorder = computed(() => rights.value.remove && dynamic.fields('techBox').every((field) => field.edit));
  const removable = computed(() => !!list.targets.length && list.targets.every((r) => !r.id || mayReorder.value));
  function remove() {
    if (!editable.value || !removable.value) return;
    const seq = request,
      session = captureSession(),
      selected = new Set(list.targets);
    prompting.value = true;
    Modal.confirm({
      title: '移除所选 ' + selected.size + ' 条箱规？',
      content: '保存箱规后生效。',
      okText: '移除',
      cancelText: '取消',
      okType: 'danger',
      onOk: () => {
        if (seq !== request || !isCurrentSession(session) || !available.value || (!mayReorder.value && [...selected].some((r) => r.id))) return;
        rows.value = rows.value.filter((r) => !selected.has(r));
        list.clear();
        list.locate(undefined);
      },
      afterClose: () => {
        prompting.value = false;
      },
    });
  }
  function canMove(delta: number) {
    return !!list.single && editable.value && mayReorder.value && !table.value?.hasQuery && !!rows.value[rows.value.indexOf(list.single) + delta];
  }
  function move(delta: number) {
    const row = list.single;
    if (!row || !canMove(delta)) return;
    const index = rows.value.indexOf(row);
    rows.value.splice(index, 1);
    rows.value.splice(index + delta, 0, row);
    list.locate(rowKey(row));
  }
  function send() {
    if (!design.callable(hook) || busy.value || !list.targets.length) return;
    if (props.blocked || dirty.value || stale.value || list.targets.some((row) => !row.id)) return message.info('请先保存款号和箱规');
    void design.runHook(hook, [props.item.id], { section: 'techBox', ids: list.targets.map((r) => r.id!) });
  }
  function apply(sheet: BoxSheet, retain = false) {
    expansion.value = undefined;
    rows.value = sheet.rows.map(normalizeBox);
    original.value = { ...sheet, rows: JSON.parse(JSON.stringify(rows.value)) };
    stale.value = false;
    if (!retain) {
      list.clear();
      list.locate(undefined);
      table.value?.reset();
    }
    if (!retain || sheet.approvedFlag) cancelCopy();
  }
  async function load(retain = false) {
    expansion.value = undefined;
    const seq = ++request,
      session = captureSession();
    const keep = retain && !!original.value && rights.value.visible;
    if (!keep) {
      readbackWarning.value = '';
      rows.value = [];
      visible.value = [];
      original.value = undefined;
      stale.value = false;
      mode.value = 'detail';
      cancelCopy();
    }
    if (!rights.value.visible) {
      loading.value = false;
      return;
    }
    const finish = capture(() => seq === request && isCurrentSession(session) && rights.value.visible, keep ? 'refresh' : 'load');
    loading.value = true;
    try {
      const { data } = await api.read(props.item.id, session);
      await finish(data);
    } catch (error) {
      if (seq === request && isCurrentSession(session) && !isStaleSessionError(error)) {
        if (keep) {
          stale.value = true;
          readbackWarning.value = '当前分组刷新失败，请重新刷新核对后再操作。';
        }
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === request) loading.value = false;
    }
  }
  function failure(error: unknown) {
    if (isStaleSessionError(error)) return;
    const { code, msg } = readSaveFailure(error);
    if (!code || code === 30004 || code === 30038 || msg?.includes('技术资料已变化')) stale.value = true;
    errorReporter.captureError(error);
  }
  async function save() {
    if (!editable.value || !dirty.value || !original.value) return false;
    const seq = ++request,
      session = captureSession();
    posting.value = true;
    try {
      for (const [index, row] of rows.value.entries()) {
        const issue = boxIssue(row, (key) => canWrite(row, key));
        if (issue) {
          mode.value = 'detail';
          await locate(row);
          message.warning('第 ' + (index + 1) + ' 行，' + issue);
          return false;
        }
      }
      if (showMatrix.value) {
        const conflict = boxConflict(rows.value);
        if (conflict) {
          mode.value = 'detail';
          await locate(rows.value[conflict.index]);
          message.warning(conflict.message);
          return false;
        }
      }
      const issue = dynamic.missing(draft.value, initial.value, (key) => key === 'techBox');
      if (issue) {
        mode.value = 'detail';
        message.warning(issue.message);
        return false;
      }
      const finish = capture(() => seq === request && isCurrentSession(session) && rights.value.visible);
      const { data } = await api.save(props.item.id, { version: original.value.version, rows: patches.value }, session);
      return await finish(data, '箱规已保存');
    } catch (error) {
      if (seq === request && isCurrentSession(session)) failure(error);
      return false;
    } finally {
      posting.value = false;
    }
  }
  const mayReview = computed(() => (approved.value ? rights.value.revoke : unlocked.value && rights.value.approve));
  const reviewText = computed(() => (approved.value ? '撤审' : '审核'));
  const reviewReady = computed(
    () => mayReview.value && !dirty.value && !stale.value && !!rows.value.length && !props.blocked && !props.item.disabledFlag
  );
  function review() {
    if (!reviewReady.value || !original.value || busy.value) return;
    const seq = request,
      session = captureSession(),
      sheet = original.value,
      action = reviewText.value;
    const submit = approved.value ? api.revoke : api.approve;
    reviewing.value = true;
    Modal.confirm({
      title: action + '本款全部包装模板？',
      content:
        '共 ' +
        templates.value.length +
        ' 个模板，' +
        rows.value.length +
        ' 条箱规。' +
        (approved.value ? '撤审后可继续维护。' : '审核后锁定所有模板，可供其他款号带入。'),
      okText: action,
      cancelText: '取消',
      onOk: async () => {
        if (seq !== request || !isCurrentSession(session) || !reviewReady.value) return;
        try {
          const finish = capture(() => seq === request && isCurrentSession(session) && rights.value.visible);
          const { data } = await submit(props.item.id, sheet.version, session);
          await finish(data, '箱规' + action + '成功');
        } catch (error) {
          if (seq === request && isCurrentSession(session)) failure(error);
        }
      },
      afterClose: () => {
        reviewing.value = false;
      },
    });
  }
  async function requestClose(destination = '切换') {
    if (saving.value) return false;
    if (!dirty.value) return true;
    const seq = request,
      session = captureSession(),
      canSave = editable.value;
    prompting.value = true;
    try {
      const choice = await confirmChanges(['包装模板与箱规'], canSave, '保存', destination);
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
  async function reload() {
    if (!busy.value && (await requestClose('刷新'))) await load(true);
  }
  watchSheetSource(props, user, () => 'box', () => rights.value.visible, () => dirty.value || saving.value, load);
  onBeforeUnmount(() => {
    request++;
  });
  defineExpose({ hasUnsavedChanges, requestClose, saving });
</script>
<style scoped lang="less">
  .packing {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    gap: 12px;
  }
  .tools,
  .source,
  .caption,
  .count {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;
  }
  .tools {
    justify-content: space-between;
  }
  .source {
    background: var(--di-canvas);
    padding: 12px;
    border-radius: 6px;
    align-items: flex-end;
  }
  .source label {
    display: grid;
    gap: 6px;
    flex: 1 1 192px;
    min-width: 0;
    max-width: 320px;
  }
  .source > span {
    flex-basis: 100%;
  }
  .source > span,
  .caption,
  .count {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .count {
    justify-content: flex-end;
  }
  .grid {
    min-width: 0;
  }
  .packing :deep(.ant-select) {
    width: 100%;
  }
  .value {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .packing .denied {
    color: var(--ant-color-error);
    font-size: 12px;
  }
  .pending {
    color: var(--di-link);
  }
</style>
