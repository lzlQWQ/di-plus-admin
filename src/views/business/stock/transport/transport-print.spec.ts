import { readFileSync } from 'node:fs';
import { compileStyle, parse } from '@vue/compiler-sfc';
import { expect, it } from 'vitest';

it('预约票屏幕可核对仓库和明细来源，打印与 PDF 排除两层来源字段', () => {
  const filename = 'src/views/business/stock/transport/list.vue';
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const template = descriptor.template!.content;
  expect(template).toMatch(/<p[^>]*ticketWarehouse\.columns[^>]*class="ticket-fields"/);
  expect(template).toMatch(/<span[^>]*ticketLines\.columns[^>]*class="ticket-fields"/);
  const style = compileStyle({ source: descriptor.styles[0].content, filename, scoped: true, id: 'data-v-ticket', isProd: true });
  expect(style.errors).toEqual([]);
  const [screen, print] = style.code.split('@media print');
  expect(screen).toMatch(/\.ticket-fields\[data-v-ticket\]\s*\{\s*display:\s*flex/);
  expect(print).toMatch(/\.transport-ticket \.ticket-fields\[data-v-ticket\]\s*\{\s*display:\s*none\s*!important/);
});
