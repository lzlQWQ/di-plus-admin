<template>
  <a-spin :spinning="loading">
    <a-alert v-if="failed" message="数据范围加载失败" type="error"
      ><template #action><a-button @click="load">重试</a-button></template></a-alert
    >
    <template v-else-if="ready">
      <div class="role-query">
        <a-input v-model:value="keyword" allow-clear placeholder="搜索业务名称、说明或当前范围" class="keyword"
          ><template #prefix><SearchOutlined /></template
        ></a-input>
        <EnumSelect v-model:value="filter" :options="options" placeholder="所有数据范围" width="156px" />
        <a-checkbox v-model:checked="onlyChanged">只看变更</a-checkbox>
        <a-button @click="reset">重置</a-button>
      </div>
      <div class="table-btn-block">
        <div v-if="editable" class="table-operate-block">
          <EnumSelect v-model:value="target" :options="available" placeholder="批量设置范围" width="155px" />
          <DepartmentTreeSelect v-if="target === custom" v-model:value="departments" :multiple="true" width="200px" placeholder="选择指定部门" />
          <a-button :disabled="!filtered.length || target === undefined || saving" @click="batch">应用到 {{ filtered.length }} 项</a-button>
        </div>
        <div class="table-setting-block">
          <span>匹配 {{ filtered.length }} / {{ rows.length }} 项</span>
          <a-button :disabled="saving" @click="refresh">刷新</a-button>
        </div>
      </div>
      <a-alert type="info" show-icon message="可按业务设置仅本人、本部门、本部门及以下、指定部门或全部，未授权表示本角色不授予该业务的数据访问权。" />
      <div class="role-scroll" ref="list">
        <div v-for="row in pageRows" :key="row.dataScopeType" class="scope-row">
          <div>
            <strong>{{ row.dataScopeTypeName }}</strong>
            <span v-if="changed(row)" class="changed">已变更</span>
            <div class="description">{{ row.dataScopeTypeDesc }}</div>
          </div>
          <div>
            <a-radio-group v-model:value="row.selection.viewType" :disabled="!editable || saving">
              <a-radio :value="undefined">未授权</a-radio>
              <a-radio v-for="scope in row.viewTypeList" :key="scope.viewType" :value="scope.viewType">{{ scope.viewTypeName }}</a-radio>
            </a-radio-group>
            <DepartmentTreeSelect
              v-if="row.selection.viewType === custom"
              v-model:value="row.selection.departmentIds"
              :disabled="!editable || saving"
              :multiple="true"
              placeholder="请选择允许查看的部门"
            />
          </div>
        </div>
        <a-empty v-if="!filtered.length" description="没有匹配的业务" />
      </div>
      <div class="role-footer">
        <template v-if="editable">
          <span>已变更 {{ count }} 项</span>
          <a-button v-if="count" :disabled="saving" @click="discard">放弃更改</a-button>
          <a-button type="primary" :loading="saving" :disabled="!count" @click="save">保存</a-button>
        </template>
        <a-pagination
          v-if="filtered.length"
          v-model:current="page"
          v-model:page-size="size"
          :total="filtered.length"
          :page-size-options="sizes"
          size="small"
          show-size-changer
          show-less-items
          show-quick-jumper
          :show-total="showTableTotal"
        />
      </div>
    </template>
  </a-spin>
</template>
<script setup lang="ts">
  import { message, Modal } from 'ant-design-vue';
  import { computed, inject, ref, watch, type Ref } from 'vue';
  import { roleApi, type ScopeSelection } from '/@/api/system/role-api';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  interface ScopeDefinition {
    dataScopeType: number;
    dataScopeTypeName: string;
    dataScopeTypeDesc: string;
    viewTypeList: { viewType: number; viewTypeName: string }[];
  }
  interface ScopeRow extends ScopeDefinition {
    selection: ScopeSelection;
    original: ScopeSelection;
  }
  const emit = defineEmits<{ dirty: [value: boolean] }>();
  const user = useUserStore();
  const roleId = inject<Ref<Id | undefined>>('selectRoleId')!;
  const editable = computed(() => user.hasPermission('system:role:dataScope:update'));
  const rows = ref<ScopeRow[]>([]);
  const loading = ref(false);
  const ready = ref(false);
  const failed = ref(false);
  const saving = ref(false);
  const custom = DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value;
  const options = [{ value: 'none', desc: '未授权' }, ...Object.values(DATA_SCOPE_VIEW_TYPE_ENUM)];
  const keyword = ref('');
  const filter = ref<number | string>();
  const onlyChanged = ref(false);
  const target = ref<number | string>();
  const departments = ref<Id[]>([]);
  const page = ref(1);
  // 每个指定部门选择器会加载部门树，限制同一页的并发请求量。
  const sizes = PAGE_SIZE_OPTIONS.filter((value) => Number(value) <= 30);
  const size = ref(PAGE_SIZE);
  const list = ref<HTMLElement>();
  const copy = (value: ScopeSelection) => ({ ...value, departmentIds: [...value.departmentIds] });
  function changed({ selection, original }: ScopeRow) {
    return (
      selection.viewType !== original.viewType ||
      (selection.viewType === custom &&
        (selection.departmentIds.length !== original.departmentIds.length ||
          selection.departmentIds.some((id) => !original.departmentIds.includes(id))))
    );
  }
  const count = computed(() => rows.value.filter(changed).length);
  watch(count, (value) => emit('dirty', !!value));
  const filtered = computed(() => {
    const term = keyword.value.trim().toLowerCase();
    return rows.value.filter((row) => {
      const value = row.selection.viewType ?? 'none';
      if (filter.value !== undefined && filter.value !== value) return false;
      if (onlyChanged.value && !changed(row)) return false;
      const name = options.find((option) => option.value === value)?.desc;
      return [row.dataScopeTypeName, row.dataScopeTypeDesc, name].join(' ').toLowerCase().includes(term);
    });
  });
  const available = computed(() =>
    options.filter(({ value }) => value === 'none' || filtered.value.every((row) => row.viewTypeList.some((item) => item.viewType === value)))
  );
  const pageRows = computed(() => filtered.value.slice((page.value - 1) * size.value, page.value * size.value));
  watch([keyword, filter, onlyChanged, size], () => {
    page.value = 1;
    scrollTop();
  });
  watch(page, scrollTop);
  watch(filtered, (items) => {
    page.value = Math.min(page.value, Math.ceil(items.length / size.value) || 1);
    if (!available.value.some((item) => item.value === target.value)) target.value = undefined;
  });
  function scrollTop() {
    if (list.value) list.value.scrollTop = 0;
  }
  function reset() {
    keyword.value = '';
    filter.value = undefined;
    onlyChanged.value = false;
    page.value = 1;
    scrollTop();
  }
  function discard() {
    rows.value.forEach((row) => {
      row.selection = copy(row.original);
    });
    reset();
  }
  let sequence = 0;
  async function load() {
    const current = roleId.value;
    const request = ++sequence;
    reset();
    rows.value = [];
    departments.value = [];
    target.value = undefined;
    ready.value = failed.value = loading.value = false;
    if (!current || (!editable.value && !user.hasPermission('system:role:query'))) return;
    loading.value = true;
    try {
      const [defs, selected] = await Promise.all([roleApi.queryScopes(), roleApi.queryRoleScope(current)]);
      if (request !== sequence) return;
      const byType = new Map<number, ScopeSelection>((selected.data || []).map((item: ScopeSelection) => [item.dataScopeType, item]));
      rows.value = defs.data.map((item: ScopeDefinition) => {
        const value = byType.get(item.dataScopeType);
        const original = { dataScopeType: item.dataScopeType, viewType: value?.viewType, departmentIds: value?.departmentIds || [] };
        return { ...item, original, selection: copy(original) };
      });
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
  function refresh() {
    if (!count.value) return load();
    Modal.confirm({ title: '刷新将丢弃未保存的数据范围更改', okText: '刷新', cancelText: '取消', onOk: load });
  }
  function batch() {
    const value = target.value;
    const choice = available.value.find((entry) => entry.value === value);
    if (!choice || !editable.value || !filtered.value.length || saving.value) return;
    if (value === custom && !departments.value.length) return message.warning('请为指定部门范围选择部门');
    const items = filtered.value;
    const request = sequence;
    Modal.confirm({
      title: '将 ' + items.length + ' 项业务设为「' + choice.desc + '」？',
      content: '应用到全部查询结果，含其他页。保存后生效。',
      okText: '应用更改',
      cancelText: '取消',
      onOk() {
        if (request !== sequence || !editable.value || saving.value) return;
        items.forEach(({ selection }) => {
          selection.viewType = typeof value === 'number' ? value : undefined;
          selection.departmentIds = value === custom ? [...departments.value] : [];
        });
        target.value = undefined;
        departments.value = [];
      },
    });
  }
  async function save() {
    if (!ready.value || saving.value || !roleId.value || !editable.value || !count.value) return;
    const missing = rows.value.find((row) => row.selection.viewType === custom && !row.selection.departmentIds.length);
    if (missing) {
      reset();
      keyword.value = missing.dataScopeTypeName;
      message.warning('请为指定部门范围选择部门');
      return;
    }
    const request = sequence;
    saving.value = true;
    try {
      const dataScopeItemList = rows.value
        .map((row) => row.selection)
        .filter((item) => item.viewType !== undefined)
        .map((item) => ({
          dataScopeType: item.dataScopeType,
          viewType: item.viewType,
          departmentIds: item.viewType === custom ? [...item.departmentIds] : [],
        }));
      await roleApi.updateScope({ roleId: roleId.value, dataScopeItemList });
      if (request !== sequence) return;
      message.success('数据范围已保存');
      await load();
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      saving.value = false;
    }
  }
</script>
<style scoped lang="less">
  @import '../role-tree/index.less';
  .scope-row {
    display: grid;
    grid-template-columns: minmax(145px, 26%) minmax(0, 1fr);
    align-items: center;
    gap: 16px;
    padding: 16px 10px;
    border-bottom: 1px solid #edf0f4;
  }
  .scope-row :deep(.ant-radio-wrapper) {
    line-height: 32px;
    margin-right: 16px;
  }
  .role-scroll {
    margin-top: 12px;
  }
  .description {
    color: #65758c;
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .changed {
    color: #165fbd;
    margin-left: 8px;
    font-size: 12px;
  }
  .table-operate-block {
    column-gap: 10px;
  }
  @media (max-width: 950px) {
    .scope-row {
      grid-template-columns: 1fr;
      gap: 6px;
    }
  }
</style>
