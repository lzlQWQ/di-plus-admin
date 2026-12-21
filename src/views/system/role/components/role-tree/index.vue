<template>
  <a-spin :spinning="loading">
    <a-alert v-if="failed" type="error" message="功能权限加载失败">
      <template #action><a-button @click="load">重试</a-button></template>
    </a-alert>
    <template v-else-if="ready">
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
          v-model:value="moduleId"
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
          <a-button :disabled="!canGrant || saving" @click="batch(true)">批量授权</a-button>
          <a-button :disabled="!canRemove || saving" @click="batch(false)">批量取消授权</a-button>
          <a-button :disabled="!store.previous || saving" @click="store.undo()">撤销上一步</a-button>
        </div>
        <div class="table-setting-block">
          <a-checkbox v-if="hasCodes" v-model:checked="showCode">显示编码</a-checkbox>
          <span
            >匹配 <b>{{ matched.length }}</b> / {{ store.index.length }} 项</span
          >
        </div>
      </div>
      <div ref="list" class="role-scroll">
        <RoleTreeMenu v-if="pageIds.length" :tree="tree" :controls="{ matches, codes, showCode, disabled: !editable || saving }" />
        <a-empty v-else description="没有匹配的权限" />
      </div>
      <div class="role-footer">
        <span>已授权 {{ grantedCount }} 项</span>
        <template v-if="editable">
          <a-button v-if="dirty" type="link" @click="review">新增 {{ added.length }} · 移除 {{ removed.length }}</a-button>
          <a-button v-if="dirty" :disabled="saving" @click="discard">放弃更改</a-button>
          <a-button type="primary" :loading="saving" :disabled="!dirty" @click="save">保存</a-button>
        </template>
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
  import { computed, inject, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { roleMenuApi } from '/@/api/system/role-menu-api';
  import { menuApi } from '/@/api/system/menu-api';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useRoleStore, type PermissionFilter, type MenuDetail } from '/@/store/modules/system/role';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import RoleTreeMenu from '/@/views/system/role/components/role-tree/role-tree-menu.vue';

  const emit = defineEmits<{ dirty: [value: boolean] }>();
  const user = useUserStore();
  const store = useRoleStore();
  const roleId = inject<Ref<Id | undefined>>('selectRoleId')!;
  const roleName = inject<Ref<string>>('roleName')!;
  const editable = computed(() => user.hasPermission('system:role:menu:update'));
  const loading = ref(false);
  const saving = ref(false);
  const ready = ref(false);
  const failed = ref(false);
  const hasCodes = ref(false);
  const showCode = ref(false);
  const moduleId = ref<Id>();
  const keyword = ref('');
  const state = ref<PermissionFilter>('all');
  const type = ref<number>();
  const page = ref(1);
  // 按菜单组翻页，匹配和变更按单项权限计数。
  const sizes = PAGE_SIZE_OPTIONS.filter((value) => Number(value) <= 100);
  const defaultGroups = 30;
  const size = ref(defaultGroups);
  const list = ref<HTMLElement>();
  const modules = computed(() =>
    store.index.filter((item) => item.moduleId === item.id).map(({ id }) => ({ label: store.treeMap.get(id)?.menuName, value: id }))
  );
  const codes = computed(() => new Map(store.index.map((entry) => [entry.id, entry.code])));
  const grantedCount = computed(() => store.index.filter(({ id }) => store.checked.has(id)).length);
  const matched = computed(() => store.match(keyword.value, state.value, moduleId.value, type.value));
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
  watch([keyword, state, moduleId, type, size], () => {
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
    moduleId.value = undefined;
    type.value = undefined;
    state.value = 'all';
    page.value = 1;
    scrollTop();
  }
  function review() {
    reset();
    state.value = 'changed';
  }

  let sequence = 0;
  const details = shallowRef<MenuDetail[]>();
  onBeforeUnmount(() => {
    sequence++;
  });
  async function load() {
    const current = roleId.value;
    const request = ++sequence;
    reset();
    ready.value = failed.value = loading.value = false;
    if (!current || (!editable.value && !user.hasPermission('system:role:query'))) return;
    loading.value = true;
    try {
      const result = await roleMenuApi.querySelected(current);
      if (request !== sequence) return;
      if (!details.value && user.hasPermission('system:menu:query')) {
        try {
          const metadata = await menuApi.queryList();
          if (request !== sequence) return;
          details.value = metadata.data;
        } catch (error) {
          errorReporter.captureError(error);
          if (request !== sequence) return;
          message.warning('菜单编码加载失败，仍可按名称查询');
        }
      }
      store.initTreeMap(result.data.menuTreeList, details.value);
      hasCodes.value = store.index.some((item) => !!item.code);
      store.initCheckedData(result.data.selectedMenuId || []);
      ready.value = true;
    } catch (error) {
      if (request !== sequence) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (request === sequence) loading.value = false;
    }
  }
  watch(roleId, load, { immediate: true });

  function batch(grant: boolean) {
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
        if (request === sequence && editable.value && !saving.value) store.apply(planned);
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
    const menuIdList = [...store.checkedData];
    Modal.confirm({
      title: '保存「' + roleName.value + '」的功能权限？',
      content:
        (menuIdList.length ? '' : '将清空该角色的全部功能权限。') +
        '新增 ' +
        added.value.length +
        ' 项，移除 ' +
        removed.value.length +
        ' 项，包含筛选外的更改。相关员工可能需要重新登录。',
      okText: '保存',
      cancelText: '取消',
      async onOk() {
        if (sequence !== request || !editable.value || saving.value) return;
        saving.value = true;
        try {
          await roleMenuApi.update({ roleId: current, menuIdList });
          if (request !== sequence) return;
          store.initCheckedData(menuIdList);
          if (state.value === 'changed') reset();
          message.success('功能权限已保存');
        } catch (error) {
          errorReporter.captureError(error);
        } finally {
          saving.value = false;
        }
      },
    });
  }
</script>
<style scoped lang="less">
  @import './index.less';
</style>
