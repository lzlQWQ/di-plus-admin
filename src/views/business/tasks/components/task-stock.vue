<template>
  <a-button v-if="canWarehouse()" :disabled="!valid" @click="choose">设置办理仓库</a-button>
  <template v-for="kind in issueKinds" :key="kind">
    <a-button v-if="canIssue(kind)" :disabled="!single" @click="open(kind)">转{{ kind === 'fabric' ? '面料' : '辅料' }}领料通知</a-button>
  </template>
  <a-button v-if="canReceive()" :disabled="!single" @click="open('selfin')">转成品入库单</a-button>
  <a-modal v-if="picking" title="设置办理仓库" open :mask-closable="false" :closable="!busy" @cancel="cancel">
    <p>为选中的 {{ selected.length }} 条在办任务设置仓库。请核对仓库用途，转单时会再次检查。</p>
    <a-tree-select
      v-model:value="warehouseId"
      aria-label="办理仓库"
      style="width: 100%"
      show-search
      tree-node-filter-prop="title"
      :tree-data="options"
      v-bind="treeScrollProps(options, 'collapsed')"
      :disabled="busy"
      placeholder="选择有操作权限的仓库"
    />
    <template #footer>
      <a-space style="display: flex">
        <a-button :disabled="busy" @click="cancel">取消</a-button>
        <a-button type="primary" :disabled="!warehouseId" :loading="busy" @click="save">保存</a-button>
      </a-space>
    </template>
  </a-modal>
  <StockForm v-if="receipt" ref="form" kind="selfin" :task="receipt" @saved="done" />
</template>
<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { computed, ref, watch, nextTick, onBeforeUnmount } from 'vue';
  import { useRouter } from 'vue-router';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { taskApi } from '/@/api/business/tasks/tasks-api';
  import { ongoing, taskAccess, type Task } from '/@/api/business/tasks/tasks-model';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import { useAccess } from '/@/components/business/notice/access';
  import { can, canWrite, canUseSource, canView, configs } from '/@/api/business/stock/stock-api';
  import { provideDesign } from '/@/components/business/design/page-design';
  import StockForm from '/@/components/business/stock/form.vue';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ rows: Task[]; disabled: boolean }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const rights = taskAccess(user);
  const router = useRouter();
  const issueKinds = ['fabric', 'accessory'] as const;
  type IssueKind = (typeof issueKinds)[number];
  const notice = { fabric: useAccess('fabric'), accessory: useAccess('accessory') };
  const busy = ref(false), picking = ref(false);
  const selected = ref<Pick<Task, 'id' | 'version'>[]>([]);
  const options = ref<{ value: Id; title: string }[]>([]);
  const warehouseId = ref<Id>();
  const receipt = ref<{ id: Id; version: number; warehouseId: Id; warehouseName: string }>();
  const form = ref<InstanceType<typeof StockForm>>();
  const canWarehouse = () => rights.can('warehouse') && rights.write('warehouseId');
  const canIssue = (kind: IssueKind) => {
    const target = notice[kind];
    return rights.can('issue') && rights.view('warehouseId') && target.can('add') && target.mayUseDemand('plan') && !target.missing().length;
  };
  const canReceive = () => rights.can('receipt') && rights.view('warehouseId') && can('selfin', 'query') && can('selfin', 'add') &&
    canUseSource('selfin') && canView('selfin', 'status') && ['lines', 'skuId', ...configs.selfin.required].every((key) => canWrite('selfin', key, true));
  if (canReceive()) provideDesign('stockSelfin', true);
  const active = computed(() => busy.value || picking.value || !!form.value?.visible || !!form.value?.busy);
  const valid = computed(() => !props.disabled && !active.value && props.rows.length > 0 && props.rows.length <= 50 &&
    props.rows.every((row) => row.manageable && row.productionId && ongoing(row) && row.version != null));
  const single = computed(() => valid.value && props.rows.length === 1 && props.rows[0].warehouseId ? props.rows[0] : undefined);
  let generation = 0;
  function clear() {
    generation++;
    busy.value = picking.value = false;
    selected.value = [];
    options.value = [];
    receipt.value = undefined;
    warehouseId.value = undefined;
  }
  function cancel() {
    if (!busy.value) clear();
  }
  function done() {
    clear();
    emit('reloadList');
  }
  async function choose() {
    if (!valid.value || !canWarehouse()) return;
    const session = captureSession(), token = ++generation;
    selected.value = props.rows.map(({ id, version }) => ({ id, version }));
    busy.value = true;
    try {
      const { data } = await warehouseApi.queryTree({ purpose: 'locationTarget' });
      if (!isCurrentSession(session) || token !== generation || !canWarehouse()) return;
      options.value = data.filter((row) => row.name && row.code).map((row) => ({ value: row.id, title: row.code + ' · ' + row.name }));
      picking.value = true;
    } catch {
      if (token === generation) clear();
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  async function save() {
    if (!picking.value || busy.value || !canWarehouse() || !warehouseId.value) return;
    const token = generation, session = captureSession();
    busy.value = true;
    try {
      await taskApi.warehouses(selected.value, warehouseId.value);
      if (token === generation && isCurrentSession(session)) message.success('办理仓库已更新');
    } catch {
      if (token === generation && isCurrentSession(session)) message.warning('请刷新核对任务和仓库后再操作');
    } finally {
      if (token === generation && isCurrentSession(session)) done();
    }
  }
  async function open(kind: IssueKind | 'selfin') {
    const row = single.value;
    const authorized = () => kind === 'selfin' ? canReceive() : canIssue(kind);
    if (!row || !authorized()) return;
    const token = ++generation, session = captureSession();
    busy.value = true;
    try {
      const { data } = await (kind === 'selfin' ? taskApi.receipt(row.id, row.version) : taskApi.issue(kind, row.id, row.version));
      if (token !== generation || !isCurrentSession(session) || !authorized()) return;
      if (data.productionId !== row.productionId || data.warehouseId !== row.warehouseId) return done();
      if (kind !== 'selfin') {
        await router.push({ path: '/business/notice/' + kind + '/list', query: { production: data.productionId, warehouseId: data.warehouseId } });
        return;
      }
      if (!data.reports.length) return message.info('本生产单没有已审核且可入库的报工');
      receipt.value = { id: row.id, version: row.version, warehouseId: data.warehouseId, warehouseName: data.warehouseName };
      await nextTick();
      if (token === generation && isCurrentSession(session) && authorized()) await form.value?.open();
    } catch {
      if (token === generation && isCurrentSession(session)) done();
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], clear);
  watch(() => form.value?.visible, (visible, wasOpen) => { if (wasOpen && !visible) receipt.value = undefined; });
  onBeforeUnmount(clear);
  defineExpose({ active });
</script>
