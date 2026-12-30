<template>
  <section class="field-panel">
    <p>先选已授权接口，再选调用涉及的业务模块。未设置的模块沿用账号权限。字段限制只会收紧权限，仍需满足业务规则和数据范围。</p>
    <div class="selectors">
      <label>
        <strong>已选接口</strong>
        <a-select
          :value="route"
          :options="routeOptions"
          show-search
          option-filter-prop="label"
          placeholder="搜索请求方法或路径"
          @change="emit('update:route', $event)"
        />
      </label>
      <label>
        <strong>业务模块</strong>
        <a-select
          v-model:value="resource"
          :options="resourceOptions"
          :loading="loadingCatalog"
          :disabled="loadingCatalog || catalogFailed"
          show-search
          :filter-option="matchModule"
          :search-value="moduleQuery"
          @search="moduleQuery = $event"
          @change="moduleQuery = ''"
          @blur="moduleQuery = ''"
          placeholder="搜索模块名称或编码"
        />
      </label>
    </div>
    <a-alert v-if="catalogFailed" type="error" message="无法加载业务模块">
      <template #action><a-button @click="loadCatalog">重试</a-button></template>
    </a-alert>
    <a-empty v-else-if="!resource && !loadingCatalog" description="请选择要核对的业务模块" />
    <template v-else-if="resource && !loadingCatalog">
      <div class="mode">
        <a-radio-group
          :value="!!scope"
          :disabled="readonly || loading || failed"
          button-style="solid"
          aria-label="字段限制方式"
          @change="setMode($event.target.value)"
        >
          <a-radio-button :value="false">继承账号权限</a-radio-button>
          <a-radio-button :value="true" :disabled="readonly || loading || failed || !available">仅允许所选字段</a-radio-button>
        </a-radio-group>
        <span v-if="scope && !scope.view.length" class="blocked">该接口已屏蔽本模块的全部字段</span>
        <span v-else-if="scope">允许查看 {{ scope.view.length }} 项，修改 {{ scope.edit.length }} 项</span>
        <span v-else>当前继承，以下仅预览可选字段。实际权限见用户管理。</span>
      </div>
      <a-alert v-if="failed" message="无法加载模块字段" type="error">
        <template #action><a-button @click="loadFields">重试</a-button></template>
      </a-alert>
      <a-spin v-else-if="loading" />
      <a-alert v-else-if="!available" type="warning" message="此模块已不在目录中。保留原限制，或切换为继承后核对变更。" />
      <template v-else>
        <a-alert v-if="stale.length" type="warning" :message="'目录已失效或改为只读的授权项 · ' + stale.join('、')">
          <template #action>
            <a-button v-if="!readonly" @click="clearStale">移除失效权限</a-button>
          </template>
        </a-alert>
        <FieldSelection
          v-if="groups.length"
          :key="route + '|' + resource"
          single-resource
          :groups="groups"
          :readonly="readonly || !scope"
          :model-value="permissions"
          :changed-fields="changed"
          @update:model-value="update"
        />
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { platform, type FieldResource, type RouteFields } from '/@/api/system/open-api';
  import { buildFieldPermissionChanges, type FieldPermissionCatalogGroup } from '/@/api/system/permission-model';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { FieldPermission } from '/@/types/user';
  import { rankedModules, matchModule } from '../../role/components/role-field-permission/module-search';
  import FieldSelection from '../../role/components/role-field-permission/field-selection.vue';

  const props = defineProps<{
    routes: string[];
    route: string;
    modelValue: RouteFields[];
    baseline: RouteFields[];
    readonly: boolean;
  }>();
  const emit = defineEmits<{
    (e: 'update:route', value: string): void;
    (e: 'update:modelValue', value: RouteFields[]): void;
  }>();
  const resource = ref<string>();
  const moduleQuery = ref('');
  const catalog = shallowRef<FieldResource[]>([]);
  const groups = shallowRef<FieldPermissionCatalogGroup[]>([]);
  const loadingCatalog = ref(false),
    catalogFailed = ref(false),
    loading = ref(false),
    failed = ref(false);
  const session = captureSession();
  let alive = true,
    epoch = 0;
  const current = () => alive && isCurrentSession(session);
  const rules = computed(() => props.modelValue.filter((item) => item.route === props.route));
  const matches = (item: RouteFields) => item.route === props.route && item.resourceCode === resource.value;
  const scope = computed(() => props.modelValue.find(matches));
  const available = computed(() => catalog.value.find((item) => item.resourceCode === resource.value));
  // 仅改变模块内字段时，不重建数千个接口选项和模块选项。
  const limitedRoutes = computed(() => [...new Set(props.modelValue.map((item) => item.route))].join('\0'));
  const limitedResources = computed(() => rules.value.map((item) => item.resourceCode).join('\0'));
  const routeOptions = computed(() => {
    const limited = new Set(limitedRoutes.value.split('\0'));
    return props.routes.map((value) => ({ value, label: (limited.has(value) ? '已限制 · ' : '') + value }));
  });
  const resourceOptions = computed(() => {
    const names = new Map(catalog.value.map((item) => [item.resourceCode, item.resourceName]));
    const selected = new Set(limitedResources.value ? limitedResources.value.split('\0') : []);
    const modules = [...new Set([...selected, ...names.keys()])].map((resourceCode) => ({
      resourceCode,
      resourceName: names.get(resourceCode) || '已失效',
    }));
    const terms = moduleQuery.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return rankedModules(modules, terms).map(({ resourceCode, resourceName }) => ({
      value: resourceCode,
      label: (selected.has(resourceCode) ? '已限制 · ' : '') + resourceName + ' · ' + resourceCode,
    }));
  });
  const toPermissions = (item?: RouteFields): FieldPermission[] => {
    const editable = new Set(item?.edit);
    return item?.view.map((fieldCode) => ({ fieldCode, resourceCode: item.resourceCode, canView: true, canEdit: editable.has(fieldCode) })) || [];
  };
  const permissions = shallowRef<FieldPermission[]>([]);
  const changed = computed(() => buildFieldPermissionChanges(groups.value, toPermissions(props.baseline.find(matches)), permissions.value));
  const known = computed(() => new Map(groups.value[0]?.fields.map((item) => [item.fieldCode, item.editable])));
  const stale = computed(() =>
    permissions.value.filter((p) => !known.value.has(p.fieldCode) || (p.canEdit && !known.value.get(p.fieldCode))).map((p) => p.fieldCode)
  );
  watch(
    () => props.route,
    () => {
      moduleQuery.value = '';
      resource.value = rules.value[0]?.resourceCode;
    },
    { immediate: true }
  );
  watch(
    scope,
    (value) => {
      const next = toPermissions(value);
      // 保持当前选择组件的撤销记录，仅在切换配置时替换值。
      if (buildFieldPermissionChanges([], permissions.value, next).length) permissions.value = next;
    },
    { immediate: true }
  );
  watch([resource, catalog], loadFields);
  onMounted(loadCatalog);
  onBeforeUnmount(() => {
    alive = false;
  });

  async function loadCatalog() {
    if (!current() || loadingCatalog.value) return;
    loadingCatalog.value = true;
    catalogFailed.value = false;
    try {
      const { data } = await platform.fieldResources();
      if (current()) catalog.value = data;
    } catch {
      if (current()) catalogFailed.value = true;
    } finally {
      if (current()) loadingCatalog.value = false;
    }
  }
  async function loadFields() {
    const id = ++epoch;
    const item = available.value;
    groups.value = [];
    failed.value = false;
    loading.value = !!item;
    if (!item || !current()) return;
    try {
      const { data } = await platform.resourceFields(item.resourceCode);
      if (!current() || id !== epoch) return;
      if (data.some((field) => field.resourceCode !== item.resourceCode)) throw new Error('模块与字段不匹配');
      groups.value = [{ resourceCode: item.resourceCode, resourceName: item.resourceName, fields: data }];
    } catch {
      if (current() && id === epoch) failed.value = true;
    } finally {
      if (current() && id === epoch) loading.value = false;
    }
  }
  const editable = () => current() && !props.readonly && props.routes.includes(props.route) && !failed.value && !loading.value;
  const remembered = new Map<string, RouteFields>();
  function replace(next?: RouteFields) {
    const rest = props.modelValue.filter((item) => !matches(item));
    emit('update:modelValue', next ? [...rest, next] : rest);
  }
  function setMode(limit: boolean) {
    if (!editable() || !resource.value || limit === !!scope.value) return;
    const key = props.route + '\0' + resource.value;
    if (limit && available.value) {
      replace(remembered.get(key) || { route: props.route, resourceCode: resource.value, view: [], edit: [] });
    } else if (!limit && scope.value) {
      remembered.set(key, scope.value);
      replace();
    }
  }
  function update(next: FieldPermission[]) {
    const item = scope.value;
    if (!editable() || !item || !available.value || next.some((p) => p.resourceCode !== resource.value)) return;
    permissions.value = next;
    replace({
      ...item,
      view: next.filter((p) => p.canView || p.canEdit).map((p) => p.fieldCode),
      edit: next.filter((p) => p.canEdit).map((p) => p.fieldCode),
    });
  }
  function clearStale() {
    update(
      permissions.value.filter((p) => known.value.has(p.fieldCode)).map((p) => ({ ...p, canEdit: p.canEdit && !!known.value.get(p.fieldCode) }))
    );
  }
</script>
<style scoped lang="less">
  .field-panel {
    container-type: inline-size;
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
    overflow-wrap: anywhere;
  }
  p {
    margin: 0;
    line-height: 1.7;
    color: var(--di-secondary);
  }
  .selectors {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
    gap: 12px;
    label {
      min-width: 0;
      display: grid;
      gap: 6px;
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .mode {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    .blocked {
      color: var(--record-danger);
    }
  }
  :deep(.field-toolbar-left) {
    flex: 1 1 100%;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
  }
  :deep(.field-toolbar-left .field-search-input) {
    width: 100%;
    min-width: 0;
  }
  :deep(.field-toolbar-left .ant-radio-group) {
    display: flex;
    flex-wrap: wrap;
    row-gap: 6px;
  }
  :deep(.field-toolbar-left .ant-radio-button-wrapper) {
    padding-inline: 11px;
  }
  @container (max-width: 760px) {
    :deep(.field-toolbar-left) {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    :deep(.field-toolbar-left .ant-radio-group) {
      grid-area: 2 / 1 / 3 / -1;
    }
  }
  :deep(.field-name-cell code) {
    font-size: 12px;
    color: var(--di-secondary);
  }
</style>
