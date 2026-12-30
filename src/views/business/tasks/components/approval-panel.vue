<template>
  <RecordPanel
    v-if="rights.visible() && row"
    :open="true"
    :title="'审批记录 · ' + row.orderNo"
    :busy="busy"
    :dirty="!!opinion || !!copyUserId"
    :dialog-width="640"
    @close="clear"
  >
    <a-alert v-if="blocked" type="warning" message="请关闭窗口，刷新原单和审批记录后再办理。" show-icon />
    <template v-else-if="history">
      <ReferenceValues :source="kind" label="原单" :id="row.id" :enabled="rights.visible() && !blocked" />
      <a-alert v-if="readonly" type="info" message="抄送仅供查阅。如需办理，请在审批待办或原单中操作。" show-icon />
      <a-alert v-else-if="history.retryable" type="warning" message="上次审核写回失败。请先核对原单，重试时仍会重新检查全部权限和联动条件。" show-icon />
      <a-alert v-else-if="history.restartable" type="info" message="审批已驳回。重启后重新进入审批，不会直接通过审核。" show-icon />
      <a-form v-if="!readonly" layout="vertical" :disabled="busy" :model="{ opinion, copyUserId }">
        <a-form-item v-if="showOpinion" label="审批意见（驳回时必填）">
          <a-textarea v-model:value="opinion" :maxlength="500" :auto-size="{ minRows: 2, maxRows: 6 }" />
        </a-form-item>
        <a-form-item v-if="rights.allowed('copy', history)" label="抄送人员">
          <a-space wrap>
            <CommonSelect v-model:value="copyUserId" type="user" placeholder="选择启用的员工" width="250px" :disabled="busy" />
            <a-button :disabled="!copyUserId || busy || !!opinion.trim()" @click="submit('copy')">抄送</a-button>
          </a-space>
        </a-form-item>
      </a-form>
      <p v-if="!readonly && history.pending">同意将执行原单审核及已启用的联动，驳回将退回草稿。请先核对原单。</p>
      <a-divider orientation="left">最近 100 次审批操作</a-divider>
      <a-empty v-if="!history.records.length" description="暂无审批记录" />
      <a-timeline v-else>
        <a-timeline-item v-for="event in history.records" :key="event.revision" :color="color(event.action)">
          <strong>{{ labels[event.action] }}</strong>
          <span v-if="rights.view('createTime')"> {{ event.createTime }}</span>
          <span v-if="rights.view('copyUserName') && event.copyUserName"> · {{ event.copyUserName }}</span>
          <p v-if="rights.view('opinion') && event.opinion" class="opinion">{{ event.opinion }}</p>
        </a-timeline-item>
      </a-timeline>
    </template>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="busy" @click="close">{{ readonly ? '关闭' : '取消' }}</a-button>
        <a-button
          v-for="op in buttons"
          :key="op"
          :danger="op === 'reject'"
          :type="op === 'reject' ? 'default' : 'primary'"
          :disabled="busy || blocked || !!copyUserId || (op === 'reject' && !opinion.trim())"
          @click="submit(op)"
        >{{ decisions[op] }}</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';
  import type { Kind, Order } from '/@/api/business/order/order-api';
  import { approvalAccess, decisions, type ApprovalHistory, type Decision } from '/@/api/business/tasks/tasks-model';
  import { taskApi } from '/@/api/business/tasks/tasks-api';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';

  const props = defineProps<{ kind: Kind; readonly?: boolean }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const rights = computed(() => approvalAccess(user, props.kind));
  const row = ref<Order>();
  const history = ref<ApprovalHistory>();
  const busy = ref(false);
  const blocked = ref(false);
  const opinion = ref('');
  const copyUserId = ref<Id>();
  const labels: Record<string, string> = { APPROVE: '已同意', REJECT: '已驳回', RESTART: '已重启', FAILED: '审核写回失败', RETRY: '重试成功', COPY: '已抄送' };
  const color = (action: string) => ['APPROVE', 'RETRY'].includes(action) ? 'green' : ['FAILED', 'REJECT'].includes(action) ? 'red' : 'blue';
  const buttons = computed(() =>
    props.readonly ? [] : (Object.keys(decisions) as Decision[]).filter((op) => op !== 'copy' && rights.value.allowed(op, history.value))
  );
  const showOpinion = computed(() => rights.value.write('opinion') && buttons.value.some((op) => op === 'approve' || op === 'reject'));
  let generation = 0;
  function clear() {
    generation++;
    row.value = undefined;
    history.value = undefined;
    opinion.value = '';
    copyUserId.value = undefined;
    busy.value = blocked.value = false;
  }
  async function showModal(order?: Order) {
    if (!rights.value.visible() || busy.value || row.value || !order?.id || !order.orderNo) return;
    const session = captureSession(), token = ++generation;
    row.value = order;
    busy.value = true;
    try {
      const { data } = await taskApi.approval(order.id);
      if (!isCurrentSession(session) || token !== generation || !rights.value.visible()) return;
      if (data.version !== order.version) {
        blocked.value = true;
        emit('reloadList');
      } else history.value = data;
    } catch {
      if (token === generation) blocked.value = true;
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  async function submit(op: Decision) {
    if (props.readonly || busy.value || blocked.value || !row.value?.id || !history.value || !rights.value.allowed(op, history.value)) return;
    const session = captureSession(), token = generation;
    const text = opinion.value.trim();
    if ((op === 'reject' && !text) || (op === 'copy' ? !copyUserId.value || !!text : !!copyUserId.value)) return;
    const body = {
      id: row.value.id,
      version: history.value.version,
      revision: history.value.revision,
      ...(op === 'copy' ? { copyUserId: copyUserId.value } : {}),
      ...(showOpinion.value && text && ['approve', 'reject'].includes(op) ? { opinion: text } : {}),
    };
    busy.value = true;
    try {
      await taskApi.decide(op, body);
      if (token !== generation || !isCurrentSession(session)) return;
      message.success(decisions[op] + '成功');
      clear();
      emit('reloadList');
    } catch {
      if (token === generation && isCurrentSession(session)) {
        blocked.value = true;
        emit('reloadList');
      }
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  watch([() => props.kind, () => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => rights.value.visible()], clear);
  onBeforeUnmount(clear);
  defineExpose({ showModal, active: computed(() => !!row.value) });
</script>
<style scoped>
  .opinion { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
