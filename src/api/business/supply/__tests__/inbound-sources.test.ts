import { describe, expect, it } from 'vitest';
import { configs, inboundActions, inboundModes } from '/@/api/business/supply/supply-meta';

describe('采购入库来源和独立授权', () => {
  it('只有未检和不合格量需要强制审批', () => {
    expect(inboundModes.map(item => item.value)).toEqual(['FRAME', 'UNTESTED', 'DEVIATION', 'REENTRY']);
    expect(inboundActions('DRAFT', 'FRAME', false)).toEqual(['approve', 'void']);
    for (const mode of ['UNTESTED', 'DEVIATION']) {
      expect(inboundActions('DRAFT', mode, false)).toEqual(['forceApprove', 'void']);
    }
    expect(inboundActions('DRAFT', undefined, false)).toEqual(['approve', 'void']);
    expect(inboundActions('DRAFT', 'REENTRY', false)).toEqual(['approve', 'void']);
  });
  it('财审标记隐藏时不显示财审操作，已财审不能直接冲销', () => {
    expect(inboundActions('APPROVED', undefined, undefined)).toEqual(['post', 'reverse']);
    expect(inboundActions('APPROVED', undefined, false)).toContain('financeApprove');
    expect(inboundActions('POSTED', undefined, true)).toEqual(['financeReverse']);
    expect(inboundActions('POSTED', undefined, false)).toEqual(['reverse']);
    expect(inboundActions('REVERSED', undefined, false)).toEqual([]);
  });
  it('退货条码和财审结果不能由通用表单修改', () => {
    expect(configs.Receipt.write).toContain('materialBarcode');
    expect(configs.Inbound.write).not.toContain('financeChecked');
    for (const kind of ['Reject', 'Return']) {
      expect(configs[kind].read).toContain('materialBarcode');
      expect(configs[kind].write).not.toContain('materialBarcode');
    }
  });
});
