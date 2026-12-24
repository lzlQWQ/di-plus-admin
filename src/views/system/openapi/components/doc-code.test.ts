import { describe, expect, it } from 'vitest';
import { endpointAddress, formatCode, highlightJson } from './doc-code';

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
});
