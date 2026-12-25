import { missingRequired, type Visible, type Values } from './page-design';
import type { Module } from './modules';
import { getRequest } from '/@/lib/axios';
import { h, reactive } from 'vue';
import { message, Modal } from 'ant-design-vue';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import FieldInput from './field-input.vue';

// 页面卸载、切换会话和重新发布时废弃旧定义，弹框只持有本次创建的值。
const sources = new Map<string, () => Visible[]>();
export function registerFields(module: Module, source: () => Visible[]) {
  sources.set(module, source);
  return () => {
    if (sources.get(module) === source) sources.delete(module);
  };
}
// 内嵌子档案可能未打开过设计器。进入新增流程时仍按本次会话查询授权定义。
const nested = new Set([
  'productColorCategory',
  'productSize',
  'processCategory',
  'basicLocation',
  'productSizePartCategory',
  'productCraftCategory',
  'productItemRoute',
]);
export function hasNewFields(module: string) {
  return nested.has(module) || !!sources.get(module)?.().length;
}
export async function withNewFields<T extends object>(module: string, input: T, caption = '新建 · 动态字段'): Promise<T> {
  const source = sources.get(module);
  const session = captureSession();
  let items = source?.();
  if (!source && nested.has(module)) {
    const { data } = (await getRequest('/admin/pageFields/' + module + '/extensions')) as unknown as {
      data: { fields: Visible[]; appearance: { formHidden: string[] } };
    };
    if (!isCurrentSession(session)) throw new Error('会话已变更，请重新打开页面');
    items = data.fields.filter((f) => f.create && !data.appearance.formHidden.includes(f.field.code));
  }
  if (!items?.length) return input;
  const values = reactive<Values>({});
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error('已取消保存，请核对后重新提交'));
    Modal.confirm({
      title: caption,
      width: 560,
      icon: null,
      okText: '确认保存',
      cancelText: '返回编辑',
      maskClosable: false,
      content: () =>
        h(
          'div',
          { style: 'display:grid;gap:14px;max-height:55vh;overflow:auto;padding:12px 4px' },
          items.map((f) =>
            h('label', { style: 'display:grid;gap:6px' }, [
              f.field.required ? '＊ ' + f.field.name : f.field.name,
              h(FieldInput, {
                item: f,
                value: values[f.field.code],
                style: 'width:100%',
                'onUpdate:value': (v: string[]) => {
                  values[f.field.code] = v;
                },
              }),
            ])
          )
        ),
      onCancel: abort,
      onOk(close: () => void) {
        if (!isCurrentSession(session) || sources.get(module) !== source) {
          abort();
          close();
          return;
        }
        const missing = missingRequired(items, values, {}, true);
        if (missing) {
          message.warning('请填写' + missing.field.name);
          return;
        }
        const extensions = Object.fromEntries(Object.entries(values).filter(([, v]) => v.length));
        resolve(Object.keys(extensions).length ? { ...input, extensions } : input);
        close();
      },
    });
  });
}
export async function addRowFields(module: string, rows?: { id?: unknown }[]) {
  if (!rows) return;
  for (const [i, row] of rows.entries()) {
    if (!row.id) rows[i] = await withNewFields(module, row, '第 ' + (i + 1) + ' 行 · 动态字段');
  }
}
