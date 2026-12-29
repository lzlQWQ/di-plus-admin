import { describe, expect, it } from 'vitest';
import { descriptionSections, endpointAddress, formatCode, highlightJson } from './doc-code';

describe('开放平台文档展示与复制', () => {
  it('构造地址时保留服务端口、代理前缀和路径参数', () => {
    const path = '/openapi/basic/company/{id}';
    expect(endpointAddress('https://demo.invalid:8300/', 'https://web.invalid', path)).toBe('https://demo.invalid:8300' + path);
    expect(endpointAddress('/gateway/', 'https://web.invalid', path)).toBe('https://web.invalid/gateway' + path);
    expect(endpointAddress('', 'https://web.invalid', path)).toBe('https://web.invalid' + path);
  });
  it('高亮带标记的字符串时转义，复制时保留原始值、类型和缩进', () => {
    const example = { code: 0, ok: true, data: { id: '90071992547409999', note: '<img src=x>', name: '示例', extra: null } };
    const raw = formatCode(example);
    const html = highlightJson(raw);
    expect(JSON.parse(raw)).toEqual(example);
    expect(raw).toContain('\n  "code": 0');
    expect(html).toContain('hljs-attr');
    expect(html).toContain('hljs-number');
    expect(html).toContain('hljs-literal');
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('<img');
    expect(raw).not.toContain('hljs');
  });
  it('文件下载示例按原文复制', () => {
    const text = 'HTTP 200 · 二进制文件';
    expect(formatCode(text)).toBe(text);
  });

  it('供方同步说明按授权、业务规则、来源、回调分段，生成文档和复制内容不变', () => {
    const auth = '仅允许读写应用。指定代办人须已获应用授权，否则返回 403 DELEGATE_DENIED。';
    const rules = '承接外部准入结果。externalMode 为 DISPLAY（展示）。';
    const source = '写入必须同时传 X-Source-Id 和 X-Source-Version。仅回查时传 X-Source-Id 和 X-Source-Lookup: true。';
    const callback = '需在 Webhook 中订阅本操作并允许开放调用，显式传 X-Webhook-Notify: 1 才可入队。';
    const doc = { description: auth + rules + source + callback };
    const original = formatCode(doc);
    expect(descriptionSections(doc.description)).toEqual([
      { title: '调用授权', text: auth },
      { title: '业务规则', text: rules },
      { title: '来源绑定', text: source },
      { title: '回调通知', text: callback },
    ]);
    expect(formatCode(doc)).toBe(original);
    expect(descriptionSections(auth)).toEqual([]);
    expect(descriptionSections('自定义说明。')).toEqual([]);
  });

  it('可选来源和仅含回调的说明不插入空业务规则', () => {
    const auth = '仅允许读写应用。否则返回 403 DELEGATE_DENIED。';
    const source = '绑定来源时须同时传 X-Source-Id 和 X-Source-Version。';
    const callback = '需在 Webhook 中订阅本操作并允许开放调用。';
    expect(descriptionSections(auth + source).map((part) => part.title)).toEqual(['调用授权', '来源绑定']);
    expect(descriptionSections(auth + callback).map((part) => part.title)).toEqual(['调用授权', '回调通知']);
  });
});
