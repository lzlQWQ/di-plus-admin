<template>
  <span v-if="!embedded" ref="mountPoint" hidden />
  <a-button v-if="!embedded && layoutStale" :loading="readingLayout" @click="retryLayout">
    {{ readingLayout ? '正在读取页面设置' : '重新读取页面设置' }}
  </a-button>
  <div v-if="rights.edit || (schema?.buttons?.length && id) || callable('详情·独立发送') || hasDetailFlow" class="design-actions">
    <a-button
      v-if="schema?.buttons?.length && id"
      data-design-button="独立通知"
      :loading="busy"
      :disabled="disabled || designing"
      @click="notify(id)"
    >
      {{ schema.buttons[0] }}
    </a-button>
    <a-button v-if="!embedded && id && (callable('详情·独立发送') || designing && schema?.appearance.flows?.['详情·独立发送'])"
      data-design-button="独立发送" :disabled="disabled && !designing" :loading="busy" @click="runHook('详情·独立发送',[id])">发送通知</a-button>
    <HookRows v-if="!embedded && id && hasDetailFlow" :id="id" :disabled="disabled" />
    <template v-if="rights.edit">
      <template v-if="!embedded">
        <a-button v-if="!designing && (original || rights.buttons)" type="dashed" :disabled="disabled" @click="designing = true"
          ><template #icon><EditOutlined /></template>编辑页面</a-button
        >
        <template v-else-if="designing">
          <a-button v-if="canConfigure || hooks" @click="openEditor()"
            ><template #icon><FormOutlined /></template>字段与按钮</a-button
          >
          <a-button @click="designing = false">退出设计</a-button>
          <span class="tip">点虚线按钮配置{{ original ? '，点 ＋ 插入字段' : '' }}</span>
        </template>
      </template>
      <a-drawer
        :open="open"
        title="编辑页面"
        :width="!section && tab === 'fields' ? 'min(1040px, 100vw)' : 'min(680px, 100vw)'"
        :mask-closable="!saving"
        :closable="!saving"
        :keyboard="!saving"
        @close="close"
      >
        <a-spin :spinning="saving">
          <a-alert v-if="blocked" show-icon message="已发布，未能读取最新设置。请关闭后重新打开。" type="warning" />
          <a-alert v-else-if="outdated" show-icon message="其他窗口已更新页面设置。此处的修改尚未发布，请核对后关闭并重新打开。" type="warning" />
          <div v-if="draft" :inert="saving || blocked">
            <a-alert v-if="!blocked && !outdated" show-icon message="发布后全公司共用此布局，数据按档案和字段权限显示。" type="info" />
            <a-tabs v-model:active-key="tab">
              <a-tab-pane v-if="picked" key="picked" :tab="picked.label">
                <div class="quick-detail">
                  <strong>{{ picked.label }}</strong>
                  <a-switch
                    v-if="canHide && (picked.field ? rights.layout : rights.buttons)"
                    :checked="!hidden"
                    checked-children="全公司显示"
                    un-checked-children="全公司隐藏"
                    @change="toggleDisplay"
                  />
                  <small v-else-if="!canHide">保存入口与必填项保持显示</small>
                </div>
                <CompanyRequired
                  v-if="rights.required && picked.field && ((pickedDynamic && !generated) || systemRequired(resource, picked.field) || pickedCandidate)"
                  :dynamic="pickedDynamic"
                  :rule-kind="pickedCandidate?.ruleKind"
                  :locked="systemRequired(resource, picked.field)"
                  :appearance="draft.page.appearance" :field="picked.field" :label="picked.label"
                />
                <a-button v-if="canConfigure && pickedDynamic" @click="editPickedField">编辑字段与插入位置</a-button>
                <Binding v-if="picked.button && rights.buttons" :resource="resource" :appearance="draft.page.appearance"
                  :button-key="picked.button" :label="picked.label" :trigger="pickedTrigger" />
              </a-tab-pane>
              <a-tab-pane v-if="canConfigure" key="fields" :tab="section ? anchors[0].label + ' · 动态列' : '动态字段'">
                <a-space v-if="section && draft.page.fields.length" wrap style="margin-bottom: 12px">
                  <a-button v-for="(field,i) in draft.page.fields" :key="field.code || i" :draggable="arrange"
                    :type="index === i ? 'primary' : 'default'" @click="index=i" @dragstart="moving=i"
                    @dragover.prevent @drop.prevent="dropColumn(i)">{{ field.name || '新列' }}{{ field.active ? '' : '（停用）' }}</a-button>
                </a-space>
                <div :class="{ 'field-layout': !section && draft.page.fields.length }">
                  <div v-if="(!section && draft.page.fields.length) || manage" class="field-browser">
                    <div class="design-bar">
                      <a-input
                        v-if="!section && draft.page.fields.length"
                        v-model:value="fieldSearch"
                        allow-clear
                        aria-label="查找动态字段"
                        placeholder="名称 / 类型 / 位置 / 状态"
                        @press-enter="focusResult"
                        @keydown.down="focusResult"
                      />
                      <a-button v-if="manage" @click="add(anchors[0].value)"
                        ><template #icon><PlusOutlined /></template>新增字段</a-button
                      >
                    </div>
                    <template v-if="!section && draft.page.fields.length">
                      <div v-if="keyword" class="match-count" role="status">
                        找到 {{ matches.length }} 项，共 {{ draft.page.fields.length }} 项
                      </div>
                      <div v-if="matches.length" ref="fieldList" class="field-list" role="listbox" aria-label="动态字段">
                        <a-button
                          v-for="(entry, offset) in matches"
                          :key="entry.key"
                          type="text"
                          role="option"
                          class="field-choice"
                          :aria-selected="entry.index === index"
                          :tabindex="entry.index === index ? 0 : -1"
                          @click="index = entry.index"
                          @keydown.up.prevent="selectMatch(offset - 1)"
                          @keydown.down.prevent="selectMatch(offset + 1)"
                          @keydown.home.prevent="selectMatch(0)"
                          @keydown.end.prevent="selectMatch(matches.length - 1)"
                        >
                          <span class="field-summary">
                            <span>{{ entry.index + 1 }}</span>
                            <strong>{{ entry.name }}</strong>
                            <span>{{ entry.type }}</span>
                            <span :class="{ enabled: entry.active }">{{ entry.status }}</span>
                            <span class="field-position">{{ entry.position }}{{ entry.flags }}</span>
                          </span>
                        </a-button>
                      </div>
                    </template>
                  </div>
                  <a-form v-if="selected && (section || matches.length)" layout="vertical" :model="selected" class="design-form">
                    <a-form-item label="字段名称" required>
                      <a-input ref="fieldName" :disabled="!manage" v-model:value.trim="selected.name" placeholder="例如 IP" :maxlength="32" />
                    </a-form-item>
                    <a-form-item v-if="!section" label="插入位置" required>
                      <a-select :disabled="!arrange && !!selected.code" v-model:value="selected.anchor" show-search option-filter-prop="label" :options="anchors" />
                    </a-form-item>
                    <a-form-item label="类型" :extra="selected.code ? '已发布字段锁定类型和数据来源，旧值会一直保留。' : ''">
                      <a-radio-group
                        v-model:value="selected.kind" style="display:grid; width:100%; grid-template-columns:repeat(auto-fit,minmax(94px,1fr)); gap:8px 4px"
                        :disabled="!manage || !!selected.code"
                        :options="kindOptions"
                        @change="selected.dictionary = undefined; selected.rule = undefined"
                      />
                    </a-form-item>
                    <a-form-item v-if="isDictionary(selected)" label="数据字典" required>
                      <a-select
                        ref="dictionary"
                        v-model:value="selected.dictionary"
                        :disabled="!manage || !!selected.code"
                        show-search
                        option-filter-prop="label"
                        placeholder="选择已启用的数据字典"
                        :options="dictOptions"
                      />
                    </a-form-item>
                    <div class="design-bar">
                      <a-checkbox v-if="!section && arrange" :checked="selected.inList && (!selected.code || !draft.page.appearance.hidden.includes(selected.code))"
                        @change="setListed($event.target.checked)">列表显示</a-checkbox>
                      <span v-if="resource === 'sampleLoan' && selected.anchor === 'rows.returns'">仅在归还记录内查看，不参与借单筛选</span>
                      <a-checkbox v-else-if="manage" v-model:checked="selected.searchable">允许筛选</a-checkbox>
                      <span v-if="generated">系统生成记录，说明仅可选填</span>
                      <a-checkbox v-else-if="rights.required" v-model:checked="selected.required" :disabled="!!selected.code && draft.page.appearance.formHidden.includes(selected.code)"
                        @change="selected.serverValidate = true">必填</a-checkbox>
                      <a-checkbox v-if="rights.required && !generated" :checked="!!selected.required && selected.serverValidate !== false" :disabled="!selected.required"
                        @change="selected.serverValidate = $event.target.checked">后端必填</a-checkbox>
                      <ValueRule v-if="rights.required && selected.kind !== 'SINGLE' && selected.kind !== 'USER'" :key="index" :kind="selected.kind === 'USERS' ? 'MULTI' : selected.kind" :rule="selected.rule"
                        :label="selected.name || '新字段'" dynamic @change="selected.rule = $event" />
                      <a-switch v-if="manage" :disabled="!!(selected.required || selected.rule) && !rights.required" v-model:checked="selected.active" checked-children="已启用" un-checked-children="已停用" />
                    </div>
                    <p v-if="selected.required" class="tip">
                      {{ selected.serverValidate === false ? '仅网页要求必填。' : '页面、接口和导入都要求必填。' }}无填写权限免填，历史空值可保留。
                    </p>
                    <div class="design-bar">
                      <a-button v-if="arrange && keyword" @click="fieldSearch = ''">清空搜索后调整顺序</a-button>
                      <template v-else-if="arrange">
                        <a-button @click="move(-1)" :disabled="index === 0">上移</a-button>
                        <a-button @click="move(1)" :disabled="index >= draft.page.fields.length - 1">下移</a-button>
                      </template>
                      <a-button v-if="manage && !selected.code" danger type="text" @click="remove">移除未发布字段</a-button>
                      <template v-else-if="manage && rights.remove && selected.code">
                        <span v-if="draft.usedFields?.includes(selected.code)" class="tip">已有数据，只能停用</span>
                        <span v-else-if="!!(selected.required || selected.rule) && !rights.required" class="tip">删除带校验的字段需必填管理权限</span>
                        <a-button v-else danger @click="confirmRemove">删除{{ section ? '明细列' : '字段' }}</a-button>
                      </template>
                    </div>
                    <a-typography-text v-if="generated" type="secondary">可在角色或个人字段权限中分别授予查看和修改，系统生成时无需填写。</a-typography-text>
                    <a-typography-text v-else type="secondary"
                      >同一位置按字段顺序排列。新字段须单独授予查看和写入权限。请在系统管理的角色或个人字段权限中搜索字段名称，分别勾选查看、新增填写和修改。</a-typography-text
                    >
                  </a-form>
                  <a-empty v-else-if="keyword" description="未找到匹配字段">
                    <a-button @click="fieldSearch = ''">清空搜索</a-button>
                  </a-empty>
                  <a-empty v-else :description="manage ? '暂无动态字段，点击「新增字段」开始配置' : '暂无动态字段'" />
                </div>
                <a-alert v-if="draft.page.removed?.length" type="warning" show-icon :message="'待删除 ' + draft.page.removed.length + ' 项，发布后生效。取消可放弃本次修改。'" />
              </a-tab-pane>
              <a-tab-pane v-if="rights.required && draft.requiredCandidates?.length" key="required" tab="主字段校验">
                <p>系统必填项不可取消。选填项也可设置值校验，未修改的历史值可保留。</p>
                <a-input v-model:value="requiredSearch" allow-clear placeholder="查找主字段" />
                <div v-for="c in requiredOptions" :key="c.value" class="rule-row">
                  <span>{{ c.label }}</span>
                  <CompanyRequired :appearance="draft.page.appearance" :label="c.label" :field="c.value" :rule-kind="requiredCandidate(c.value)?.ruleKind" :locked="systemRequired(resource, c.value)" />
                </div>
                <a-empty v-if="!requiredOptions.length" description="未找到匹配字段" />
              </a-tab-pane>
              <a-tab-pane v-if="hooks" key="actions" tab="按钮联动">
                <p>在设计模式下点原按钮配置联动，或在这里增加独立的发送按钮。</p>
                <a-radio-group v-model:value="position" class="hook-positions" button-style="solid" :options="positions" option-type="button" />
                <a-checkbox v-if="draft.page.appearance.flows?.[position]" :checked="!draft.page.appearance.buttons.includes(position)" @change="togglePosition">全公司显示</a-checkbox>
                <Binding :key="position" :resource="resource" :appearance="draft.page.appearance"
                  :button-key="position" :label="position.startsWith('明细·') ? '发送' + rowLabel(resource, position.slice(3)) : '发送通知'" trigger="manual" />
                <a-collapse v-if="draft.targets.length || draft.page.actions.length" ghost>
                  <a-collapse-panel key="existing" header="兼容已有的通知绑定">
                <div v-for="op in actions" :key="op.value" class="action-row">
                  <strong>{{ op.label }}</strong>
                  <a-select
                    allow-clear
                    :value="binding(op.value)?.target"
                    placeholder="不发送通知"
                    :options="targets"
                    style="width: 100%"
                    @change="bind(op, $event)"
                  />
                  <a-input v-if="op.value === 'manual' && manual" v-model:value.trim="manual.label" placeholder="输入独立按钮名称" :maxlength="24" />
                </div>
                  </a-collapse-panel>
                </a-collapse>
              </a-tab-pane>
              <a-tab-pane v-if="hooks" key="history"  tab="最近投递">
                <DeliveryLog v-if="tab==='history' && user.hasPermission('system:webhook:logs')" :resource="resource" />
                <p v-else-if="!user.hasPermission('system:webhook:logs')">查看新通知需要投递日志权限。</p>
                <a-list :data-source="draft.events" size="small">
                  <template #renderItem="{ item }">
                    <a-list-item>
                      <div>
                        {{ actionLabel(item.actionCode) }} → {{ item.targetKey }}<br /><small
                          >{{ item.created }} · {{ item.eventNo }}</small
                        >
                      </div>
                      <a-tag :color="item.result.startsWith('HTTP_2') ? 'green' : 'default'">{{ item.result }}</a-tag>
                    </a-list-item>
                  </template>
                </a-list>
              </a-tab-pane>
            </a-tabs>
          </div>
        </a-spin>
        <template #footer>
          <a-space wrap>
            <a-button :disabled="saving" @click="close">取消</a-button>
            <a-button v-if="rights.publish" type="primary" :loading="saving" :disabled="!draft || blocked || disabled || outdated" @click="save">发布页面</a-button>
            <small v-else>仅预览，未获发布权限</small>
          </a-space>
        </template>
      </a-drawer>
    </template>
  </div>
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { EditOutlined, FormOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import HookRows from './hook-rows.vue';
  import { hooksApi, type HookSection } from '/@/views/system/webhook/hooks';
  import { rowLabel, useDesign, types, type Field, type Designer } from './page-design';
  import { extensionOnly, generatedByWorkflow } from './modules';
  import { useDetailPick, type DetailTarget } from './detail-pick';
  import Binding from '/@/views/system/webhook/binding.vue';
  import DeliveryLog from '/@/views/system/webhook/delivery-log.vue';
  import {useUserStore} from '/@/store/modules/system/user';
  const user=useUserStore();
  import ValueRule from './value-rule.vue';
  import CompanyRequired from './company-required.vue';
  import { isRequired, systemRequired, systemFieldOptions } from './required-fields';
  const props = defineProps<{ section?: string; embedded?: boolean; id?: string; disabled: boolean; snapshot?:()=>string; anchors: { label: string; value: string }[] }>();
  const emit = defineEmits<{ published: [design: Designer | undefined] }>();
  const { rights, designing, anchor, resource, schema, busy, notify, callable,runHook,queue,configure, publish,
    layoutStale, readingLayout, retryLayout } = useDesign();
  const original = !props.section && ['productItem', 'materialItem', 'materialAccessory'].includes(resource);
  const generated = generatedByWorkflow(resource);
  const manage = computed(() => props.section ? rights.value.rows : rights.value.fields);
  const arrange = computed(() => props.section ? rights.value.rows : rights.value.layout);
  const hooks = computed(() => !props.section && rights.value.buttons && !extensionOnly(resource));
  const hasDetailFlow = computed(() => Object.keys(schema.value?.appearance.flows ?? {}).some((key) =>
    key.startsWith('明细·') && (designing.value || callable(key, 'manual'))));
  const canConfigure = computed(() => manage.value || arrange.value || rights.value.required);
  function discard() {
    seq++;
    open.value = false;
    draft.value = undefined;
    outside = [];
    baseline = '';
    designing.value = false;
  }
  watch(rights, discard);
  watch(schema, (current, previous) => { if (!current && previous) discard(); });
  onBeforeUnmount(() => { seq++; });
  defineExpose({ openEditor });
  const open = ref(false);
  const index = ref(0);
  const saving = ref(false);
  const blocked = ref(false);
  const tab = ref('fields');
  const draft = ref<Designer>();
  const outdated = computed(() => !!draft.value && !saving.value &&
    (layoutStale?.value || (schema.value?.revision ?? -1) > draft.value.page.revision));
  const requiredSearch = ref('');
  const requiredOptions = computed(() => {
    const fixed = systemFieldOptions(resource, props.anchors);
    return [...fixed, ...(draft.value?.requiredCandidates ?? [])].filter(c =>
      c.label.toLowerCase().includes(requiredSearch.value.trim().toLowerCase()));
  });
  const selected = computed(() => draft.value?.page.fields[index.value]);
  const pickedDynamic = computed(() => draft.value?.page.fields.find(f => f.code === picked.value?.field && !!f.code));
  // 导航保持草稿原顺序，仅筛选视图。未发布项的键不写入提交对象。
  const fieldList = ref<HTMLElement>();
  const fieldName = ref<{ focus: () => void }>();
  const dictionary = ref<{ focus: () => void }>();
  const fieldSearch = ref('');
  const keyword = computed(() => fieldSearch.value.trim().toLowerCase());
  const draftKeys = new WeakMap<Field, number>();
  let nextKey = 0;
  const anchorLabels = computed(() => new Map(props.anchors.map(({ value, label }) => [value, label])));
  const fieldOptions = computed(() => props.section ? [] : (draft.value?.page.fields ?? []).map((field, index) => {
    if (!field.code && !draftKeys.has(field)) draftKeys.set(field, ++nextKey);
    const key = field.code || draftKeys.get(field);
    const name = field.name || '新字段';
    const type = types[field.kind];
    const position = anchorLabels.value.get(field.anchor) || '位置待确认';
    const status = field.active ? '启用' : '停用';
    const flags = (field.required ? ' · 必填' : '') + (field.code ? '' : ' · 未发布');
    const text = [index + 1, name, type, position, status, flags].join(' ').toLowerCase();
    return { index, key, name, type, position, active: field.active, status, flags, text };
  }));
  const matches = computed(() => fieldOptions.value.filter(entry => entry.text.includes(keyword.value)));
  watch(keyword, () => {
    if (matches.value.length && !matches.value.some(entry => entry.index === index.value)) index.value = matches.value[0].index;
  });
  // 重命名或切换状态后即使不再匹配，也不能在输入中自动改选另一个字段。
  watch(() => fieldOptions.value[index.value], (current, previous) => {
    if (keyword.value && current && current.key === previous?.key && !current.text.includes(keyword.value)) fieldSearch.value = '';
  });
  function revealField(focus = false) {
    const list = fieldList.value;
    const choice = list?.querySelector?.<HTMLElement>('[aria-selected="true"]');
    if (!list || !choice || tab.value !== 'fields') return;
    if (focus) choice.focus();
    // 只滚动选项区，窄屏编辑名称时不把正在输入的表单卷到屏幕外。
    const bottom = choice.offsetTop + choice.offsetHeight;
    if (choice.offsetTop < list.scrollTop) list.scrollTop = choice.offsetTop;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }
  watch([fieldList, index, keyword, tab], () => revealField(), { flush: 'post' });
  function focusResult(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented || !matches.value.length) return;
    event.preventDefault();
    revealField(true);
  }
  function editPickedField() {
    if (!draft.value || !canConfigure.value || !pickedDynamic.value) return;
    fieldSearch.value = '';
    index.value = draft.value.page.fields.indexOf(pickedDynamic.value);
    tab.value = 'fields';
  }
  function selectMatch(offset: number) {
    const choice = matches.value[offset];
    if (!choice) return;
    index.value = choice.index;
    void nextTick(() => revealField(true));
  }
  const dictOptions = computed(() => draft.value?.dictionaries.map((d) => ({ value: d.code, label: d.label + ' · ' + d.code })));
  const kindOptions = Object.entries(types).map(([value, label]) => ({ label, value }));
  const targets = computed(() => draft.value?.targets.map((value) => ({ value, label: value })));
  const actions = Object.entries({
    manual: '独立通知按钮',
    create: '新建保存',
    update: '修改保存',
    delete: '删除',
    updateStatus: '启用 / 停用',
    updateCategory: '移动分类',
    ...(resource === 'productItem'
      ? {
          generateSkus: '生成规格',
          updateSkuStatus: '规格启停',
          updatePrices: '更新价格',
          updatePriceApproval: '审核 / 撤审价格',
          updateMappings: '套装规格对照',
          updatePictures: '批量导入图片',
        }
      : { updateReferences: '同步款号' }),
  }).map(([value, label]) => ({ value, label }));
  const actionLabel = (code: string) => actions.find((action) => action.value === code)?.label;
  const picked = ref<DetailTarget>();
  const requiredCandidate = (key?: string) => draft.value?.requiredCandidates?.find((option) => option.value === key);
  const pickedCandidate = computed(() => requiredCandidate(picked.value?.field));
  const position=ref(props.embedded?'列表·独立发送':'详情·独立发送');
  const sections = ref<HookSection[]>([]);
  const positions = computed(() => [
    ...(resource === 'materialControl' ? [] : [{ label: '详情底部', value: '详情·独立发送' }]),
    { label: '列表多选', value: '列表·独立发送' },
    ...sections.value.map((entry) => ({ value: '明细·' + entry.value, label: entry.label + '多选' })),
  ]);
  function togglePosition() {
    const list = draft.value?.page.appearance.buttons;
    if (!list || !rights.value.buttons) return;
    const i = list.indexOf(position.value);
    if (i === -1) list.push(position.value);
    else list.splice(i, 1);
  }
  watch([open, tab], async () => {
    if (!open.value || tab.value !== 'actions' || !hooks.value || !user.hasPermission('system:webhook:query') ||
        !user.hasPermission('system:webhook:bind') || !user.canViewField('systemWebhook', 'mapping')) return;
    const token = seq;
    const session = captureSession();
    try {
      const data = await hooksApi.sections(resource);
      if (open.value && token === seq && isCurrentSession(session)) sections.value = data;
    } catch {
      if (token === seq && open.value) message.warning('可选明细加载失败，请重试');
    }
  });
  const pickedTrigger=computed(()=>{
    const item=picked.value;
    if(!hooks.value||!item?.button)return;
    if(item.label==='保存')return 'save';
    if(item.label==='独立发送')return 'manual';
    if(['独立通知','规格详情','指定外部条码'].includes(item.label))return undefined;
    if(item.action)return item.action;
    if (!original && !props.snapshot) return;
    return ['查看款色','查看款码','译名与配色'].includes(item.label)?'click':'saved';
  });
  const canHide = computed(() => {
    const key = picked.value?.field;
    if (!key) return picked.value?.label !== '保存';
    return !systemRequired(resource, key) && !isRequired(draft.value?.page.appearance, key)
      && !draft.value?.page.fields.some(f => f.code === key && f.required);
  });
  const hiddenKeys = computed(() => (picked.value?.field ? draft.value?.page.appearance.formHidden : draft.value?.page.appearance.buttons));
  const pickedKey = computed(() => picked.value?.field ?? picked.value?.button ?? '');
  const hidden = computed(() => hiddenKeys.value?.includes(pickedKey.value));
  function toggleDisplay() {
    const list = hiddenKeys.value;
    if (!list || !canHide.value) return;
    if (hidden.value) list.splice(list.indexOf(pickedKey.value), 1);
    else list.push(pickedKey.value);
  }
  const mountPoint = useDetailPick(
    designing,
    () => schema.value?.appearance,
    (item) => {
      if (open.value || props.embedded) return;
      if (item.field)
        item.label =
          schema.value?.fields.find((f) => f.field.code === item.field)?.field.name ??
          props.anchors.find((a) => a.value === item.field)?.label.replace(/ 后$/, '') ??
          item.label;
      void openEditor(undefined, item.field, undefined, item);
    },
    (key)=>{
      if(!callable(key)||['详情·带入组内尺码','详情·带入颜色','详情·引用面料','详情·引用辅料','详情·带入工时','详情·带入','详情·带入当前分类标准'].includes(key))return;
      if(callable(key,'click')){
        if(!props.id||props.disabled){message.info('请先保存，未发送通知');return}
        const id=props.id;
        queueMicrotask(()=>void runHook(key,[id]));
      }else if(callable(key,'saved')&&props.snapshot){
        const snapshot=props.snapshot();
        const id=props.id;
        setTimeout(()=>{if(mountPoint.value?.isConnected&&id===props.id&&snapshot!==props.snapshot?.())queue(key)},0);
      }
    }
  );
  const binding = (key: string) => draft.value?.page.actions.find((a) => a.trigger === key);
  const manual = computed(() => binding('manual'));
  const isDictionary = (field: Field) => ['SINGLE', 'MULTI'].includes(field.kind);
  function bind(op: { value: string; label: string }, target?: string) {
    if (!draft.value) return;
    const label = binding(op.value)?.label ?? op.label;
    const list = draft.value.page.actions.filter((a) => a.trigger !== op.value);
    if (target) list.push({ trigger: op.value, label, target });
    draft.value.page.actions = list;
  }
  function setListed(listed: boolean) {
    const field = selected.value;
    const appearance = draft.value?.page.appearance;
    if (!field || !appearance || !rights.value.layout) return;
    field.inList = listed;
    appearance.hidden = appearance.hidden.filter(k => k !== field.code);
  }
  function add(after: string) {
    if (!draft.value || !manage.value) return;
    fieldSearch.value = '';
    index.value = draft.value.page.fields.push({ name: '', kind: 'TEXT', anchor: after, searchable: true, inList: arrange.value, active: true, required: false, serverValidate: true }) - 1;
    if (!props.section) void nextTick(() => fieldName.value?.focus?.());
  }
  let moving = -1;
  function dropColumn(to: number) {
    if (!arrange.value || moving < 0 || !draft.value) return;
    const list = draft.value.page.fields;
    list.splice(to, 0, ...list.splice(moving, 1));
    index.value = to;
    moving = -1;
  }
  function move(direction: number) {
    const list = draft.value?.page.fields;
    const next = index.value + direction;
    if (keyword.value || !arrange.value || !list?.[next]) return;
    list.splice(next, 0, ...list.splice(index.value, 1));
    index.value = next;
  }
  function confirmRemove() {
    const field = selected.value;
    const page = draft.value?.page;
    const code = field?.code;
    if (!field || !page || !code || !rights.value.remove || !manage.value) return;
    Modal.confirm({
      title: '删除「' + field.name + '」？',
      content: '发布后将移除字段定义及其角色和个人授权。已有数据的字段只能停用。',
      okText: '确认删除',
      okType: 'danger',
      cancelText: '取消',
      onOk() {
        if (!open.value || page !== draft.value?.page || field !== selected.value) return;
        page.removed = [...(page.removed ?? []), code];
        remove();
        tab.value = 'fields';
      },
    });
  }
  function remove() {
    if (!manage.value) return;
    fieldSearch.value = '';
    draft.value?.page.fields.splice(index.value, 1);
    index.value = Math.max(0, index.value - 1);
  }
  let baseline = '';
  let seq = 0;
  watch(anchor, (value) => {
    if (value && !props.section && !props.embedded) {
      anchor.value = '';
      void openEditor(value);
    }
  });
  watch(designing, (value) => {
    if (!value) {
      seq++;
      open.value = false;
      draft.value = undefined;
    }
  });
  let outside: Field[] = [];
  function install(result: Designer) {
    const inside = (f: Field) => props.section ? f.anchor === 'rows.' + props.section : !f.anchor.startsWith('rows.');
    outside = result.page.fields.filter(f => !inside(f));
    const fields = result.page.fields.filter(inside);
    draft.value = { ...result, page: { ...result.page, fields } };
    baseline = JSON.stringify(draft.value.page);
    return fields;
  }
  async function openEditor(after?: string, code?: string, action?: string, target?: DetailTarget) {
    if (!rights.value.edit || saving.value || props.disabled || layoutStale?.value) return;
    const session = captureSession();
    const request = ++seq;
    sections.value = [];
    position.value = props.embedded || resource === 'materialControl' ? '列表·独立发送' : '详情·独立发送';
    picked.value = target;
    requiredSearch.value = '';
    fieldSearch.value = '';
    tab.value = target ? 'picked' : canConfigure.value ? 'fields' : 'actions';
    open.value = true;
    blocked.value = false;
    saving.value = true;
    draft.value = undefined;
    index.value = 0;
    try {
      const result = await configure();
      if (request !== seq || !isCurrentSession(session) || !rights.value.edit) return;
      const fields = install(result.data);
      if (after && manage.value) add(after);
      if (code)
        index.value = Math.max(
          0,
          fields.findIndex((f) => f.code === code)
        );
      if (action && hooks.value) {
        tab.value = 'actions';
        actions.sort((a, b) => Number(b.value === action) - Number(a.value === action));
      }
    } catch {
      open.value = false;
    } finally {
      saving.value = false;
    }
  }
  function close() {
    if (saving.value) return;
    if (!blocked.value && draft.value && baseline !== JSON.stringify(draft.value.page)) {
      const confirmation = Modal.confirm({
        title: '放弃未发布的页面修改？',
        okText: '放弃',
        cancelText: '继续编辑',
        onOk: () => {
          confirmation.destroy();
          open.value = false;
        },
      });
    } else open.value = false;
  }
  async function save() {
    if (!rights.value.publish || !open.value || !draft.value || saving.value || blocked.value || outdated.value || props.disabled) return;
    const page = draft.value.page;
    if (baseline === JSON.stringify(page)) {
      message.info('页面设置没有变化');
      return;
    }
    const invalid = page.fields.findIndex((f) => !f.name.trim() || (isDictionary(f) && !f.dictionary));
    if (invalid >= 0) {
      tab.value = 'fields';
      fieldSearch.value = '';
      index.value = invalid;
      if (!props.section) void nextTick(() => (selected.value?.name.trim() ? dictionary : fieldName).value?.focus?.());
      message.warning('请填写字段名称和对应字典');
      return;
    }
    if (manual.value && !manual.value.label) {
      tab.value = 'actions';
      message.warning('请填写按钮名称');
      return;
    }
    const session = captureSession(), request = seq;
    const field = selected.value;
    saving.value = true;
    try {
      const result = await publish({ ...page, fields: [...outside, ...page.fields] });
      if (request !== seq || !isCurrentSession(session) || !rights.value.edit || page !== draft.value?.page) return;
      emit('published', result);
      blocked.value = !result;
      if (!result) return;
      const fields = install(result);
      if (field) {
        const matches = fields.filter(f => field.code ? f.code === field.code
          : f.anchor === field.anchor && f.name === field.name.trim() && f.kind === field.kind);
        index.value = matches.length === 1 ? fields.indexOf(matches[0]) : 0;
      }
    } finally {
      saving.value = false;
    }
  }
</script>
<style scoped>
  .rule-row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    padding-block: 10px;
    border-bottom: 1px solid var(--di-line);
  }
  .quick-detail {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
    margin: 16px 0;
  }
  .quick-detail > strong {
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .quick-detail > .ant-switch {
    flex: none;
  }
  :global(.design-concealed) {
    display: none !important;
  }
  :global(.design-muted) {
    opacity: 0.7;
    border: 1px dashed currentColor !important;
    text-decoration: line-through;
  }
  :global(.picking-detail [data-design-button]),
  :global(.picking-detail [data-design-field] .ant-form-item-label) {
    outline: 1px dashed var(--di-purple);
    outline-offset: 1px;
    cursor: pointer;
  }
  :global(.picking-detail [data-design-field] :is(input, textarea, .ant-select, .ant-input-number)),
  :global(.picking-detail [data-design-button]:disabled) {
    pointer-events: none !important;
  }
  .hook-positions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
  .hook-positions :deep(.ant-radio-button-wrapper) {
    border: 1px solid var(--di-line);
    border-radius: 6px;
  }
  .hook-positions :deep(.ant-radio-button-wrapper::before) { display: none; }
  .design-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }
  .design-actions > .ant-btn {
    margin: 0;
  }

  .design-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 16px;
  }
  .design-form {
    padding: 14px 0;
    border-top: 1px solid var(--ant-color-border-secondary, #8883);
  }
  .field-layout {
    display: grid;
    grid-template-columns: minmax(320px, 43%) minmax(0, 1fr);
    align-items: start;
    gap: 20px;
  }
  .field-layout > .design-form {
    min-width: 0;
    padding: 0;
    border: none;
  }
  .field-browser {
    min-width: 0;
  }
  .field-browser .design-bar > .ant-input-affix-wrapper {
    flex: 1 1 164px;
    min-width: 0;
  }
  .field-browser .design-bar {
    margin-bottom: 10px;
  }
  .match-count {
    margin-bottom: 8px;
    color: var(--di-secondary);
  }
  .field-list {
    position: relative;
    max-height: clamp(180px, calc(100dvh - 336px), 720px);
    overflow-y: auto;
    overscroll-behavior: contain;
    border: 1px solid var(--di-line);
    border-radius: 6px;
  }
  .field-choice.ant-btn {
    display: block;
    width: 100%;
    height: auto;
    padding: 9px 10px;
    border: none;
    border-radius: 0;
    text-align: left;
    white-space: normal;
    color: var(--di-secondary);
  }
  .field-choice + .field-choice {
    border-top: 1px solid var(--di-line);
  }
  .field-choice[aria-selected='true'] {
    background: var(--di-selected);
    box-shadow: inset 3px 0 var(--di-link);
  }
  .field-choice:focus-visible {
    outline: 2px solid var(--di-link);
    outline-offset: -2px;
  }
  .field-choice .field-summary {
    display: grid;
    grid-template-columns: 2em minmax(0, 1fr) 4em 2em;
    gap: 2px 8px;
    align-items: baseline;
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
  }
  .field-summary strong {
    color: var(--di-text);
  }
  .field-choice[aria-selected='true'] strong {
    color: var(--di-link);
  }
  .field-summary .enabled {
    color: var(--di-success);
  }
  .field-position {
    grid-column: 2 / -1;
    font-size: 12px;
  }
  .action-row {
    display: grid;
    grid-template-columns: minmax(94px, 1fr) minmax(0, 2fr);
    align-items: center;
    gap: 8px;
    padding: 12px 0;
    border-bottom: 1px solid #8883;
  }
  .action-row input {
    grid-column: 2;
  }
  .tip,
  small {
    font-size: 12px;
    opacity: 0.8;
  }
  @container record-window (max-width: 850px) {
    .field-layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
    }
    .field-list {
      max-height: clamp(132px, 26dvh, 224px);
    }
  }
  @media (max-width: 850px) {
    .design-actions > .tip {
      display: none;
    }
  }
</style>
