import Decimal from 'decimal.js';
import { onBeforeUnmount, shallowReactive, shallowRef } from 'vue';
import { message } from 'ant-design-vue';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { displayDecimal } from '/@/lib/decimal';
import { useUserStore } from '/@/store/modules/system/user';
import {
  allowed,
  can,
  canTransfer,
  canView,
  configs,
  cooperationApi,
  type ApprovalInput,
  type ApprovalPlan,
  type ApprovalRaw,
  type DocumentRow,
  type Kind,
} from '/@/api/business/cooperation/cooperation-api';
import { validQuantity } from '/@/components/business/cooperation/components/detail-lines';

export type PickRow = {
  key: string;
  raw: ApprovalRaw;
  materialId: string;
  warehouseId?: string;
  warehouseName?: string;
  stockId?: string;
  stockName?: string;
  available?: string;
  quantity?: string;
};
export type ApprovalJob = {
  kind: Kind;
  row: DocumentRow;
  plan: ApprovalPlan;
  reload: () => Promise<void>;
  submit: (input: ApprovalInput) => Promise<void>;
  cancel: () => void;
};
export class ApprovalStopped extends Error {}

export function canSkipReceipt(kind: Kind, plan: ApprovalPlan) {
  return kind === 'material' && !!plan.inKind && canView(kind, 'noNeedIn') && useUserStore().canEditField(configs[kind].resource, 'noNeedIn');
}

export function canGenerate(kind: Kind, plan: ApprovalPlan) {
  if (!plan.planFingerprint || !/^[0-9a-f]{64}$/.test(plan.planFingerprint)) return false;
  const target = (key: Kind, approve: boolean, post: boolean) =>
    canTransfer('material', key) && (!approve || can(key, 'approve')) && (!post || (approve && can(key, 'post')));
  if (!can(kind, 'generate')) return false;
  const canTriggerReceipt = (key: Kind) => ['number', 'status', 'sourceId', 'warehouseId'].every((field) => canView(key, field));
  if (kind !== 'material' && !canTriggerReceipt(kind)) return false;
  if (!['number', 'status', 'lines', 'lineType', 'quantity', 'materialId', 'spec'].every((key) => canView('material', key))) return false;
  if (plan.inKind && !target(plan.inKind, plan.approveIn, plan.postIn)) return false;
  if (plan.inKind && plan.rawFromIn && (!can(plan.inKind, 'generate') || !canTriggerReceipt(plan.inKind))) return false;
  if (plan.raws.length && !useUserStore().canViewField('supplyInbound', 'available')) return false;
  const withSpec = new Set(plan.raws.filter((r) => r.spec != null).map((r) => r.kind));
  for (const key of withSpec) {
    if (!canView(key, 'spec') || !useUserStore().canEditField(configs[key].resource + 'Create', 'spec')) return false;
  }
  return [...new Set(plan.raws.map((r) => r.kind))].every((key) => target(key, plan.approveOut, plan.postOut) && canView(key, 'available'));
}

const Exact = Decimal.clone({ precision: 80 });
export const maxPicks = 500;
export function buildApproval(plan: ApprovalPlan, warehouse: string | undefined, picks: PickRow[], skipReceipt = false): ApprovalInput | string {
  const input: ApprovalInput = {};
  if (plan.inKind && skipReceipt) {
    input.noNeedIn = true;
    if (plan.rawFromIn) return input;
  } else if (plan.inKind) {
    if (!warehouse) return '请选择加工入库仓库';
    input.inWarehouseId = warehouse;
  }
  if (!plan.raws.length) return input;
  const bySource = new Map<string, Decimal>();
  const byLot = new Map<string, { amount: Decimal; limit: Decimal }>();
  input.rawPicks = [];
  for (const [index, pick] of picks.entries()) {
    const { raw, warehouseId, stockId, quantity, available } = pick;
    if (!warehouseId && !stockId && !quantity) continue;
    const prefix = '第 ' + (index + 1) + ' 行';
    if (!warehouseId || !stockId) return prefix + '请选择领料仓库和库存批次';
    if (!quantity || !/^\d{1,18}(?:\.\d{1,8})?$/.test(quantity) || !validQuantity(quantity))
      return prefix + '领用量须为正数，最多 18 位整数、8 位小数';
    if (!validQuantity(available)) return prefix + '批次可用量不足，请重新选择';
    const sum = (bySource.get(raw.sourceLineId) ?? new Exact(0)).plus(quantity);
    if (sum.gt(displayDecimal(raw.quantity))) return prefix + '累计领用量超过该用料的剩余数量';
    bySource.set(raw.sourceLineId, sum);
    const previous = byLot.get(stockId);
    const amount = (previous?.amount ?? new Exact(0)).plus(quantity);
    const limit = Exact.min(previous?.limit ?? displayDecimal(available), displayDecimal(available));
    if (amount.gt(limit)) return prefix + '累计领用量超过该库存批次的可用数量';
    byLot.set(stockId, { amount, limit });
    input.rawPicks.push({ sourceLineId: raw.sourceLineId, warehouseId, stockId, quantity });
  }
  if (input.rawPicks.length > maxPicks) return '一次最多领用 500 个批次';
  return input.rawPicks.length ? input : '请至少选择一批原料并填写领用量';
}

// 列表逐单确认和详情审核共用一个入口。预览失败或取消时中止当前单，禁止退回普通审核。
export function useProcessingApproval(kind: Kind) {
  const approval = shallowRef<ApprovalJob>();
  const api = cooperationApi(kind);
  let sequence = 0;
  function stopApproval() {
    ++sequence;
    approval.value?.cancel();
  }
  onBeforeUnmount(stopApproval);

  async function transitionWithPlan(op: string, row: DocumentRow, current: () => boolean) {
    if (op !== 'approve' || !['material', 'fabricin', 'accessoryin'].includes(kind)) return api.transition(op, row);
    const session = captureSession();
    const token = ++sequence;
    const active = () => token === sequence && current() && isCurrentSession(session) && allowed(kind, row, op);
    if (!row.id || !active()) throw new ApprovalStopped();
    const id = row.id;
    const { data: plan } = await api.approvalPlan(id);
    if (!active()) throw new ApprovalStopped();
    if (!plan.inKind && !plan.raws.length) return api.transition(op, row);
    if (!canGenerate(kind, plan)) {
      message.warning('缺少加工自动生成、目标单据操作或必填字段权限，请核对授权');
      throw new ApprovalStopped();
    }
    return new Promise<void>((resolve, reject) => {
      const finish = (error?: unknown) => {
        if (approval.value !== job) return;
        approval.value = undefined;
        if (error) reject(error);
        else resolve();
      };
      const job: ApprovalJob = shallowReactive<ApprovalJob>({
        kind,
        row,
        plan,
        cancel: () => finish(new ApprovalStopped()),
        async reload() {
          if (!active() || approval.value !== job) return job.cancel();
          const { data } = await api.approvalPlan(id);
          if (!active() || approval.value !== job) return job.cancel();
          if ((!data.inKind && !data.raws.length) || !canGenerate(kind, data)) {
            message.warning('加工计划或权限已变更，请重新审核');
            return job.cancel();
          }
          job.plan = data;
        },
        async submit(input) {
          if (approval.value !== job || !active() || !canGenerate(kind, job.plan)) return job.cancel();
          if (input.noNeedIn && !canSkipReceipt(kind, job.plan)) return job.cancel();
          try {
            // 仅回传最近一次确认的服务端指纹，不接受表单或旧配库中夹带的指纹。
            await api.transition(op, row, { ...input, planFingerprint: job.plan.planFingerprint });
            finish();
          } catch (error) {
            const code = (error as { data?: { code?: number } })?.data?.code;
            // 已知业务校验失败保留批次供修正，结果未知或并发冲突回到原单核对。
            if (code == null || code === 30004 || code === 30038 || !active()) finish(error);
          }
        },
      });
      approval.value = job;
    });
  }
  return { approval, transitionWithPlan, stopApproval };
}
