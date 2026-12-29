<template>
  <div v-if="user.permissionsReady" class="supplier-settings">
    <a-result v-if="!canRead" status="403" title="没有供应商配置查看权限" />
    <a-empty v-else-if="!signature" description="当前没有可查看的配置项，请核对供应商评分字段与人员查看权限" />
    <template v-else>
      <div class="settings-heading">
        <span>以下设置对全公司生效。请先核对组织与周期，再启用相关业务。</span>
        <a-button :loading="loading" :disabled="editor?.open" @click="reload">刷新</a-button>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="供应商配置读取失败，请刷新重试" />
      <a-spin v-else :spinning="loading">
        <div v-if="current" class="settings-content">
          <a-card v-for="group in groups" :key="group.title" size="small" :bordered="false">
            <RecordSection :title="group.title" :hint="group.hint">
              <template #meta>
                <a-button :disabled="editor?.open || loading" @click="editor?.showModal(group.switches)">
                  {{ group.editable ? '设置' : '查看' }}{{ group.title }}
                </a-button>
              </template>
              <a-alert v-if="!group.switches && admissionHint" class="approval-hint" type="warning" show-icon :message="admissionHint">
                <template v-if="canSetApproval" #action>
                  <a-button size="small" :disabled="editor?.open || loading" @click="editor?.showModal(false, '审批与交接')">
                    设置准入审批人
                  </a-button>
                </template>
              </a-alert>
              <ArchiveSummary :fields="group.fields" />
            </RecordSection>
          </a-card>
        </div>
      </a-spin>
      <CompanySettings ref="editor" @saved="reload" />
    </template>
  </div>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { rulesApi } from '/@/api/business/srm/rules/rules-api';
  import { canViewSetting, settingLabels, switchLabels, type Settings, type SettingKey, type SwitchKey } from '/@/api/business/srm/rules/rules-model';
  import { SRM_RULE_REVIEW_MODE_ENUM } from '/@/constants/business/srm/rules/rules-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import CompanySettings from '/@/views/support/srm-settings/form.vue';

  type Key = SettingKey | SwitchKey;
  const user = useUserStore();
  const editor = shallowRef<InstanceType<typeof CompanySettings>>();
  const current = shallowRef<Settings>();
  const failed = ref(false);
  const loading = ref(false);
  const canRead = computed(() => user.permissionsReady && user.hasPermission('srm:rules:query'));
  const sections = [
    {
      title: '组织与周期',
      switches: false,
      labels: settingLabels,
      hint: '核对评分中心、审批人、交接人员及评估期限。人员明细和审批路径在设置中查看。',
    },
    { title: '业务开关', switches: true, labels: switchLabels, hint: '按需开启选商、询价、评估与对账功能。开启开关不会补办历史单据。' },
  ];
  const visible = computed(() =>
    sections
      .map((section) => ({
        ...section,
        keys: (Object.keys(section.labels) as Key[]).filter((key) => canRead.value && canViewSetting(user, key)),
      }))
      .filter((section) => section.keys.length)
  );
  const signature = computed(() => visible.value.flatMap((section) => section.keys).join(','));
  const labels = { ...settingLabels, ...switchLabels };
  const approvalKeys = ['firstDirectorId', 'secondDirectorId', 'financeId'] as const;
  const canEditGroup = (switches: boolean) =>
    user.hasPermission(switches ? 'srm:rules:switch' : 'srm:rules:settings') &&
    user.canViewField('srmRules', 'reason') && user.canEditField('srmRules', 'reason');
  const canSetApproval = computed(() => canEditGroup(false) && approvalKeys.some((key) => user.canEditField('srmRules', key)));
  const admissionHint = computed(() => {
    const row = current.value;
    if (!row || !approvalKeys.every((key) => canViewSetting(user, key))) return '';
    const missing = approvalKeys.filter((key) => !row[key]);
    if (missing.length) {
      // 已保存配置中不可见的人员也会返回空值，不能将其断定为未指定。
      const state = row.version === 0 ? '尚未设置' : '未设置或当前不可见';
      return `供方准入需要三位不同的审批人。${missing.map((key) => labels[key]).join('、')}${state}，请在「审批与交接」中核对。`;
    }
    if (new Set(approvalKeys.map((key) => row[key])).size < 3) return '准入审批人有重复。请在「审批与交接」中指定两位不同的总监和独立的财务审核人。';
    return '';
  });
  function describe(key: Key) {
    const value = current.value?.[key];
    if (value == null) return '—';
    if (key === 'reviewMode') return Object.values(SRM_RULE_REVIEW_MODE_ENUM).find((item) => item.value === value)?.desc ?? '—';
    if (key === 'reviewDueDays') return value + ' 天';
    if (key === 'strict') return value ? '强制校验' : '仅提示';
    if (key.endsWith('Children')) return value ? '是' : '否';
    if (typeof value === 'boolean') return value ? '已启用' : '已关闭';
    if (Array.isArray(value)) return value.length + ' 人';
    return '已指定';
  }
  const groups = computed(() =>
    visible.value.map(({ title, switches, keys, hint }) => ({
      title,
      switches,
      hint,
      editable: canEditGroup(switches) && keys.some((key) => user.canEditField('srmRules', key)),
      fields: keys.map((key) => ({ key, title: labels[key], text: describe(key) })),
    }))
  );
  let sequence = 0;
  async function reload() {
    const ticket = ++sequence;
    current.value = undefined;
    loading.value = failed.value = false;
    if (!signature.value) return;
    const session = captureSession();
    loading.value = true;
    try {
      const { data } = await rulesApi.settings();
      if (ticket === sequence && isCurrentSession(session)) current.value = data;
    } catch (error) {
      if (ticket !== sequence || !isCurrentSession(session)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (ticket === sequence) loading.value = false;
    }
  }
  watch(signature, reload, { immediate: true });
  onBeforeUnmount(() => {
    sequence++;
  });
</script>
<style scoped>
  .supplier-settings,
  .settings-content {
    display: grid;
    min-width: 0;
    gap: 16px;
    align-content: start;
  }
  .settings-heading {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    color: var(--di-secondary);
  }
  .settings-content {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 620px), 1fr));
  }
  .approval-hint {
    margin-bottom: 12px;
    flex-wrap: wrap;
    row-gap: 8px;
  }
  .approval-hint :deep(.ant-alert-content) {
    flex-basis: min(100%, 260px);
  }
</style>
