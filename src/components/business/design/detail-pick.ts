import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import type { Appearance } from './page-design';

// 只替换按钮的文字节点，保留原生图标、加载状态和点击处理。
const originalText = new WeakMap<Text,{original:string;last:string}>();
export function paintLabel(button:HTMLElement,alias?:string){
  const walker=document.createTreeWalker(button,NodeFilter.SHOW_TEXT);
  let node=walker.nextNode() as Text|null;
  while(node){
    if(node.data.trim()&&!node.parentElement?.closest('svg,.anticon')){
      let state=originalText.get(node);
      if(!state||state.last!==node.data) state={original:node.data,last:node.data};
      const value=alias||state.original;
      if(node.data!==value)node.data=value;
      originalText.set(node,{...state,last:value});
      return;
    }
    node=walker.nextNode() as Text|null;
  }
}
export type DetailTarget = { label: string; button?: string; action?: string; field?: string };
const actions: Record<string, string> = {
  独立通知: 'manual',
  生成规格: 'generateSkus',
  启用: 'skuEnable',
  停用: 'skuDisable',
  更新未审核价格: 'updatePrices',
  审核价格: 'approvePrice',
  撤审价格: 'revokePrice',
  套装对照: 'updateMappings',
  '配色分码·保存': 'techConsumption',
  '包装·保存': 'techPack',
  '标准包装·保存': 'techStandard',
  '报关资料·保存': 'techCustoms',
  '纸样·保存': 'techPaper',
  '图样·保存': 'techPattern',
  '客户尺寸·保存': 'techCustomer',
  '纸样·审核': 'techPaperApprove',
  '纸样·撤审': 'techPaperRevoke',
  '客户尺寸·审核': 'techCustomerApprove',
  '客户尺寸·撤审': 'techCustomerRevoke',
  '洗唛·保存': 'techWash',
  '其他费用·保存': 'techFee',
  '尺寸推码·保存': 'techGrade',
  '定制量体·保存': 'techFitting',
  '充绒·保存': 'techFill',
  '箱规·保存': 'techBox',
  '包装·审核': 'techPackApprove',
  '包装·撤审': 'techPackRevoke',
  '其他费用·审核': 'techFeeApprove',
  '尺寸推码·审核': 'techGradeApprove',
  '充绒·审核': 'techFillApprove',
  '箱规·审核': 'techBoxApprove',
  '其他费用·撤审': 'techFeeRevoke',
  '尺寸推码·撤审': 'techGradeRevoke',
  '充绒·撤审': 'techFillRevoke',
  '箱规·撤审': 'techBoxRevoke',
};

const common: Record<string, string> = {
  审核: 'approve', 反审核: 'unapprove', 作废: 'void', 归还: 'return', 启用: 'enable', 停用: 'disable', 过账: 'post', 冲销: 'reverse',
  关闭余量: 'close', 恢复余量: 'reopen', 结算: 'settle', 撤销结算: 'unsettle',
  批量送货: 'deliveryBatch',
  提交调整: 'adjust', 审核通过: 'approveAdjustment', 驳回: 'rejectAdjustment',
  改派: 'assign', 接收: 'receive', 完成: 'complete', 撤销: 'cancel', 催办: 'remind',
  复检: 'recheck', 发布: 'publish',
  配库: 'allocate', 取消配库: 'release', 转领料: 'transfer',
  允许开裁: 'allowCut', 取消开裁: 'cancelCut',
  拆分排期: 'split', 锁排: 'lock', 解锁: 'unlock', 顺延: 'shift',
};

// 独立保存和审核要匹配完整分组名称。普通分组按钮仍沿用原动作别名。
export function detailButtonTrigger(label: string, key?: string, trigger?: string) {
  if (key) return key.startsWith('明细·') ? 'manual' : common[key];
  if (trigger === 'saved') return 'saved';
  return actions[label] ?? actions[label.split('·').at(-1)!];
}

// 仅匹配显式标记的业务按钮，避免把客户数据、行内容或弹窗按钮写进全公司布局。
export function useDetailPick(designing: Ref<boolean>, appearance: () => Appearance | undefined, pick: (item: DetailTarget) => void, activate?: (key:string)=>void) {
  const tools = ref<HTMLElement>();
  let panel: HTMLElement | null | undefined;
  let observer: MutationObserver | undefined;
  const rootSelector = '.item-route-panel,.record-panel';
  const belongs = (element: Element) => element.closest(rootSelector) === panel;
  const selector = '[data-design-button]';
  function repaint() {
    if (!panel) return;
    panel.classList.toggle('picking-detail', designing.value);
    const hidden = appearance()?.buttons ?? [];
    panel.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      if (!belongs(el)) return;
      const key = el.dataset.designKey ?? '详情·' + el.dataset.designButton;
      paintLabel(el,appearance()?.aliases?.[key]);
      const hide = hidden.includes(key);
      el.classList.toggle('design-concealed', hide && !designing.value);
      el.classList.toggle('design-muted', hide && designing.value);
    });
  }
  function capture(event: MouseEvent) {
    if (!panel || !(event.target instanceof Element) || !belongs(event.target)) return;
    if(!designing.value){
      const btn=event.target.closest<HTMLElement>(selector);
      if(event.type==='click'&&btn?.dataset.designButton&&!btn.matches(':disabled'))activate?.('详情·'+btn.dataset.designButton);
      return;
    }
    const el = event.target;
    if (el.closest('.insert-field,.ant-tabs-nav,.design-actions,.inline-title') && !el.closest(selector)) return;
    let button = el.closest<HTMLElement>(selector);
    if (!button && event.detail !== 0) {
      button =
        Array.from(panel.querySelectorAll<HTMLElement>(selector + ':disabled')).find((b) => {
          const r = b.getBoundingClientRect();
          return (
            belongs(b) && r.width > 0 && r.height > 0 && event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom
          );
        }) ?? null;
    }
    if (!button && !el.closest('.record-panel-body')) return;
    const field = el.closest<HTMLElement>('[data-design-field]')?.dataset.designField;
    if (!button && !field && !el.closest('button,.ant-upload')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type !== 'click') return;
    const label = button?.dataset.designButton;
    if (label && button) {
      const key = button.dataset.designKey;
      // 只有已登记的独立选行按钮支持手动发送。删除等无法回读的动作只允许改名和隐藏。
      const action = detailButtonTrigger(label, key, button.dataset.designTrigger);
      pick({ label, button: key ?? '详情·' + label, action });
    } else if (field) pick({ label: field, field });
  }
  onMounted(() => {
    if (typeof MutationObserver === 'undefined' || typeof tools.value?.closest !== 'function') return;
    panel = tools.value.closest<HTMLElement>(rootSelector);
    if (!panel) return;
    panel.addEventListener('click', capture, true);
    panel.addEventListener('mousedown', capture, true);
    observer = new MutationObserver(repaint);
    observer.observe(panel, { childList: true, subtree: true });
    repaint();
  });
  watch([designing, appearance], repaint, { deep: true });
  onBeforeUnmount(() => {
    observer?.disconnect();
    panel?.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      if (!belongs(el)) return;
      paintLabel(el);
      el.classList.remove('design-concealed', 'design-muted');
    });
    panel?.removeEventListener('click', capture, true);
    panel?.removeEventListener('mousedown', capture, true);
    panel?.classList.remove('picking-detail');
  });
  return tools;
}
