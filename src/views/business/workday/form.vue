<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="title"
    :navigation="single ? navigation : undefined"
    :busy="saving"
    :draft="draft"
    :dirty="dirty"
    :change-labels="labels"
    :tracking-ready="ready"
    :save-changes="!creating && (writable && ready && !uncertain) ? save : undefined"
    :save-label="creating ? '设置工作周' : '保存'"
    @close="close"
  >
    <section class="daily-form">
      <a-alert v-if="notice" :type="uncertain ? 'warning' : 'success'" show-icon :message="notice" />
      <a-form v-if="creating" layout="vertical" :disabled="saving || !writable || !ready">
        <a-alert v-if="!notice" type="info" show-icon message="仅补齐整月尚未生成的日期，保留已有调班、休假和备注。列表筛选不会限制生成范围。" />
        <a-form-item name="weekdays" label="每周上班日" required>
          <a-checkbox-group v-model:value="workweek" :options="weekOptions" :disabled="saving || !writable || !ready" />
          <template #extra>其余日期生成休息日。法定假期和调班请在月历中勾选后批量设置。</template>
        </a-form-item>
        <p v-if="extra.visible.value.length">本次填写的动态字段将用于全部新生成日期。</p>
      </a-form>
      <template v-else>
        <template v-if="multiple">
          <a-alert type="info" show-icon message="只修改已指定的内容。若已配置保存通知，将联动发送实际有变更的日期。" />
          <div class="selection">
            <a-tag v-for="row in loaded" :key="row.day">{{ row.day }}</a-tag>
          </div>
        </template>
        <a-alert v-if="!generated" type="info" show-icon message="本日尚未生成，试算按自然日计入。请先设置工作周再维护例外。" />
        <a-form v-else layout="vertical" :disabled="saving || uncertain || !ready">
          <a-form-item v-if="view('kind')" name="kind" label="日类型" :required="!multiple">
            <a-radio-group v-model:value="kind" :disabled="saving || uncertain || !ready || !edit('kind')" button-style="solid">
              <a-radio-button v-if="multiple" value="">保持原值</a-radio-button>
              <a-radio-button v-for="option in WORKDAY_KIND_ENUM" :key="option.value" :value="option.value">{{ option.desc }}</a-radio-button>
            </a-radio-group>
            <template v-if="!edit('kind')" #extra>无修改权限</template>
          </a-form-item>
          <a-form-item v-if="view('remark') && extra.design.shown('remark')" name="remark" label="备注" :required="remarkRequired">
            <a-checkbox v-if="multiple" v-model:checked="overwrite" :disabled="saving || uncertain || !ready || !edit('remark')"
              >统一替换备注，留空则清除</a-checkbox
            >
            <a-textarea
              v-if="!multiple || overwrite"
              v-model:value="remark"
              :maxlength="100"
              :disabled="saving || uncertain || !ready || !edit('remark')"
              :auto-size="{ minRows: 2, maxRows: 5 }"
              show-count
            />
            <template v-if="!edit('remark')" #extra>无修改权限</template>
            <template v-else-if="remarkRequired" #extra>已有备注不得清空，历史空值可保留</template>
          </a-form-item>
        </a-form>
      </template>
      <InlineFields v-if="creating || (generated && single)" :disabled="!writable || saving || uncertain" :unsaved="dirty" />
      <a-alert v-if="multiple && extra.problem.value" type="warning" :message="extra.problem.value" />
      <ArchiveSummary v-if="single" :fields="summary" />
    </section>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="saving" @click="leave">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="creating && writable" type="primary" :disabled="!ready || uncertain || !workweek.length" :loading="saving" @click="save"
          >设置工作周</a-button
        >
        <a-button
          v-else-if="writable"
          type="primary"
          data-design-button="保存"
          :disabled="!ready || !dirty || uncertain"
          :loading="saving"
          @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { ref, computed, shallowRef, onBeforeUnmount, nextTick } from 'vue';
  import { message } from 'ant-design-vue';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { archiveSummaryFields } from '/@/components/business/archive-summary';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { workdayApi } from '/@/api/business/workday/workday-api';
  import type { Workday, WorkdayKind } from '/@/api/business/workday/workday-model';
  import { weekdays, WORKDAY_KIND_ENUM, workdayFields } from '/@/constants/business/workday/workday-const';
  import { access, changes, remarkIssue } from './calendar';
  import { isRequired } from '/@/components/business/design/required-fields';
  defineProps<{ navigation: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [rows?: Workday[]] }>();
  const user = useUserStore();
  const { can, view, edit, generate } = access(user);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const open = ref(false),
    saving = ref(false),
    uncertain = ref(false),
    notice = ref(''),
    month = ref('');
  const loaded = shallowRef<Workday[]>([]);
  const creating = computed(() => !loaded.value.length);
  const single = computed(() => (loaded.value.length === 1 ? loaded.value[0] : undefined));
  const multiple = computed(() => loaded.value.length > 1);
  const generated = computed(() => !creating.value && loaded.value.every((row) => row.id && row.version != null));
  const extra = useInlineFields('workday');
  const ready = computed(() => (single.value && !generated.value) || (extra.ready.value && !extra.problem.value));
  const remarkRequired = computed(() => edit('remark') && isRequired(extra.design.schema.value?.appearance, 'remark'));
  const writable = computed(() =>
    !notice.value && (creating.value ? generate() : generated.value && can('update') && (edit('kind') || edit('remark') || (single.value && extra.writable.value)))
  );
  const title = computed(() =>
    creating.value ? '设置工作周 · ' + month.value : single.value ? '工作日历 · ' + single.value.day : '批量设置 · ' + loaded.value.length + ' 天'
  );
  const labels = { weekdays: '每周上班日', remark: '备注', kind: '日类型', extensions: '动态字段' };
  const weekOptions = weekdays.map((day, index) => ({ label: '周' + day, value: index + 1 }));
  const workweek = ref<number[]>([]);
  const kind = ref<WorkdayKind | ''>('');
  const remark = ref('');
  const overwrite = ref(false);
  const draft = computed(() => ({
    kind: kind.value || undefined,
    remark: multiple.value && !overwrite.value ? undefined : remark.value,
    weekdays: [...workweek.value].sort(),
    extensions: multiple.value ? undefined : extra.patch.value,
  }));
  const pending = computed(() => changes(loaded.value, draft.value, edit, single.value && extra.dirty.value ? extra.patch.value : undefined));
  const dirty = computed(() => !notice.value && (creating.value ? draft.value.weekdays.join(',') !== '1,2,3,4,5' || extra.dirty.value : pending.value.length > 0));
  const summary = computed(() => {
    const row = single.value;
    if (!row) return [];
    const fields = workdayFields
      .filter(({ dataIndex: key }) => ['weekYear', 'weekNo', 'monthWeek', 'beginDate', 'endDate'].includes(key) && view(key))
      .map(({ dataIndex: key, title }) => ({ key, title, text: String(Reflect.get(row, key) ?? '—') }));
    return fields.concat(archiveSummaryFields(row, view, user.administratorFlag));
  });
  let session = captureSession(),
    epoch = 0;
  async function show(yearMonth: string, rows: Workday[] = []) {
    if (saving.value || !view('day') || (!rows.length && !generate())) return;
    ++epoch;
    session = captureSession();
    loaded.value = rows;
    month.value = yearMonth;
    workweek.value = [1, 2, 3, 4, 5];
    kind.value = single.value?.kind ?? '';
    remark.value = single.value?.remark ?? '';
    overwrite.value = false;
    open.value = true;
    uncertain.value = false;
    notice.value = '';
    if (creating.value || generated.value) await extra.load(single.value?.id, single.value?.version);
  }
  function close() {
    ++epoch;
    open.value = false;
    if (uncertain.value) emit('reloadList');
  }
  onBeforeUnmount(() => {
    ++epoch;
  });
  function unavailable() {
    uncertain.value = true;
    notice.value = '已保存，未能读取最新日历，请关闭后刷新核对';
    message.warning(notice.value);
    return false;
  }
  async function save() {
    if (!open.value || !isCurrentSession(session) || saving.value || !ready.value || !writable.value || !view('day') || uncertain.value) return;
    if (creating.value ? !workweek.value.length : !pending.value.length) return;
    const sequence = epoch;
    const active = () => sequence === epoch && open.value && isCurrentSession(session) && view('day');
    let saved = false;
    saving.value = true;
    try {
      if (!multiple.value && !extra.validate()) return;
      const issue = remarkIssue(extra.design.schema.value?.appearance, loaded.value, pending.value);
      if (issue) return void message.warning(issue);
      const restore = panel.value?.captureScroll?.();
      const { data } = creating.value
        ? await workdayApi.generate(extra.attach({ yearMonth: month.value, weekdays: workweek.value }))
        : await workdayApi.update(pending.value, single.value ? extra.design.actionConfig() : undefined);
      if (!active()) return false;
      saved = true;
      if (!Number.isSafeInteger(data) || data < 0 || (!creating.value && data !== pending.value.length)) return unavailable();
      if (creating.value) {
        // 设置工作周只补齐缺失日期，整月已生成后不再重复提交。
        notice.value = data ? '已生成 ' + data + ' 天。需要调整时，请在月历中选择日期。' : '本月已全部生成，未覆盖已有记录';
        emit('reloadList');
        message.success(notice.value);
      } else {
        // 列表可能带动态字段筛选，回读时按原月份和主键核对，保留勾选顺序。
        const { data: rows } = await workdayApi.month({ yearMonth: month.value });
        if (!active()) return false;
        const byId = new Map(rows.map((row) => [row.id, row]));
        const refreshed: Workday[] = [];
        for (const old of loaded.value) {
          const row = byId.get(old.id);
          if (!row || row.day !== old.day || row.version == null || !Number.isSafeInteger(row.version) ||
              row.version < (old.version ?? 0)) return unavailable();
          refreshed.push({
            ...row,
            kind: view('kind') ? row.kind : undefined,
            remark: view('remark') ? row.remark : undefined,
            monthWeek: view('monthWeek') ? row.monthWeek : undefined,
          });
        }
        loaded.value = refreshed;
        if (single.value) {
          kind.value = single.value.kind ?? '';
          remark.value = single.value.remark ?? '';
          await extra.load(single.value.id, single.value.version, false, undefined, undefined, true);
          if (!active()) return false;
          if (!ready.value) return unavailable();
        } else {
          if (kind.value && !refreshed.every((row) => row.kind === kind.value)) kind.value = '';
          if (overwrite.value) {
            const value = refreshed[0].remark ?? '';
            overwrite.value = refreshed.every((row) => (row.remark ?? '') === value);
            remark.value = overwrite.value ? value : '';
          }
        }
        emit('reloadList', rows);
        message.success('已更新 ' + data + ' 天');
      }
      await nextTick();
      if (!active()) return false;
      panel.value?.resetChanges?.();
      await restore?.();
      return true;
    } catch (e) {
      if (!active()) return false;
      if (saved) return unavailable();
      const { code } = readSaveFailure(e);
      if (!code || [30004, 30005, 30038].includes(code)) {
        uncertain.value = true;
        notice.value = code === 30038 || code === 30005 ? '日历或权限已变化，请关闭后刷新核对' : '提交结果未知，请关闭后刷新日历核对';
      }
      return false;
    } finally {
      if (sequence === epoch) saving.value = false;
    }
  }
  defineExpose({ open, show, saving, requestClose: async () => !open.value || !!(await panel.value?.requestClose()) });
</script>
<style scoped>
  .daily-form,
  .daily-form form {
    display: grid;
    gap: var(--record-section-gap);
    min-width: 0;
  }
  .daily-form :deep(.ant-form-item) {
    margin: 0;
    min-width: 0;
  }
  .daily-form :deep(.ant-checkbox-group),
  .selection {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .daily-form :deep(.ant-radio-group) {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .daily-form :deep(.ant-radio-button-wrapper) {
    border-inline-start-width: 1px;
    border-radius: 5px;
  }
  .daily-form :deep(.ant-radio-button-wrapper::before) {
    display: none;
  }
  .daily-form :deep(.ant-input-textarea-show-count) {
    margin-top: 8px;
  }
</style>
