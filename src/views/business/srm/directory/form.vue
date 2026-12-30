<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="title"
    :dialog-width="850"
    :draft="tracked"
    :change-labels="inputLabels"
    :busy="busy"
    :dirty="dirty"
    :tracking-ready="!loading"
    :save-changes="canSave ? save : undefined"
    :navigation="original ? navigation : undefined"
    @close="close"
  >
    <template #sections><ArchiveTabBar v-if="!warning" v-model="tab" :tabs="tabs" /></template>
    <a-alert v-if="warning" type="warning" show-icon :message="warning" />
    <a-form v-else-if="open" class="basic-form" layout="vertical" :model="draft" :disabled="busy">
      <section v-show="tab === basic" class="basic-grid">
        <a-form-item
          v-for="key in basicFields"
          :key="key"
          :name="key"
          :label="inputLabels[key]"
          :data-change-field="key"
          :required="write(key) && mandatory(key)"
          :class="{ wide: key === 'remark' }"
        >
          <a-input
            v-if="key === 'code'"
            v-model:value="draft.code"
            :disabled="busy || !write(key)"
            :status="write('code') && codeIssue(draft.code) ? 'error' : undefined"
            :placeholder="original ? undefined : '留空自动生成，也可填写原编码'"
            allow-clear
          />
          <a-select
            v-else-if="key === 'mainName'"
            v-model:value="draft.mainName"
            :disabled="busy || !write(key)"
            :options="mainOptions"
            placeholder="选择主分类"
          />
          <a-select
            v-else-if="key === 'importance'"
            v-model:value="draft.importance"
            :disabled="busy || !write(key)"
            :options="importanceOptions"
            placeholder="仅供筛选"
          />
          <a-textarea
            v-else-if="key === 'remark'"
            v-model:value="draft.remark"
            :disabled="busy || !write(key)"
            :maxlength="500"
            :rows="2"
            show-count
          />
          <a-input
            v-else-if="key === 'firstName' || key === 'name'"
            v-model:value="draft[key]"
            :placeholder="key === 'firstName' ? '如针织、拉链或绣花' : '如网纱、尼龙拉链或平绣'"
            :disabled="busy || !write(key)"
            :maxlength="100"
            allow-clear
          />
          <div v-if="key === 'importance' && write(key)" class="hint">仅用于分类筛选，不影响评分。</div>
          <div v-else-if="lockedByUsage(key)" class="hint">已有供货组合或询价，不能变更编码或主分类</div>
          <div v-else-if="key === 'code' && write(key) && codeIssue(draft.code)" class="denied">{{ codeIssue(draft.code) }}</div>
          <div v-else-if="(!original || editable) && !write(key)" class="denied">{{ original ? '无修改权限' : '无新增权限' }}</div>
        </a-form-item>
      </section>
      <section v-if="tabs.includes(mapping)" v-show="tab === mapping">
        <a-form-item v-if="shown('aliases')" label="旧分类别名" name="aliases" data-change-field="aliases">
          <a-select
            v-model:value="draft.aliases"
            mode="tags"
            :token-separators="['、', '；']"
            :disabled="busy || !write('aliases')"
            placeholder="输入后回车确认，别名仅用于人工核对"
          />
          <div v-if="(!original || editable) && !write('aliases')" class="denied">{{ original ? '无修改权限' : '无新增权限' }}</div>
        </a-form-item>
        <a-form-item v-if="showMaterials" label="物料节点" name="materialCategoryIds" data-change-field="materialCategoryIds">
          <CategoryTreeSelect
            v-if="write('materialCategoryIds') && !!draft.mainName && draft.mainName !== '加工厂' && user.canViewField('materialCategory', 'kindId')"
            material
            :archive="draft.mainName === '面料' ? 'materialItem' : 'materialAccessory'"
            :key="draft.mainName"
            :disabled="busy"
            placeholder="追加已启用的物料节点，首项为首选节点"
            @change="appendMaterial"
          />
          <div v-else-if="(!original || editable) && !write('materialCategoryIds')" class="denied">{{ original ? '无修改权限' : '无新增权限' }}</div>
          <div v-else-if="(!original || editable) && !user.canViewField('materialCategory', 'kindId')" class="denied">需物料类型查看权限才能选择物料节点</div>
          <div class="linked" v-for="(id, i) in draft.materialCategoryIds" :key="id">
            <a-tag v-if="i === 0" color="processing">首选</a-tag>
            <span>{{ materialNames.get(id) || '—' }}</span>
            <span v-if="materialValues(id)" class="hint">{{ materialValues(id) }}</span>
            <a-space v-if="write('materialCategoryIds')">
              <a-button type="link" v-if="i" :disabled="busy" @click="promote(id)">设为首选</a-button>
              <a-button type="link" danger :disabled="busy" @click="remove('materialCategoryIds', id)">移除</a-button>
            </a-space>
          </div>
        </a-form-item>
        <a-form-item v-if="showCrafts" label="加工工艺" name="craftIds" data-change-field="craftIds">
          <template v-if="write('craftIds') && draft.mainName === '加工厂'">
            <a-button :disabled="busy" @click="crafts?.showModal()">追加工艺</a-button>
          </template>
          <div v-else-if="(!original || editable) && !write('craftIds')" class="denied">{{ original ? '无修改权限' : '无新增权限' }}</div>
          <div class="linked" v-for="id in draft.craftIds" :key="id">
            <span>{{ craftNames.get(id) || '—' }}</span>
            <span v-if="craftValues(id)" class="hint">{{ craftValues(id) }}</span>
            <a-button v-if="write('craftIds')" type="link" danger :disabled="busy" @click="remove('craftIds', id)">移除</a-button>
          </div>
        </a-form-item>
      </section>
      <div v-show="tab === basic">
        <InlineFields :disabled="busy || !editable" :unsaved="dirty" />
        <ArchiveSummary v-if="original" :fields="summary" />
      </div>
    </a-form>
    <template #footer="{ close: leave }">
      <a-space style="margin-right: auto">
        <a-button :disabled="busy" @click="leave()">{{ canSave ? '取消' : '关闭' }}</a-button>
        <a-button v-if="canSave" type="primary" :disabled="busy || (!!original && !dirty)" :loading="saving" data-design-button="保存" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
  <CraftPicker
    v-if="open && tabs.includes(mapping) && showCrafts && write('craftIds') && draft.mainName === '加工厂'"
    ref="crafts"
    :excluded="draft.craftIds ?? []"
    @append="appendCrafts"
  />
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { readSaved, useSaveReceipt } from '../retained';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import type { DirectoryInput, DirectoryQuery, DirectoryVO } from '/@/api/business/srm/directory/directory-model';
  import { directoryApi } from '/@/api/business/srm/directory/directory-api';
  import { materialCategoryApi } from '/@/api/business/material/category/category-api';
  import type { ProductCraftVO } from '/@/api/business/product/craft/craft-model';
  import {
    allowInput,
    changes,
    codeIssue,
    countLabels,
    fields,
    importanceOptions,
    inputLabels,
    mainNames,
    required,
    textLabels,
    type InputField,
  } from '/@/constants/business/srm/directory/directory-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import { useIdReferences } from '/@/components/business/srm/references';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import CraftPicker from '/@/views/business/srm/directory/components/craft-picker.vue';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const { warning, capture } = useSaveReceipt(panel);
  const crafts = ref<InstanceType<typeof CraftPicker>>();
  const open = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  const busy = computed(() => loading.value || saving.value);
  const user = useUserStore();
  const mainOptions = mainNames.map((value) => ({ value, label: value }));
  const can = (action: string) => user.hasPermission('srm:directory:' + action);
  const view = (key: string) => user.canViewField('srmDirectory', key);
  const extra = useInlineFields('srmDirectory');
  const draft = ref<DirectoryInput>({});
  const original = shallowRef<DirectoryVO>();
  const materialNames = ref(new Map<Id, string>());
  const craftNames = ref(new Map<Id, string>());
  const lockedByUsage = (key: string) => (key === 'code' || key === 'mainName') && original.value?.codeLocked === true;
  const editable = computed(() => !warning.value && can('query') && can(original.value ? 'update' : 'add'));
  const mandatory = (key: string) => required.includes(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => view(key) && (mandatory(key) || extra.design.shown(key));
  const write = (key: string) =>
    editable.value && shown(key) && allowInput(user, key, !original.value) && !lockedByUsage(key) &&
    (key !== 'code' || !original.value || original.value.codeLocked === false);
  const basic = '分类信息';
  const mapping = '别名与关联';
  const tab = ref(basic);
  const mapped = ['materialCategoryIds', 'craftIds', 'aliases'];
  const basicFields = computed(() => fields.filter((k) => !mapped.includes(k) && shown(k)));
  const showMaterials = computed(
    () =>
      shown('materialCategoryIds') &&
      user.hasPermission('material:category:query') &&
      user.canViewField('materialCategory', 'name') &&
      (['面料', '辅料'].includes(draft.value.mainName ?? '') || !!draft.value.materialCategoryIds?.length)
  );
  const showCrafts = computed(
    () =>
      shown('craftIds') &&
      user.hasPermission('product:craft:query') &&
      user.canViewField('productCraft', 'name') &&
      (draft.value.mainName === '加工厂' || !!draft.value.craftIds?.length)
  );
  const tabs = computed(() => [basic, ...(shown('aliases') || showMaterials.value || showCrafts.value ? [mapping] : [])]);
  const materialValues = useIdReferences({
    source: 'materialCategory', slot: 'material', label: '物料分类', view: 'detail', ids: () => draft.value.materialCategoryIds,
    enabled: () => open.value && can('query') && tab.value === mapping && showMaterials.value,
  });
  const craftValues = useIdReferences({
    source: 'productCraft', slot: 'craft', label: '加工工艺', view: 'detail', ids: () => draft.value.craftIds,
    enabled: () => open.value && can('query') && tab.value === mapping && showCrafts.value,
  });
  const canSave = computed(
    () =>
      editable.value &&
      (extra.writable.value ||
        basicFields.value.some(write) ||
        write('aliases') ||
        (showMaterials.value && write('materialCategoryIds')) ||
        (showCrafts.value && write('craftIds')))
  );
  watch(tabs, (list) => {
    if (!list.includes(tab.value)) tab.value = basic;
  });
  function remove(key: 'materialCategoryIds' | 'craftIds', id: Id) {
    if (write(key) && !busy.value) draft.value[key] = draft.value[key]?.filter((value) => value !== id);
  }
  const title = computed(() =>
    warning.value ? '供货分类' : !original.value
      ? '新建供货分类'
      : [canSave.value ? '编辑供货分类' : '供货分类详情', view('code') && original.value.code, view('name') && original.value.name].filter(Boolean).join(' · ')
  );
  const summary = computed(() =>
    ['enabled', ...Object.keys(countLabels), 'createTime', 'updateTime'].filter(shown).map((key) => {
      const raw = Reflect.get(original.value ?? {}, key);
      return { key, title: textLabels[key], text: raw == null ? '—' : key === 'enabled' ? (raw ? '启用' : '停用') : String(raw) };
    })
  );
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const initial = ref('');
  const dirty = computed(() => open.value && !warning.value && (extra.dirty.value || draftValue(draft.value) !== initial.value));
  const requestClose = () => panel.value?.requestClose() ?? true;
  let seq = 0;
  let openedSession = captureSession();
  function close() {
    ++seq;
    open.value = false;
    warning.value = '';
    original.value = undefined;
    draft.value = {};
    materialNames.value.clear();
    craftNames.value.clear();
    extra.design.reset({}, true);
  }
  onBeforeUnmount(close);
  function fill(row?: DirectoryVO, scope?: DirectoryQuery) {
    const input: DirectoryInput = {};
    if (row) {
      for (const key of fields.filter(view)) {
        const value = row[key];
        if (value != null) Reflect.set(input, key, Array.isArray(value) ? [...value] : value);
      }
    } else if (scope?.mainName && mainNames.includes(scope.mainName)) {
      input.mainName = scope.mainName;
      input.firstName = scope.firstName;
    }
    materialNames.value = new Map(row?.materialCategoryIds?.map((key, i) => [key, row.materialCategoryNames?.[i] || '—']));
    craftNames.value = new Map(row?.craftIds?.map((key, i) => [key, row.craftNames?.[i] || '—']));
    draft.value = input;
    initial.value = draftValue(input);
  }
  async function showModal(id?: Id, scope?: DirectoryQuery) {
    if (busy.value || !can('query') || (!id && !can('add'))) return;
    if (!id) {
      const missing = required.filter((k) => !allowInput(user, k, true));
      if (missing.length) return message.warning('缺少新增权限：' + missing.map((k) => textLabels[k]).join('、'));
    }
    const session = captureSession();
    openedSession = session;
    const token = ++seq;
    loading.value = true;
    try {
      const row = id ? (await directoryApi.queryDetail(id)).data : undefined;
      if (!isCurrentSession(session) || token !== seq || (id && row?.id !== id)) return;
      original.value = row;
      await extra.load(id, row?.version, false, row, editable.value);
      if (!isCurrentSession(session) || token !== seq) return;
      if (!extra.ready.value || extra.problem.value) return message.warning(extra.problem.value || '无法加载扩展资料');
      fill(row, scope);
      tab.value = basic;
      open.value = true;
    } catch (error) {
      if (isCurrentSession(session) && token === seq) errorReporter.captureError(error);
    } finally {
      loading.value = false;
    }
  }
  async function appendMaterial(id?: Id) {
    if (!id || !showMaterials.value || !write('materialCategoryIds') || !user.canViewField('materialCategory', 'kindId') || busy.value) return;
    const ids = draft.value.materialCategoryIds ?? [];
    if (ids.includes(id)) return message.info('已关联该物料节点');
    if (ids.length >= 200) return message.warning('最多关联 200 个物料节点');
    const session = captureSession();
    const token = seq;
    loading.value = true;
    try {
      const { data } = await materialCategoryApi.queryDetail(id);
      if (token !== seq || !isCurrentSession(session) || data.id !== id || !write('materialCategoryIds')) return;
      if (!data.name || data.disabledFlag === true) return message.warning('该节点已停用或不可访问');
      materialNames.value.set(id, data.name);
      draft.value.materialCategoryIds = [...ids, id];
    } catch (error) {
      if (token === seq && isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      loading.value = false;
    }
  }
  function promote(id: Id) {
    if (!write('materialCategoryIds') || !draft.value.materialCategoryIds?.includes(id)) return;
    draft.value.materialCategoryIds = [id, ...draft.value.materialCategoryIds.filter((k) => k !== id)];
  }
  function appendCrafts(items: ProductCraftVO[]) {
    if (!write('craftIds') || draft.value.mainName !== '加工厂') return;
    const ids = new Set(draft.value.craftIds);
    for (const row of items) {
      if (!row.name) continue;
      ids.add(row.id);
      craftNames.value.set(row.id, row.name);
    }
    draft.value.craftIds = [...ids];
  }
  function invalid(key: InputField, reason: string) {
    tab.value = mapped.includes(key) ? mapping : basic;
    message.warning(reason);
    return false;
  }
  async function save() {
    if (!open.value || !canSave.value || busy.value || !isCurrentSession(openedSession)) return false;
    saving.value = true;
    const token = seq;
    const session = openedSession;
    try {
      const row = original.value;
      const data = draft.value;
      for (const key of fields.filter(write)) {
        const value = data[key];
        if (
          (mandatory(key) || (key === 'code' && row)) &&
          (!row || required.includes(key) || !!row[key]) &&
          (value == null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length))
        ) {
          return invalid(key, '请填写' + inputLabels[key]);
        }
      }
      if (write('code') && codeIssue(data.code)) return invalid('code', codeIssue(data.code));
      if (write('aliases') && data.aliases?.some((a) => !a.trim() || a.length > 200))
        return invalid('aliases', '别名不能为空，每个别名最多 200 字符');
      if (write('materialCategoryIds') && data.mainName === '加工厂' && data.materialCategoryIds?.length)
        return invalid('materialCategoryIds', '请先移除物料节点');
      if (write('craftIds') && data.mainName && data.mainName !== '加工厂' && data.craftIds?.length) return invalid('craftIds', '请先移除加工工艺');
      const issue = mainViolation(extra.design.schema.value?.appearance, data, row, write);
      if (issue) return invalid(issue.key as InputField, textLabels[issue.key] + issue.message);
      if (!extra.validate()) {
        tab.value = basic;
        return false;
      }
      const patch = extra.attach(changes(data, row, write));
      if (row && !Object.keys(patch).length) {
        message.info('没有可保存的修改');
        return false;
      }
      const config = extra.design.actionConfig();
      const active = () => token === seq && open.value && isCurrentSession(session);
      const retain = capture(active);
      const id = row?.id ?? (await directoryApi.create(patch, config))?.data;
      if (row) await directoryApi.update({ ...patch, id: row.id, version: row.version }, config);
      if (!active()) return false;
      message.success('供货分类已保存');
      emit('reloadList', id);
      return await retain(async () => {
        if (!can('query')) return false;
        const detail = await readSaved(id, directoryApi.queryDetail, row?.version);
        if (!detail || !active() || !can('query')) return false;
        original.value = detail;
        await extra.load(detail.id, detail.version, false, detail, editable.value, true);
        if (!active() || !can('query') || !extra.ready.value || extra.problem.value) return false;
        fill(detail);
        return true;
      });
    } catch (error) {
      if (token !== seq || !isCurrentSession(session)) return false;
      const { code } = readSaveFailure(error);
      if (code === 30004 || code === 30038 || code === 30039 || code === undefined) {
        warning.value = code == null || code === 30004
          ? '未能确认保存结果，请关闭后从列表核对。'
          : code === 30039 ? '已保存，请关闭后从列表核对最新结果。' : '资料或权限已变化，请关闭后从列表重新打开。';
        emit('reloadList');
      } else errorReporter.captureError(error);
      return false;
    } finally {
      saving.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], close);
  defineExpose({ open, busy, showModal, requestClose });
</script>
<style scoped>
  .wide {
    grid-column: 1/-1;
  }
  .denied {
    color: var(--di-danger);
  }
  .hint {
    color: var(--di-secondary);
  }
  .linked {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
    padding: 6px 0;
    border-bottom: 1px solid var(--di-line);
  }
  .linked span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
