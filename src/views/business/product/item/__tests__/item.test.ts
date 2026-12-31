import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as VueRuntime from 'vue';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { itemApi } from '/@/api/business/product/item/item-api';
import { putRequest } from '/@/lib/axios';
import { canCreateItem, canEditItemStage, canReadItem, fileEditConflict, fileReviewRows, itemStageAccess, itemStageOptions } from '/@/api/business/product/item/item-model';
import { buildItemInput, copyDraft, draftOf, identity, matchingChildSku, replacePhoto, skuLabel, usageTotals, materialProblem, type Draft, type Item } from '/@/api/business/product/item/item-model';
import { useRowColumns } from '/@/components/business/design/row-columns';
import type { provideDesign, Visible } from '/@/components/business/design/page-design';
import { all, click, container, content, node, rendererWithTargets, settle } from '/@/test-utils/renderer';
import ItemRelations from '../components/item-relations.vue';
import ItemOverview from '../components/item-overview.vue';

describe('款号阶段分权', () => {
  const user = (actions: string[], visible = true) => ({
    permissionsReady: true,
    hasPermission: (key: string) => actions.some(action => 'product:item:' + action === key),
    canViewField: () => visible,
  });
  it('基础查询或正式编辑都不能补出款类范围，撤销两权后不可查、不可建、不可编辑', () => {
    const role = user(['query', 'add', 'update', 'editFormalItem']);
    expect(itemStageOptions(role)).toEqual([]);
    expect(canReadItem(role)).toBe(false);
    expect(canCreateItem(role)).toBe(false);
    expect(canEditItemStage(role, { designFlag: false })).toBe(false);
    expect(canReadItem(user(['queryDesignItem']))).toBe(false);
    expect(canCreateItem(user(['add', 'queryDesignItem']))).toBe(true);
    expect(canCreateItem(user(['add', 'queryDesignItem']), true)).toBe(false);
  });
  it.each([true, false])('单权锁定范围，越界返回或未识别阶段不可选，设计款=%s', flag => {
    const role = user(['query', 'add', flag ? 'queryDesignItem' : 'queryFormalItem']);
    expect(itemStageOptions(role)).toEqual([flag ? 'design' : 'formal']);
    expect(canCreateItem(role, flag)).toBe(true);
    expect(canCreateItem(role, !flag)).toBe(false);
    expect(canReadItem(role, { designFlag: !flag })).toBe(false);
    expect(canReadItem(role, {})).toBe(false);
    expect(canEditItemStage(role, { designFlag: flag })).toBe(flag);
    const hidden = { ...role, canViewField: () => false };
    expect(itemStageOptions(hidden)).toEqual([]);
    expect(canReadItem(hidden, {})).toBe(true);
    expect(canEditItemStage(hidden, {})).toBe(flag);
    expect(canCreateItem(hidden, flag)).toBe(false);
  });
  it('隐藏阶段的双查询用户，不凭缺失字段推断可编辑；超级管理员仍须等待授权就绪', () => {
    const role = user(['query', 'queryDesignItem', 'queryFormalItem'], false);
    expect(canEditItemStage(role, {})).toBe(false);
    expect(canEditItemStage(role, { designFlag: true })).toBe(false);
    const admin = { ...user(['query']), administratorFlag: true };
    expect(itemStageOptions(admin)).toEqual(['formal', 'design', 'all']);
    expect(canEditItemStage(admin, {})).toBe(true);
    expect(itemStageAccess({ ...admin, permissionsReady: false })).toEqual({ design: false, formal: false, editFormal: false });
  });
});

describe('面辅料原行校验', () => {
  const row = { id: '1', materialId: '2', sourceVersion: 1 };
  it('末条款码或款色已删时定位引用，未授权的维度不按空表处理', () => {
    const rows = [row, { ...row, id: '3', styleColor: 'RED', styleSize: 'S' }];
    expect(materialProblem(rows, [], [])).toMatchObject({ index: 1, field: 'styleColor' });
    expect(materialProblem(rows, [{ code: 'RED' }], [])).toMatchObject({ index: 1, field: 'styleSize' });
    expect(materialProblem(rows, undefined, [{ code: 'S' }])).toBeUndefined();
  });
  it('合法留空和最小用量可保存，拒绝零用量、负值和超限损耗', () => {
    expect(materialProblem([row, { ...row, quantity: '1E-8', lossRate: '0E-8' }])).toBeUndefined();
    for (const quantity of ['0', '00', '00.00', '0E-8', '-1', '1E-9', '1000000000000']) {
      expect(materialProblem([{ ...row, quantity }])?.field).toBe('quantity');
    }
    for (const lossRate of ['-1', '10000', '0.000000001']) {
      expect(materialProblem([{ ...row, lossRate }])?.field).toBe('lossRate');
    }
    const historical = { ...row, quantity: '0' };
    expect(materialProblem([historical], [], [], [historical])).toBeUndefined();
  });
});

const { permState } = vi.hoisted(() => ({
  permState: {
    permissions: new Set<string>(['product:brand:query', 'customer:archive:query']),
    hiddenFields: new Set<string>(),
    readonlyFields: new Set<string>(),
  },
}));

vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/lib/axios', async () => ({ ...(await import('/@/test-utils/no-http')), putRequest: vi.fn() }));

vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    administratorFlag: false,
    hasPermission: (code: string) => permState.permissions.has(code),
    canViewField: (resource: string, field: string) => !permState.hiddenFields.has(`${resource}.${field}`),
    canEditField: (resource: string, field: string) =>
      !permState.hiddenFields.has(`${resource}.${field}`) && !permState.readonlyFields.has(`${resource}.${field}`),
  }),
}));

vi.mock('/@/components/system/common-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'CommonSelectStub',
      props: ['type', 'value', 'excludeValues', 'placeholder'],
      emits: ['update:value'],
      setup(props, { emit }) {
        return () =>
          createH('common-select', {
            type: props.type,
            value: props.value,
            excludeValues: props.excludeValues,
            placeholder: props.placeholder,
            onSelect: (val: string) => emit('update:value', val),
          });
      },
    }),
  };
});

vi.mock('/@/components/business/product/product-photo.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'ProductPhotoStub',
      setup: () => () => createH('product-photo'),
    }),
  };
});

const allow = () => true;
const item: Item = {
  id: '2135266565061345281',
  version: 3,
  code: 'A001',
  name: '上衣',
  tagPrice: '12.3400',
  colors: [{ id: '1', version: 2, code: 'R', name: '红', sortOrder: 1, disabledFlag: false }],
  sizes: [{ id: '2', version: 4, code: 'M', name: '中', sortOrder: 1, outPrice: '1.2300' }],
  brands: [{ id: '3', version: 0, brandId: '10', brandName: '品牌甲', primaryFlag: true }],
  skus: [{ id: '4', version: 1, itemColorId: '1', itemSizeId: '2', itemBrandId: '3', barcode: 'B1', priceApprovedFlag: true }],
};

describe('款号编辑契约', () => {
  it('按行审核只传主档和文件关联身份，技术附件不带图片主键和审核结果', async () => {
    const fileId = '9223372036854775771', imageId = '9223372036854775772', ownerSetId = '9223372036854775773';
    const input = { ...item, ownerSetId, rows: [{ fileId, imageId, version: 0, approvedFlag: true, file: { id: fileId } }] };
    await itemApi.imagesRowApprove(input);
    await itemApi.imagesRowRevoke(input);
    await itemApi.attachmentsRowApprove(input);
    await itemApi.attachmentsRowRevoke(input);
    const image = { ...identity(input), rows: [{ fileId, imageId, version: 0 }] };
    const attachment = { ...identity(input), rows: [{ fileId, version: 0 }] };
    expect(putRequest).toHaveBeenNthCalledWith(1, '/admin/product/item/images/rows/approve', image);
    expect(putRequest).toHaveBeenNthCalledWith(2, '/admin/product/item/images/rows/revoke', image);
    expect(putRequest).toHaveBeenNthCalledWith(3, '/admin/product/item/attachments/rows/approve', attachment);
    expect(putRequest).toHaveBeenNthCalledWith(4, '/admin/product/item/attachments/rows/revoke', attachment);
  });
  it('新增、复制、普通保存不上传审核状态，原件及已有行的排序与版本保留', () => {
    const source = {
      ...item, imagesApprovedFlag: false, attachmentsApprovedFlag: false,
      images: [{ id: '123', version: 5, fileId: '451', imageType: 3, sortOrder: 9, approvedFlag: true }],
      attachments: ['501'], attachmentReviews: [{ fileId: '501', version: 7, approvedFlag: true }],
    };
    const copy = copyDraft(source, allow);
    expect(copy).not.toHaveProperty('attachmentReviews');
    expect(copy.images).toEqual([{ fileId: '451', imageType: 3, sortOrder: 9 }]);
    expect(copy.attachments).toEqual(['501']);
    expect(JSON.stringify(buildItemInput(copy, undefined, allow, true))).not.toMatch(/approvedFlag|attachmentReviews|imagesApprovedFlag/);
    expect(replacePhoto(source.images, 3, source.images[0])).toBe(source.images);
    expect(replacePhoto(source.images, 3, source.images[0], { id: '452' })).toBe(source.images);
    const draft = draftOf(structuredClone(source));
    draft.images = replacePhoto(draft.images, 3, undefined, { id: '452' });
    draft.attachments.push('502');
    const input = buildItemInput(draft, source, allow, true);
    expect(input).toEqual({ ...identity(source), attachments: ['501', '502'], images: [
      { id: '123', version: 5, fileId: '451', imageType: 3, sortOrder: 9 }, { fileId: '452', imageType: 3, sortOrder: 10 },
    ] });
    expect(source.images[0].approvedFlag).toBe(true);
  });
  it('未知、重复和错配的文件关系不能参与审核', () => {
    const image = { fileId: '4', id: '6', imageType: 1, sortOrder: 2, approvedFlag: false, version: 0 };
    const review = { fileId: '4', approvedFlag: false, version: 0 };
    expect(fileReviewRows({ images: [image] }, 'images')?.get('4')?.imageId).toBe('6');
    for (const wrong of [{ id: undefined }, { version: -1 }, { approvedFlag: undefined }, { fileId: '' }]) {
      expect(fileReviewRows({ images: [{ ...image, ...wrong }] }, 'images')).toBeUndefined();
    }
    expect(fileReviewRows({ images: [image, { ...image, fileId: '5' }] }, 'images')).toBeUndefined();
    expect(fileReviewRows({ images: [image, { ...image, id: '7' }] }, 'images')).toBeUndefined();
    expect(fileReviewRows({ attachments: ['5'], attachmentReviews: [review] }, 'attachments')).toBeUndefined();
    expect(fileReviewRows({ attachments: ['4', '5'], attachmentReviews: [review, review] }, 'attachments')).toBeUndefined();
  });
  it('不能在已审行两侧交换原有行或修改用途和排序，允许移除未审前行', () => {
    const ids = ['41', '42', '43'];
    const source = { ...item, attachments: ids, images: ids.map((fileId, index) => ({
      fileId, id: '7' + index, imageType: 3, sortOrder: index + 4, version: 0, approvedFlag: index === 1,
    })), attachmentReviews: ids.map((fileId, index) => ({ fileId, version: 0, approvedFlag: index === 1 })) };
    const draft = draftOf(structuredClone(source));
    draft.images.reverse();
    draft.attachments.reverse();
    expect(fileEditConflict(source, draft, 'images')).toBe(true);
    expect(fileEditConflict(source, draft, 'attachments')).toBe(true);
    expect(buildItemInput(draft, source, allow, true)).toEqual({});
    draft.images = structuredClone(source.images);
    draft.images[0].sortOrder = 10;
    expect(fileEditConflict(source, draft, 'images')).toBe(true);
    draft.images = source.images.slice(1);
    draft.attachments = ids.slice(1);
    expect(fileEditConflict(source, draft, 'images')).toBe(false);
    expect(fileEditConflict(source, draft, 'attachments')).toBe(false);
    for (const altered of [{ imageType: 2 }, { sortOrder: 2 }, { id: '99' }, { version: 2 }, { fileId: '99' }]) {
      draft.images[0] = { ...source.images[1], ...altered };
      expect(fileEditConflict(source, draft, 'images')).toBe(true);
    }
  });
  it('尺寸表、工艺说明独立审核与反审核仅提交主键、版本和所属套装', async () => {
    const child = { ...item, ownerSetId: '9223372036854775701', craftsApprovedFlag: true, measurementsApprovedFlag: true };
    await itemApi.measurementsApprove(item);
    await itemApi.measurementsRevoke(child);
    await itemApi.craftsApprove(child);
    await itemApi.craftsRevoke(item);
    expect(putRequest).toHaveBeenNthCalledWith(1, '/admin/product/item/measurements/approve', identity(item));
    expect(putRequest).toHaveBeenNthCalledWith(2, '/admin/product/item/measurements/revoke', identity(child));
    expect(putRequest).toHaveBeenNthCalledWith(3, '/admin/product/item/crafts/approve', identity(child));
    expect(putRequest).toHaveBeenNthCalledWith(4, '/admin/product/item/crafts/revoke', identity(item));
  });
  it.each([true, undefined])('技术明细审核状态 %s 时忽略伪造的普通和动态字段提交，二次工艺独立，复制可重建', (status) => {
    const source = {
      ...item, measurementsApprovedFlag: status, craftsApprovedFlag: status, approvedFlag: true,
      measurements: [{ position: '肩宽', length: '40' }], crafts: [{ instruction: '压线' }],
    };
    const draft = { ...draftOf(source), craftsApprovedFlag: false, measurementsApprovedFlag: false,
      measurements: [{ position: '篡改', rowExtensions: { ext_42: ['200'] } }], crafts: [], operations: [{ name: '车缝' }] };
    const prepare = vi.fn();
    const input = buildItemInput(draft, source, allow, true, prepare);
    expect(input).toMatchObject({ ...identity(item), operations: [expect.objectContaining({ name: '车缝' })] });
    for (const group of ['measurements', 'crafts']) {
      expect(input).not.toHaveProperty(group);
      expect(input).not.toHaveProperty(group + 'ApprovedFlag');
      expect(prepare.mock.calls.some(([key]) => key === group)).toBe(false);
    }
    const copy = copyDraft(source, allow);
    expect(copy).not.toHaveProperty('measurementsApprovedFlag');
    expect(copy).not.toHaveProperty('craftsApprovedFlag');
    const created = buildItemInput(copy, undefined, allow, false);
    expect(created.measurements).toMatchObject([{ position: '肩宽' }]);
    expect(created.crafts).toMatchObject([{ instruction: '压线' }]);
    expect(copyDraft(source, key => key !== 'crafts').crafts).toEqual([]);
  });
  it('允许下单与取消下单调用独立 PUT 接口，仅携带目标主键和版本', async () => {
    const rows = [{ id: item.id, version: item.version }];
    const input = { rows, source: { id: '9', version: 1 }, customerId: '11' };
    await itemApi.allowOrder(input);
    await itemApi.cancelOrder(input);
    expect(putRequest).toHaveBeenNthCalledWith(1, '/admin/product/item/order-allowances', { rows });
    expect(putRequest).toHaveBeenNthCalledWith(2, '/admin/product/item/order-cancellations', { rows });
  });
  it('转正式款原号、自动号和手填号均用同一版本接口，补规格不分成额外请求', async () => {
    const rows = [{ id: item.id, version: item.version }];
    const target = '/admin/product/item/formalizations';
    await itemApi.formalize({ rows });
    await itemApi.formalize({ rows, autoGenerateItemCode: true, generateSkus: true });
    await itemApi.formalize({ rows, itemCode: 'Z001' });
    expect(putRequest).toHaveBeenNthCalledWith(1, target, { rows });
    expect(putRequest).toHaveBeenNthCalledWith(2, target, { rows, autoGenerateItemCode: true, generateSkus: true });
    expect(putRequest).toHaveBeenNthCalledWith(3, target, { rows, itemCode: 'Z001' });
    expect(putRequest).toHaveBeenCalledTimes(3);
  });
  it('复制清除设计号、下单许可、时间和流转状态，普通表单不能改写只读标记', () => {
    const source = { ...item, designNo: 'D001', formalTime: '2026-12-30 08:00:00', orderAllowedFlag: true, orderAllowedTime: '2026-12-31 09:15:00', approvedFlag: true, designFlag: true, quoteSubmittedFlag: true };
    const copy = copyDraft(source, allow);
    for (const key of ['designNo', 'formalTime', 'orderAllowedFlag', 'orderAllowedTime', 'approvedFlag', 'designFlag', 'quoteSubmittedFlag']) {
      expect(copy).not.toHaveProperty(key);
    }
    const changed = { ...draftOf(source), name: '新款名', orderAllowedFlag: false, orderAllowedTime: null };
    expect(buildItemInput(changed, source, allow, true)).toEqual({ ...identity(source), name: '新款名' });
    expect(source.orderAllowedFlag).toBe(true);
    expect(source.designNo).toBe('D001');
  });
  it('复制款号的业务草稿不保留原单整份扩展，原单不受影响', () => {
    const source = { ...item, extensions: { ext_10: ['7'], ext_11: ['9'] } };
    const copy = copyDraft(source, allow);
    expect(copy.extensions).toBeUndefined();
    expect(copy.name).toBe(item.name);
    expect(source.extensions).toEqual({ ext_10: ['7'], ext_11: ['9'] });
    expect(draftOf(source).extensions).toEqual(source.extensions);
  });

  it('规格按主键只提交有修改权且变更的列和版本，保留清空操作', () => {
    const fields: Visible[] = ['note', 'readonly'].map((code) => ({
      field: { code, name: code, anchor: 'rows.skus', kind: 'TEXT', active: true, searchable: true, inList: true },
      create: true, edit: code === 'note', options: [],
    }));
    const columns = useRowColumns({ rowFields: VueRuntime.computed(() => fields) } as ReturnType<typeof provideDesign>);
    const original = structuredClone(item);
    const first = original.skus![0];
    first.rowExtensions = { note: ['已核对'] };
    original.skus!.push({ ...first, id: '9223372036854775806', barcode: 'B2', version: 2 });
    const draft = draftOf(structuredClone(original));
    draft.skus!.reverse();
    draft.skus![0].rowExtensions = { note: [], readonly: ['无权回写'] };
    expect(buildItemInput(draft, original, allow, true, columns.prepare)).toEqual({
      ...identity(original), skus: [{ id: '9223372036854775806', version: 2, rowExtensions: { note: [] } }],
    });
    expect(buildItemInput(draft, original, (key) => key !== 'skus', true, columns.prepare)).toEqual({});
    expect(copyDraft(original, allow).skus).toBeUndefined();
  });
  it('套装补齐按编码和品牌档案唯一匹配，忽略停用，歧义及品牌不符不补', () => {
    const child = structuredClone(item);
    child.colors![0].id = '101';
    child.sizes![0].id = '102';
    child.brands![0].id = '103';
    const sku = { ...item.skus![0], id: '200', itemColorId: '101', itemSizeId: '102', itemBrandId: '103', disabledFlag: false };
    child.skus = [sku, { ...sku, id: '201', disabledFlag: true }];
    expect(matchingChildSku(item, item.skus![0], child)).toBe('200');
    child.skus[1].disabledFlag = false;
    expect(matchingChildSku(item, item.skus![0], child)).toBeUndefined();
    child.skus.pop();
    child.brands![0].brandId = '99';
    expect(matchingChildSku(item, item.skus![0], child)).toBeUndefined();
  });
  it('用料试算按物料版本和规格分别汇总，损耗按百分比计算', () => {
    const line = { materialId: '10', sourceVersion: 2, quantity: '1.2', lossRate: '3', specName: '150' };
    const values = usageTotals([line, line, { ...line, sourceVersion: 1 }, { ...line, specName: '160' }], 10);
    expect(values.map((v) => v.gross)).toEqual(['24.72', '12.36', '12.36']);
    expect(usageTotals([{ ...line, quantity: '0.00000001', lossRate: '50' }], 3)[0].gross).toBe('0.00000005');
    expect(usageTotals([{ ...line, quantity: '1E-8', lossRate: '50' }], 3)[0].gross).toBe('0.00000005');
    expect(usageTotals([{ ...line, quantity: '1000', lossRate: '1E-8' }], 1)[0].gross).toBe('1000.0000001');
  });
  it('复制保留选用规格和历史来源，重置档案与明细身份', () => {
    const source = {
      ...item,
      autoCode: true,
      materials: [
        {
          id: '20',
          fromLineId: '20',
          materialId: '2',
          sourceVersion: 4,
          specName: '50cm',
          styleSize: 'S',
          quantity: '2.5',
          confirmation: { confirmed: true, confirmedByName: '历史确认人' },
          snapshot: { name: '拉链', accessory: true },
        },
      ],
    };
    const copy = copyDraft(source, allow);
    expect(copy.id).toBeUndefined();
    expect(copy.code).toBeUndefined();
    expect(copy.materials[0].id).toBeUndefined();
    expect(copy.materials[0].confirmation).toBeUndefined();
    expect(source.materials[0].id).toBe('20');
    const input = buildItemInput(copy, undefined, allow, false);
    expect(input.materials).toEqual([expect.objectContaining({ fromLineId: '20', specName: '50cm', styleSize: 'S' })]);
    expect(JSON.stringify(input)).not.toContain('snapshot');
    expect(JSON.stringify(input)).not.toContain('confirmation');
    expect(copyDraft(source, (key) => key !== 'materials').materials).toEqual([]);
  });
  it('只提交来源标识和款号自有值，快照由服务端复制', () => {
    const draft = draftOf();
    draft.materials.push({ materialId: '8', sourceVersion: 3, usageName: '领口', snapshot: { name: '不可回写', specs: [{ name: '001' }] } });
    const body = buildItemInput(draft, undefined, allow, false);
    expect(body.materials).toEqual([{ materialId: '8', sourceVersion: 3, usageName: '领口' }]);
    expect(buildItemInput(draft, undefined, (key) => key !== 'materials', false)).not.toHaveProperty('materials');
  });
  it('清空已存替代色时明确提交空值，无修改权时不提交该字段', () => {
    const existing = { ...item, materials: [{ id: '13', materialId: '8', sourceVersion: 3, colorNumber: '红', confirmation: { alternateColor: '蓝' } }] };
    const draft = draftOf(existing);
    expect(draft.materials[0].alternateColor).toBe('蓝');
    draft.materials[0].alternateColor = undefined;
    expect(buildItemInput(draft, existing, allow, false).materials).toEqual([expect.objectContaining({ alternateColor: null })]);
    const data = buildItemInput(draft, existing, (key) => key !== 'alternateColor', false);
    expect(JSON.stringify(data)).not.toContain('alternateColor');
  });
  it('新建可留空或录入旧款号，有规格的自动款号也按字段修改权提交差异', () => {
    const draft = draftOf();
    draft.name = '首件';
    expect(buildItemInput(draft, undefined, allow, false)).not.toHaveProperty('code');
    draft.code = '  000/旧-A  ';
    expect(buildItemInput(draft, undefined, allow, false).code).toBe('000/旧-A');
    expect(buildItemInput(draft, undefined, (field) => field !== 'code', false)).not.toHaveProperty('code');
    const generated = { ...item, autoCode: true };
    const edit = draftOf(generated);
    edit.code = '  A001  ';
    expect(buildItemInput(edit, generated, allow, false)).toEqual({});
    edit.code = '  001/修改-A  ';
    expect(buildItemInput(edit, generated, allow, false)).toEqual({ ...identity(generated), code: '001/修改-A' });
    expect(buildItemInput(edit, generated, (field) => field !== 'code', false)).toEqual({});
    expect(generated.skus?.[0].barcode).toBe('B1');
  });

  it('字典和明细空值复原不提交，清除原有主题提交 null，无修改权时跳过', () => {
    const original = structuredClone(item);
    const draft = draftOf(structuredClone(original));
    draft.theme = '';
    draft.colors[0].customerColorCode = '';
    expect(buildItemInput(draft, original, allow, false)).toEqual({});
    original.theme = 'spring';
    expect(buildItemInput(draft, original, allow, false)).toMatchObject({ theme: null });
    expect(buildItemInput(draft, original, (key) => key !== 'theme', false)).toEqual({});
  });

  it('替换款图重新建立关联，保留其他图的版本和排序，无修改权时不提交图片', () => {
    const front = { id: '7', version: 2, imageType: 1, fileId: '88', sortOrder: 1 };
    const other = { id: '8', version: 4, imageType: 3, fileId: '99', sortOrder: 5 };
    const original = { ...item, images: [front, other] };
    const draft = draftOf(original);
    draft.images = replacePhoto(draft.images, 1, front, { id: '102', fileUrl: 'preview.png' });
    expect(buildItemInput(draft, original, allow, true).images).toEqual([{ imageType: 1, fileId: '102', sortOrder: 1 }, other]);
    expect(buildItemInput(draft, original, (key) => key !== 'images', true)).toEqual({});
    expect(original.images).toEqual([front, other]);
    const list = replacePhoto(draft.images, 3, undefined, { id: '103' });
    expect(list[2]).toMatchObject({ imageType: 3, fileId: '103', sortOrder: 6 });
    expect(replacePhoto(list, 3, other)).toEqual([list[0], list[2]]);
    expect(replacePhoto(list, 1, front, { id: '104' })).toBe(list);
  });

  it('新增保留零值和明确的否，去掉空白和无修改权的字段', () => {
    const draft = { ...draftOf(), code: ' A ', setFlag: false, tagPrice: '0', costPrice: '1', remark: '  ' };
    expect(buildItemInput(draft, undefined, (field) => field !== 'costPrice', false)).toEqual({ code: 'A', tagPrice: '0', setFlag: false });
  });

  it('无变更不发送请求，清空金额明确提交 null 并保留长整型标识', () => {
    const draft = draftOf(structuredClone(item));
    expect(buildItemInput(draft, item, allow, true)).toEqual({});
    draft.tagPrice = undefined;
    expect(buildItemInput(draft, item, allow, true)).toEqual({ id: item.id, version: 3, tagPrice: null });
  });

  it('内建子款保留归属且不提交套装类型', () => {
    const child = { ...item, ownerSetId: '42', setFlag: false };
    const input = buildItemInput({ ...draftOf(child), name: '子款', setFlag: true }, child, allow, true);
    expect(input).toEqual({ ...identity(child), ownerSetId: '42', name: '子款' });
  });

  it('款色款码新增列独立提交，保留前导零、零和六位小数', () => {
    const draft = draftOf(structuredClone(item));
    Object.assign(draft.colors[0], { embroideryColorCode: '0005', embroideryColorName: '禁止提交' });
    Object.assign(draft.sizes[0], { netWeight: '0.000011', pieceWidth: '0', customerCode: '禁止提交' });
    const edit = (key: string) => !['embroideryColorName', 'customerCode'].includes(key);
    const input = buildItemInput(draft, item, edit, false);
    expect(input.colors).toMatchObject([{ embroideryColorCode: '0005' }]);
    expect(input.sizes).toMatchObject([{ netWeight: '0.000011', pieceWidth: '0' }]);
    expect(JSON.stringify(input)).not.toMatch(/embroideryColorName|customerCode|禁止提交/);
    expect(buildItemInput(draft, item, (_, resource) => !resource, false)).toEqual({});
  });

  it('无操作或明细字段修改权时不提交状态、款码价和未变更的明细', () => {
    const draft = draftOf(structuredClone(item));
    draft.colors[0].disabledFlag = true;
    draft.sizes[0].outPrice = '0';
    const edit = (field: string, resource?: string) => resource !== 'productItemSize' || field !== 'outPrice';
    expect(buildItemInput(draft, item, edit, false)).toEqual({});
    draft.colors[0].name = '大红';
    const input = buildItemInput(draft, item, edit, false);
    expect(input.colors).toMatchObject([{ id: '1', version: 2, name: '大红' }]);
    expect(JSON.stringify(input)).not.toMatch(/disabledFlag|outPrice|skus|priceApprovedFlag/);
  });

  it('文件、品牌名称与规格展示值只用于显示', () => {
    const draft = draftOf(structuredClone(item));
    draft.brands[0].brandName = '新名称';
    expect(buildItemInput(draft, item, allow, true)).toEqual({});
    expect(skuLabel(item, item.skus![0])).toBe('红 / 中 / 品牌甲 / B1');
    expect(skuLabel({ ...item, colors: [], sizes: [], brands: [] }, item.skus![0])).toBe('B1');
  });
});

describe('指定加工厂', () => {
  const source = { ...item, factories: [{ factoryId: '4234567890123456789', factoryName: '云帆', factoryCode: 'F1', factoryItemCode: '001.0000' }] };
  it('复制新增仅传关联和厂方编号，保留文本中有效的零', () => {
    const copy = copyDraft(source, allow);
    expect(buildItemInput(copy, undefined, allow, false).factories).toEqual([{ factoryId: '4234567890123456789', factoryItemCode: '001.0000' }]);
    expect(copyDraft(source, (key) => key !== 'factories').factories).toEqual([]);
  });
  it('未改、无权与显式清空分别处理', () => {
    const draft = draftOf(source);
    expect(buildItemInput(draft, source, allow, false)).not.toHaveProperty('factories');
    draft.factories = [];
    expect(buildItemInput(draft, source, (k) => k !== 'factories', false)).not.toHaveProperty('factories');
    expect(buildItemInput(draft, source, allow, false)).toMatchObject({ id: item.id, version: item.version, factories: [] });
  });
});

const testDir = dirname(fileURLToPath(import.meta.url));
function ensureClientRender(component: Record<string, unknown>, relativeVuePath: string) {
  if (!component.render && component.ssrRender) {
    const filename = resolve(testDir, relativeVuePath);
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: relativeVuePath });
    const compiled = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: relativeVuePath,
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', compiled.code)(VueRuntime);
  }
  return component;
}
ensureClientRender(ItemRelations as unknown as Record<string, unknown>, '../components/item-relations.vue');
ensureClientRender(ItemOverview as unknown as Record<string, unknown>, '../components/item-overview.vue');

function mountWithStubs(component: any, props: Record<string, any>) {
  const root = node('root');
  const body = node('body');
  const app = rendererWithTargets(new Map([['body', body]])).createApp({
    render: () => h(component, props),
  });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of ['a-card', 'a-space', 'a-row', 'a-col', 'a-empty', 'a-tag', 'a-dropdown', 'a-menu', 'a-menu-item']) {
    app.component(name, container(name));
  }
  app.component(
    'a-button',
    defineComponent({
      inheritAttrs: false,
      setup: (_, { attrs, slots }) => () => h('button', attrs, slots.default?.()),
    })
  );
  app.component(
    'a-input',
    defineComponent({
      inheritAttrs: false,
      props: ['value', 'disabled', 'placeholder'],
      emits: ['update:value'],
      setup: (p, { emit }) => () =>
        h('input', {
          value: p.value,
          disabled: p.disabled,
          placeholder: p.placeholder,
          onInput: (val: string) => emit('update:value', val),
        }),
    })
  );
  app.component(
    'a-input-number',
    defineComponent({
      inheritAttrs: false,
      setup: (_, { attrs }) => () => h('input-number', attrs),
    })
  );
  app.component(
    'a-radio',
    defineComponent({
      inheritAttrs: false,
      props: ['checked', 'disabled'],
      emits: ['change'],
      setup: (p, { emit, slots }) => () =>
        h('radio', { checked: p.checked, disabled: p.disabled, onClick: () => !p.disabled && emit('change') }, slots.default?.()),
    })
  );
  app.component(
    'a-checkbox',
    defineComponent({
      inheritAttrs: false,
      props: ['checked', 'disabled'],
      emits: ['update:checked'],
      setup: (p, { emit }) => () =>
        h('checkbox', { checked: p.checked, disabled: p.disabled, onClick: () => !p.disabled && emit('update:checked', !p.checked) }),
    })
  );
  app.mount(root);
  return { root, unmount: () => app.unmount() };
}

describe('款号主客户与分客户款号（B22）', () => {
  const withCustomers: Item = {
    ...item,
    customers: [
      {
        id: '501',
        version: 2,
        customerId: '9001',
        customerCode: 'CU001',
        customerName: '大客户甲',
        customerItemCode: 'C-001',
        customerItemName: '甲款名',
        primaryFlag: true,
      },
      {
        id: '502',
        version: 1,
        customerId: '9002',
        customerCode: 'CU002',
        customerName: '大客户乙',
        customerItemCode: 'C-002',
        customerItemName: '乙款名',
        primaryFlag: false,
      },
    ],
  };

  beforeEach(() => {
    permState.permissions = new Set(['product:brand:query', 'customer:archive:query']);
    permState.hiddenFields = new Set();
    permState.readonlyFields = new Set();
  });

  async function panelText(component: typeof ItemRelations | typeof ItemOverview, modelValue: Draft, active = true) {
    const panel = mountWithStubs(component, {
      modelValue, readonly: true, active, ...(component === ItemOverview ? { existing: true } : {}),
    });
    await settle();
    const value = content(panel.root);
    panel.unmount();
    return value;
  }
  it('款图页按真实关联勾选，已审行禁换图和删除，未审核行保持可编辑', async () => {
    permState.permissions.add('product:item:query');
    const photos = ['32', '33'].map((fileId, index) => ({ fileId, file: { id: fileId }, id: '41' + index,
      version: 0, imageType: 3, sortOrder: index + 1, approvedFlag: index === 0 }));
    const original = { ...item, images: photos, imagesApprovedFlag: false };
    const draft = draftOf(structuredClone(original));
    const host = node('photos');
    const toggle = vi.fn();
    const panel = mountWithStubs(ItemOverview, { existing: true, active: false, original, modelValue: draft, photoHost: host,
      readonly: false, selection: { checked: new Set(['32']), disabled: false, toggle } });
    await settle();
    const entries = all(host).filter(el => el.type === 'product-photo' && el.props.file);
    expect(entries.map(el => el.props.editable)).toEqual([false, true]);
    entries[0].props.onChange({ id: '77' });
    expect(draft.images[0].fileId).toBe('32');
    const checks = all(host).filter(el => el.type === 'checkbox');
    expect(checks.map(el => el.props.checked)).toEqual([true, false]);
    checks[1].props.onClick();
    expect(toggle).toHaveBeenCalledWith('33', true);
    entries[1].props.onChange();
    expect(draft.images.map(row => row.fileId)).toEqual(['32']);
    panel.unmount();
  });
  it('缺组状态权仍可看获权行审核情况，概览亦锁住已审图', async () => {
    permState.permissions.add('product:item:query');
    permState.hiddenFields.add('productItem.imagesApprovedFlag');
    const original = { ...item, images: [{ id: '32', fileId: '61', version: 0, imageType: 1, sortOrder: 1, approvedFlag: true }] };
    const panel = mountWithStubs(ItemOverview, { existing: true, original, modelValue: draftOf(original), readonly: false });
    await settle();
    expect(content(panel.root)).toContain('已审核');
    expect(all(panel.root).find(el => el.type === 'product-photo' && el.props.label === '正面')?.props.editable).toBe(false);
    expect(all(panel.root).find(el => el.type === 'checkbox')).toBeUndefined();
    panel.unmount();
  });

  it('品牌与客户读取来源主键，关联行号不作来源，展示不改变草稿和提交内容', async () => {
    const modelValue = draftOf(structuredClone(withCustomers));
    const before = structuredClone(modelValue);
    const text = await panelText(ItemRelations, modelValue);
    expect(text).toContain('品牌 #10');
    expect(text).toContain('客户 #9001');
    expect(text).toContain('客户 #9002');
    expect(text).not.toMatch(/品牌 #3|客户 #50[12]/);
    expect(modelValue).toEqual(before);
    expect(buildItemInput(modelValue, withCustomers, allow, false)).toEqual(buildItemInput(before, withCustomers, allow, false));

    delete modelValue.brands[0].brandId;
    delete modelValue.customers[0].customerId;
    const missing = await panelText(ItemRelations, modelValue);
    expect(missing).toContain('品牌甲');
    expect(missing).toContain('大客户甲');
    expect(missing).not.toMatch(/品牌 #|客户 #9001|客户 #501/);
    expect(missing).toContain('客户 #9002');
  });

  it('隐藏页签、客户关联字段无权或来源查询权收回时，关联页和概览不展示来源字段', async () => {
    const modelValue = draftOf(structuredClone(withCustomers));
    for (const component of [ItemRelations, ItemOverview]) {
      expect(await panelText(component, modelValue, false)).not.toContain('·测试');
    }
    permState.hiddenFields.add('productItemCustomer.customerId');
    permState.permissions.delete('product:brand:query');
    for (const component of [ItemRelations, ItemOverview]) {
      const text = await panelText(component, modelValue);
      expect(text).not.toMatch(/品牌甲|品牌 #|客户 #/);
      expect(text).toContain('大客户甲');
    }
    permState.hiddenFields.clear();
    permState.permissions.add('product:brand:query');
    permState.hiddenFields.add('productItem.brands');
    permState.permissions.delete('customer:archive:query');
    expect(await panelText(ItemRelations, modelValue)).not.toMatch(/品牌 #|客户 #/);
    expect(await panelText(ItemOverview, modelValue)).not.toMatch(/品牌 #|客户 #/);
  });

  it('概览只展示主客户、可见主面料，切换或快照失效后清除原值', async () => {
    const modelValue = ref(draftOf(structuredClone(withCustomers)));
    modelValue.value.materials = [
      { id: '61', materialId: '8001', sourceVersion: 1, primaryFlag: true, snapshot: { accessory: false, name: '梭织' } },
      { id: '62', materialId: '8002', sourceVersion: 1, primaryFlag: false, snapshot: { accessory: false, name: '针织' } },
    ];
    expect(await panelText(ItemOverview, modelValue.value)).not.toContain('主面料');
    permState.permissions.add('material:item:query');
    const panel = mountWithStubs(ItemOverview, { modelValue: modelValue.value, readonly: true, existing: true });
    await settle();
    expect(content(panel.root)).toContain('品牌 #10');
    expect(content(panel.root)).toContain('主客户 #9001');
    expect(content(panel.root)).toContain('主面料 #8001');
    expect(content(panel.root)).not.toMatch(/主客户 #9002|主面料 #8002|主面料 #61/);
    modelValue.value.customers.forEach((row, i) => (row.primaryFlag = i === 1));
    modelValue.value.materials.forEach((row, i) => (row.primaryFlag = i === 1));
    await settle();
    expect(content(panel.root)).toContain('主客户 #9002');
    expect(content(panel.root)).toContain('主面料 #8002');
    expect(content(panel.root)).not.toMatch(/主客户 #9001|主面料 #8001/);
    delete modelValue.value.materials[1].snapshot;
    await settle();
    expect(content(panel.root)).not.toContain('主面料');
    panel.unmount();
    modelValue.value.materials[1].snapshot = { accessory: true, name: '辅料' };
    expect(await panelText(ItemOverview, modelValue.value)).not.toContain('主面料');
  });

  it('概览款色款码仅在显示摘要时用真实档案键，手填同码行不推断', async () => {
    permState.permissions.add('product:color:query');
    permState.permissions.add('product:sizeGroup:query');
    const modelValue = draftOf(structuredClone(withCustomers));
    modelValue.colors.push({ ...modelValue.colors[0], id: '81', colorId: '401' });
    modelValue.sizes.push({ ...modelValue.sizes[0], id: '82', sizeId: '402' });
    expect(await panelText(ItemOverview, modelValue)).not.toMatch(/颜色 #|尺码 #/);
    permState.hiddenFields.add('productItem.skus');
    const text = await panelText(ItemOverview, modelValue);
    expect(text.match(/颜色 #\d+/g)).toEqual(['颜色 #401']);
    expect(text.match(/尺码 #\d+/g)).toEqual(['尺码 #402']);
    permState.permissions.delete('product:color:query');
    permState.hiddenFields.add('productItem.sizes');
    expect(await panelText(ItemOverview, modelValue)).not.toMatch(/颜色 #|尺码 #/);
  });

  it('每行仅提交有改权且实际变化的属性，区分省略与空集合清空，绝不回传展示用码名', () => {
    const draft = draftOf(structuredClone(withCustomers));
    // 1. 仅修改展示用的 customerName 不触发提交
    draft.customers[0].customerName = '只读篡改';
    expect(buildItemInput(draft, withCustomers, allow, false)).not.toHaveProperty('customers');

    // 2. 切换主客户 + 清空客户款号，仅提交实际变化属性且不重传已有行 customerId
    draft.customers[0].customerItemCode = '   ';
    draft.customers[0].primaryFlag = false;
    draft.customers[1].primaryFlag = true;
    const swapped = buildItemInput(draft, withCustomers, allow, false);
    expect(swapped.customers).toEqual([
      { id: '501', version: 2, customerItemCode: null, primaryFlag: false },
      { id: '502', version: 1, primaryFlag: true },
    ]);
    expect(JSON.stringify(swapped)).not.toMatch(/customerCode|customerName|9001|9002/);

    // 3. 逐列字段权限：无 customerItemCode 改权时忽略该列变化，仅提交有权列
    const onlyPrimaryEdit = (field: string, resource?: string) =>
      resource !== 'productItemCustomer' || field !== 'customerItemCode';
    const partial = buildItemInput(draft, withCustomers, onlyPrimaryEdit, false);
    expect(partial.customers).toEqual([
      { id: '501', version: 2, primaryFlag: false },
      { id: '502', version: 1, primaryFlag: true },
    ]);

    // 4. 全部清空提交空集合 []；无父字段修改权或无客户查询门禁时省略不提交
    draft.customers = [];
    expect(buildItemInput(draft, withCustomers, allow, false)).toMatchObject({
      id: item.id,
      version: item.version,
      customers: [],
    });
    const noCustomerGate = (field: string, resource?: string) => !(field === 'customers' && (!resource || resource === 'productItem'));
    expect(buildItemInput(draft, withCustomers, noCustomerGate, false)).not.toHaveProperty('customers');
  });

  it('复制新增重置客户关系行身份并按子列权限过滤，缺 customerId 或 primaryFlag 改权时不带入客户', () => {
    const copied = copyDraft(withCustomers, allow);
    expect(copied.customers).toEqual([
      expect.objectContaining({ customerId: '9001', customerItemCode: 'C-001', customerItemName: '甲款名', primaryFlag: true }),
      expect.objectContaining({ customerId: '9002', customerItemCode: 'C-002', customerItemName: '乙款名', primaryFlag: false }),
    ]);
    expect(copied.customers[0].id).toBeUndefined();
    expect(copied.customers[0].version).toBeUndefined();

    const noItemNameEdit = (field: string, resource?: string) =>
      resource !== 'productItemCustomer' || field !== 'customerItemName';
    const partialCopy = copyDraft(withCustomers, noItemNameEdit);
    expect(partialCopy.customers[0].customerItemCode).toBe('C-001');
    expect(partialCopy.customers[0].customerItemName).toBeUndefined();

    const noCustomerIdEdit = (field: string, resource?: string) =>
      resource !== 'productItemCustomer' || field !== 'customerId';
    expect(copyDraft(withCustomers, noCustomerIdEdit).customers).toEqual([]);
  });

  it('品牌与客户页签：无客户查询权不渲染客户卡片；有权限时支持多客户、唯一主客户切换与逐列禁用', async () => {
    const draftRef = ref<Draft>(draftOf(structuredClone(withCustomers)));

    // 1. 缺少 customer:archive:query 门禁时不渲染客户卡片
    permState.permissions.delete('customer:archive:query');
    const gated = mountWithStubs(ItemRelations, {
      modelValue: draftRef.value,
      'onUpdate:modelValue': (val: Draft) => (draftRef.value = val),
      readonly: false,
    });
    await settle();
    expect(all(gated.root).some((n) => n.props['data-change-field'] === 'customers')).toBe(false);
    gated.unmount();

    // 2. 有权限但 customerItemCode 只读、customerItemName 隐藏时按逐列字段权渲染与禁用
    permState.permissions.add('customer:archive:query');
    permState.readonlyFields.add('productItemCustomer.customerItemCode');
    permState.hiddenFields.add('productItemCustomer.customerItemName');
    const mounted = mountWithStubs(ItemRelations, {
      modelValue: draftRef.value,
      'onUpdate:modelValue': (val: Draft) => (draftRef.value = val),
      readonly: false,
    });
    await settle();
    const customerCard = all(mounted.root).find((n) => n.props['data-change-field'] === 'customers');
    expect(customerCard).toBeDefined();
    const inputs = all(customerCard!).filter((n) => n.type === 'input');
    expect(inputs.every((i) => i.props.placeholder === '客户款号（选填）' && i.props.disabled === true)).toBe(true);
    expect(inputs.some((i) => i.props.placeholder === '客户款名（选填）')).toBe(false);

    // 3. 点击“添加客户”新增一行并验证 CommonSelect type="customer" 排除已有客户
    await click(customerCard!, '添加客户');
    expect(draftRef.value.customers).toHaveLength(3);
    const selects = all(customerCard!).filter((n) => n.type === 'common-select' && n.props.type === 'customer');
    expect(selects).toHaveLength(1);
    expect(selects[0].props.excludeValues).toEqual(['9001', '9002']);
    selects[0].props.onSelect('9003');
    await settle();
    expect(draftRef.value.customers[2].customerId).toBe('9003');
    // 新行的来源字段由公共选择框负责，关联行不重复展示。
    expect(content(customerCard!)).not.toContain('客户 #9003');

    // 4. 切换主客户到第 2 行，验证唯一主客户约束
    const radios = all(customerCard!).filter((n) => n.type === 'radio');
    expect(radios).toHaveLength(3);
    radios[1].props.onClick();
    await settle();
    expect(draftRef.value.customers.map((c) => !!c.primaryFlag)).toEqual([false, true, false]);
    mounted.unmount();
  });

  it('概览按字段授权展示主面料采购价和单位，保留有效小数', async () => {
    permState.permissions.add('material:item:query');
    const modelValue = draftOf(structuredClone(item));
    const snapshot = { purchasePrice: '0.0000001100', purchaseUnit: '米' };
    modelValue.materials = [{ materialId: '501', primaryFlag: true, sourceVersion: 1, snapshot }];
    async function overview() {
      const panel = mountWithStubs(ItemOverview, { modelValue, readonly: true, existing: true });
      await settle();
      const value = content(panel.root);
      panel.unmount();
      return value;
    }
    expect(await overview()).toContain('含税采购价 0.00000011 / 米');
    permState.hiddenFields.add('materialItem.purchaseUnitId');
    snapshot.purchasePrice = '22.0000';
    const priceOnly = await overview();
    expect(priceOnly).toContain('含税采购价 22');
    expect(priceOnly).not.toContain('/ 米');
    permState.hiddenFields.add('materialItem.purchasePrice');
    expect(await overview()).not.toContain('含税采购价');
  });

  it('概览仅在具备客户查询权与字段查看权时回显主客户，且不泄露无权文本', async () => {
    const draftRef = ref<Draft>(draftOf(structuredClone(withCustomers)));
    const visible = mountWithStubs(ItemOverview, {
      modelValue: draftRef.value,
      readonly: true,
      existing: true,
    });
    await settle();
    expect(content(visible.root)).toContain('主客户 大客户甲');
    visible.unmount();

    // 撤销 customer.name 查看权但保留 customer.code 时回退展示编码
    permState.hiddenFields.add('customer.name');
    const codeOnly = mountWithStubs(ItemOverview, {
      modelValue: draftRef.value,
      readonly: true,
      existing: true,
    });
    await settle();
    expect(content(codeOnly.root)).toContain('主客户 CU001');
    expect(content(codeOnly.root)).not.toContain('大客户甲');
    codeOnly.unmount();

    // 撤销 customer:archive:query 门禁时不回显主客户
    permState.permissions.delete('customer:archive:query');
    const blocked = mountWithStubs(ItemOverview, {
      modelValue: draftRef.value,
      readonly: true,
      existing: true,
    });
    await settle();
    expect(content(blocked.root)).not.toContain('主客户');
    blocked.unmount();
  });
});
