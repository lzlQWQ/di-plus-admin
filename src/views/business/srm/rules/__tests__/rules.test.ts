import { describe, expect, it } from 'vitest';
import {
  missingRuleFields,
  ruleIssue,
  rulePayload,
  scoreIssue,
  settingsPatch,
  suggestedRule,
  weightSum,
  type RuleVO,
  type Settings,
} from '/@/api/business/srm/rules/rules-model';

const valid = () => ({ ...suggestedRule(), name: '试算', scope: 'COMPANY', effectiveDate: '2026-12-29', minCoverage: '60' });

describe('评分规则版本', () => {
  it('只提供十项和六档建议模板，覆盖率必须确认', () => {
    const draft = suggestedRule();
    expect(draft.minCoverage).toBeUndefined();
    expect(draft.items?.map((row) => row.code)).toEqual(['ypjq', 'sjjg', 'pz', 'kfnl', 'zl', 'jq', 'scjg', 'cnbz', 'xyph', 'sclhx']);
    expect(draft.grades?.map((row) => row.grade)).toEqual(['S', 'A', 'B', 'C', 'D', 'E']);
    expect(ruleIssue({ ...valid(), minCoverage: undefined })?.[0]).toBe('规则版本');
    expect(ruleIssue(valid())).toBeUndefined();
  });
  it('总权重精确相加，校验中心及各中心的子项', () => {
    expect(weightSum(['33.33', '33.33', '33.34'])).toBe('100');
    expect(weightSum(['100', '0'])).toBe('100');
    expect(weightSum(['100.01'])).toBeUndefined();
    expect(weightSum(['99.999', '0.001'])).toBeUndefined();
    expect(ruleIssue({ ...valid(), devWeight: '49.99' })?.[0]).toBe('规则版本');
    for (const i of [0, 4]) {
      const rule = valid();
      rule.items![i].weight = '0';
      expect(ruleIssue(rule)?.[0]).toBe('评分项目');
    }
  });
  it('开发必填，供应链允许部分验证', () => {
    const rule = valid();
    rule.items![2].required = false;
    expect(ruleIssue(rule)?.[0]).toBe('评分项目');
    rule.items![2].required = true;
    rule.items![6].required = true;
    expect(ruleIssue(rule)).toBeUndefined();
  });
  it('综合严格递减，中心下限可同分，E 级不能调高', () => {
    const rule = valid();
    rule.grades![1].dev = '8';
    expect(ruleIssue(rule)).toBeUndefined();
    rule.grades![1].dev = '8.01';
    expect(ruleIssue(rule)?.[0]).toBe('等级门槛');
    rule.grades![1].dev = '8';
    rule.grades![1].total = '9';
    expect(ruleIssue(rule)?.[0]).toBe('等级门槛');
    rule.grades![1].total = '8';
    rule.grades![5].total = '0.01';
    expect(ruleIssue(rule)?.[0]).toBe('等级门槛');
  });
  it('仅复制显式允许的字段，源版本、试算、审计及扩展原值不透传', () => {
    const old: RuleVO = {
      ...valid(),
      id: '9007199254740999',
      version: 2,
      status: 'ACTIVE',
      reason: '旧历史',
      affected: 21,
      extensions: { private: ['x'] },
    };
    const copy = rulePayload(old);
    expect(copy).toEqual(valid());
    copy.items![0].weight = '0';
    expect(old.items![0].weight).toBe('30');
  });
  it('检查父组和两个子资源权限', () => {
    expect(missingRuleFields((resource, key) => !['srmRules.items', 'srmRuleItem.name', 'srmRuleGrade.dev'].includes(resource + '.' + key))).toEqual([
      '评分项目',
      '项目名称',
      '开发下限',
    ]);
    expect(missingRuleFields(() => true)).toEqual([]);
  });
  it('试算允许空值和显式零分，拒绝越界、指数与两位小数', () => {
    expect(scoreIssue({ ypjq: '0', sjjg: '10', pz: '9.9', zl: null, jq: undefined })).toBe(false);
    for (const value of ['-1', '10.1', '7.55', '1e1', 'x']) expect(scoreIssue({ ypjq: value })).toBe(true);
  });
});

describe('公司配置按操作及字段提交差异', () => {
  const old: Settings = {
    id: '9007199254740999',
    version: 2,
    bid: true,
    material: false,
    devScorerIds: ['2', '3'],
    devApproverId: '9',
    financeId: '8',
    reviewDueDays: 22,
    reason: '历史',
  };
  const draft = { ...old, material: true, bid: false, devScorerIds: [], devApproverId: undefined, financeId: undefined, reviewDueDays: 26, reason: '  会议决议  ' };
  it('开关提交保留 false，不混入组织参数或无权项', () => {
    expect(settingsPatch(old, draft, true, (key) => key !== 'material')).toEqual({ id: old.id, version: 2, bid: false, reason: '会议决议' });
  });
  it('人员移除明确提交空数组和 null', () => {
    expect(settingsPatch(old, draft, false, (key) => key !== 'reviewDueDays')).toEqual({
      id: old.id,
      version: 2,
      devScorerIds: [],
      devApproverId: null,
      reason: '会议决议',
    });
  });
  it('历史财务、合作双审及演练标记不参与配置差异', () => {
    const legacy = { ...old, financeId: null, relationDual: true, adminTrial: true };
    expect(settingsPatch(old, legacy, false, () => true)).toBeUndefined();
    expect(settingsPatch(old, legacy, true, () => true)).toBeUndefined();
  });
  it('仅改依据、重排人员、无权变更均不触发保存', () => {
    expect(settingsPatch(old, { ...old, devScorerIds: ['3', '2'], reason: '新依据' }, false, () => true)).toBeUndefined();
    expect(settingsPatch(old, draft, true, () => false)).toBeUndefined();
  });
});
