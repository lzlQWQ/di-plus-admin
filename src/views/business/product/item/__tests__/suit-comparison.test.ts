import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as Vue from 'vue';
import { h, ref, ssrContextKey } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import SuitComparison from '../components/suit-comparison.vue';
import type { Item, SetPart } from '/@/api/business/product/item/item-model';

const mocks = vi.hoisted(() => ({ read: vi.fn(), navigate: vi.fn(), denied: new Set<string>(), session: true }));
const permissionVersion = ref(0);
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: { detail: mocks.read } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    get permissionVersion() { return permissionVersion.value; },
    hasPermission: (permission: string) => !mocks.denied.has(permission),
    canViewField: (resource: string, field: string) => !mocks.denied.has(field) && !mocks.denied.has(resource + '.' + field),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => mocks.session, isStaleSessionError: () => false }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/business/product/product-photo.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({
  default: { props: ['defaultFileList'], render(this: { defaultFileList: { fileName: string }[] }) { return h('files', this.defaultFileList[0].fileName); } },
}));

const parts: SetPart[] = ['101', '102', '103'].map((id, i) => ({
  id: 'p' + id, childItemId: id, childName: '子款' + id, childCode: 'CODE-' + id,
  ownerSetId: i === 0 ? '100' : undefined, quantity: 1, primaryFlag: !i, sortOrder: i,
}));
const item: Item = { id: '100', version: 3, parts };
const response = (id: string, ownerSetId?: string) => ({ data: { id, ownerSetId, attachmentFiles: [{ fileName: id + '.pdf' }] } });

async function mount() {
  const component = SuitComparison as unknown as Record<string, unknown>;
  if (!component.render) {
    const filename = fileURLToPath(new URL('../components/suit-comparison.vue', import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: 'suit-comparison' });
    const result = compileTemplate({ source: descriptor.template!.content, filename, id: 'suit-comparison',
      compilerOptions: { mode: 'function', bindingMetadata: bindings } });
    component.render = new Function('Vue', result.code)(Vue);
  }
  const root = node('root');
  const draft = ref([...parts]);
  const app = renderer.createApp({ render: () => h(SuitComparison, { item, draftParts: draft.value, blocked: false, onNavigate: mocks.navigate }) });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of ['a-card', 'a-space', 'a-button', 'a-alert', 'a-tag', 'a-skeleton', 'a-descriptions', 'a-descriptions-item']) {
    app.component(name, container(name));
  }
  app.mount(root);
  await settle();
  return { root, draft, app };
}

describe('套装子款并排对比', () => {
  beforeEach(() => {
    mocks.read.mockReset().mockImplementation(async (id: string, owner?: string) => response(id, owner));
    mocks.navigate.mockClear();
    mocks.session = true;
    mocks.denied.clear();
  });
  it('仅加载当前两款，附件分开，独立款不伪造套装归属', async () => {
    const { root, app } = await mount();
    expect(mocks.read.mock.calls).toEqual([['101', '100'], ['102', undefined]]);
    expect(content(root)).toContain('101.pdf');
    expect(content(root)).toContain('子款 #101');
    expect(content(root)).toContain('子款 #102');
    expect(content(root)).not.toContain('子款 #103');
    expect(content(root)).not.toContain('103.pdf');
    await click(root, '技术附件');
    expect(mocks.navigate).toHaveBeenCalledWith('101', '100', 'attachments');
    await click(root, '下一款');
    expect(content(root)).toContain('103.pdf');
    expect(content(root)).not.toContain('101.pdf');
    expect(content(root)).toContain('子款 #103');
    expect(content(root)).not.toContain('子款 #101');
    await click(root, '打开子款');
    expect(mocks.navigate).toHaveBeenLastCalledWith('102', undefined);
    app.unmount();
  });
  it('按子款真实档案键展示颜色、尺码及两类用料，手填行和旧快照不推断，字段不写回明细', async () => {
    const data = {
      id: '101', ownerSetId: '100',
      colors: [{ id: '21', colorId: '71', code: 'RED', name: '红色' }, { id: '22', code: 'RED', name: '手填红' }],
      sizes: [{ id: '31', sizeId: '72', code: 'M', name: '中码' }, { id: '32', code: 'M', name: '手填码' }],
      measurements: [{ position: '腰围', sizeCode: '73' }],
      materials: [
        { id: '41', materialId: '81', snapshot: { accessory: false, name: '棉布' } },
        { id: '42', materialId: '82', snapshot: { accessory: true, name: '纽扣' } },
        { id: '43', materialId: '83', snapshot: { name: '来源类型不明' } },
        { id: '44', usageName: '手填印花' },
      ],
    };
    const before = JSON.stringify(data);
    mocks.read.mockResolvedValueOnce({ data });
    const { root, app } = await mount();
    const text = content(root);
    for (const expected of ['颜色 #71', '尺码 #72', '面料 #81', '辅料 #82', '手填印花', '腰围 · 73']) {
      expect(text).toContain(expected);
    }
    for (const wrong of ['#21', '#22', '#31', '#32', '#41', '#42', '#43', '#44', '#73', '#83', '面料 #82', '辅料 #81']) {
      expect(text).not.toContain(wrong);
    }
    expect(text.match(/颜色 #71/g)).toHaveLength(1);
    expect(text.match(/尺码 #72/g)).toHaveLength(1);
    expect(JSON.stringify(data)).toBe(before);
    await click(root, '收起');
    expect(content(root)).not.toContain('颜色 #71');
    expect(content(root)).not.toContain('子款 #101');
    app.unmount();
  });
  it('来源查询、当前页字段和来源名称权限分别生效，权限变更时不保留上一批值', async () => {
    mocks.read.mockImplementation(async (id: string, ownerSetId?: string) => ({
      data: {
        id, ownerSetId, colors: [{ code: 'B', colorId: '71' }], sizes: [{ code: 'L', sizeId: '72' }],
        materials: [
          { id: '41', materialId: '81', snapshot: { accessory: false, name: '棉布' } },
          { id: '42', materialId: '82', snapshot: { accessory: true, name: '纽扣' } },
        ],
      },
    }));
    const { root, app } = await mount();
    expect(content(root)).toContain('颜色 #71');
    expect(content(root)).toContain('尺码 #72');
    for (const key of ['product:color:query', 'productItem.sizes', 'materialAccessory.name', 'productItem.code', 'productItem.name']) {
      mocks.denied.add(key);
    }
    permissionVersion.value++;
    await settle();
    expect(content(root)).not.toContain('颜色 #71');
    expect(content(root)).not.toContain('尺码 #72');
    expect(content(root)).not.toContain('子款 #101');
    expect(content(root)).not.toContain('辅料 #82');
    expect(content(root)).toContain('面料 #81');
    app.unmount();
  });
  it('内建子款按归属查看单耗并直接打开用料页，撤权不再展示', async () => {
    mocks.read.mockImplementation(async (id: string, owner?: string) => ({
      data: { id, ownerSetId: owner, materials: owner ? [{ id: '901', usageName: '衣袖', quantity: '0.2500', snapshot: { name: '细棉布' } }] : [] },
    }));
    const shown = await mount();
    expect(content(shown.root)).toContain('细棉布 · 衣袖 · 单耗 0.25');
    await click(shown.root, '子款用料');
    expect(mocks.navigate).toHaveBeenCalledWith('101', '100', 'materials');
    shown.app.unmount();
    mocks.denied.add('materials');
    const hidden = await mount();
    expect(content(hidden.root)).not.toContain('子款用料');
    expect(content(hidden.root)).not.toContain('细棉布');
    hidden.app.unmount();
  });
  it('移除组成后丢弃迟到响应，不读取未保存的新增行', async () => {
    let release!: (result: ReturnType<typeof response>) => void;
    mocks.read.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    const { root, draft, app } = await mount();
    draft.value = [parts[1], { ...parts[2], id: undefined }];
    await settle();
    release(response('101', '100'));
    await settle();
    expect(content(root)).not.toContain('101.pdf');
    expect(content(root)).not.toContain('103.pdf');
    expect(content(root)).toContain('102.pdf');
    app.unmount();
  });
  it('编码、名称、附件和组成分别授权，归属错误时禁止打开子款', async () => {
    for (const key of ['code', 'name', 'attachments']) mocks.denied.add(key);
    mocks.read.mockResolvedValueOnce(response('101', '999'));
    const { root, app } = await mount();
    expect(content(root)).not.toContain('CODE-');
    expect(content(root)).not.toContain('101');
    expect(content(root)).not.toContain('技术附件');
    expect(all(root).find((n) => n.type === 'a-button' && content(n) === '打开子款')?.props.disabled).toBe(true);
    app.unmount();
    mocks.read.mockClear();
    mocks.denied.add('parts');
    const empty = await mount();
    expect(mocks.read).not.toHaveBeenCalled();
    empty.app.unmount();
  });
});
