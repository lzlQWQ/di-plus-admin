<template>
  <div v-if="user.hasPermission(page.permission + ':query')" class="personnel-list">
    <a-form class="query-form" :model="query" :disabled="loading" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="关键字">
          <a-input v-model:value.trim="query.keyword" :maxlength="100" allow-clear :placeholder="hint" style="width: 230px" />
        </a-form-item>
        <a-form-item v-if="kind !== 'team' && view('teamId')" label="生产班组" class="query-form-item">
          <CommonSelect v-model:value="query.teamId" type="personnelTeam" width="180px" @change="search" />
        </a-form-item>
        <a-form-item v-if="rankable" class="query-form-item">
          <a-checkbox v-model:checked="query.ranking" @change="search">按综合分排名</a-checkbox>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit"
              ><template #icon><SearchOutlined /></template>查询</a-button
            >
            <a-button @click="reset"
              ><template #icon><ReloadOutlined /></template>重置</a-button
            >
          </a-space>
        </a-form-item>
        <a-form-item class="query-form-item">
          <QuickFilter :module="page.resource" :value="query.extensionFilter" @apply="apply" />
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="user.hasPermission(page.permission + ':add')" type="primary" :disabled="loading" @click="form?.showModal()">
            <template #icon><PlusOutlined /></template>新建
          </a-button>
          <a-button :disabled="loading || !list.single" @click="list.open(list.single)">详情</a-button>
            <a-button
              v-if="gradeEntry"
              :disabled="loading || !list.single || !!grades?.opened || !!skills?.opened"
              @click="openGrades"
            >职务等级</a-button>
            <a-button
              v-if="skillEntry"
              :disabled="loading || !!skills?.opened || !!grades?.opened || (!list.single && !canDesignSkills)"
              @click="openSkills"
            >工序技能</a-button>
          <template v-if="kind === 'team' || kind === 'capacity'">
            <a-button v-if="canPlan('standard')" :disabled="loading" @click="preview('standard')">预览标准工时</a-button>
            <a-button v-if="canPlan('schedule')" :disabled="loading" @click="preview('schedule')">刷新产线工时</a-button>
          </template>
          <template v-if="kind === 'team' && view('name')">
            <a-button v-if="canTrace('employee')" :disabled="loading || !list.single" @click="trace('employee')">查看员工</a-button>
            <a-button v-if="canTrace('capacity')" :disabled="loading || !list.single" @click="trace('capacity')">查看日人力</a-button>
          </template>
          <CompanyTools ref="tools" :module="page.resource" :columns="columns" :rows="rows" :targets="list.targets" inline-values @changed="load" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            v-model="columns"
            :table-id="page.tableId"
            :refresh="load"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" message="查询失败，请刷新后重试" show-icon type="error" />
      <RecordTable
        v-else
        :columns="personalListColumns"
        :data-source="rows"
        :pagination="false"
        :loading="loading"
        :query="query"
        :scroll="{ x: 'max-content' }"
        v-bind="list.table"
        row-key="id"
        size="small"
        bordered
        @query-change="search"
      >
        <template #bodyCell="{ column, text, index }">
          <template v-if="column.dataIndex === 'position'">{{ (query.pageNum - 1) * query.pageSize + index + 1 }}</template>
          <template v-else-if="column.dataIndex === 'hours' || column.dataIndex === 'extraHours'">{{ displayDecimal(text) }}</template>
          <template v-else-if="typeof text === 'boolean'">{{ text ? '是' : '否' }}</template>
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="loading"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-quick-jumper
          @change="pageChange"
        />
      </div>
    </a-card>
    <PersonnelForm ref="form" :kind="kind" :navigation="list.navigation" @reload-list="afterSave" />
    <EmployeeGradeForm v-if="gradeMounted" ref="grades" @reload-list="afterSave" @closed="gradeMounted = false" />
    <EmployeeSkillForm v-if="skillMounted && skillEntry" ref="skills" @reload-list="afterSave" @closed="skillMounted = false" />
    <CapacityPlan v-if="plan" :initial="plan" @close="plan = undefined" @reload-list="afterSave" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import { computed, onMounted, onBeforeUnmount, reactive, ref, shallowRef, watch, nextTick } from 'vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { employeeApi } from '/@/api/business/personnel/employee/employee-api';
  import { teamApi } from '/@/api/business/personnel/team/team-api';
  import { capacityApi } from '/@/api/business/personnel/capacity/capacity-api';
  import type { PersonnelQuery, PersonnelRow } from '/@/api/business/personnel/personnel-model';
  import type { Id } from '/@/types/id';
  import { capacityHours, capacityMetrics, pages, visible, type Kind } from '/@/constants/business/personnel/personnel-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { useRouter, useRoute } from 'vue-router';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import PersonnelForm from '/@/views/business/personnel/form.vue';
  import EmployeeGradeForm from '/@/views/business/personnel/employee/grade/form.vue';
  import { employeeGradeRights } from '/@/constants/business/personnel/employee-grade-const';
  import EmployeeSkillForm from '/@/views/business/personnel/employee/skills/form.vue';
  import { employeeSkillRights } from '/@/constants/business/personnel/employee-operation-const';
  import { designRights } from '/@/components/business/design/modules';
  import CapacityPlan from '/@/views/business/personnel/capacity/plan.vue';
  import { planAccess, type PlanContext, type PlanMode } from '/@/views/business/personnel/capacity/plan';

  const props = defineProps<{ kind: Kind }>();
  const page = pages[props.kind];
  const api = { employee: employeeApi, team: teamApi, capacity: capacityApi }[props.kind];
  const hint = { employee: '工号 / 姓名 / 岗位 / 等级 / 技能', team: '班组编码 / 名称 / 擅长部位', capacity: '备注' }[props.kind];
  const user = useUserStore();
  const plan = shallowRef<PlanContext>();
  const canPlan = (mode: PlanMode) => planAccess(user, mode);
  const route = useRoute();
  const router = useRouter();
  const canTrace = (target: Kind) => user.hasPermission(pages[target].permission + ':query') && user.canViewField(pages[target].resource, 'teamId');
  const form = shallowRef<InstanceType<typeof PersonnelForm>>();
  const grades = shallowRef<InstanceType<typeof EmployeeGradeForm>>();
  const gradeMounted = ref(false);
  const gradeEntry = computed(() => props.kind === 'employee' && employeeGradeRights(user).read);
  const skills = shallowRef<InstanceType<typeof EmployeeSkillForm>>();
  const skillMounted = ref(false);
  const canDesignSkills = computed(() => props.kind === 'employee' && designRights('personnelEmployee', user).rows);
  const skillEntry = computed(() => props.kind === 'employee' && (employeeSkillRights(user).read || canDesignSkills.value));
  const tools = shallowRef<InstanceType<typeof CompanyTools>>();
  const query = reactive<PersonnelQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = shallowRef<PersonnelRow[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const session = captureSession();
  let seq = 0;
  const view = (key: string) =>
    user.canViewField(page.resource, key) &&
    (key !== 'teamId' || (user.hasPermission('personnel:team:query') && user.canViewField('personnelTeam', 'name')));
  const allowed = computed(() => page.fields.filter((f) => visible(f, view)));
  const rankable = computed(() => allowed.value.some((f) => f.key === 'totalScore'));
  const hoursById = computed(() => new Map(rows.value.map((row) => [row.id, capacityHours(row, view)])));
  const columns = ref<TableColumn[]>([]);
  const signature = computed(() =>
    JSON.stringify([allowed.value.map((f) => f.key), query.ranking, view('createBy'), view('updateBy'), view('createTime'), view('updateTime')])
  );
  watch(
    signature,
    () => {
      const initial = allowed.value.flatMap<TableColumn>((f) => {
        // 拆分列与合计同时授权。列设置可以分别隐藏，不把试算字段传给服务端排序或筛选。
        if (f.key === 'personHours') {
          return capacityMetrics.map(({ key, label }) => ({
            dataIndex: key,
            title: label,
            width: 116,
            align: 'right',
            headerQuery: 'resize',
            customRender: ({ record }: { record: PersonnelRow }) => hoursById.value.get(record.id)?.[key] ?? '—',
          }));
        }
        return {
          dataIndex: f.key === 'teamId' ? 'teamName' : f.key,
          title: f.label,
          width: f.key === 'remark' || f.key === 'skills' ? 220 : 140,
          ellipsis: true,
          headerQuery: f.key === 'teamId' || f.calculated ? 'resize' : true,
        };
      });
      const audit = [
        ['createBy', '创建人'],
        ['createTime', '创建时间'],
        ['updateBy', '更新人'],
        ['updateTime', '更新时间'],
      ]
        .filter(([key]) => view(key))
        .map(([key, title]) => ({
          dataIndex: key.endsWith('By') ? key + 'Name' : key,
          title,
          width: 175,
          headerQuery: key.endsWith('By') ? 'resize' : true,
        }));
      columns.value = [
        ...(query.ranking && rankable.value ? [{ dataIndex: 'position', title: '名次', width: 80, headerQuery: false }] : []),
        ...initial,
        ...audit,
      ];
    },
    { immediate: true }
  );

  let refreshing: Promise<void> | undefined;
  const list = useRecordList(() => rows.value, {
    disabled: () => loading.value || !!form.value?.busy || !!plan.value || !!skills.value?.opened || !!grades.value?.opened,
    open: (row) => form.value?.showModal(row.id),
    isOpen: () => !!form.value?.opened,
    beforeLeave: async () => {
      if (grades.value && !(await grades.value.beforeLeave())) return false;
      if (skills.value && !(await skills.value.beforeLeave())) return false;
      if (form.value && !(await form.value.beforeLeave())) return false;
      await refreshing;
      return true;
    },
  });
  async function openGrades() {
    const target = list.single?.id;
    if (!target || !gradeEntry.value || loading.value || gradeMounted.value || skillMounted.value || form.value?.opened) return;
    gradeMounted.value = true;
    await nextTick();
    if (!gradeEntry.value || !isCurrentSession(session) || list.single?.id !== target) {
      gradeMounted.value = false;
      return;
    }
    await grades.value?.showModal(target);
  }
  async function openSkills() {
    if (!skillEntry.value || loading.value || gradeMounted.value || skills.value?.opened || form.value?.opened) return;
    const target = employeeSkillRights(user).read ? list.single?.id : undefined;
    if (!target && !canDesignSkills.value) return;
    skillMounted.value = true;
    await nextTick();
    if (!skillEntry.value || !isCurrentSession(session) || (target && list.single?.id !== target)) {
      skillMounted.value = false;
      return;
    }
    await skills.value?.showModal(target);
  }
  function preview(mode: PlanMode) {
    if (loading.value || plan.value || !canPlan(mode)) return;
    const row = list.single;
    plan.value = {
      mode,
      teamId: props.kind === 'team' ? row?.id : row?.teamId ?? query.teamId,
      teamName: props.kind === 'team' ? row?.name : row?.teamName,
      workDate: row?.workDate,
    };
  }
  function trace(target: 'employee' | 'capacity') {
    if (list.single && canTrace(target)) {
      void router.push({ path: '/business/personnel/' + target + '/list', query: { teamId: list.single.id } });
    }
  }
  function linkedSearch() {
    const value = route.query.teamId;
    if (props.kind !== 'team' && view('teamId') && typeof value === 'string' && /^[1-9]\d*$/.test(value)) query.teamId = value;
    else query.teamId = undefined;
    search();
  }
  watch(
    () => route.query.teamId,
    () => {
      if (route.path === '/business/personnel/' + props.kind + '/list') linkedSearch();
    }
  );
  function afterSave(id?: Id) {
    refreshing = list.refreshAfterSave(load, id);
  }
  async function load() {
    if (!isCurrentSession(session) || !user.hasPermission(page.permission + ':query')) return;
    const token = ++seq;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.queryPage({ ...query });
      if (token !== seq || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = data.total;
    } catch (error) {
      if (token !== seq || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  function search() {
    query.pageNum = 1;
    void load();
  }
  function apply(value?: string) {
    query.extensionFilter = value;
    search();
  }
  function reset() {
    Object.assign(query, { keyword: undefined, teamId: undefined, ranking: undefined, headerFilters: [], headerSort: undefined });
    apply();
  }
  function pageChange(num: number, size: number) {
    query.pageNum = size === query.pageSize ? num : 1;
    query.pageSize = size;
    void load();
  }
  onMounted(linkedSearch);
  onBeforeUnmount(() => {
    seq++;
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => tools.value, () => [...(tools.value?.arranged ?? columns.value), ...teamFields.value],
  );
  const teamFields = useSourceColumns<PersonnelRow>(() => rows.value, () => props.kind !== 'team' &&
    user.hasPermission(page.permission + ':query') && view('teamId') && referenceVisible('teamName'), [
    { source: 'personnelTeam', slot: 'team', label: '班组', id: (row) => row.teamId, refreshKey: () => rows.value },
  ]);
</script>
