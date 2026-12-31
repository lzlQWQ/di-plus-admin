<template>
  <a-spin :spinning="loading" wrapper-class-name="permission-pane">
    <a-alert v-if="failed" type="error" message="功能权限加载失败">
      <template #action><a-button @click="load">重试</a-button></template>
    </a-alert>
    <a-alert v-if="conflictBlocked" type="warning" message="保存结果有待核对。请刷新后再修改。" />
    <template v-if="ready">
      <PermissionActions  :loading="loading" :saving="saving" :editable="editable" :dirty="dirty" :count="added.length+removed.length" @refresh="refresh" @discard="discard">
        <template #save><a-button v-privilege="'system:role:menu:update'" type="primary" :loading="saving" :disabled="!dirty" @click="save">保存</a-button></template>
        <a-button v-if="dirty" type="link" @click="review">新增 {{ added.length }} · 移除 {{ removed.length }}</a-button>
        <template #extra><a-button v-if="editable" danger :disabled="saving || !store.checkedData.length" @click="clearAll">清空全部功能</a-button></template>
      </PermissionActions>
      <div class="permission-tools">
        <div class="role-query">
          <a-input
            v-model:value="keyword"
            allow-clear
            :placeholder="details?.length ? '搜索菜单、功能、权限码或路由' : hasCodes ? '搜索菜单、功能或权限码' : '搜索菜单、功能或 ID'"
            class="keyword"
          >
            <template #prefix><SearchOutlined /></template>
          </a-input>
          <a-select
            v-model:value="moduleIds"
            mode="multiple"
            :max-tag-count="1"
            placeholder="全部模块"
            allow-clear
            show-search
            option-filter-prop="label"
            :options="modules"
            class="module-filter"
          />
          <EnumSelect v-model:value="type" enum-name="MENU_TYPE_ENUM" placeholder="全部类型" width="118px" />
          <a-radio-group v-model:value="state" button-style="solid">
            <a-radio-button value="all">全部</a-radio-button>
            <a-radio-button value="granted">已授权</a-radio-button>
            <a-radio-button value="missing">未授权</a-radio-button>
            <a-radio-button value="changed">已变更</a-radio-button>
          </a-radio-group>
          <a-button @click="reset">重置</a-button>
        </div>
        <div class="table-btn-block">
          <div v-if="editable" class="table-operate-block">
            <a-checkbox
              :checked="canRemove && !canGrant"
              :indeterminate="canGrant && canRemove"
              :disabled="!matched.length || saving"
              @change="batch(canGrant)"
              >全选匹配项（{{ matched.filter((id) => store.checked.has(id)).length }}/{{ matched.length }}）</a-checkbox
            >
            <a-button :disabled="!canRemove || saving" @click="batch(false)">取消匹配项</a-button>
            <a-button @click="expand = !expand">{{ expand ? '收起功能' : '展开功能' }}</a-button>
            <a-button :disabled="!store.previous || saving" @click="store.undo()">撤销上一步</a-button>
          </div>
          <div class="table-setting-block">
            <a-checkbox v-if="hasCodes" v-model:checked="showCode">显示编码</a-checkbox>
            <span
              >匹配 <b>{{ matched.length }}</b> / {{ store.index.length }} 项</span
            >
          </div>
        </div>
        <div v-if="editable" class="scope-hint">横杆表示部分授权。勾选目录或页面会选中匹配的下级，并补齐上级和关联菜单。全选包含其他页。</div>
      </div>
      <div ref="list" class="role-scroll">
        <SearchMenu
          v-if="pageIds.length"
          :key="String(expand) + keyword + state + type"
          :tree="tree"
          :disclosures="disclosures"
          :controls="{
            matches,
            codes,
            showCode,
            expand,
            filtered: !!keyword.trim() || state !== 'all' || type != null,
            disabled: !editable || saving,
          }"
        />
        <a-empty v-else description="没有匹配的权限" />
      </div>
      <div class="role-footer">
        <span>已授权 {{ grantedCount }} 项</span>
        <a-pagination
          v-if="groups.length > size || size !== defaultGroups"
          v-model:current="page"
          v-model:page-size="size"
          :total="groups.length"
          :page-size-options="sizes"
          size="small"
          show-size-changer
          show-less-items
          show-quick-jumper
          :show-total="(total: number) => '共 ' + total + ' 组'"
        />
      </div>
    </template>
  </a-spin>
</template>
<script setup lang="ts">
  import PermissionActions from '../permission-actions.vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import { computed, inject, nextTick, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete } from '/@/lib/session-response';
  import { normalizeIdList } from '/@/api/system/permission-model';
  import { roleMenuApi } from '/@/api/system/role-menu-api';
  import { menuApi } from '/@/api/system/menu-api';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useRoleStore, type PermissionFilter, type MenuDetail } from '/@/store/modules/system/role';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import SearchMenu from '/@/views/system/role/components/role-tree/search-menu.vue';
  import { captureList, captureWords, pageFor, readWords, restoreList, type MenuPosition } from '../../permission-position';

  const props = defineProps<{ position?: MenuPosition }>();
  const emit = defineEmits<{ dirty: [value: boolean]; positionApplied: [] }>();
  const user = useUserStore();
  const store = useRoleStore();
  const roleId = inject<Ref<Id | undefined>>('selectRoleId')!;
  const roleName = inject<Ref<string>>('roleName', ref(''));
  const conflictBlocked = ref(false);
  const editable = computed(() => !conflictBlocked.value && user.hasPermission('system:role:menu:update'));
  const loading = ref(false);
  const saving = ref(false);
  const ready = ref(false);
  const failed = ref(false);
  const hasCodes = ref(false);
  const showCode = ref(false);
  const expand = ref(false);
  const moduleIds = ref<Id[]>([]);
  const keyword = ref('');
  const state = ref<PermissionFilter>('all');
  const type = ref<number>();
  const page = ref(1);
  // 按菜单组翻页，匹配和变更按单项权限计数。
  const sizes = PAGE_SIZE_OPTIONS;
  const defaultGroups = PAGE_SIZE;
  const size = ref(defaultGroups);
  const list = ref<HTMLElement>();
  const disclosures = shallowRef<ReadonlyMap<Id, boolean>>();
  let savedPosition: MenuPosition | undefined;
  const modules = computed(() =>
    store.index.filter((item) => item.moduleId === item.id).map(({ id }) => ({ label: store.treeMap.get(id)?.menuName, value: id }))
  );
  const codes = computed(() => new Map(store.index.map((entry) => [entry.id, entry.code])));
  const grantedCount = computed(() => store.index.filter(({ id }) => store.checked.has(id)).length);
  const matched = computed(() => {
    const selected = new Set(moduleIds.value);
    const ids = store.match(keyword.value, state.value, undefined, type.value);
    if (!selected.size) return ids;
    const allowed = new Set(store.index.filter((entry) => selected.has(entry.moduleId)).map((entry) => entry.id));
    return ids.filter((id) => allowed.has(id));
  });
  const matches = computed(() => new Set(matched.value));
  const canGrant = computed(() => matched.value.some((id) => !store.checked.has(id)));
  const canRemove = computed(() => matched.value.some((id) => store.checked.has(id)));
  const groups = computed(() => store.groupMatches(matched.value));
  const pageIds = computed(() => groups.value.slice((page.value - 1) * size.value, page.value * size.value).flat());
  const tree = computed(() => store.pageTree(pageIds.value));
  const added = computed(() => store.changes.added);
  const removed = computed(() => store.changes.removed);
  const dirty = computed(() => ready.value && !!(added.value.length || removed.value.length));
  watch(dirty, (value) => emit('dirty', value));
  watch([keyword, state, type, expand], () => { disclosures.value = undefined; }, { flush: 'sync' });
  watch([keyword, state, moduleIds, type, size], () => {
    page.value = 1;
    scrollTop();
  });
  watch(page, scrollTop);
  watch(groups, (ids) => {
    page.value = Math.min(page.value, Math.ceil(ids.length / size.value) || 1);
  });
  function scrollTop() {
    if (list.value) list.value.scrollTop = 0;
  }
  function reset() {
    keyword.value = '';
    moduleIds.value = [];
    type.value = undefined;
    state.value = 'all';
    page.value = 1;
    scrollTop();
  }
  function review() {
    reset();
    state.value = 'changed';
  }

  function searchCatalog() {
    return store.index.map(({ id, code }) => ({ id, text: [store.treeMap.get(id)?.menuName, code, id].join(' ') }));
  }
  function capturePosition(): MenuPosition | undefined {
    if (!ready.value) return savedPosition ?? props.position;
    const opened: MenuPosition['disclosures'] = [];
    for (const entry of Array.from(list.value?.querySelectorAll?.<HTMLElement>('[data-menu-key]') ?? [])) {
      const id = entry.dataset.menuKey;
      const value = entry.querySelector('.disclosure')?.getAttribute('aria-expanded');
      if (id && value != null) opened.push([id, value === 'true']);
    }
    return {
      ...captureList(list.value, new Set(pageIds.value)),
      words: captureWords(searchCatalog(), keyword.value), modules: [...moduleIds.value],
      showCode: showCode.value, expand: expand.value, disclosures: opened,
      page: page.value, size: size.value, type: type.value, state: state.value,
    };
  }
  function restoreFilters(position: MenuPosition) {
    const allowed = new Set(modules.value.map(item => item.value));
    moduleIds.value = position.modules.filter(id => allowed.has(id));
    keyword.value = readWords(searchCatalog(), position.words);
    type.value = position.type;
    state.value = position.state;
    showCode.value = hasCodes.value && position.showCode;
    expand.value = position.expand;
    disclosures.value = new Map(position.disclosures.filter(([id]) => store.treeMap.has(id)));
    if (sizes.includes(String(position.size))) size.value = position.size;
  }

  let sequence = 0;
  const details = shallowRef<MenuDetail[]>();
  onBeforeUnmount(() => {
    sequence++;
    store.$reset();
  });
  async function load() {
    const current = roleId.value;
    const request = ++sequence;
    const snapshot = captureSession(user.getToken);
    const valid = () => request === sequence && current === roleId.value && isCurrentSession(snapshot, user.getToken);
    store.$reset();
    conflictBlocked.value = false;
    reset();
    ready.value = failed.value = loading.value = false;
    if (!current || (!editable.value && !user.hasPermission('system:role:query'))) return;
    loading.value = true;
    try {
      const result = await roleMenuApi.querySelected(current);
      if (!valid()) return;
      if (!details.value && user.hasPermission('system:menu:query')) {
        try {
          const metadata = await menuApi.queryList();
          if (!valid()) return;
          details.value = metadata.data;
        } catch (error) {
          if (!valid()) return;
          errorReporter.captureError(error);
          message.warning('菜单编码加载失败，仍可按名称查询');
        }
      }
      store.initTreeMap(result.data.menuTreeList, details.value);
      hasCodes.value = store.index.some((item) => !!item.code);
      store.initCheckedData(normalizeIdList(result.data.selectedMenuId));
      const position = savedPosition ?? props.position;
      if (position) {
        restoreFilters(position);
        // 先让检索项的常规监听完成，再按新目录定位所在页。
        await nextTick();
        if (!valid()) return;
        const key = position.row?.key;
        const index = key ? groups.value.findIndex(group => group.includes(key)) : -1;
        page.value = pageFor({ page: position.page, size: size.value }, groups.value.length, index);
      }
      ready.value = true;
      if (position) {
        await nextTick();
        if (!valid()) return;
        restoreList(list.value, position);
        savedPosition = undefined;
        emit('positionApplied');
      }
      return true;
    } catch (error) {
      if (!valid()) return;
      ready.value = false;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (request === sequence) loading.value = false;
    }
  }
  watch(roleId, () => {
    savedPosition = undefined;
    disclosures.value = undefined;
    void load();
  }, { immediate: true });

  async function refresh() {
    if (!dirty.value) return load();
    const request = sequence;
    const snapshot = captureSession(user.getToken);
    const decision = await confirmChanges(['功能权限'], editable.value, '保存', '刷新');
    if (request !== sequence || saving.value || !isCurrentSession(snapshot, user.getToken)) return;
    if (decision === 'discard') return load();
    if (decision === 'save') return save();
  }
  function batch(grant: boolean) {
    const snapshot = captureSession(user.getToken);
    if (!editable.value || saving.value) return;
    const request = sequence;
    const planned = store.plan(matched.value, grant);
    const count = Math.abs(planned.length - store.checkedData.length);
    const direct = matched.value.filter((id) => store.checked.has(id) !== grant).length;
    if (!count) return message.info('已选功能仍依赖这些菜单，请先取消关联权限');
    const note = grant ? '含自动补齐的上级及关联菜单 ' + (count - direct) + ' 项' : '保留其他功能依赖的菜单 ' + (direct - count) + ' 项';
    Modal.confirm({
      title: roleName.value + (grant ? ' · 新增授权 ' : ' · 取消授权 ') + count + ' 项',
      content: '涉及全部 ' + matched.value.length + ' 条查询结果（含其他页）。' + note + '。保存后生效。',
      okText: '应用更改',
      cancelText: '取消',
      onOk() {
        if (request === sequence && editable.value && !saving.value && isCurrentSession(snapshot, user.getToken)) store.apply(planned);
      },
    });
  }
  function clearAll() {
    if (!editable.value || saving.value || !store.checkedData.length) return;
    const request = sequence;
    const snapshot = captureSession(user.getToken);
    Modal.confirm({
      title: '清空「' + roleName.value + '」的全部功能权限？',
      content: '将移除 ' + store.checkedData.length + ' 项，包含筛选外的权限。仅移除匹配项请改用批量取消授权。',
      okText: '清空草稿',
      cancelText: '取消',
      onOk() {
        if (request === sequence && editable.value && !saving.value && isCurrentSession(snapshot, user.getToken)) store.apply([]);
      },
    });
  }
  function discard() {
    store.initCheckedData([...store.original]);
    reset();
  }
  function save() {
    const request = sequence;
    const current = roleId.value;
    if (!current || !dirty.value || !editable.value || saving.value) return;
    const snapshot = captureSession(user.getToken);
    const valid = () => request === sequence && roleId.value === current && isCurrentSession(snapshot, user.getToken);
    const menuIdList = [...store.checkedData];
    const beforeMenuIdList = [...store.original];
    return new Promise<boolean>((resolve) =>
      Modal.confirm({
        onCancel: () => resolve(false),
        afterClose: () => resolve(false),
        title: '保存「' + roleName.value + '」的功能权限？',
        content:
          (menuIdList.length ? '' : '将清空该角色的全部功能权限。') +
          '新增 ' +
          added.value.length +
          ' 项，移除 ' +
          removed.value.length +
          ' 项，包含筛选外的更改。相关员工的权限将自动更新。',
        okText: '保存',
        cancelText: '取消',
        async onOk() {
          if (!valid() || !editable.value || saving.value) return resolve(false);
          saving.value = true;
          try {
            await roleMenuApi.update({ roleId: current, beforeMenuIdList, menuIdList });
            if (!valid()) return;
            savedPosition = capturePosition();
            const refreshed = await load();
            if (roleId.value !== current || sequence !== request + 1 || !isCurrentSession(snapshot, user.getToken)) return;
            if (refreshed) message.success('功能权限已保存');
            else message.warning('功能权限已保存，未能读取最新配置，请刷新后核对');
            resolve(refreshed === true);
          } catch (error) {
            if (!valid()) return;
            const failure = readSaveFailure(error);
            if (failure.code === 30038) {
              ready.value = false;
              message.warning('角色功能权限已变更，正在重新加载最新配置，请核对后再修改');
              await load();
            } else if (failure.code === 30039) {
              reportSessionCleanupIncomplete(failure.failedUserIds, {
                summary: '角色功能权限已保存，但部分账号权限缓存刷新未完成',
                mode: 'saved',
              });
              await load();
            } else if (failure.code === 30002 || failure.code === 30005) {
              store.$reset();
              ready.value = false;
              failed.value = true;
              errorReporter.captureError(error);
            } else if (failure.code === 30001 || failure.code === 30003) {
              errorReporter.captureError(error);
            } else if (failure.code === 30004 || !failure.code) {
              conflictBlocked.value = true;
              message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
              errorReporter.captureError(error);
            } else {
              errorReporter.captureError(error);
            }
          } finally {
            saving.value = false;
            resolve(false);
          }
        },
      })
    );
  }
  const catalog = computed(() => store.index.filter((item) => item.id === item.moduleId).map((item) => store.treeMap.get(item.id)!));
  const differences = computed(() =>
    ready.value
      ? [
          ...added.value.map((menuId) => ({ menuId, before: false, after: true })),
          ...removed.value.map((menuId) => ({ menuId, before: true, after: false })),
        ]
      : []
  );
  defineExpose({ capturePosition, conflictBlocked, differences, catalog, saving, discard, save });
</script>
<style scoped lang="less">
  @import './index.less';
</style>
