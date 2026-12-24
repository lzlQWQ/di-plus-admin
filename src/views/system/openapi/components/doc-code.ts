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
