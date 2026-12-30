<template>
  <div v-if="allowed" class="automation-list">
    <a-form :model="filters" class="query-form" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="业务分组">
          <a-select v-model:value="filters.group" style="width: 180px" placeholder="全部分组" allow-clear :options="groups" />
        </a-form-item>
        <a-form-item class="query-form-item" label="关键词">
          <a-input v-model:value="filters.keyword" placeholder="配置名称或影响范围" allow-clear />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-checkbox v-model:checked="filters.changed">仅非默认值</a-checkbox>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit"
              ><template #icon><SearchOutlined /></template>查询</a-button
            >
            <a-button @click="reset"
              ><template #icon><ReloadOutlined /></template>重置</a-button
            >
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canManage" type="primary" :disabled="loading || !config?.items.length" @click="openSettings">配置</a-button>
          <a-button :disabled="loading || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-if="canReadLog" :disabled="loading" @click="openLog">变更记录</a-button>
          <span class="scope">全公司共享，开关默认禁用。自动审核、过账需分别启用，联动失败整单回滚。</span>
        </div>
        <div class="table-setting-block">
          <TableOperator v-model="columns" :table-id="TABLE_ID_CONST.BUSINESS.AUTOMATION" :refresh="() => reload()" @columns-state="referenceSettingsChanged" />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="配置加载失败，请刷新重试。" />
      <a-empty v-else-if="config && !config.items.length" description="暂无可查看的自动化配置" />
      <template v-else>
        <RecordTable
          ref="table"
          v-bind="list.table"
          size="small"
          bordered
          row-key="code"
          :columns="personalListColumns"
          :loading="loading"
          :data-source="rows"
          :pagination="false"
          :local-page="page"
          @query-change="page.current = 1"
          @local-total="total = $event"
          @rows-change="pageRows = $event"
        >
          <template #bodyCell="{ column, record }">
            <a-button v-if="column.dataIndex === 'title'" type="link" class="setting-name" @click="list.open(record)">{{ record.title }}</a-button>
            <a-tag v-else-if="column.dataIndex === 'current' && record.type === 'BOOLEAN'" :color="record.value === 'true' ? 'success' : undefined">
              {{ record.current }}
            </a-tag>
          </template>
        </RecordTable>
        <div class="query-table-page">
          <span class="record-count">已选 {{ list.selected.length }} 条</span>
          <a-pagination
            v-model:current="page.current"
            v-model:page-size="page.pageSize"
            show-size-changer
            show-quick-jumper
            show-less-items
            :page-size-options="PAGE_SIZE_OPTIONS"
            :total="total"
            :show-total="showTableTotal"
          />
        </div>
      </template>
    </a-card>
    <AutomationForm v-if="config" ref="editor" :config="config" :navigation="list.current && list.navigation" @reload-list="reload" />
  </div>
  <a-empty v-else-if="user.permissionsReady" description="无权查看公司自动化配置" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { automationApi } from '/@/api/business/automation/automation-api';
  import { canView, canWrite, displayValue, sameValue, type AutomationConfig, type AutomationItem } from '/@/api/business/automation/automation-model';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import AutomationForm from './form.vue';

  const user = useUserStore();
  const router = useRouter();
  const allowed = computed(() => user.permissionsReady && user.hasPermission('automation:query'));
  const loading = ref(false);
  const failed = ref(false);
  const source = shallowRef<AutomationConfig>();
  const config = computed(() => {
    if (!allowed.value || !source.value) return;
    const readable = source.value.items.filter((item) => canView(user, item));
    const items = readable.filter((item) => !item.parentCode || readable.some((parent) => parent.code === item.parentCode));
    const visible = new Set(items.map((item) => item.code));
    return {
      version: source.value.version,
      items: items.map((item) => ({
        ...item,
        requires: item.requires.filter((code) => visible.has(code)),
        editable: canWrite(user, item),
      })),
    };
  });
  const canManage = computed(() => config.value?.items.some((item) => item.editable));
  const canReadLog = computed(() => allowed.value && !!config.value?.items.length && user.hasPermission('support:dataChangeLog:query'));
  function openLog() {
    if (!canReadLog.value || loading.value) return;
    // 同一公司只有一份配置，审计目标为配置记录，不能用开关名代替记录主键。
    void router.push({
      path: '/support/data-change-log/list',
      query: { businessType: String(DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.AUTOMATION.value), targetDataId: '1' },
    });
  }
  const groups = computed(() => Array.from(new Set(config.value?.items.map((item) => item.group)), (value) => ({ value, label: value })));
  const columns = ref([
    { dataIndex: 'group', title: '业务分组', width: 140 },
    { dataIndex: 'title', title: '配置名称', width: 240 },
    { dataIndex: 'current', title: '当前值', width: 162 },
    { dataIndex: 'initial', title: '默认值', width: 152 },
    { dataIndex: 'depends', title: '前置条件', width: 176 },
    { dataIndex: 'description', title: '触发条件与影响范围', width: 410 },
  ]);
  const emptyFilters = () => ({ group: undefined as string | undefined, keyword: '', changed: false });
  const filters = reactive(emptyFilters());
  const applied = ref(emptyFilters());
  const rows = computed(() => {
    const { group, keyword, changed } = applied.value;
    const items = config.value?.items || [];
    const titles = new Map(items.map((item) => [item.code, item.title]));
    return items
      .filter(
        (item) =>
          (!group || group === item.group) &&
          (!changed || !sameValue(item, item.value, item.defaultValue)) &&
          [item.title, item.description].some((text) => text.toLowerCase().includes(keyword.trim().toLowerCase()))
      )
      .map((item) => ({
        ...item,
        current: displayValue(item, item.value),
        initial: displayValue(item, item.defaultValue),
        depends: item.requires.map((code) => titles.get(code)).join('、') || '—',
      }));
  });

  const page = reactive({ current: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const pageRows = shallowRef<AutomationItem[]>([]);
  const table = ref<{ reset: () => void }>();
  const editor = ref<InstanceType<typeof AutomationForm>>();
  const list = useRecordList(() => pageRows.value, {
    key: (item) => item.code,
    disabled: () => loading.value || !config.value,
    isOpen: () => !!editor.value?.visible,
    open: (item) => editor.value?.showModal(item.code),
  });

  function openSettings() {
    if (!canManage.value || loading.value) return;
    const target = list.single || pageRows.value[0];
    if (target) void list.open(target);
    else editor.value?.showModal();
  }
  function search() {
    page.current = 1;
    applied.value = { ...filters };
  }
  function reset() {
    Object.assign(filters, emptyFilters());
    table.value?.reset();
    search();
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(page.pageSize))) Object.assign(page, { current: 1, pageSize: PAGE_SIZE });
    }
  );
  watch(total, (count) => {
    page.current = Math.max(1, Math.min(page.current, Math.ceil(count / page.pageSize)));
  });

  let generation = 0;
  async function reload(saved?: AutomationConfig) {
    if (!allowed.value || loading.value || (!saved && source.value && editor.value?.visible)) return;
    if (saved) {
      await list.refreshAfterSave(() => {
        source.value = saved;
      });
      return;
    }
    const session = captureSession();
    const current = ++generation;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await automationApi.query();
      if (current === generation && isCurrentSession(session) && allowed.value) source.value = data;
    } catch {
      if (current === generation && isCurrentSession(session)) {
        source.value = undefined;
        pageRows.value = [];
        failed.value = true;
      }
    } finally {
      if (current === generation) loading.value = false;
    }
  }
  watch(
    [allowed, () => user.sessionGeneration, () => user.permissionVersion, () => user.id],
    () => {
      generation++;
      loading.value = false;
      source.value = undefined;
      pageRows.value = [];
      reset();
      void reload();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => generation++);

  // 仓库与库位的主键空间独立，仅当前配置仍可见且存在于服务端选项中时关联。
  const activeReference = (item: AutomationItem) => item.type === 'REFERENCE' && canView(user, item) &&
    item.options.some((choice) => choice.value === item.value) ? item.value : undefined;
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => undefined, () => [...columns.value, ...sourceFields.value], () => false,
  );
  const sourceFields = useSourceColumns<AutomationItem>(() => pageRows.value, () =>
    allowed.value && !loading.value && referenceVisible('current'), [
    { source: 'basicWarehouse', slot: 'warehouse', label: '仓库', id: (row) => !row.parentCode ? activeReference(row) : undefined,
      enabled: () => pageRows.value.some((item) => !item.parentCode && !!activeReference(item)) },
    { source: 'basicLocation', slot: 'location', label: '库位', id: (row) => row.parentCode ? activeReference(row) : undefined,
      enabled: () => pageRows.value.some((item) => !!item.parentCode && !!activeReference(item)) },
  ]);
</script>

<style scoped>
  .scope {
    color: var(--di-secondary);
    white-space: normal;
    font-size: 13px;
  }
  .setting-name {
    padding: 0;
    text-align: left;
    white-space: normal;
    height: auto;
  }
</style>
