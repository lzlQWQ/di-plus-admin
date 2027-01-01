import { describe, expect, it } from 'vitest';
import { access, changes, display, isWorkbook, option, stageWorkbook, valid } from '/@/components/business/material/gallery/rules';
import type { Gallery } from '/@/api/business/material/gallery/gallery-model';

const user = (remove: string[] = []) => ({
  permissionsReady: true,
  hasPermission: (code: string) => !remove.includes(code),
  canViewField: (resource: string, field: string) => !remove.includes(resource + '.' + field),
  canEditField: (resource: string, field: string) => !remove.includes(resource + '.write.' + field),
});
const gallery: Gallery = { id: '9007199254740993', version: 2, categoryId: '41', categoryLabel: 'A · 织物',
  name: '平纹', status: 'DRAFT', picture: true };
const a: Gallery = { id: '41', version: 2, name: '织物', code: 'A' };
const b: Gallery = { id: '42', version: 3, name: '织物', code: 'B' };

describe('材质分类、图册和受保护原件', () => {
  it('同名来源按原始字符串主键及版本回读', () => {
    expect(option('41', a, 2)?.label).toBe('A · 织物');
    expect(option('42', b, 3)?.label).toBe('B · 织物');
    expect(option('41', b)).toBeUndefined();
    expect(option('41', a, 1)).toBeUndefined();
    expect(option('41', { ...a, code: undefined })).toBeUndefined();
    expect(valid(gallery)).toBe(true);
    expect(valid({ id: '0', version: 0 })).toBe(false);
    expect(valid({ id: '12', version: -1 })).toBe(false);
  });
  it('分类或图片查看撤权时不通过原有键补出关联', () => {
    for (const key of ['materialGallery.categoryId', 'material:galleryCategory:query', 'materialGalleryCategory.name', 'materialGalleryCategory.code']) {
      const rights = access(false, user([key]));
      expect(rights.relation()).toBe(false);
      expect(rights.add()).toBe(false);
      expect(rights.permitted('update', gallery)).toBe(false);
    }
    expect(display({ ...gallery, categoryLabel: undefined }, 'categoryId')).toBe('—');
    expect(display({ ...gallery, approvedByName: undefined }, 'approvedBy')).toBe('—');
    expect(display({ sortOrder: 0 }, 'sortOrder')).toBe('0');
    for (const key of ['materialGallery.picture', 'support:file:upload', 'materialGalleryCreate.write.picture']) {
      expect(access(false, user([key])).write('picture')).toBe(false);
    }
  });
  it('移类权限独立，隐藏字段与未修改的原件不随表单回传', () => {
    const can = access(false, user(['material:gallery:move', 'materialGallery.remark']));
    const patch = changes(false, { name: ' 平纹 ', categoryId: '42', picture: true, remark: '不可写' }, gallery,
      key => can.write(key, gallery), option('42', b));
    expect(patch).toEqual({});
    const all = access(false, user());
    expect(changes(false, { name: '平纹', categoryId: '42', picture: null }, gallery, key => all.write(key, gallery), option('42', b)))
      .toEqual({ categoryId: '42', categoryVersion: 3, picture: null });
    expect(changes(false, { name: '平纹', categoryId: '42', picture: '2001' }, gallery, key => all.write(key, gallery), option('41', a)))
      .toEqual({ picture: '2001' });
  });
  it('新增分类自动编号、上级移至根层和空备注均保持明确语义', () => {
    const all = access(true, user());
    expect(changes(true, { name: '  织物  ', sortOrder: 0 }, undefined, key => all.write(key))).toEqual({ name: '织物', sortOrder: 0 });
    const old = { ...b, parentId: '41', remark: '说明' };
    expect(changes(true, { name: b.name, code: b.code, remark: '' }, old, key => all.write(key, old))).toEqual({ parentId: null, remark: '' });
  });
  it('已审核状态和低权操作不会借编辑入口修改图片或执行审核', () => {
    const all = access(false, user());
    const approved: Gallery = { ...gallery, status: 'APPROVED' };
    expect(all.permitted('approve', gallery)).toBe(true);
    expect(all.permitted('unapprove', approved)).toBe(true);
    expect(all.permitted('approve', approved)).toBe(false);
    expect(all.permitted('delete', approved)).toBe(false);
    expect(all.write('picture', approved)).toBe(false);
    expect(access(false, user(['material:gallery:approve'])).permitted('approve', gallery)).toBe(false);
    expect(access(false, user(['materialGallery.status'])).permitted('update', gallery)).toBe(false);
    expect(access(false, user(['materialGalleryCreate.write.name'])).add()).toBe(false);
  });
});

describe('材质原件及分类模板', () => {
  it('仅按本次真实原档、版本、存在标记和受权格式识别工作簿', () => {
    expect(isWorkbook({ ...gallery, pictureType: 'xlsx' })).toBe(true);
    expect(isWorkbook({ ...gallery, pictureType: 'xls' })).toBe(true);
    expect(isWorkbook({ ...gallery, picture: false, pictureType: 'xlsx' })).toBe(false);
    expect(isWorkbook({ ...gallery, version: undefined, pictureType: 'xlsx' })).toBe(false);
    expect(isWorkbook({ ...gallery, pictureType: 'jpg' })).toBe(false);
    expect(isWorkbook({ ...gallery, pictureType: undefined, name: 'demo.xlsx' })).toBe(false);
    expect(isWorkbook(null)).toBe(false);
  });
  it('暂存工作簿等待绑定，不能交给图片地址预览；扩展名须匹配完整后缀', () => {
    expect(stageWorkbook('分类.演示.XLSX')).toBe(true);
    expect(stageWorkbook('演示.xls')).toBe(true);
    expect(stageWorkbook('演示.xls.png')).toBe(false);
    expect(stageWorkbook('演示.xlsm')).toBe(false);
    expect(stageWorkbook()).toBe(false);
  });
  it('工作簿和图片显示不同入口，不借名称或图片标记导出原件内容', () => {
    expect(display({ ...gallery, pictureType: 'xlsx' }, 'picture')).toBe('预览 Excel');
    expect(display({ ...gallery, pictureType: 'png' }, 'picture')).toBe('查看图片');
    expect(display({ ...gallery, picture: false }, 'picture')).toBe('—');
    expect(access(false, user(['materialGallery.picture'])).view('picture')).toBe(false);
    expect(access(true, user(['materialGalleryCategory.picture'])).view('picture')).toBe(false);
  });
});
