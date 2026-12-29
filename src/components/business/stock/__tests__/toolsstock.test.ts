import { describe, expect, it } from 'vitest';
import { configs } from '/@/api/business/stock/stock-api';
import { numberIssue, quantityTitle } from '/@/components/business/stock/components/detail-lines';
import { reportConfig, reportFields } from '/@/components/business/stock/report-fields';

describe('工具与易耗品库存', () => {
  it.each(['tool', 'consume'] as const)('%s 分开授权，单据按方向校验', (prefix) => {
    const ledger = reportConfig[prefix];
    const receipt = configs[`${prefix}in`];
    const transfer = configs[`${prefix}transfer`];
    const issue = configs[`${prefix}out`];
    const count = configs[`${prefix}count`];
    expect(new Set([ledger, receipt, transfer, issue, count].map((item) => item.tableId)).size).toBe(5);
    for (const item of [receipt, transfer, issue, count]) {
      expect(item.ledger).toBe(ledger.resource);
      expect(item.columns).not.toContain('styleId');
      expect(item.permission).toMatch(new RegExp('^stock:' + prefix));
    }
    expect(receipt.required).toContain('materialId');
    expect(transfer.required).toContain('targetWarehouseId');
    expect(transfer.warehouseTransfer).toBe(true);
    expect(issue.required).toContain('lotId');
    expect(count.stocktake).toBe(true);
    expect(quantityTitle(`${prefix}count`)).toBe('实盘数');
    expect(numberIssue(`${prefix}count`, 'quantity', '0')).toBeUndefined();
    expect(numberIssue(`${prefix}out`, 'quantity', '0')).toBeTruthy();
    expect(reportFields(prefix, 'lots')).toContain('ageDays');
  });
});
