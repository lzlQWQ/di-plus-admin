import { describe, expect, it, vi } from 'vitest';
import { contractPatch, type ContractField } from '/@/api/business/basic/contract/contract-model';
import { contractApi } from '/@/api/business/basic/contract/contract-api';
import { contracts } from '/@/constants/business/basic/contract/contract-const';
import { postRequest, putRequest } from '/@/lib/axios';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
describe('合同与产能计划', () => {
  it('新增和修改剔除未授权、计算、共享和审核字段', () => {
    const allow = (f: ContractField) => f.key !== 'bankAccount';
    expect(
      contractPatch(contracts.basicContractTitle.fields, { name: '合同抬头', bankAccount: '123', number: 'ABC', version: 123 }, {}, allow)
    ).toEqual({ name: '合同抬头' });
    expect(contractPatch(contracts.basicContractParty.fields, { sharedIds: ['3'] }, {}, allow)).toEqual({});
    expect(contractPatch(contracts.basicAgreement.fields, { approved: true, terms: '条款' }, { terms: '条款' }, allow)).toEqual({});
    expect(contractPatch(contracts.basicCapacity.fields, { capacityQty: '45100', efficiency: '0' }, { efficiency: '70' }, allow)).toEqual({
      efficiency: '0',
    });
  });
  it('显式清空和 false 与未提交字段分开', () => {
    expect(
      contractPatch(
        contracts.basicContractTitle.fields,
        { shortName: '', disabledFlag: false, bankAccount: 'old' },
        { disabledFlag: true, shortName: '简称', bankAccount: 'old' },
        () => true
      )
    ).toEqual({ shortName: null, disabledFlag: false });
  });
  it('新动作各自独立，月份数和主键精度保持', () => {
    const data = { factoryId: '90071992547409938', periodStart: '2027-01-01' };
    contractApi.generate(data, 4);
    expect(postRequest).toHaveBeenCalledWith('/admin/basic/capacity/periods', data, { params: { months: 4 } });
    const idVersion = { id: '90071992547409939', version: 2 };
    contractApi.approve(idVersion);
    contractApi.unapprove(idVersion);
    expect(putRequest).toHaveBeenCalledWith('/admin/basic/agreement/approve', idVersion);
    expect(putRequest).toHaveBeenCalledWith('/admin/basic/agreement/unapprove', idVersion);
  });
});
