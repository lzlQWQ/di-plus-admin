<template>
  <RecordPanel
    :open="true"
    :title="decisions[action] + ' · ' + rows.length + ' 行'"
    :dialog-width="1180"
    :data-fit-table="rows.length <= 4 ? '' : undefined"
    :busy="saving"
    :dirty="!!reason.trim() || Object.keys(values).length > 0"
    @close="close"
  >
    <section class="decision-info">
      <template v-if="action === 'archive'">
        <a-alert
          type="warning"
          show-icon
          message="将按勾选行生成正式面料档案并由系统发码，同名档案不会被覆盖。请在审核开发单前办完全部需入档的行。已有入档明细的单据审核后不能撤审。"
        />
        <a-space v-if="!ready">
          <a-spin size="small" /> 正在读取正式面料字段
          <a-button :loading="retrying" @click="retry">重新加载</a-button>
        </a-space>
      </template>
      <template v-else>
        <a-space wrap>
          <strong>评审项目</strong>
          <a-checkbox
            v-for="key in available"
            :key="key"
            :disabled="saving || !!dimensionIssue(rows, key)"
            :checked="selected.includes(key)"
            @change="toggle(key, $event.target.checked)"
          >
            {{ dimensions[key].label }}{{ dimensionIssue(rows, key) ? '（' + dimensionIssue(rows, key) + '）' : '' }}
          </a-checkbox>
        </a-space>
        <span class="decision-hint">
          所选项目对已勾选的 {{ rows.length }} 行生效。已驳回的项目可重新审批。
          <template v-if="hasBlockedDimension">如需调整行，请点“取消”返回“开发明细”重新勾选。</template>
        </span>
        <a-textarea
          v-if="action === 'lineReject'"
          v-model:value="reason"
          aria-label="驳回原因"
          placeholder="请填写本次驳回原因"
          :disabled="saving"
          :maxlength="500"
          :auto-size="{ minRows: 2, maxRows: 4 }"
          show-count
        />
      </template>
      <a-alert v-if="issue" type="warning" show-icon :message="issue" />
    </section>
    <MaterialLines
      ref="table"
      mode="decision"
      :rows="rows"
      :categories="categories"
      saved
      :disabled="saving"
      :archiving="action === 'archive'"
      :archive-fields="fields"
      :archive-values="values"
      @field="setField"
      @hidden="hidden = $event"
    />
    <template #footer="{ close: requestClose }">
      <a-space wrap>
        <a-button :disabled="saving" @click="requestClose">取消</a-button>
        <a-button type="primary" :danger="action === 'lineReject'" :disabled="!canSubmit" :loading="saving" @click="submit">
          {{ action === 'archive' ? '确认入档' : action === 'lineReject' ? '确认驳回' : '确认通过' }}（{{ rows.length }} 行）
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import MaterialLines from '/@/views/business/material/development/components/material-lines.vue';
  import { changedValues, fieldIssue, provideDesign, type Values } from '/@/components/business/design/page-design';
  import { developmentApi as api } from '/@/api/business/material/development/development-api';
  import type {
    Decision,
    DevelopmentVO,
    DevelopmentLine,
    Dimension,
    DevelopmentArchive,
  } from '/@/api/business/material/development/development-model';
  import {
    decisions,
    dimensions,
    developmentAccess,
    dimensionKeys,
    dimensionIssue,
    temporaryKeys,
    temporaryRequired,
    temporaryLabels,
    maxLines,
  } from '/@/constants/business/material/development/development-const';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';

  const props = defineProps<{
    action: Decision;
    head: Partial<DevelopmentVO>;
    rows: DevelopmentLine[];
    categories: ReadonlyMap<Id, string>;
    disabled: boolean;
  }>();
  const emit = defineEmits<{ close: []; saved: []; blocked: [reason: string] }>();
  const { canDecide, canReview, lineWrite } = developmentAccess(useUserStore());
  const archive = props.action === 'archive' ? provideDesign('materialItem') : undefined;
  const fields = computed(() => archive?.fields.value.filter((item) => item.create && item.field.active && archive.shown(item.field.code)) ?? []);
  const ready = computed(() => !archive || !!archive.schema.value);
  const values = ref<Record<Id, Values>>({});
  const saving = ref(false),
    hidden = ref(false),
    retrying = ref(false),
    reason = ref('');
  const selected = ref<Dimension[]>([]);
  const table = shallowRef<InstanceType<typeof MaterialLines>>();
  const available = computed(() => dimensionKeys.filter(canReview));
  const hasBlockedDimension = computed(() => available.value.some((key) => !!dimensionIssue(props.rows, key)));
  const session = captureSession();
  let active = true;
  const fingerprint = () =>
    JSON.stringify([
      props.action,
      props.head.id,
      props.head.version,
      props.head.status,
      props.rows.map((row) => [
        row.id,
        row.version,
        row.temporaryId,
        row.temporaryVersion,
        row.qualityState,
        row.colorState,
        row.priceState,
        row.archived,
      ]),
    ]);
  const initial = fingerprint();
  const valid = () => active && isCurrentSession(session) && !props.disabled && initial === fingerprint() && canDecide(props.action, props.head);
  const issue = computed(() => {
    if (!valid()) return '开发单、选择范围或权限已变化，请返回列表重新核对。';
    if (
      !props.rows.length ||
      props.rows.length > maxLines ||
      new Set(props.rows.map((row) => row.id)).size !== props.rows.length ||
      props.rows.some((row) => !row.id || row.version == null || !props.head.lines?.includes(row))
    )
      return '只能办理当前开发单中已保存的明细。';
    if (props.action === 'archive') {
      if (props.rows.some((row) => row.archived !== false || row.materialId)) return '已入档或状态不可用，请移除相应行。';
      if (props.rows.some((row) => row.archiveAvailable !== true)) return '所选明细包含不可入档项，请返回核对已选行及正式建档权限。';
      for (const key of temporaryKeys) {
        if (temporaryRequired.includes(key) && props.rows.some((row) => !row[key])) return '缺少' + temporaryLabels[key] + '，请核实来源。';
        if (props.rows.some((row) => (key === 'colors' ? !!row.colors?.length : row[key] != null && row[key] !== '')) && !lineWrite(key))
          return '缺少正式面料的' + temporaryLabels[key] + '填写权限。';
      }
    }
    if (hidden.value) return '存在被筛选隐藏的明细，请先清除筛选再确认。';
    return '';
  });
  const canSubmit = computed(
    () =>
      !saving.value &&
      ready.value &&
      !issue.value &&
      (props.action === 'archive' ||
        (selected.value.length > 0 &&
          selected.value.every((key) => canReview(key) && !dimensionIssue(props.rows, key)) &&
          (props.action !== 'lineReject' || (!!reason.value.trim() && reason.value.length <= 500))))
  );
  function toggle(key: Dimension, checked: boolean) {
    if (saving.value || !canReview(key) || dimensionIssue(props.rows, key)) return;
    selected.value = dimensionKeys.filter((k) => (k === key ? checked : selected.value.includes(k)));
  }
  function setField(id: Id, code: string, next: string[]) {
    if (saving.value || !valid() || !fields.value.some((item) => item.field.code === code) || !props.rows.some((row) => row.temporaryId === id))
      return;
    values.value[id] = { ...values.value[id], [code]: next };
  }
  async function retry() {
    if (!archive || retrying.value || !valid()) return;
    retrying.value = true;
    try {
      await archive.refresh();
    } catch (error) {
      if (valid()) errorReporter.captureError(error);
    } finally {
      retrying.value = false;
    }
  }
  function close() {
    active = false;
    emit('close');
  }
  async function submit() {
    if (!valid() || !canSubmit.value || !props.head.id || props.head.version == null) return;
    saving.value = true;
    try {
      const head = { id: props.head.id, version: props.head.version };
      const lines: DevelopmentArchive['lines'] = [];
      for (const [index, row] of props.rows.entries()) {
        if (!row.id || row.version == null) return;
        const entry: DevelopmentArchive['lines'][number] = { id: row.id, version: row.version };
        if (archive) {
          const current = values.value[row.temporaryId] ?? {};
          const invalid = fieldIssue(fields.value, current, {}, true);
          if (invalid) {
            message.warning('第 ' + (index + 1) + ' 行' + invalid.message);
            table.value?.reveal(index);
            return;
          }
          const changes = changedValues(fields.value, current, {}, true);
          if (Object.keys(changes).length) entry.extensions = changes;
        }
        lines.push(entry);
      }
      if (props.action === 'archive') await api.archive({ ...head, lines });
      else
        await api[props.action]({
          ...head,
          lines,
          dimensions: [...selected.value],
          ...(props.action === 'lineReject' ? { reason: reason.value.trim() } : {}),
        });
      if (!valid()) return;
      active = false;
      message.success(decisions[props.action] + '成功');
      emit('saved');
    } catch (error) {
      if (valid()) {
        const { code } = readSaveFailure(error);
        if (!code || code === 30004) emit('blocked', decisions[props.action] + '结果未知，请关闭后刷新列表核对。');
        else if ([30002, 30005, 30038].includes(code)) emit('blocked', '资料或权限已变化，请关闭后重新查询。');
        errorReporter.captureError(error);
      }
    } finally {
      saving.value = false;
    }
  }
  watch(
    () => archive?.schema.value,
    (next, old) => {
      if (old && old !== next) {
        message.warning('正式面料字段设置已变化，请重新核对');
        close();
      }
    }
  );
  onBeforeUnmount(() => {
    active = false;
  });
</script>
<style scoped>
  .decision-info {
    display: grid;
    gap: 10px;
    margin-bottom: 12px;
  }
  .decision-hint {
    color: var(--di-secondary);
  }
</style>
