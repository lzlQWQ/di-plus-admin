import { describe, expect, it, vi } from 'vitest';
import { rowLabel } from '/@/components/business/design/page-design';
import { detailButtonTrigger } from '/@/components/business/design/detail-pick';

vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/store/modules/system/user', () => ({}));
vi.mock('/@/lib/session-response', () => ({}));
vi.mock('ant-design-vue', () => ({}));

describe('明细分组', () => {
  it('同名数组按原业务单据区分，互不覆盖', () => {
    expect(['sampleOrder', 'sampleQuote', 'productItem'].map(key => rowLabel(key, 'crafts'))).toEqual(['工序', '报价工序', '工艺']);
    expect(['sampleOrder', 'sampleQuote'].map(key => rowLabel(key, 'pictures'))).toEqual(['样衣图档', '特殊工艺图']);
    expect(['materialPricing', 'productItem'].map(key => rowLabel(key, 'parts'))).toEqual(['报价分项', '套装组成']);
    expect(['qualityPhysical', 'supplyFabricQuality'].map(key => rowLabel(key, 'tests'))).toEqual(['检测明细', '理化明细']);
    expect(rowLabel('salesOrder', 'costs')).toBe('销售物料与费用');
    expect(rowLabel('sampleReview', 'experiments')).toBe('样衣实验');
    expect(rowLabel('cooperationMaterial', 'adjustmentFees')).toBe('合同费用');
  });

  it('技术资料按原分组保存，纸样与客户尺寸各自审核和撤审', () => {
    const groups = { techStandard: '标准包装', techCustoms: '报关资料', techPaper: '纸样', techPattern: '图样', techCustomer: '客户尺寸' };
    for (const [key, label] of Object.entries(groups)) {
      expect(rowLabel('productItem', key)).toBe(label);
      expect(detailButtonTrigger(label + '·保存')).toBe(key);
      const review = ['techPaper', 'techCustomer'].includes(key);
      expect(detailButtonTrigger(label + '·审核')).toBe(review ? key + 'Approve' : undefined);
      expect(detailButtonTrigger(label + '·撤审')).toBe(review ? key + 'Revoke' : undefined);
      expect(detailButtonTrigger(label, '明细·' + key)).toBe('manual');
    }
  });
});
