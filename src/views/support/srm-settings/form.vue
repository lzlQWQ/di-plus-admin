<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="switches ? '供应商业务开关' : '供应商组织与周期'"
    :busy="busy"
    :draft="draft"
    :tracking-ready="!loading"
    :save-changes="maySave ? save : undefined"
    :change-labels="labels"
    @close="close"
  >
    <template #sections><ArchiveTabBar v-if="!loading" v-model="tab" :tabs="tabs" /></template>
    <a-alert v-if="notice" type="warning" show-icon :message="notice" />
    <a-spin :spinning="loading">
      <a-form v-if="!loading && open" :model="draft" layout="vertical" :disabled="saving || !!notice">
        <RecordSection :title="tab" :hint="hints[tab]">
          <a-alert v-if="tab === '审批与交接' && approvalNotice" class="approval-notice" type="warning" show-icon :message="approvalNotice" />
          <div v-for="row in visibleRows" :key="row[0]" class="settings-grid">
            <a-form-item v-for="key in row" :key="key" :name="key" :label="labels[key]">
              <BooleanSelect
                v-if="isSwitch(key)"
                v-model:value="draft[key]"
                :width="148"
                :allow-clear="false"
                :disabled="!writable(key) || saving || !!notice"
                :true-label="key === 'strict' ? '强制校验' : '启用'"
                :false-label="key === 'strict' ? '仅提示' : '关闭'"
              />
              <DepartmentTreeSelect
                v-else-if="key === 'devDepartmentId' || key === 'supplyDepartmentId'"
                source="options"
                v-model:value="draft[key]"
                :disabled="!writable(key) || saving || !!notice"
              />
              <BooleanSelect
                v-else-if="key === 'devIncludeChildren' || key === 'supplyIncludeChildren'"
                v-model:value="draft[key]"
                :allow-clear="false"
                :disabled="!writable(key) || saving || !!notice"
              />
              <EnumSelect
                v-else-if="key === 'reviewMode'"
                enum-name="SRM_RULE_REVIEW_MODE_ENUM"
                v-model:value="draft.reviewMode"
                :disabled="!writable(key) || saving || !!notice"
              />
              <a-input-number
                v-else-if="key === 'reviewDueDays'"
                v-model:value="draft.reviewDueDays"
                placeholder="1 至 180 天"
                :disabled="!writable(key) || saving || !!notice"
              />
              <CommonSelect
                v-else
                type="user"
                v-model:value="draft[key]"
                :placeholder="'请选择' + labels[key]"
                :multiple="key.endsWith('Ids')"
                :disabled="!writable(key) || saving || !!notice"
              />
              <template v-if="!writable(key)" #extra><span class="locked">无修改权限</span></template>
            </a-form-item>
          </div>
          <a-alert
            v-for="{ name, people } in previewChecks"
            :key="people"
            class="approval-notice preview-check"
            type="warning"
            show-icon
            :message="name + '中心的部门范围已调整。请核对预览人员是否仍在范围内。清空名单只影响审批路径预览，不改变评分权限。'"
          >
            <template v-if="!notice && writable(people)" #action>
              <a-button size="small" :disabled="saving" @click="clearPreview(people)">清空{{ name }}预览名单</a-button>
            </template>
          </a-alert>
        </RecordSection>
        <RecordSection
          v-if="tab === '评分中心' && showRoutes"
          title="评分审批路径预览"
          child
          hint="仅展示已保存的预览人员及对应审批人。预览名单不影响评分权限，保存后会自动更新审批路径。"
        >
          <RecordTable
            :table-id="TABLE_ID_CONST.SRM.RULES_ROUTES"
            :columns="routeColumns"
            :data-source="routes"
            :row-key="routeKey"
            bordered
            size="small"
            :pagination="false"
            :scroll="{ x: 'max-content' }"
          />
        </RecordSection>
        <RecordSection
          v-if="view('reason') && (maySave || original.reason)"
          title="变更依据"
          child
          :hint="maySave ? '保存后对本公司生效。请说明审批依据，停用时注明原因。' : undefined"
        >
          <a-form-item v-if="maySave" name="reason" label="本次变更原因" required>
            <a-textarea v-model:value="draft.reason" :maxlength="500" :auto-size="{ minRows: 2, maxRows: 6 }" show-count />
          </a-form-item>
          <ArchiveSummary v-if="original.reason" :fields="[{ key: 'reason', title: '上次变更原因', text: original.reason }]" />
        </RecordSection>
      </a-form>
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="panel?.requestClose()">{{ maySave ? '取消' : '关闭' }}</a-button>
        <a-button v-if="maySave" type="primary" :loading="saving" :disabled="loading || !patch" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { rulesApi } from '/@/api/business/srm/rules/rules-api';
  import {
    settingLabels,
    switchLabels,
    canViewSetting,
    settingsPatch,
    type SettingKey,
    type SwitchKey,
    type Settings,
    type ApprovalRoute,
  } from '/@/api/business/srm/rules/rules-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';

  type Key = SettingKey | SwitchKey;
  const emit = defineEmits<{ saved: [settings?: Settings] }>();
  const labels = { ...settingLabels, ...switchLabels, reason: '本次变更原因' };
  const isSwitch = (key: Key): key is SwitchKey => Object.hasOwn(switchLabels, key);
  const centers = [
    ['devDepartmentId', 'devIncludeChildren', 'devScorerIds', 'devApproverId'],
    ['supplyDepartmentId', 'supplyIncludeChildren', 'supplyScorerIds', 'supplyApproverId'],
  ] as const;
  const settingsGroups: Record<string, Key[]> = {
    评分中心: centers.flat(),
    审批与交接: ['firstDirectorId', 'secondDirectorId', 'successorId'],
    评估周期: ['reviewMode', 'reviewDueDays'],
  };
  const switchGroups: Record<string, Key[]> = {
    物料与采购: ['material', 'purchase', 'strict'],
    内部询价: ['bid', 'bidReminder', 'bidDraft'],
    评估与提醒: ['reviewKeep', 'reviewBatchKeep', 'reviewReminder', 'reviewScan'],
    合作与对账: ['reconciliation'],
  };
  const hints: Record<string, string> = {
    评分中心: '公司按部门分配评分中心，可选择是否包含下级部门。启用一个中心须同时指定部门和审批人。人员名单仅用于预览审批路径。开发评分审批人还负责非最低价中标、换标和重新报价。',
    审批与交接: '普通准入和资料变更直接归档。启停和清退逐家提交，由所有机构中“供应链总监”岗位的在岗人员会签，再由设计总监审批。仅在该岗位不存在时使用这里指定的供应链总监。',
    评估周期: '周期与期限须同时设置或同时清空。首次评估须人工评分，初始化分值不能完成首评。',
    物料与采购: '仅提示模式仍会拦截越权、无供货关系、暂停和淘汰的组合。关闭入口不回改历史选商。',
    内部询价: '先启用内部询价，再按需启用提醒或转草稿。定标时须选定目标并确认，草稿仍须审核。',
    评估与提醒: '批量保持依赖保持原评分。首评、在审及无历史评分均不可保持。',
    合作与对账: '两中心指定的评分审批人发起合作状态变更时由本人审批，其他申请由发起人所在部门的负责人审批。对账只核对差异，不写入原系统。',
  };
  const user = useUserStore();
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const open = ref(false),
    loading = ref(false),
    saving = ref(false),
    switches = ref(false);
  const notice = ref('');
  const busy = computed(() => loading.value || saving.value);
  const tab = ref('');
  const draft = ref<Settings>({ version: 0 });
  const original = shallowRef<Settings>({ version: 0 });
  const can = (action: string) => user.permissionsReady && user.hasPermission('srm:rules:' + action);
  const view = (key: string) => canViewSetting(user, key);
  const groups = computed(() => (switches.value ? switchGroups : settingsGroups));
  const canViewRoute = (center: ApprovalRoute['center']) =>
    center === 'DEV'
      ? view('devScorerIds') && view('devApproverId')
      : center === 'SUPPLY' && view('supplyScorerIds') && view('supplyApproverId');
  const showRoutes = computed(() => !switches.value && view('routes') && (canViewRoute('DEV') || canViewRoute('SUPPLY')));
  const routeColumns = [
    { title: '评分中心', dataIndex: 'centerName', width: 120 },
    { title: '预览人员', dataIndex: 'scorerName', width: 144 },
    { title: '指定审批人', dataIndex: 'approverName', width: 144 },
    { title: '核对说明', dataIndex: 'reason', width: 220 },
  ];
  const routeKey = (row: ApprovalRoute) => row.center + '-' + row.scorerId;
  const routes = computed(() =>
    showRoutes.value
      ? (original.value.routes ?? []).filter((row) => canViewRoute(row.center)).map((row) => ({
          ...row,
          centerName: row.center === 'DEV' ? '开发' : '供应链',
        }))
      : []
  );
  const tabs = computed(() => Object.keys(groups.value).filter((name) => groups.value[name].some(view)));
  const visibleRows = computed(() => {
    const rows = tab.value === '评分中心' ? centers : [groups.value[tab.value] ?? []];
    return rows.map((keys) => keys.filter(view)).filter((keys) => keys.length);
  });
  const writable = (key: Key) =>
    can('query') &&
    can(switches.value ? 'switch' : 'settings') &&
    view(key) &&
    user.canEditField('srmRules', key) &&
    view('reason') &&
    user.canEditField('srmRules', 'reason');
  const maySave = computed(() => !notice.value && Object.values(groups.value).flat().some(writable));
  const patch = computed(() => settingsPatch(original.value, draft.value, switches.value, writable));
  const previewChecks = computed(() => {
    const changes = patch.value;
    if (tab.value !== '评分中心' || !changes) return [];
    return centers
      .filter(([department, children, people]) => (department in changes || children in changes) && view(people) && draft.value[people]?.length)
      .map(([, , people]) => ({ name: people === 'devScorerIds' ? '开发' : '供应链', people }));
  });
  function clearPreview(people: 'devScorerIds' | 'supplyScorerIds') {
    if (busy.value || !isCurrentSession(session) || !writable(people) || !previewChecks.value.some((item) => item.people === people)) return;
    draft.value[people] = [];
  }
  const approvalNotice = computed(() => {
    if (!view('firstDirectorId') || !view('secondDirectorId')) return '';
    const { firstDirectorId, secondDirectorId } = draft.value;
    if (firstDirectorId && firstDirectorId === secondDirectorId) return '供应链总监和设计总监不能是同一人。';
    if (firstDirectorId && !secondDirectorId) return '请指定设计总监。人员不可见时请联系管理员核对。';
    if (!secondDirectorId) return '办理启停或清退前，请核对设计总监。';
    return '';
  });
  let session = captureSession();
  let sequence = 0;
  function close() {
    sequence++;
    open.value = false;
    notice.value = '';
    loading.value = false;
    draft.value = { version: 0 };
    original.value = { version: 0 };
  }
  watch(() => user.getToken, () => {
    if (open.value) close();
  }, { flush: 'sync' });
  watch(
    () =>
      [
        can('query'),
        can('settings'),
        can('switch'),
        view('routes'),
        view('reason'),
        user.canEditField('srmRules', 'reason'),
        ...Object.keys(labels).flatMap((k) => [view(k), user.canEditField('srmRules', k)]),
      ].join(','),
    () => {
      if (open.value) close();
    }
  );
  onBeforeUnmount(close);
  async function showModal(isSwitches: boolean, preferredTab?: string) {
    if (busy.value || open.value || !can('query')) return;
    switches.value = isSwitches;
    tab.value = preferredTab && tabs.value.includes(preferredTab) ? preferredTab : tabs.value[0] ?? '';
    if (!tab.value) return message.warning('没有可查看的配置项或关联人员姓名权限');
    session = captureSession();
    const ticket = ++sequence;
    open.value = loading.value = true;
    try {
      const { data } = await rulesApi.settings();
      if (ticket !== sequence || !isCurrentSession(session) || !can('query')) return;
      fill(data);
    } catch (error) {
      if (ticket !== sequence || !isCurrentSession(session)) return;
      close();
      errorReporter.captureError(error);
    } finally {
      if (ticket === sequence) loading.value = false;
    }
  }
  function fill(data: Settings) {
    original.value = data;
    draft.value = {
      ...data,
      devScorerIds: data.devScorerIds?.slice(),
      supplyScorerIds: data.supplyScorerIds?.slice(),
      reason: undefined,
      routes: undefined,
    };
  }
  async function save() {
    if (busy.value || !open.value || !maySave.value || !isCurrentSession(session)) return;
    saving.value = true;
    const ticket = sequence;
    const restore = panel.value?.captureScroll?.();
    let committed = false;
    try {
      const body = patch.value;
      if (!body) return message.warning('请先修改配置');
      for (const keys of centers) {
        if (!keys.some((key) => key in body)) continue;
        const [department, , , approver] = keys;
        if (!writable(department) || !writable(approver)) continue;
        const selected = draft.value[approver];
        const mapped = draft.value[department];
        if (selected && !mapped) {
          tab.value = '评分中心';
          return message.warning('请选择' + labels[department]);
        }
        // 人员可能因数据范围而不可见，已有配置未明确清空时由服务端检查。
        if (mapped && !selected && (original.value.version === 0 || approver in body || !original.value[department])) {
          tab.value = '评分中心';
          return message.warning('请选择' + labels[approver]);
        }
      }
      // 已保存但不可见的节点也会以空值返回。旧版空节点由服务端核对，不能强制要求补齐未授权字段。
      if (('firstDirectorId' in body || 'secondDirectorId' in body) && writable('firstDirectorId') && writable('secondDirectorId')) {
        const { firstDirectorId, secondDirectorId } = draft.value;
        const incomplete = !!firstDirectorId && !secondDirectorId;
        const introduced = original.value.version === 0 || 'secondDirectorId' in body;
        if ((incomplete && introduced) || (firstDirectorId && firstDirectorId === secondDirectorId)) {
          tab.value = '审批与交接';
          return message.warning(approvalNotice.value);
        }
      }
      if (!body.reason) return message.warning('请填写本次变更原因');
      if (
        ('reviewMode' in body || 'reviewDueDays' in body) &&
        writable('reviewMode') && writable('reviewDueDays') &&
        !!draft.value.reviewMode !== (draft.value.reviewDueDays != null)
      ) {
        tab.value = '评估周期';
        return message.warning('请同时设置评估周期和评估期限，或同时清空');
      }
      if (
        'reviewDueDays' in body &&
        draft.value.reviewDueDays != null &&
        (!draft.value.reviewDueDays ||
          !Number.isInteger(draft.value.reviewDueDays) ||
          draft.value.reviewDueDays < 1 ||
          draft.value.reviewDueDays > 180)
      ) {
        tab.value = '评估周期';
        return message.warning('评估期限须为 1 至 180 的整数');
      }
      for (const [group, keys] of Object.entries(groups.value)) {
        if (keys.some((key) => key in body && (isSwitch(key) || key.endsWith('Children')) && draft.value[key] == null)) {
          tab.value = group;
          return message.warning('请选择明确的配置值');
        }
      }
      const submit = switches.value ? rulesApi.updateSwitches : rulesApi.updateSettings;
      await submit(body, { sessionSnapshot: session });
      committed = true;
      if (ticket !== sequence || !isCurrentSession(session) || !maySave.value) return false;
      // 公司配置每次保存都会追加一行。只接受服务端返回的新版主键与版本。
      const { data } = await rulesApi.settings();
      if (ticket !== sequence || !isCurrentSession(session) || !maySave.value) return false;
      if (!data?.id || data.id === body.id || !Number.isInteger(data.version) || data.version <= body.version) {
        throw new Error('公司配置最新版本未确认');
      }
      fill(data);
      emit('saved', data);
      await nextTick();
      if (ticket !== sequence || !isCurrentSession(session)) return false;
      panel.value?.resetChanges();
      message.success('公司配置已保存');
    } catch (error) {
      if (ticket !== sequence || !isCurrentSession(session)) return false;
      const { code } = readSaveFailure(error);
      if (code === 30005) {
        original.value = { version: 0 };
        draft.value = { version: 0 };
        notice.value = (committed ? '公司配置已保存。' : '') + '权限已变化，请关闭后重新核对。';
        emit('saved');
      } else if (committed) {
        notice.value = '公司配置已保存，未能读取最新版本。请关闭后重新打开核对。';
        emit('saved');
      } else if (code === 30004) {
        notice.value = '已拦截重复提交。请等上次保存完成后，重新打开核对。';
      } else if (code == null || code === 30038) {
        notice.value = '请关闭后重新打开，核对最新配置再操作。';
      }
      errorReporter.captureError(error);
      return false;
    } finally {
      saving.value = false;
      if (committed && ticket === sequence && isCurrentSession(session)) {
        await nextTick();
        if (ticket === sequence && isCurrentSession(session)) await restore?.();
      }
    }
  }
  defineExpose({ showModal, open });
</script>
<style scoped>
  .settings-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 16px;
  }
  @container (max-width: 520px) {
    .settings-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @container (min-width: 1100px) {
    .settings-grid {
      grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
    }
  }
  .settings-grid :deep(.ant-form-item) {
    min-width: 0;
  }
  .settings-grid :deep(.ant-select),
  .settings-grid :deep(.ant-input-number) {
    width: 100% !important;
  }
  .approval-notice {
    margin-bottom: 12px;
  }
  @container (max-width: 520px) {
    .preview-check {
      flex-wrap: wrap;
      row-gap: 8px;
    }
    .preview-check :deep(.ant-alert-action) {
      flex-basis: 100%;
      margin-inline-start: 0;
    }
  }
  .locked {
    color: var(--record-danger);
  }
</style>
