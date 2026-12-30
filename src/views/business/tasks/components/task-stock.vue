<template>
  <a-button v-if="canWarehouse()" :disabled="!valid" @click="choose">设置办理仓库</a-button>
  <template v-for="kind in issueKinds" :key="kind">
    <a-button v-if="canIssue(kind)" :disabled="!single" @click="open(kind)">转{{ kind === 'fabric' ? '面料' : '辅料' }}领料通知</a-button>
  </template>
  <a-button v-if="canReceive()" :disabled="!single" @click="open('selfin')">转成品入库单</a-button>
  <a-modal v-if="picking" title="设置办理仓库" open :mask-closable="false" :closable="!busy" @cancel="cancel">
    <p>为选中的 {{ selected.length }} 条在办任务设置仓库。请核对仓库用途，转单时会再次检查。</p>
    <p v-if="noticeText" role="status">{{ noticeText }}</p>
    <a-tree-select
      v-model:value="warehouseId"
      aria-label="办理仓库"
      style="width: 100%"
      show-search
      tree-node-filter-prop="title"
      tree-node-label-prop="title"
      :tree-data="options"
      v-bind="treeScrollProps(options, 'collapsed')"
      :disabled="busy || !!noticeText || !canWarehouse()"
      placeholder="选择有操作权限的仓库"
      @dropdown-visible-change="warehouseOpen = $event"
    >
      <template #title="option">
        <span>{{ option.title }}</span>
        <ReferenceValues
          v-if="warehouseOpen" source="basicWarehouse" label="仓库" view="list"
          :id="option.value" :enabled="picking && canWarehouse() && !noticeText"
        />
      </template>
    </a-tree-select>
    <ReferenceValues
      v-if="chosenWarehouse" source="basicWarehouse" label="办理仓库"
      :id="chosenWarehouse.value" :enabled="picking && canWarehouse() && !noticeText"
    />
    <template #footer>
      <a-space style="display: flex">
        <a-button :disabled="busy" @click="cancel">{{ noticeText || warehouseId === savedWarehouse ? '关闭' : '取消' }}</a-button>
        <a-button type="primary" :disabled="!canSave" :loading="busy" @click="save">保存</a-button>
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
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { taskApi } from '/@/api/business/tasks/tasks-api';
  import { ongoing, taskAccess, type Task } from '/@/api/business/tasks/tasks-model';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import { useAccess } from '/@/components/business/notice/access';
  import { can, canWrite, canUseSource, canView, configs } from '/@/api/business/stock/stock-api';
  import { provideDesign } from '/@/components/business/design/page-design';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import StockForm from '/@/components/business/stock/form.vue';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ rows: Task[]; disabled: boolean; refreshRows: () => Promise<Task[]> }>();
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
  const savedWarehouse = ref<Id>();
  const noticeText = ref('');
  const receipt = ref<{ id: Id; version: number; warehouseId: Id; warehouseName: string }>();
  const form = ref<InstanceType<typeof StockForm>>();
  const canWarehouse = () => rights.can('warehouse') && rights.write('warehouseId');
  // 仅在下拉时读取实际挂载的候选。保留原始 title 供筛选和回显，保存只提交仓库主键。
  const warehouseOpen = ref(false);
  const chosenWarehouse = computed(() => options.value.find((row) => row.value === warehouseId.value));
  const canSave = computed(() => picking.value && !busy.value && canWarehouse() && !noticeText.value &&
    !!warehouseId.value && warehouseId.value !== savedWarehouse.value && options.value.some((item) => item.value === warehouseId.value));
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
    busy.value = picking.value = warehouseOpen.value = false;
    selected.value = [];
    options.value = [];
    receipt.value = undefined;
    warehouseId.value = savedWarehouse.value = undefined;
    noticeText.value = '';
  }
  function cancel() {
    if (!busy.value) clear();
  }
  function done() {
    // 普通保存后入库单留在原窗，只有已退出的转单流程才释放任务上下文。
    if (!form.value?.visible) clear();
    emit('reloadList');
  }
  async function choose() {
    if (!valid.value || !canWarehouse()) return;
    const session = captureSession(), token = ++generation;
    selected.value = props.rows.map(({ id, version }) => ({ id, version }));
    const common = props.rows.every((row) => row.warehouseId === props.rows[0].warehouseId) ? props.rows[0].warehouseId : undefined;
    busy.value = true;
    try {
      const { data } = await warehouseApi.queryTree({ purpose: 'locationTarget' });
      if (!isCurrentSession(session) || token !== generation || !canWarehouse()) return;
      options.value = data.filter((row) => row.name && row.code).map((row) => ({ value: row.id, title: row.code + ' · ' + row.name }));
      warehouseId.value = savedWarehouse.value = options.value.some((item) => item.value === common) ? common : undefined;
      picking.value = true;
    } catch {
      if (token === generation) clear();
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  async function save() {
    const id = warehouseId.value;
    if (!id || !canSave.value || !canWarehouse()) return;
    const token = generation, session = captureSession();
    const activeRequest = () => token === generation && isCurrentSession(session) && canWarehouse();
    const batch = selected.value;
    let written = false;
    busy.value = true;
    try {
      const response = await taskApi.warehouses(batch, id);
      if (!activeRequest()) return;
      written = true;
      const data = await props.refreshRows();
      if (!activeRequest()) return;
      const returned = new Set(response?.data);
      const versions = new Map(data.map((row) => [row.id, row]));
      if (returned.size !== batch.length || !batch.every(({ id: key, version }) => {
        const row = versions.get(key);
        return returned.has(key) && !!row?.manageable && ongoing(row) && !!row.productionId && row.warehouseId === id &&
          Number.isSafeInteger(row.version) && row.version >= version;
      })) {
        noticeText.value = '办理仓库已保存，当前列表未能核对全部任务。请关闭后重新查询。';
        return;
      }
      selected.value = batch.map(({ id: key }) => ({ id: key, version: versions.get(key)!.version }));
      savedWarehouse.value = id;
      message.success('办理仓库已更新');
    } catch (error) {
      if (!activeRequest()) return;
      const { code } = readSaveFailure(error);
      if (code === 30005 || (error as { response?: { status?: number } })?.response?.status === 403) {
        warehouseId.value = savedWarehouse.value = undefined;
        options.value = [];
        noticeText.value = (written ? '办理仓库已保存，' : '') + '仓库或任务权限已变化，请关闭后重新查询。';
        emit('reloadList');
      } else if (written) noticeText.value = '办理仓库已保存，任务刷新失败。请关闭后重新查询。';
      else if (code == null || code === 30004 || code === 30038) {
        noticeText.value = '办理仓库的保存结果待核对，请关闭后重新查询任务。';
        emit('reloadList');
      }
    } finally {
      if (token === generation) busy.value = false;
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
