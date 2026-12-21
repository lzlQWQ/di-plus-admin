import { createRenderer, ssrContextKey, type Component } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BasicForm from '../code-generator-table-config-form-basic.vue';
import InsertAndUpdateForm from '../code-generator-table-config-form-insert-and-update.vue';
import TableFieldForm from '../code-generator-table-config-form-table-field.vue';
import constants from '/@/constants';
import { CODE_FRONT_COMPONENT_ENUM } from '/@/constants/support/code-generator-const';

vi.mock('ant-design-vue', () => ({ message: { error: vi.fn() }, theme: { useToken: () => ({ token: {} }) } }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: { render: () => null } }));

// 只运行真实组件的数据初始化和取值方法，不依赖浏览器或业务接口。
const renderer = createRenderer({
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText() {},
  setElementText() {},
  patchProp() {},
  parentNode: () => null,
  nextSibling: () => null,
  insert() {},
  remove() {},
});

const unmounts: (() => void)[] = [];
afterEach(() => unmounts.splice(0).forEach((unmount) => unmount()));

function mount<T>(component: Component): T {
  const app = renderer.createApp({ ...component, render: () => null });
  app.provide(ssrContextKey, { modules: new Set() });
  app.provide('tableInfo', { tableName: 'product_brand', tableComment: '商品品牌', createTime: '2026-11-02 10:00:00' });
  const instance = app.mount({});
  unmounts.push(() => app.unmount());
  return instance as unknown as T;
}

interface FieldConfig {
  columnName: string;
  requiredFlag?: boolean;
  insertFlag?: boolean;
  updateFlag?: boolean;
  showFlag?: boolean;
  frontComponent?: string;
}

interface FieldForm {
  setData: (columns: typeof tableColumns, config: Record<string, unknown>) => void;
  getFieldsForm: () => { fieldList: FieldConfig[] };
  getTaleFieldsForm: () => FieldConfig[];
}

const systemColumns = ['id', 'deleted', 'create_by', 'create_time', 'update_by', 'update_time'];
const tableColumns = [...systemColumns, 'brand_name', 'remark', 'extra_json'].map((columnName) => ({
  columnName,
  columnComment: columnName,
  dataType: columnName === 'extra_json' ? 'json' : 'varchar',
  nullableFlag: columnName === 'remark',
}));

describe('代码生成器默认配置', () => {
  it('表单默认宽度为 80%，已有配置仍保留明确设置的宽度', () => {
    const form = mount<FieldForm>(InsertAndUpdateForm);
    form.setData(tableColumns, {});
    expect(form.getFieldsForm()).toMatchObject({ width: 80 });
    form.setData(tableColumns, { insertAndUpdate: { width: 65 } });
    expect(form.getFieldsForm()).toMatchObject({ width: 65 });
    form.setData(tableColumns, {});
    expect(form.getFieldsForm()).toMatchObject({ width: 80 });
  });

  it('新配置模块名留空，Java 类名和包名仍按原规则填写', () => {
    const form = mount<{
      setData: (config: Record<string, unknown>) => void;
      getBasicForm: () => Record<string, unknown>;
    }>(BasicForm);
    expect(form.getBasicForm().moduleName).toBeUndefined();
    form.setData({});
    expect(form.getBasicForm()).toMatchObject({
      moduleName: undefined,
      javaClassName: 'ProductBrand',
      javaPackageName: 'com.diluxue.diplus.boot.module.business',
    });
    form.setData({ basic: { moduleName: 'product', javaClassName: 'Brand' } });
    expect(form.getBasicForm()).toMatchObject({ moduleName: 'product', javaClassName: 'Brand' });
    form.setData({});
    expect(form.getBasicForm().moduleName).toBeUndefined();
    form.setData({ basic: { moduleName: 'old_brand' } });
    expect(form.getBasicForm()).toMatchObject({ moduleName: undefined, javaClassName: 'OldBrand' });
  });

  it('普通非空字段默认勾选必填、新增和修改，系统字段、可空字段及 JSON 字段默认不勾选', () => {
    const form = mount<FieldForm>(InsertAndUpdateForm);
    form.setData(tableColumns, {});
    const fields = form.getFieldsForm().fieldList;
    for (const columnName of [...systemColumns, 'extra_json', 'remark']) {
      expect(fields.find((field) => field.columnName === columnName)).toMatchObject({ requiredFlag: false, insertFlag: false, updateFlag: false });
    }
    expect(fields.find((field) => field.columnName === 'brand_name')).toMatchObject({ requiredFlag: true, insertFlag: true, updateFlag: true });
  });

  it('已有配置新增普通非空字段时，同时默认勾选新增和修改', () => {
    const form = mount<FieldForm>(InsertAndUpdateForm);
    form.setData(tableColumns, { insertAndUpdate: { fieldList: [{ columnName: 'remark', insertFlag: true, updateFlag: false }] } });
    expect(form.getFieldsForm().fieldList.find((field) => field.columnName === 'brand_name')).toMatchObject({ insertFlag: true, updateFlag: true });
    expect(form.getFieldsForm().fieldList.find((field) => field.columnName === 'remark')).toMatchObject({ insertFlag: true, updateFlag: false });
  });

  it('图片上传选项注册到枚举入口，保存及回填保留所选组件', () => {
    expect(CODE_FRONT_COMPONENT_ENUM.IMAGE_UPLOAD).toEqual({ value: 'ImageUpload', desc: '图片上传' });
    expect(constants.CODE_FRONT_COMPONENT_ENUM).toBe(CODE_FRONT_COMPONENT_ENUM);
    const form = mount<FieldForm>(InsertAndUpdateForm);
    const imageField = { columnName: 'brand_name', requiredFlag: false, insertFlag: true, updateFlag: true, frontComponent: 'ImageUpload' };
    form.setData(tableColumns, { insertAndUpdate: { fieldList: [imageField] } });
    expect(form.getFieldsForm().fieldList.find((field) => field.columnName === 'brand_name')).toEqual(imageField);
  });

  it('新增和修改保留已保存的勾选，新字段使用默认值', () => {
    const form = mount<FieldForm>(InsertAndUpdateForm);
    const savedFields = [
      ...systemColumns.map((columnName) => ({ columnName, requiredFlag: true, insertFlag: true, updateFlag: true })),
      { columnName: 'brand_name', requiredFlag: false, insertFlag: false, updateFlag: false },
    ];
    form.setData(tableColumns, { insertAndUpdate: { fieldList: savedFields } });
    expect(form.getFieldsForm().fieldList.slice(0, savedFields.length)).toMatchObject(savedFields);
    expect(form.getFieldsForm().fieldList.find((field) => field.columnName === 'extra_json')).toMatchObject({
      requiredFlag: false,
      insertFlag: false,
    });
    form.setData(tableColumns, {});
    expect(form.getFieldsForm().fieldList[0]).toMatchObject({ requiredFlag: false, insertFlag: false, updateFlag: false });
  });

  it('列表仅默认隐藏 id 和 deleted，其他字段默认显示', () => {
    const form = mount<FieldForm>(TableFieldForm);
    form.setData(tableColumns, {});
    expect(form.getTaleFieldsForm().map((field) => [field.columnName, field.showFlag])).toEqual(
      tableColumns.map((column) => [column.columnName, !['id', 'deleted'].includes(column.columnName)])
    );
  });

  it('列表保留已保存的显示选择，新字段使用默认值', () => {
    const form = mount<FieldForm>(TableFieldForm);
    const savedFields = [
      { columnName: 'id', showFlag: true },
      { columnName: 'deleted', showFlag: true },
      { columnName: 'brand_name', showFlag: false },
    ];
    form.setData(tableColumns, { tableFields: savedFields });
    for (const field of savedFields) {
      expect(form.getTaleFieldsForm().find((item) => item.columnName === field.columnName)).toMatchObject(field);
    }
    expect(form.getTaleFieldsForm().find((field) => field.columnName === 'create_by')?.showFlag).toBe(true);
    form.setData(tableColumns, {});
    expect(form.getTaleFieldsForm()[0].showFlag).toBe(false);
  });
});
