import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseParse, NodeTypes, type DirectiveNode, type RootNode, type TemplateChildNode } from '@vue/compiler-dom';
import { parse } from '@vue/compiler-sfc';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const sqlPath = join(root, '../di-plus-server/sql/mysql/di_plus.sql');
const hasServerSql = existsSync(sqlPath);
const fullDatabaseSql = hasServerSql ? readFileSync(sqlPath, 'utf8') : '';

function parseMenuRowsFromSql(sql: string): Record<string, string | null>[] {
  const parsed: Record<string, string | null>[] = [];
  const statementPattern = /INSERT\s+INTO\s+`?menu`?\s*\(([^)]+)\)\s*VALUES\s*([\s\S]*?);/gi;
  for (const match of sql.matchAll(statementPattern)) {
    const columns = match[1].split(',').map((col) => col.trim().replace(/^`|`$/g, ''));
    const tokens = match[2].match(/NOW\(\)|'(?:''|\\.|[^'])*'|NULL|@[a-zA-Z0-9_]+|-?\d+|[(),]/gi) || [];
    let values: (string | null)[] = [];
    let depth = 0;
    for (const token of tokens) {
      if (token === '(') {
        if (depth === 0) values = [];
        depth += 1;
      } else if (token === ')') {
        depth -= 1;
        if (depth === 0) {
          parsed.push({ deleted: '0', ...Object.fromEntries(columns.map((column, index) => [column, values[index] ?? null])) });
        }
      } else if (token !== ',' && depth === 1) {
        values.push(
          token.toUpperCase() === 'NULL'
            ? null
            : token.startsWith("'")
              ? token.slice(1, -1).replaceAll("''", "'")
              : token
        );
      }
    }
  }
  return parsed;
}

const rows = parseMenuRowsFromSql(fullDatabaseSql);
const pages = rows.filter((row) => row.menu_type === '2' && row.deleted === '0');
const points = rows.filter((row) => row.menu_type === '3' && row.deleted === '0' && row.web_perms);

function controlFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return ['__tests__', 'test-utils'].includes(entry.name) ? [] : controlFiles(path);
    return /\.(vue|ts)$/.test(entry.name) && !/\.(test|spec|d)\.ts$/.test(entry.name) ? [path] : [];
  });
}

function expressions(node: RootNode | TemplateChildNode): string[] {
  const nested =
    'children' in node && Array.isArray(node.children)
      ? node.children.flatMap((child) =>
          typeof child === 'object' && child !== null && 'type' in child ? expressions(child as TemplateChildNode) : []
        )
      : [];
  if (node.type !== NodeTypes.ELEMENT) return nested;
  const controls = node.props.filter(
    (prop): prop is DirectiveNode =>
      prop.type === NodeTypes.DIRECTIVE && ['privilege', 'if', 'else-if', 'bind'].includes(prop.name)
  );
  return [...controls.flatMap((prop) => (prop.exp?.type === NodeTypes.SIMPLE_EXPRESSION ? [prop.exp.content] : [])), ...nested];
}

// 列表 can('delete') 等封装只识别同一组件中实际声明并用于模板的前缀，不按菜单名推测权限。
function composedControls(script: string, template: string[]) {
  const match = script.match(/const\s+can\s*=\s*\(key:[^)]+\)\s*=>[^;]*?hasPermission\(\s*['"]([\w:]+:)['"]\s*\+\s*key\s*\)/);
  if (!match) return [];
  return template.flatMap((expression) =>
    [...expression.matchAll(/\bcan\(\s*['"](\w+)['"]\s*\)/g)].map((call) => match[1] + call[1])
  );
}

const controls = controlFiles(join(root, 'src'))
  .flatMap((file) => {
    const source = readFileSync(file, 'utf8');
    const descriptor = file.endsWith('.vue') ? parse(source).descriptor : undefined;
    const template = descriptor?.template ? expressions(baseParse(descriptor.template.content)) : [];
    const script = descriptor ? [descriptor.script?.content, descriptor.scriptSetup?.content].join('\n') : source;
    return [
      ...template,
      ...composedControls(script, template),
      ...[...script.matchAll(/(?:hasPermission|privilege)\(\s*['"]([^'"]+)['"]\s*\)/g)].map((match) => match[0]),
    ];
  })
  .join('\n');

const fieldPermissions: Record<string, [string, string]> = {
  'support:dataChangeLog:raw': ['datachangelog/controller/admin/DataChangeLogController.java', 'RAW_PERMISSION'],
  'support:errorLog:stack': ['errorlog/controller/admin/AdminErrorLogController.java', 'STACK_PERMISSION'],
};

it('同一组件的动态权限前缀只匹配显式调用，不能借用其他菜单或注释中的操作', () => {
  const definition = "const can = (key: 'delete' | 'update') => user.hasPermission('product:item:' + key);";
  expect(composedControls(definition, ["!busy && can('delete')"])).toEqual(['product:item:delete']);
  expect(composedControls('', ["can('delete')"])).toEqual([]);
  expect(composedControls(definition, ["can(other)", "canRemove('delete')"])).toEqual([]);
});

describe.skipIf(!hasServerSql)('菜单清单与前端权限覆盖', () => {
  it.each(pages)('$menu_name 的页面组件存在', (row) => {
    expect(row.component).toBeTruthy();
    expect(() => readFileSync(join(root, 'src/views', row.component!.replace(/^\//, '')), 'utf8')).not.toThrow();
  });

  it.each(points)('$menu_name：$web_perms 已接入权限控制', (row) => {
    const permission = row.web_perms!;
    expect(row.api_perms).toBe(permission);
    if (fieldPermissions[permission]) {
      const [path, constant] = fieldPermissions[permission];
      const controller = readFileSync(
        join(root, '../di-plus-server/di-plus-boot/src/main/java/com/diluxue/diplus/boot/module/support', path),
        'utf8'
      );
      expect(controller).toContain(`String ${constant} = "${permission}"`);
      expect(controller).toContain(`hasPermission(${constant})`);
    } else {
      expect(controls.includes(permission), `菜单权限 ${permission} 应用于页面显示或请求检查`).toBe(true);
    }
  });
});
