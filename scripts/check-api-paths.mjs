import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const apiRoot = join(root, 'src', 'api');
const normalize = (path) => path.replace(/\$\{[^}]+\}|\{[^}]+\}/g, ':param');
const documented = new Set();
const failures = [];
const requestPattern =
  /(?:getRequest|postRequest|putRequest|deleteRequest|putEncryptRequest|postEncryptRequest|getDownload|postDownload)\(\s*(?:[`'"]([^`'"]+)[`'"]|([A-Za-z_]\w*))/g;
const uploadPattern = /(?:url|uploadUrl)\s*:\s*[`'"]([^`'"]+)/g;
// 只接受 Java 字符串常量或完整的常量数组。通配路径中的花括号属于字符串内容。
function mappingPaths(args) {
  if (!args.trim()) return [''];
  const literal = args.match(
    /(?:^|\b(?:value|path)\s*=)\s*("[^"\\]*"|\{\s*"[^"\\]*"(?:\s*,\s*"[^"\\]*")*\s*,?\s*\})\s*(?=,|$)/
  );
  return literal ? [...literal[1].matchAll(/"([^"]*)"/g)].map((match) => match[1]) : [];
}
async function collect(directory, extension = '.ts') {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collect(path, extension)));
    else if (entry.isFile() && path.endsWith(extension)) files.push(path);
  }
  return files;
}
// 以两个服务端模块中的实际 Controller 声明核对路径。
const serverRoots = ['di-plus-boot', 'di-plus-base'].map((module) =>
  join(root, '..', 'di-plus-server', module, 'src', 'main', 'java')
);
for (const serverRoot of serverRoots) {
  for (const file of await collect(serverRoot, '.java')) {
    if (!file.endsWith('Controller.java')) continue;
    const source = await readFile(file, 'utf8');
    const prefix = source.match(/@RequestMapping\(\s*(?:value\s*=\s*)?"([^"]+)"/)?.[1] || '';
    for (const mapping of source.matchAll(/@(Get|Post|Put|Delete|Patch)Mapping(?:\(([^)]*)\))?/g)) {
      const args = mapping[2] || '';
      const paths = mappingPaths(args);
      if (!paths.length) {
        failures.push(`${relative(serverRoot, file)} -> 无法解析接口路径：${mapping[0]}`);
        continue;
      }
      for (const path of paths) documented.add(normalize(prefix + path));
    }
  }
}
const files = await collect(apiRoot);
for (const file of files) {
  const source = await readFile(file, 'utf8');
  const bindings = new Map([...source.matchAll(/const (\w+)\s*=\s*['"]([^'"]+)['"]/g)].map((match) => [match[1], match[2]]));
  const urls = [...source.matchAll(requestPattern)].map((match) => {
    const value = match[1] || bindings.get(match[2]);
    if (!value) {
      failures.push(`${relative(root, file)} -> 无法解析请求路径：${match[2]}`);
      return '';
    }
    const tail = source.slice(match.index + match[0].length);
    if (/^\s*\+/.test(tail) && !/^\s*\+\s*[A-Za-z_$][\w.$]*\s*[,)]/.test(tail)) {
      failures.push(`${relative(root, file)} -> 无法解析拼接请求路径：${match[0]}`);
      return '';
    }
    return /^\s*\+/.test(tail) ? value + ':param' : value;
  });
  urls.push(...[...source.matchAll(uploadPattern)].map((match) => match[1]));
  for (const original of urls.filter(Boolean)) {
    const url = original.replace(/\$\{(\w+)\}/g, (placeholder, key) => bindings.get(key) || placeholder);
    if (!url.startsWith('/admin/')) failures.push(`${relative(root, file)} -> 管理端请求须使用 ADMIN 路径：${url}`);
    else if (!documented.has(normalize(url))) failures.push(`${relative(root, file)} -> 后端未声明路径：${url}`);
  }
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else console.log(`API 路径与后端声明检查通过：${files.length} 个文件。`);
