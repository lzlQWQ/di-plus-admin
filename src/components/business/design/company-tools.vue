<template>
  <div ref="root" class="company-tools">
    <PrintPreview
      v-if="!draft && !projection && !embedded && targets"
      :module="resource"
      :ids="printIds"
      :disabled="unsaved"
    />
    <div v-if="blocked && !saving" class="design-strip" role="status">
      <span class="design-tip">{{ readingLayout ? '正在读取最新页面设置' : conflict ? '其他窗口已更新布局，未发布的修改仍保留。' : '页面设置已变化，请重新读取后再操作。' }}</span>
      <a-button size="small" :loading="readingLayout || opening" @click="confirmDiscard(retry)">重新读取设置</a-button>
    </div>
    <a-button v-if="showWorkspace && !draft && !blocked" @click="workspace = true">{{ projection ? '来源字段' : '动态字段' }}</a-button>
    <a-button v-if="rights.edit && !projection && !draft" type="dashed" :loading="opening" :disabled="!schema || blocked" @click="start"
      ><template #icon><EditOutlined /></template>{{ designName }}</a-button
    >
    <a-button v-if="!blocked && !projection && !embedded && (design.callable('列表·独立发送') || draft && appearance.flows?.['列表·独立发送'])"
      :class="{'company-target':draft,'design-muted':draft && appearance.buttons.includes('列表·独立发送')}"
      :loading="design.busy.value" :disabled="draft ? !rights.buttons : !targets?.length || unsaved"
      @click="standalone">{{appearance.aliases?.['列表·独立发送'] || '发送通知'}}</a-button>
    <template v-if="draft">
      <div class="design-strip" role="group" aria-label="公司布局操作">
        <a-button v-if="rights.publish" type="primary" @click="publish" :loading="saving" :disabled="blocked">发布到全公司</a-button>
        <span v-if="!rights.publish" class="design-tip">仅预览，未获发布权限</span>
        <a-button v-if="rights.fields || rights.required || rights.layout || (rights.buttons && !businessOnly)" @click="openFields()" :disabled="saving || blocked"
          ><template #icon><FormOutlined /></template>字段管理</a-button
        >
        <a-button v-if="rights.layout && !embedded && !compact" :disabled="saving || blocked" @click="settings('columns')">
          <template #icon><TableOutlined /></template>配置表头
        </a-button>
        <a-button v-if="rights.layout || rights.buttons || rights.required" @click="settings(rights.layout || rights.required ? 'form' : 'buttons')" :disabled="saving || blocked"
          ><template #icon><EyeOutlined /></template>显示与隐藏</a-button
        >
        <a-button @click="confirmDiscard(cancel)" :disabled="saving">退出设计</a-button>
      </div>
      <div v-if="selected && !blocked" class="design-strip" role="group" aria-label="选中项操作">
        <strong>{{ selected.label }}</strong>
        <a-button v-if="!selected.button && rights.layout" :disabled="saving || visiblePosition <= 0" @click="move(-1)"
          ><template #icon><ArrowLeftOutlined /></template>左移</a-button
        >
        <a-button v-if="!selected.button && rights.layout" :disabled="saving || visiblePosition >= visibleKeys.length - 1" @click="move(1)"
          ><template #icon><ArrowRightOutlined /></template>右移</a-button
        >
        <a-button v-if="selected.button ? rights.buttons && selected.key !== '保存' : rights.layout" @click="hide" :disabled="saving"
          ><template #icon><EyeInvisibleOutlined /></template>隐藏{{ selected.button ? '按钮' : '列' }}</a-button
        >
        <a-button v-if="(rights.fields || rights.required || rights.layout) && selected.key.startsWith('ext_')" :disabled="saving" @click="openFields(selected.key)">编辑字段</a-button>
        <a-button v-if="rights.buttons && selected.button" :disabled="saving" @click="buttonOpen=true">按钮设置</a-button>
      </div>
      <span v-else-if="!blocked" class="design-tip">{{ embedded ? '编辑公司共享字段' : '点虚线按钮或列头调整 · 暂不应用个人列设置' }}</span>
      <a-drawer v-if="selected?.button && rights.buttons" v-model:open="buttonOpen" title="按钮设置" :width="'min(560px,100vw)'">
        <div class="sort-hint">
          <strong>{{selected.label}}</strong>
          <a-switch v-if="selected.key !== '保存'" :checked="!appearance.buttons.includes(selected.key)" checked-children="全公司显示" un-checked-children="全公司隐藏"
            @change="switchButton(selected.key)" />
        </div>
        <Binding :key="selected.key" :resource="resource" :appearance="appearance" :label="selected.label" :button-key="selected.key" :trigger="action" />
        <template #footer><div class="sort-hint"><span>完成后点击「发布到全公司」生效</span><a-button type="primary" @click="buttonOpen=false">完成</a-button></div></template>
      </a-drawer>
      <a-drawer v-model:open="restore" title="公司显示设置" :width="'min(480px,100vw)'">
        <p>取消勾选后，全公司默认隐藏。个人列设置仍单独保留。此处只控制界面，数据访问仍由权限控制。</p>
        <a-tabs v-model:active-key="settingsTab">
          <a-tab-pane v-if="rights.layout && !compact" key="columns" tab="列表表头">
            <p class="design-tip">勾选列并拖动排序。发布后，仅有字段查看权的用户能看到对应数据。</p>
            <div v-if="headerFields.length" class="dynamic-heads">
              <strong>动态字段</strong>
              <a-checkbox v-for="field in headerFields" :key="field.code" :checked="listed(field.code)"
                @change="toggle('hidden', field.code)">{{ field.name }}</a-checkbox>
            </div>
            <div class="sort-hint">
              <span>拖动左侧手柄排序，勾选控制显示</span>
              <a-button type="link" :disabled="!orderChanged" @click="appearance.order = [...previousOrder]">撤销本次排序</a-button>
            </div>
            <div ref="columnList" class="column-order" role="list" aria-label="公司列表列顺序">
              <div v-for="(c, i) in settingsColumns" :key="keyOf(c)" class="column-entry" :class="{ 'is-selected': selectedColumn === keyOf(c) }" role="listitem">
                <a-button
                  class="drag-grip"
                  type="text"
                  :aria-label="'移动列 ' + c.title"
                  title="拖动排序，也可用上下方向键"
                  @keydown.up.prevent="reorder(i, i - 1)"
                  @keydown.down.prevent="reorder(i, i + 1)"
                  @keydown.home.prevent="reorder(i, 0)"
                  @keydown.end.prevent="reorder(i, settingsColumns.length - 1)"
                >
                  <template #icon><HolderOutlined /></template>
                </a-button>
                <a-checkbox :checked="listed(keyOf(c))" @change="toggle('hidden', keyOf(c))">{{ c.title }}</a-checkbox>
                <small>{{ !listed(keyOf(c)) ? '已隐藏' : i + 1 }}</small>
              </div>
            </div>
            <a-empty v-if="!settingsColumns.length" description="没有可排列的列" />
          </a-tab-pane>
          <a-tab-pane v-if="rights.layout || rights.required" key="form" tab="详情字段">
            <p v-if="candidates.length || fields.length" class="design-tip">
              必填项须显示。值校验只检查已填写的内容，未修改的历史值可保留。
            </p>
            <a-input v-if="formOptions.length > 8" v-model:value="fieldKeyword" placeholder="查找字段" allow-clear />
            <div v-for="c in filteredOptions" :key="c.value" class="setting form-setting">
              <a-checkbox
                v-if="rights.layout && (original || c.dynamic)"
                :checked="!appearance.formHidden.includes(c.value)"
                :disabled="cannotHide(c.value)"
                :aria-label="'显示' + c.label"
                @change="toggle('formHidden', c.value)"
                >{{ c.label }}<small v-if="c.dynamic" class="design-tip"> · 动态</small></a-checkbox
              >
              <span v-else class="field-label">{{ c.label }}</span>
              <CompanyRequired
                v-if="rights.required && ((c.dynamic && !generatedByWorkflow(resource)) || required.includes(c.value) || candidateKeys.has(c.value))"
                :appearance="appearance"
                :rule-kind="candidateRule(c.value)"
                :locked="required.includes(c.value)"
                :field="c.value"
                :label="c.label"
                :dynamic="c.dynamic"
              />
            </div>
            <a-empty v-if="!filteredOptions.length" :description="formOptions.length ? '未找到匹配字段' : '还没有动态字段'" />
          </a-tab-pane>
          <a-tab-pane v-if="rights.buttons" key="buttons" tab="操作按钮">
            <div v-for="name in buttonNames" :key="name" class="setting">
              <a-checkbox :disabled="['详情·保存', '保存'].includes(name)" :checked="!appearance.buttons.includes(name)" @change="toggle('buttons', name)">{{ name }}</a-checkbox>
            </div>
          </a-tab-pane>
        </a-tabs>
        <template #footer>
          <div class="sort-hint"><span>关闭后预览，发布后全公司生效</span><a-button @click="restore = false">完成</a-button></div>
        </template>
      </a-drawer>
    </template>
    <DesignTools v-if="!projection" ref="editor" embedded :disabled="saving || blocked" :anchors="anchors" @published="published" />
    <Workspace v-if="workspace && design.access.value.query" @close="workspace = false" @saved="saved" />
    <a-button v-for="key in children" :key="key" @click="child = key">{{ modules[key].title }}字段</a-button>
    <a-drawer v-if="child" :open="true" :width="'min(800px,100vw)'" :title="modules[child].title" @close="child = undefined">
      <CompanyTools :key="child" :module="child" :columns="[]" :rows="[]" embedded />
    </a-drawer>
  </div>
</template>
<script setup lang="ts">
  import { ref, computed, watch, onMounted, onBeforeUnmount, onDeactivated, nextTick } from 'vue';
  import Sortable from 'sortablejs';
  import {
    HolderOutlined,
    TableOutlined,
    EditOutlined,
    FormOutlined,
    EyeOutlined,
    EyeInvisibleOutlined,
    ArrowLeftOutlined,
    ArrowRightOutlined,
  } from '@ant-design/icons-vue';
  import { Modal, message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { getRequest } from '/@/lib/axios';
  import { canReadFieldHistory, designRights, extensionOnly, generatedByWorkflow, modules, type Module } from './modules';
  import { provideDesign, openBusinessDetail, listButtonTrigger, designKey, type Values, type Designer, type Appearance } from './page-design';
  import { inject } from 'vue';
  import DesignTools from './design-tools.vue';
  import PrintPreview from '/@/components/business/print/print-preview.vue';
  import Binding from '/@/views/system/webhook/binding.vue';
  import {paintLabel} from './detail-pick';
  const buttonOpen=ref(false);
  import CompanyRequired from './company-required.vue';
  import { isRequired, systemFields, systemFieldOptions } from './required-fields';
  import Workspace from './workspace.vue';
  import { itemGroups } from '/@/views/business/product/item/components/item-sections';
  import { fieldNames } from '/@/api/business/product/item/item-model';
  import { fields as materialFields, materialLinks } from '/@/constants/business/material/item/item-const';

  import { bindExtraColumns, companyOrder, designColumns, moveColumn, personalColumns } from './company-order';
  type Column = { key?: string; dataIndex?: string; title?: unknown; personalOrder?: boolean };
  type Row = { id?: string; itemId?: string; children?: Row[]; extensions?: Values };
  const props = defineProps<{ module: Module; columns: readonly object[]; rows: readonly object[]; targets?:readonly Row[]; unsaved?: boolean; compact?: boolean; embedded?: boolean; inlineValues?: boolean }>();
  const emit = defineEmits(['changed']);
  const user = useUserStore();
  const parent = inject(designKey, null);
  const resource = props.module;
  const printIds = computed(() => props.targets?.map(row => row.id ?? '') ?? []);
  const meta = modules[resource];
  const opening = ref(false);
  let requestNo = 0;
  const split: Partial<Record<Module, string>> = { basicWarehouse: '仓库', basicLocation: '库位', productSize: '尺码', productSizeGroup: '尺码组' };
  const designName = split[resource] ? split[resource] + ' · 公司页面设计' : '公司页面设计';
  const projection = meta.source !== resource;
  // 独立业务只允许读取原列表返回的值，不能按行键另查通用记录或打开通用工作簿。
  const businessOnly = extensionOnly(resource);
  const inline = computed(() => businessOnly || props.inlineValues);
  const original = ['productItem', 'materialItem', 'materialAccessory'].includes(resource);
  const design = provideDesign(resource, true);
  const { fields, schema, rights, layoutStale, readingLayout } = design;
  // 只有明细动态列的原单也可以逐条查看历史，不为来源投影打开审计入口。
  const showWorkspace = computed(() => !businessOnly && design.access.value.query &&
    (fields.value.length > 0 || (design.rowFields.value.length > 0 && canReadFieldHistory(resource, user))));
  const child = ref<Module>();
  const children = computed(() =>
    props.embedded || props.compact || ['basicLocation', 'productSize'].includes(resource)
      ? []
      : (Object.keys(modules) as Module[]).filter(
          (k) => k !== resource && modules[k].path === meta.path && user.hasPermission(modules[k].permission + ':query') &&
            (!extensionOnly(k) || designRights(k, user).edit)
        )
  );
  const editor = ref<InstanceType<typeof DesignTools>>();
  const root = ref<HTMLElement>();
  const workspace = ref(false),
    restore = ref(false),
    saving = ref(false);
  const draft = ref<Designer['page']>();
  const editorStale = ref(false);
  const conflict = ref(false);
  const blocked = computed(() => layoutStale.value || editorStale.value);
  const referencesReady = computed(() => design.access.value.query && !!schema.value && !draft.value && !blocked.value);
  const settingsTab = ref('columns');
  function settings(tab: string) {
    settingsTab.value = tab;
    restore.value = true;
  }
  // 设计时纳入尚未加入列表的动态定义，预览值仍取业务接口的可见字段。
  const headerFields = computed(() => blocked.value ? [] : (draft.value?.fields ?? []).filter(
    (f): f is typeof f & { code: string } => !!f.code && f.active && !f.anchor.startsWith('rows.')
  ));
  function listed(key: string) {
    return !appearance.value.hidden.includes(key) && !headerFields.value.some(f => f.code === key && !f.inList);
  }
  const selected = ref<{ label: string; key: string; button: boolean }>();
  const selectedColumn = computed(() => selected.value?.button ? undefined : selected.value?.key);
  const buttonNames = ref<string[]>([]);
  const required = systemFields(resource);
  const candidates = ref<NonNullable<Designer['requiredCandidates']>>([]);
  let initialLayout = '';
  const candidateRule = (key: string) => candidates.value.find((option) => option.value === key)?.ruleKind;
  const candidateKeys = computed(() => new Set(candidates.value.map((c) => c.value)));
  const fieldKeyword = ref('');
  const anchors =
    resource === 'productItem'
      ? itemGroups.flatMap((g) => g.fields.map((k) => ({ value: k, label: g.title + ' · ' + fieldNames[k] + ' 后' })))
      : original
      ? [
          'code',
          'name',
          'categoryId',
          'composition',
          'gramWeight',
          'fabricWidth',
          'colors',
          'purchaseUnitId',
          'processUnitId',
          'shrinkWarp',
          'shrinkWeft',
          'lossRate',
          'supplierName',
          'supplierCode',
          'costPrice',
          'purchasePrice',
          'netPrice',
          'minOrder',
          'leadDays',
          'safetyStock',
          ...materialLinks.map(({ key }) => key),
          'imageIds',
          'attachmentIds',
          'remark',
        ].map((k) => ({ value: k, label: (materialFields.find((f) => f.key === k)?.title ?? k) + ' 后' }))
      : [{ value: 'record', label: '主记录 · 动态字段' }];
  const formOptions = computed(() => {
    const fixed = original
      ? anchors.map((a) => ({ value: a.value, label: a.label.replace(/ 后$/, '') }))
      : [...systemFieldOptions(resource, anchors), ...candidates.value];
    return [
      ...fixed.map((a) => ({ ...a, dynamic: undefined })),
      ...fields.value.map(({ field }) => ({
        value: field.code,
        label: field.name,
        dynamic: draft.value?.fields.find((f) => f.code === field.code),
      })),
    ];
  });
  const filteredOptions = computed(() => formOptions.value.filter((c) => c.label.toLowerCase().includes(fieldKeyword.value.trim().toLowerCase())));
  function cannotHide(key: string) {
    return required.includes(key) || isRequired(appearance.value, key) ||
      draft.value?.fields.some((f) => f.code === key && f.required);
  }
  const action = computed(() => selected.value?.button ? listButtonTrigger(resource, selected.value.key) : undefined);
  const blank = (): Appearance => ({ order: [], hidden: [], formHidden: [], buttons: [] });
  const appearance = computed(() => draft.value?.appearance ?? schema.value?.appearance ?? blank());
  const keyOf = (c: Column) => String(c.dataIndex ?? c.key ?? '');
  const extras = ref<Record<string, Row>>({});
  let seq = 0;
  // 款工艺路线的左表是 ProductItemRouteItemSummaryVO，该表的 id 即所属款号。
  function rowId(row: Row) {
    return (resource === 'productItemRoute' ? row.itemId ?? row.id : row.id) ?? '';
  }
  function collect(rows: readonly Row[]): string[] {
    return rows.flatMap((r) => [...(r.id || r.itemId ? [rowId(r)] : []), ...collect(r.children ?? [])]);
  }
  async function populate() {
    const token = ++seq,
      session = captureSession();
    extras.value = {};
    if (original || inline.value || props.compact || !design.access.value.query || layoutStale.value || !design.columns.value.length) return;
    const ids = [...new Set(collect(props.rows))].filter((id) => /^[0-9]+$/.test(id));
    const result: Record<string, Row> = {};
    for (let i = 0; i < ids.length; i += 150) {
      const { data } = (await getRequest('/admin/pageFields/' + resource + '/page', {
        ids: ids.slice(i, i + 150).join(','),
        size: 150,
      })) as unknown as { data: { rows: Row[] } };
      if (token !== seq || !isCurrentSession(session) || layoutStale.value || !design.access.value.query) return;
      for (const r of data.rows) if (r.id) result[r.id] = r;
    }
    extras.value = result;
  }
  watch([() => props.rows, schema, layoutStale], populate, { immediate: true });
  watch(
    () => parent?.schema.value?.revision,
    (revision, old) => {
      if (parent?.resource === resource && (original || inline.value) && old !== undefined && revision !== undefined &&
        revision > (schema.value?.revision ?? -1) && !layoutStale.value) void design.retryLayout();
    }
  );
  if (!original && !props.compact) {
    bindExtraColumns(() => props.columns, () => design.columns.value
      .filter(c => !schema.value?.appearance.hidden.includes(c.dataIndex))
      .map(({ title, dataIndex, width }) => ({ title, dataIndex, width })));
  }
  const available = computed(() => {
    const list: Column[] = [...(draft.value ? designColumns(props.columns) : props.columns)];
    if (blocked.value) return list.filter(c => !keyOf(c).startsWith('ext_') && !keyOf(c).startsWith('reference.'));
    const snapshots = extras.value;
    const layout = schema.value;
    const display = (key: string, row: Row) => {
      if (layout !== schema.value || snapshots !== extras.value || blocked.value || !design.access.value.query) return '';
      return design.display(key, original || inline.value ? row : snapshots[rowId(row)] ?? {});
    };
    if (!original)
      list.splice(
        Math.min(3, list.length),
        0,
        ...design.columns.value.map((c) => ({
          ...c,
          companyDisplay: (r: Row) => display(c.dataIndex, r),
          customRender: ({ record }: { record: Row }) => display(c.dataIndex, record),
        }))
      );
    for (const field of headerFields.value) {
      if (list.some(c => keyOf(c) === field.code)) continue;
      const render = (row: Row) => display(field.code, row);
      const column = { title: field.name, dataIndex: field.code, width: 156, headerQuery: 'resize' as const,
        companyDisplay: render, customRender: ({record}: {record: Row}) => render(record) };
      list.push(column);
    }
    return draft.value || original ? list : personalColumns(props.columns, list, new Set(design.columns.value.map(c => c.dataIndex)));
  });
  function ordered() {
    return companyOrder(available.value, appearance.value.order, keyOf, !!draft.value);
  }
  const keys = computed(() => [...new Set(ordered().map(keyOf).filter(Boolean))]);
  const visibleKeys = computed(() => keys.value.filter(listed));
  const visiblePosition = computed(() => visibleKeys.value.indexOf(selected.value?.key ?? ''));
  const position = computed(() => keys.value.indexOf(selected.value?.key ?? ''));
  function currentColumn(key: string) {
    return draft.value && !blocked.value && listed(key) ? ordered().find(c => keyOf(c) === key) : undefined;
  }
  watch(() => selectedColumn.value && currentColumn(selectedColumn.value)?.title, title => {
    if (!selected.value || selected.value.button) return;
    if (!title) selected.value = undefined;
    else selected.value.label = String(title);
  });
  const arranged = computed(() => {
    const all = ordered();
    const list = all.filter((c) => listed(keyOf(c)));
    if (!draft.value || blocked.value) return list;
    return list.map((c) => ({
      ...c,
      companySelected: selectedColumn.value === keyOf(c),
      companySelect: () => {
        const active = currentColumn(keyOf(c));
        if (active && !saving.value) selected.value = { key: keyOf(active), label: String(active.title), button: false };
      },
    }));
  });
  function detail(id: string | undefined, open: () => unknown) {
    if (!design.callable('详情', 'click')) return open();
    const session = captureSession();
    const rev = schema.value?.revision;
    return openBusinessDetail(resource, id, open, (key) => {
      if (isCurrentSession(session) && rev === schema.value?.revision) void design.runHook('详情', [key]);
    });
  }
  const selectionEnabled = computed(() => !projection && !props.embedded && design.callable('列表·独立发送'));
  const hasCreateFields = computed(() => fields.value.some((f) => f.create));
  defineExpose({ arranged, detail, selectionEnabled, hasCreateFields, referencesReady });
  const columnList = ref<HTMLElement>();
  const previousOrder = ref<string[]>([]);
  const orderChanged = computed(() => JSON.stringify(previousOrder.value) !== JSON.stringify(appearance.value.order));
  const settingsColumns = computed(() =>
    Array.from(
      new Map(
        ordered()
          .filter((c) => keyOf(c))
          .map((c) => [keyOf(c), c])
      ).values()
    )
  );
  watch(restore, (open) => {
    if (open) {
      previousOrder.value = [...appearance.value.order];
      fieldKeyword.value = '';
    }
  });
  function reorder(from: number, to: number) {
    if (!draft.value || saving.value || blocked.value || from === to || from < 0 || to < 0 || to >= keys.value.length) return;
    appearance.value.order = moveColumn(keys.value, from, to, appearance.value.order);
  }
  function move(delta: number) {
    if (visiblePosition.value >= 0) reorder(position.value, keys.value.indexOf(visibleKeys.value[visiblePosition.value + delta]));
  }
  watch(
    columnList,
    (element, _before, onCleanup) => {
      if (!element) return;
      const sortable = Sortable.create(element, {
        animation: 140,
        handle: '.drag-grip',
        draggable: '.column-entry',
        ghostClass: 'column-ghost',
        chosenClass: 'column-chosen',
        forceFallback: true,
        fallbackTolerance: 4,
        scrollSensitivity: 54,
        scrollSpeed: 12,
        onEnd({ oldIndex, newIndex, item }) {
          if (oldIndex == null || newIndex == null || oldIndex === newIndex) return;
          // 先还原拖动库的临时 DOM 顺序，随后交给 Vue 按稳定字段键渲染。
          item.remove();
          element.insertBefore(item, element.children[oldIndex] ?? null);
          reorder(oldIndex, newIndex);
        },
      });
      onCleanup(() => sortable.destroy());
    },
    { flush: 'post' }
  );
  function toggle(group: 'hidden' | 'buttons' | 'formHidden', key: string) {
    if (!draft.value || saving.value || blocked.value) return;
    const list = appearance.value[group];
    const dynamic = group === 'hidden' && headerFields.value.find(f => f.code === key);
    if (dynamic) {
      if (!rights.value.layout) return;
      const show = !listed(key);
      if (!show && arranged.value.length <= 1) return message.warning('请至少保留一列');
      dynamic.inList = show;
      appearance.value.hidden = list.filter(k => k !== key);
      if (!show && selectedColumn.value === key) selected.value = undefined;
      return;
    }
    if (group === 'hidden' && !list.includes(key) && arranged.value.length <= 1) return message.warning('请至少保留一列');
    if (group === 'formHidden' && cannotHide(key)) return;
    if (group === 'buttons' && ['详情·保存', '保存'].includes(key)) return;
    if (list.includes(key)) list.splice(list.indexOf(key), 1);
    else {
      list.push(key);
      if (selected.value?.key === key && group === (selected.value.button ? 'buttons' : 'hidden')) selected.value = undefined;
    }
  }
  function hide() {
    if (selected.value && (selected.value.button || currentColumn(selected.value.key)))
      toggle(selected.value.button ? 'buttons' : 'hidden', selected.value.key);
  }
  let host: HTMLElement | undefined, observer: MutationObserver | undefined;
  function switchButton(key:string){
    const list=appearance.value.buttons;
    if(list.includes(key))list.splice(list.indexOf(key),1);else list.push(key);
  }
  function standalone(){
    if(draft.value){
      selected.value={key:'列表·独立发送',label:'发送通知',button:true};
      buttonOpen.value=true;
    }else void design.runHook('列表·独立发送',(props.targets??[]).map(r=>resource==='productItemRoute'? r.itemId ?? r.id ?? '' : r.id ?? ''));
  }
  const label = (button: HTMLElement) => {
    if (button.dataset.companyKey) return button.dataset.companyKey;
    const name = (button.innerText || button.textContent || '').replace(/\s+/g, '');
    if (resource === 'processOperation' && name === '复制') return '复制新增';
    return ['新单', '新增'].includes(name) ? '新建' : name === '编辑' ? '详情' : name;
  };
  function buttons() {
    return Array.from(host?.querySelectorAll<HTMLElement>('button') ?? []).filter((b) =>
      !b.closest('.company-tools, .ant-tree, .ant-input-affix-wrapper, [data-ignore-buttons]') && label(b));
  }
  function repaint() {
    const set = buttons();
    for (const b of set) {
      const key=label(b);
      const alias=appearance.value.aliases?.[key];
      if(alias)b.dataset.companyKey=key;
      paintLabel(b,alias);
      if(!alias)delete b.dataset.companyKey;
      const hidden=appearance.value.buttons.includes(key);
      b.classList.toggle('company-hidden', !draft.value && hidden);
      b.classList.toggle('design-muted',!!draft.value && hidden);
      b.classList.toggle('company-target', !!draft.value);
      b.classList.toggle('company-picked', !!draft.value && !!selected.value?.button && selected.value.key === label(b));
    }
    buttonNames.value = [...new Set([...set.map(label), ...appearance.value.buttons])];
  }
  function pick(e: MouseEvent) {
    let b = (e.target as HTMLElement).closest('button') as HTMLElement | null;
    if (!b && draft.value)
      b =
        buttons().find((item) => {
          const bounds = item.getBoundingClientRect();
          return e.clientX >= bounds.left && e.clientX <= bounds.right && e.clientY >= bounds.top && e.clientY <= bounds.bottom;
        }) ?? null;
    if (!b || !buttons().includes(b)) return;
    if(!draft.value)return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (saving.value || blocked.value) return;
    buttonOpen.value=rights.value.buttons;
    selected.value = { key: label(b), label: label(b), button: true };
  }
  onMounted(() => {
    if (projection || props.embedded || typeof MutationObserver === 'undefined' || typeof root.value?.closest !== 'function') return;
    host = root.value?.closest<HTMLElement>('[data-button-area]') ?? root.value?.parentElement ?? undefined;
    host?.addEventListener('click', pick, true);
    observer = new MutationObserver(repaint);
    if (host) observer.observe(host, { childList: true, subtree: true, characterData: true });
    repaint();
  });
  watch([appearance, draft, selected], repaint, { deep: true });
  onBeforeUnmount(() => {
    requestNo++;
    seq++;
    observer?.disconnect();
    host?.removeEventListener('click', pick, true);
    for (const b of buttons()) b.classList.remove('company-hidden', 'company-target', 'company-picked');
  });
  onDeactivated(() => {
    cancel();
    workspace.value = false;
    child.value = undefined;
  });
  watch(rights, cancel);
  watch(blocked, value => {
    if (!value) return;
    selected.value = undefined;
    buttonOpen.value = false;
    restore.value = false;
  });
  watch(schema, (_new, previous) => {
    if (previous && !_new) cancel();
    else if (previous && _new && !design.publishing.value && !editorStale.value && previous.revision !== _new.revision) {
      if (draft.value && JSON.stringify(draft.value) !== initialLayout) {
        conflict.value = true;
        editorStale.value = true;
      } else cancel();
    }
    // 发布事件已同时通知父子视图。仅向落后的实例补读，避免两个端点不同步时反复互刷。
    if (_new && parent?.resource === resource && !parent.layoutStale.value &&
      _new.revision > (parent.schema.value?.revision ?? -1)) void parent.retryLayout();
  });
  function install(data: Designer) {
    candidates.value = data.requiredCandidates ?? [];
    initialLayout = JSON.stringify(data.page);
    // 字段抽屉可继续编辑，不能让它未发布的修改进入公司布局草稿。
    draft.value = JSON.parse(initialLayout);
    conflict.value = false;
    previousOrder.value = [...data.page.appearance.order];
    editorStale.value = false;
  }
  function published(data?: Designer) {
    if (!draft.value || !rights.value.edit) return;
    if (data) install(data);
    else editorStale.value = true;
  }
  async function retry() {
    if (opening.value || saving.value || readingLayout.value || !blocked.value) return;
    const session = captureSession(), current = requestNo;
    opening.value = true;
    try {
      if (layoutStale.value && !await design.retryLayout()) return;
      if (current !== requestNo || !isCurrentSession(session) || !editorStale.value || !draft.value || !rights.value.edit) return;
      const { data } = await design.configure();
      if (current !== requestNo || !isCurrentSession(session) || !draft.value || !rights.value.edit) return;
      if (!layoutStale.value && data.page.revision === schema.value?.revision) install(data);
      else message.warning('页面设置已再次更新，请重新读取');
    } finally {
      if (current === requestNo) opening.value = false;
    }
  }
  async function start() {
    if (!rights.value.edit || opening.value || !schema.value || blocked.value) return;
    const session = captureSession();
    const current = ++requestNo;
    opening.value = true;
    try {
      const { data } = await design.configure();
      if (current !== requestNo || !isCurrentSession(session) || !rights.value.edit || blocked.value) return;
      if (data.page.revision !== schema.value?.revision) {
        await design.retryLayout();
        if (current !== requestNo || !isCurrentSession(session) || !rights.value.edit || blocked.value) return;
        if (data.page.revision !== schema.value?.revision) return message.warning('页面设置已更新，请重新打开设计');
      }
      install(data);
    } finally {
      if (current === requestNo) opening.value = false;
    }
  }
  function confirmDiscard(done: () => void) {
    const page = draft.value;
    if (!page || (editorStale.value && !conflict.value) || JSON.stringify(page) === initialLayout) return done();
    Modal.confirm({
      title: '放弃未发布的布局修改？',
      content: '放弃后无法恢复本次的列顺序和显示设置。',
      okText: '放弃修改',
      cancelText: '保留修改',
      onOk: () => {
        if (draft.value === page && rights.value.edit && !saving.value && !opening.value) return done();
      },
    });
  }
  function cancel() {
    requestNo++;
    opening.value = false;
    draft.value = undefined;
    conflict.value = false;
    editorStale.value = false;
    candidates.value = [];
    initialLayout = '';
    buttonOpen.value=false;
    restore.value = false;
    selected.value = undefined;
  }
  function publish() {
    if (!rights.value.publish || !draft.value || saving.value || blocked.value) return;
    if (JSON.stringify(draft.value) === initialLayout) {
      message.info('公司布局没有变化');
      return;
    }
    const session = captureSession(), current = requestNo, page = draft.value;
    Modal.confirm({
      title: '发布到全公司？',
      content: '新布局对所有用户生效，个人配置和字段权限会保留。',
      okText: '确认发布',
      onOk: async () => {
        if (page !== draft.value || current !== requestNo || !isCurrentSession(session) || !rights.value.publish || saving.value || blocked.value) return;
        saving.value = true;
        try {
          const latest = await design.publish(page);
          if (page === draft.value && current === requestNo && isCurrentSession(session)) published(latest);
        } finally {
          saving.value = false;
        }
      },
    });
  }
  async function openFields(code?: string, op?: string) {
    if (blocked.value || (code && !currentColumn(code))) return;
    if (JSON.stringify(draft.value) !== initialLayout)
      return message.info('请先发布布局调整，或退出设计后重试');
    await nextTick();
    if (blocked.value || (code && !currentColumn(code))) return;
    await editor.value?.openEditor(undefined, code, op);
  }
  function saved() {
    void populate();
    emit('changed');
  }
</script>
<style scoped>
  .dynamic-heads {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 12px 0;
    align-items: center;
  }
  .company-tools,
  .design-strip,
  .setting {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }
  .company-tools:empty {
    display: none;
  }
  .company-tools > .ant-btn,
  .design-strip > .ant-btn {
    margin: 0;
  }
  .design-strip > strong {
    padding-inline: 8px;
    overflow-wrap: anywhere;
  }
  .design-tip {
    color: var(--di-text-secondary);
    font-size: 12px;
  }
  .sort-hint,
  .column-entry {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .sort-hint {
    justify-content: space-between;
    color: var(--di-text-secondary);
    font-size: 13px;
  }
  .column-entry {
    min-height: 42px;
    padding: 4px 10px 4px 4px;
    border-bottom: 1px solid var(--di-line);
    background: var(--di-surface);
  }
  .column-entry:hover,
  .column-chosen {
    background: var(--di-muted);
  }
  .column-entry.is-selected {
    background: var(--di-selected);
    box-shadow: inset 3px 0 var(--di-link);
  }
  .column-ghost {
    opacity: 0.38;
    outline: 1px dashed var(--di-purple);
  }
  .column-entry small {
    margin-left: auto;
    color: var(--di-text-secondary);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .drag-grip {
    cursor: grab;
    touch-action: none;
    flex: none;
    color: var(--di-text-secondary);
  }
  .drag-grip:active {
    cursor: grabbing;
  }
  .setting {
    justify-content: space-between;
    min-height: 38px;
  }
  .form-setting {
    border-bottom: 1px solid var(--di-line);
    padding-block: 8px;
  }
  .form-setting > .ant-checkbox-wrapper,
  .field-label {
    flex: 1 1 160px;
    min-width: 0;
    overflow-wrap: anywhere;
    margin: 0;
  }
  :global(.company-hidden) {
    display: none !important;
  }
  :global(button.company-target:disabled) {
    pointer-events: none !important;
  }
  :global(button.company-target) {
    outline: 1px dashed var(--di-purple);
    outline-offset: 1px;
    cursor: pointer;
  }
  :global(button.company-target:hover),
  :global(button.company-target:focus-visible) {
    outline: 2px dashed var(--di-purple);
    outline-offset: 2px;
  }
  :global(button.company-target.company-picked) {
    outline: 2px solid var(--di-link);
    outline-offset: 2px;
  }
</style>
