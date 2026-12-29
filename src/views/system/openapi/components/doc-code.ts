import hljs from 'highlight.js/lib/core';
import json from 'highlight.js/lib/languages/json';

hljs.registerLanguage('json', json);

export function formatCode(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2) ?? '';
}

// 仅使用 JSON 语法，输出由 highlight.js 转义，不拼接接口提供的 HTML。
export function highlightJson(source: string): string {
  return hljs.highlight(source, { language: 'json', ignoreIllegals: true }).value;
}

// 路径占位符保留原样，调用方自行替换。保留反向代理部署的前缀。
export function endpointAddress(base: string, origin: string, path: string) {
  const url = new URL(base || '/', origin);
  return url.origin + url.pathname.replace(/\/+$/, '') + path;
}

// 仅按 OpenSpecification 的固定段落边界分组，保留原文顺序和标点。下载仍使用服务端原始模型。
export function descriptionSections(source = '') {
  const end = '403 DELEGATE_DENIED。';
  const auth = source.indexOf(end);
  if (auth < 0) return [];
  const sections = [{ title: '调用授权', start: 0 }];
  const rules = auth + end.length;
  const binding = source.search(/(?:写入必须|绑定来源时须)同时传 X-Source-Id/);
  const webhook = source.indexOf('需在 Webhook 中订阅本操作');
  const boundaries = [binding, webhook].filter((index) => index >= rules);
  if (rules < Math.min(source.length, ...boundaries)) sections.push({ title: '业务规则', start: rules });
  if (binding >= rules) sections.push({ title: '来源绑定', start: binding });
  if (webhook >= rules) sections.push({ title: '回调通知', start: webhook });
  if (sections.length === 1) return [];
  sections.sort((a, b) => a.start - b.start);
  return sections.map(({ title, start }, i) => ({ title, text: source.slice(start, sections[i + 1]?.start) }));
}
