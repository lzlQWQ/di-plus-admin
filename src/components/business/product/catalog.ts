import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
import { message, Modal, type FormInstance } from 'ant-design-vue';
import { productBrandApi } from '/@/api/business/product/brand/brand-api';
import { productCategoryApi } from '/@/api/business/product/category/category-api';
import { productColorApi, productColorCategoryApi } from '/@/api/business/product/color/color-api';
import { productSizeApi, productSizeGroupApi } from '/@/api/business/product/size-group/size-group-api';
import { productStyleApi } from '/@/api/business/product/style/style-api';
import type { ProductCategoryVO } from '/@/api/business/product/category/category-model';
import type { ProductStyleVO } from '/@/api/business/product/style/style-model';
import type { ProductBrandVO } from '/@/api/business/product/brand/brand-model';
import type { ProductColorCategoryVO, ProductColorVO } from '/@/api/business/product/color/color-model';
import type { ProductSizeGroupVO, ProductSizeVO } from '/@/api/business/product/size-group/size-group-model';
import { errorReporter } from '/@/lib/error-reporter';
import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import { PAGE_SIZE } from '/@/constants/common-const';
import type { Id } from '/@/types/id';
import './catalog.less';

// 共享读写流程，不向其他档案复制接口授权。表单仅使用自身声明的可编辑字段。
const catalog = {
  productCategory: { api: productCategoryApi, permission: 'category', title: '款号分类' },
  productStyle: { api: productStyleApi, permission: 'style', title: '款式风格' },
  productBrand: { api: productBrandApi, permission: 'brand', title: '品牌' },
  productColorCategory: { api: productColorCategoryApi, permission: 'color', title: '颜色分类' },
  productColor: { api: productColorApi, permission: 'color', title: '颜色' },
  productSizeGroup: { api: productSizeGroupApi, permission: 'sizeGroup', title: '尺码组' },
  productSize: { api: productSizeApi, permission: 'sizeGroup', title: '尺码' },
};
export type CatalogResource = keyof typeof catalog;
export type CatalogRow = ProductCategoryVO &
  ProductStyleVO &
  ProductBrandVO &
  ProductColorCategoryVO &
  ProductColorVO &
  ProductSizeGroupVO &
  ProductSizeVO;
type Field = keyof CatalogRow;
type Values = Partial<CatalogRow>;
export interface FieldSpec {
  key: Field;
  title: string;
  required?: boolean;
  move?: boolean;
}
export type CatalogColumn = { title: string; dataIndex: Field | 'operate'; width: number; fixed?: 'right'; ellipsis?: boolean };
export const translations = [
  { title: '繁体中文名', key: 'nameTw', width: 150 },
  { title: '英文名', key: 'nameEn', width: 150 },
  { title: '越南语名', key: 'nameVi', width: 150 },
  { title: '日文名', key: 'nameJa', width: 150 },
] as const;
export const translationColumns: CatalogColumn[] = translations.map(({ key, title, width }) => ({ dataIndex: key, title, width }));

export function useCatalogAccess(resource: CatalogResource) {
  const user = useUserStore();
  const { permission, api, title } = catalog[resource];
  const can = (action: string) => user.hasPermission(`product:${permission}:${action}`);
  const view = (key: Field) => user.canViewField(resource, key);
  const edit = (key: Field) => user.canEditField(resource, key);
  function label(row: CatalogRow) {
    return [view('code') && row.code, view('name') && row.name].filter(Boolean).join(' · ') || row.id;
  }
  return { user, can, view, edit, label, api, title };
}

export function useCatalogTable(resource: CatalogResource, baseColumns: CatalogColumn[], tree = false) {
  const { user, can, view, edit, label, api } = useCatalogAccess(resource);
  const query = reactive<{
    pageNum: number;
    pageSize: number;
    keyword?: string;
    categoryId?: Id;
    groupId?: Id;
    approvedFlag?: boolean;
    disabledFlag?: boolean;
    commonFlag?: boolean;
  }>({ pageNum: 1, pageSize: PAGE_SIZE });
  const loading = ref(false);
  const failed = ref(false);
  const rows = shallowRef<CatalogRow[]>([]);
  const total = ref(0);
  let sequence = 0;
  const session = captureSession();
  let mounted = true;
  const current = () => mounted && isCurrentSession(session) && can('query');
  onBeforeUnmount(() => {
    mounted = false;
  });
  const allowed = computed(() => {
    const all: CatalogColumn[] = [
      ...baseColumns,
      { title: '创建人 ID', dataIndex: 'createBy', width: 205 },
      { title: '创建时间', dataIndex: 'createTime', width: 180 },
      { title: '更新人 ID', dataIndex: 'updateBy', width: 205 },
      { title: '更新时间', dataIndex: 'updateTime', width: 180 },
    ];
    const visible = all.filter(({ dataIndex }) => dataIndex !== 'operate' && view(dataIndex));
    if (!visible.length) visible.push({ title: 'ID', dataIndex: 'id', width: 210 });
    if (
      (resource === 'productSizeGroup' && user.canViewField('productSize', 'groupId')) ||
      can('update') ||
      can('delete') ||
      (can('add') && tree && edit('parentId')) ||
      (resource === 'productColor' && can('approve') && edit('approvedFlag'))
    ) {
      const actions = baseColumns.find((c) => c.dataIndex === 'operate');
      if (actions) visible.push(actions);
    }
    return visible;
  });
  const columns = ref<CatalogColumn[]>([]);
  const signature = computed(() => allowed.value.map((c) => c.dataIndex).join(','));
  watch(
    signature,
    () => {
      columns.value = [...allowed.value];
    },
    { immediate: true }
  );
  function changeColumns(order: CatalogColumn[]) {
    columns.value = order.filter((c) => allowed.value.some((a) => a.dataIndex === c.dataIndex));
  }
  async function refresh() {
    if (!current()) return;
    const request = ++sequence;
    loading.value = true;
    failed.value = false;
    try {
      if (tree) {
        const response = await api.queryList({ keyword: query.keyword });
        if (request !== sequence || !current()) return;
        rows.value = response.data;
        total.value = response.data.length;
      } else {
        const { data } = await api.queryPage({ ...query });
        if (request !== sequence || !current()) return;
        total.value = data.total;
        const last = Math.max(1, Math.ceil(data.total / query.pageSize));
        if (query.pageNum > last) {
          query.pageNum = last;
          return await refresh();
        }
        rows.value = data.list;
      }
    } catch (e) {
      if (request === sequence && current() && !isStaleSessionError(e)) {
        failed.value = true;
        rows.value = [];
        errorReporter.captureError(e);
      }
    } finally {
      if (request === sequence) loading.value = false;
    }
  }
  function search() {
    query.pageNum = 1;
    void refresh();
  }
  function reset() {
    query.keyword = undefined;
    query.disabledFlag = undefined;
    query.approvedFlag = undefined;
    query.commonFlag = undefined;
    search();
  }
  const busy = ref(false);
  async function perform(row: CatalogRow, action: 'disabled' | 'approve' | 'delete' | 'up' | 'down') {
    if (!current() || busy.value || !rows.value.some((item) => item.id === row.id && item.version === row.version)) return;
    const { id, version } = row;
    busy.value = true;
    try {
      if (action === 'delete' && can('delete')) await api.delete({ id, version });
      else if (action === 'disabled' && can('disabled') && edit('disabledFlag') && typeof row.disabledFlag === 'boolean' && 'updateDisabled' in api) {
        await api.updateDisabled({ id, version, disabledFlag: !row.disabledFlag });
      } else if (action === 'approve' && can('approve') && edit('approvedFlag') && typeof row.approvedFlag === 'boolean' && 'updateApproval' in api) {
        await api.updateApproval({ id, version, approvedFlag: !row.approvedFlag });
      } else if ((action === 'up' || action === 'down') && can('update') && edit('sortOrder') && 'updatePosition' in api) {
        await api.updatePosition({ id, version, direction: action });
      } else return;
      if (!current()) return;
      message.success(action === 'delete' ? '删除成功' : '更新成功');
      await refresh();
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || [30002, 30004, 30005, 30038].includes(code)) await refresh();
    } finally {
      busy.value = false;
    }
  }
  function confirm(row: CatalogRow, action: 'delete' | 'approve') {
    if (!current() || busy.value) return;
    const verb = action === 'delete' ? '删除' : row.approvedFlag ? '撤销审核' : '审核';
    Modal.confirm({
      title: `确定${verb}「${label(row)}」？`,
      okText: verb,
      okType: action === 'delete' ? 'danger' : 'primary',
      cancelText: '取消',
      onOk: () => perform(row, action),
    });
  }
  return {
    query,
    loading,
    failed,
    rows,
    total,
    refresh,
    search,
    reset,
    busy,
    confirm,
    perform,
    columns,
    signature,
    changeColumns,
    can,
    view,
    edit,
    label,
    user,
  };
}

function normalize(input: CatalogRow[Field]) {
  return typeof input === 'string' ? input.trim() || null : input ?? null;
}

// 新增省略空选填值；编辑只有显式清空才发送 null，false 与 0 均为有效输入。
export function changes(fields: FieldSpec[], draft: Values, original: Values, writable: (field: FieldSpec) => boolean): Values {
  const result: Values = {};
  for (const field of fields) {
    if (!writable(field)) continue;
    const value = normalize(draft[field.key]);
    if (value !== normalize(original[field.key])) Object.assign(result, { [field.key]: value });
  }
  return result;
}

export function useCatalogEditor(resource: CatalogResource, fields: FieldSpec[], reload: () => void) {
  const { can, view, edit, api, title } = useCatalogAccess(resource);
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const saving = ref(false);
  const loading = ref(false);
  const draft = ref<Values>({});
  const original = shallowRef<Values>({});
  const session = captureSession();
  let epoch = 0;
  function close() {
    epoch++;
    open.value = false;
    loading.value = false;
    original.value = {};
    draft.value = {};
  }
  onBeforeUnmount(close);
  function canChange(field: FieldSpec) {
    if (!edit(field.key)) return false;
    if (!field.move || !original.value.id) return true;
    // 分类或组必填，但原关联可能因行级范围不可见，不能按空关联重设。
    if (field.required && !original.value[field.key]) return false;
    return can('move');
  }
  const writable = (key: Field) => fields.some((field) => field.key === key && canChange(field));
  const missing = () => fields.filter((f) => f.required && !edit(f.key)).map((f) => f.title);
  async function showModal(row?: CatalogRow, seed: Values = {}) {
    if (saving.value || !isCurrentSession(session) || !can(row ? 'update' : 'add')) return;
    if (!row && missing().length) {
      message.warning('缺少必填字段修改权限：' + missing().join('、'));
      return;
    }
    close();
    const request = epoch;
    open.value = true;
    loading.value = !!row;
    try {
      if (row) {
        if (!can('query')) return close();
        const { data } = await api.queryDetail(row.id);
        if (request !== epoch || !isCurrentSession(session)) return;
        if (data.id !== row.id || !can('update')) return close();
        if (resource === 'productColor' && 'approvedFlag' in data && data.approvedFlag) {
          message.warning('请先撤销审核再编辑颜色');
          return close();
        }
        original.value = data;
        draft.value = { ...data };
      } else {
        for (const field of fields) {
          if (canChange(field) && seed[field.key] !== undefined) Object.assign(draft.value, { [field.key]: seed[field.key] });
        }
      }
    } catch (error) {
      if (request === epoch && isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
        close();
      }
    } finally {
      if (request === epoch) loading.value = false;
    }
  }
  async function save() {
    if (!open.value || !formRef.value || saving.value || loading.value || !isCurrentSession(session)) return;
    const request = epoch;
    const { id, version } = original.value;
    saving.value = true;
    try {
      await formRef.value.validateFields();
      if (request !== epoch || !isCurrentSession(session) || !can(id ? 'update' : 'add') || (!id && missing().length)) return;
      const body = changes(fields, draft.value, original.value, canChange);
      if (id && version !== undefined) {
        if (!Object.keys(body).length) {
          message.info('没有需要保存的修改');
          return;
        }
        await api.update({ id, version, ...body });
      } else if (!id) await api.create(body);
      else throw new Error('编辑数据没有版本号，请刷新后再操作');
      if (request !== epoch || !isCurrentSession(session)) return;
      message.success('保存成功');
      close();
      reload();
    } catch (error) {
      if (
        request !== epoch ||
        !isCurrentSession(session) ||
        isStaleSessionError(error) ||
        (error && typeof error === 'object' && 'errorFields' in error)
      )
        return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004 || code === 30038 || (id && (code === 30002 || code === 30005))) {
        close();
        reload();
      }
    } finally {
      saving.value = false;
    }
  }
  return { formRef, open, saving, loading, title, draft, original, writable, view, save, showModal, close };
}

// 关联名称只取本次查询可见的档案；停用记录仍能回显，不能用仅含启用项的下拉替代。
export function useCatalogNames(sourceResource: 'productColorCategory' | 'productSizeGroup', visible: () => boolean, refresh: () => Promise<void>) {
  const source = useCatalogAccess(sourceResource);
  const names = ref(new Map<Id, string>());
  const nameError = ref(false);
  const pickerKey = ref(0);
  let request = 0;
  onBeforeUnmount(() => {
    request++;
  });
  async function refreshNames() {
    if (!source.can('query') || !visible()) return;
    const session = captureSession();
    const seq = ++request;
    try {
      const { data } = await source.api.queryList();
      if (!isCurrentSession(session) || seq !== request || !visible()) return;
      names.value = new Map(data.map((row) => [row.id, source.label(row)]));
      nameError.value = false;
    } catch (error) {
      if (seq !== request || !isCurrentSession(session) || isStaleSessionError(error)) return;
      names.value.clear();
      nameError.value = true;
      errorReporter.captureError(error);
    }
  }
  function reload() {
    pickerKey.value++;
    void refreshNames();
    void refresh();
  }
  return { names, nameError, pickerKey, reload };
}
