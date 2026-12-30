<!--
  加工厂档案左侧加工类型维护与筛选组件（固定操作专管加工类型接口）

  @author lzl
  @since 2026-12-23
-->
<template>
  <div v-if="can('query')" class="partner-factory-type">
    <div class="partner-factory-type__header">
      <a-input
        v-model:value.trim="keyword"
        allow-clear
        :disabled="disabled || loading"
        placeholder="搜索加工类型"
      />
      <div class="partner-factory-type__actions">
        <a-button v-if="can('create')" type="primary" :disabled="disabled || busy || loading" @click="openCreate">
          <template #icon><PlusOutlined /></template>
          新建
        </a-button>
        <a-button :disabled="disabled || busy || loading" @click="refresh">
          <template #icon><ReloadOutlined /></template>
          刷新
        </a-button>
        <a-button v-if="currentSelectedId" :disabled="disabled || busy" @click="clearSelection">全部</a-button>
      </div>
    </div>

    <div v-if="hasItemActions" class="partner-factory-type__item-actions">
      <a-button v-if="can('update')" :disabled="disabled || busy" @click="openEdit">编辑</a-button>
      <a-button v-if="can('delete')" danger :disabled="disabled || busy" @click="handleDelete">删除</a-button>
    </div>

    <div class="partner-factory-type__body">
      <a-alert v-if="failed" type="error" show-icon message="加工类型加载失败，请刷新重试" />
      <a-spin v-else :spinning="loading">
        <a-list
          v-if="filteredItems.length"
          size="small"
          bordered
          :data-source="filteredItems"
        >
          <template #renderItem="{ item }">
            <a-list-item
              class="partner-factory-type__row"
              :class="{ 'is-selected': currentSelectedId === item.id }"
              @click="selectItem(item)"
            >
              <span class="partner-factory-type__label">{{ formatItemLabel(item) }}</span>
              <span v-if="view('sortOrder') && item.sortOrder !== undefined && item.sortOrder !== null" class="partner-factory-type__order">
                #{{ item.sortOrder }}
              </span>
            </a-list-item>
          </template>
        </a-list>
        <a-empty v-else description="暂无加工类型" />
      </a-spin>
    </div>

    <a-modal
      :open="modalOpen"
      :title="savedLocked ? '加工类型已保存' : editingItem ? (hasWritableField ? '编辑加工类型' : '加工类型详情') : '新增加工类型'"
      :mask-closable="false"
      :closable="!saving"
      :keyboard="!saving"
      @cancel="closeModal"
    >
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon class="partner-factory-type__alert" />
      <a-form ref="formRef" :model="draft" layout="vertical" :disabled="saving">
        <a-form-item
          v-if="view('name')"
          label="加工类型名称"
          name="name"
          :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写加工类型名称' }] : []"
        >
          <a-input
            v-model:value="draft.name"
            :disabled="saving || !writable('name')"
            :maxlength="100"
            allow-clear
            :placeholder="!writable('name') ? '—' : '请输入加工类型名称'"
          />
          <div v-if="!edit('name')" class="field-readonly-tip">【无修改权限】</div>
        </a-form-item>

        <a-form-item
          v-if="view('sortOrder')"
          label="排序号"
          name="sortOrder"
          :rules="editingItem && writable('sortOrder') ? [{ required: true, message: '请填写排序号' }] : []"
        >
          <a-input-number
            v-model:value="draft.sortOrder"
            :disabled="saving || !writable('sortOrder')"
            :min="0"
            :max="2147483647"
            :precision="0"
            :placeholder="!writable('sortOrder') ? '—' : '默认为 0，越小越靠前'"
            style="width: 100%"
          />
          <div v-if="!edit('sortOrder')" class="field-readonly-tip">【无修改权限】</div>
        </a-form-item>

        <a-form-item v-if="view('remark')" label="备注" name="remark">
          <a-textarea
            v-model:value="draft.remark"
            :disabled="saving || !writable('remark')"
            :maxlength="500"
            :rows="3"
            show-count
            :placeholder="!writable('remark') ? '—' : '请输入备注'"
          />
          <div v-if="!edit('remark')" class="field-readonly-tip">【无修改权限】</div>
        </a-form-item>
      </a-form>

      <template #footer>
        <a-space style="display: flex; justify-content: flex-start">
          <a-button :disabled="saving" @click="closeModal">{{ editingItem || savedLocked ? '关闭' : '取消' }}</a-button>
          <a-button
            v-if="hasWritableField"
            type="primary"
            :loading="saving"
            :disabled="!!blocked"
            @click="saveType"
          >
            保存
          </a-button>
        </a-space>
      </template>
    </a-modal>
  </div>
  <a-empty v-else description="无加工类型查询权限" />
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { Modal, message, type FormInstance } from 'ant-design-vue';
  import { PlusOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { categoryApi } from '/@/api/business/partner/category/category-api';
  import type {
    PartnerFactoryTypeAddDTO,
    PartnerFactoryTypeDeleteDTO,
    PartnerFactoryTypeUpdateDTO,
    PartnerFactoryTypeVO,
  } from '/@/api/business/partner/category/category-model';

  const RESOURCE_CODE = 'partnerFactoryType';

  const props = withDefaults(
    defineProps<{
      selectedId?: Id | null;
      disabled?: boolean;
    }>(),
    {
      selectedId: null,
      disabled: false,
    }
  );

  const emit = defineEmits<{
    'update:selectedId': [id: Id | null];
    select: [payload: { id: Id | null; item: PartnerFactoryTypeVO | null }];
    refresh: [items: PartnerFactoryTypeVO[]];
  }>();

  const userStore = useUserStore();
  const items = shallowRef<PartnerFactoryTypeVO[]>([]);
  const keyword = ref('');
  const loading = ref(false);
  const failed = ref(false);
  const busy = ref(false);
  const internalSelectedId = ref<Id | null>(props.selectedId ?? null);

  const modalOpen = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const savedLocked = ref(false);
  const formRef = ref<FormInstance>();
  const editingItem = shallowRef<PartnerFactoryTypeVO | null>(null);
  const draft = ref<Partial<PartnerFactoryTypeVO>>({});

  let session = captureSession();
  let mounted = true;
  let loadSeq = 0;

  onBeforeUnmount(() => {
    mounted = false;
  });

  watch(
    () => props.selectedId,
    (nextVal) => {
      internalSelectedId.value = nextVal ?? null;
    }
  );

  const currentSelectedId = computed(() => internalSelectedId.value);
  const can = (action: string) => userStore.hasPermission(`partner:factoryType:${action}`);
  watch(() => [userStore.loginStamp, userStore.permissionVersion] as const, () => {
    modalOpen.value = false;
    editingItem.value = null;
    draft.value = {};
    items.value = [];
    if (can('query')) void refresh();
  });
  const view = (field: keyof PartnerFactoryTypeVO) => userStore.canViewField(RESOURCE_CODE, field);
  const edit = (field: keyof PartnerFactoryTypeVO) => userStore.canEditField(RESOURCE_CODE, field);

  const selectedItem = computed(() => items.value.find((item) => item.id === currentSelectedId.value) ?? null);
  const hasItemActions = computed(() => Boolean(selectedItem.value && (can('update') || can('delete'))));

  function formatItemLabel(item: PartnerFactoryTypeVO): string {
    if (view('name') && item.name) {
      return item.name;
    }
    return item.id;
  }

  const filteredItems = computed(() => {
    if (!keyword.value) return items.value;
    const term = keyword.value.toLowerCase();
    return items.value.filter((item) => {
      if (view('name') && (item.name || '').toLowerCase().includes(term)) return true;
      return item.id.toLowerCase().includes(term);
    });
  });

  function emitSelection(id: Id | null) {
    internalSelectedId.value = id;
    const found = id ? items.value.find((item) => item.id === id) ?? null : null;
    emit('update:selectedId', found ? found.id : null);
    emit('select', { id: found ? found.id : null, item: found });
  }

  function selectItem(item: PartnerFactoryTypeVO) {
    if (props.disabled || busy.value) return;
    emitSelection(currentSelectedId.value === item.id ? null : item.id);
  }

  function clearSelection() {
    emitSelection(null);
  }

  const writable = (field: 'name' | 'sortOrder' | 'remark') => {
    if (blocked.value) return false;
    const action = editingItem.value ? 'update' : 'create';
    return can(action) && edit(field);
  };

  const hasWritableField = computed(() => (['name', 'sortOrder', 'remark'] as const).some((field) => writable(field)));

  function normalizeText(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length ? trimmed : null;
  }

  function buildVisibleOriginals(item: PartnerFactoryTypeVO): Pick<PartnerFactoryTypeDeleteDTO, 'originalName' | 'originalSortOrder' | 'originalRemark'> {
    const originals: Pick<PartnerFactoryTypeDeleteDTO, 'originalName' | 'originalSortOrder' | 'originalRemark'> = {};
    if (view('name')) {
      originals.originalName = item.name ?? null;
    }
    if (view('sortOrder')) {
      originals.originalSortOrder = item.sortOrder ?? null;
    }
    if (view('remark')) {
      originals.originalRemark = item.remark ?? null;
    }
    return originals;
  }

  async function refresh(): Promise<void> {
    if (!can('query')) return;
    session = captureSession();
    const seq = ++loadSeq;
    loading.value = true;
    failed.value = false;
    try {
      const res = await categoryApi.queryTypes();
      if (!mounted || seq !== loadSeq || !isCurrentSession(session)) return;
      const nextItems = Array.isArray(res?.data) ? res.data : [];
      items.value = nextItems;
      if (currentSelectedId.value && !nextItems.some((item) => item.id === currentSelectedId.value)) {
        emitSelection(null);
      }
      emit('refresh', nextItems);
    } catch (error) {
      if (mounted && seq === loadSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        failed.value = true;
        items.value = [];
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === loadSeq) {
        loading.value = false;
      }
    }
  }

  function openCreate() {
    if (!can('create') || props.disabled || busy.value) return;
    if (!edit('name')) {
      message.warning('缺少必填字段修改权限：加工类型名称');
      return;
    }
    editingItem.value = null;
    blocked.value = '';
    savedLocked.value = false;
    draft.value = {
      name: '',
      sortOrder: 0,
      remark: '',
    };
    modalOpen.value = true;
  }

  function openEdit() {
    if (!can('update') || !selectedItem.value || props.disabled || busy.value) return;
    editingItem.value = { ...selectedItem.value };
    blocked.value = '';
    savedLocked.value = false;
    draft.value = { ...selectedItem.value };
    modalOpen.value = true;
  }

  function closeModal() {
    if (saving.value) return;
    modalOpen.value = false;
    editingItem.value = null;
    blocked.value = '';
    savedLocked.value = false;
    draft.value = {};
  }

  async function saveType() {
    if (!modalOpen.value || saving.value || blocked.value || !hasWritableField.value || !can('query')) return;
    const snapshot = captureSession();
    const target = editingItem.value;
    // 校验前置锁防止表单异步校验期间重复点击
    saving.value = true;
    try {
      await formRef.value?.validateFields();
      if (!mounted || !modalOpen.value || !isCurrentSession(snapshot) || !hasWritableField.value || !can('query')) return;

      let savedId: Id | undefined = target?.id;
      if (target) {
        const payload: PartnerFactoryTypeUpdateDTO = {
          id: target.id,
          ...buildVisibleOriginals(target),
        };
        let changed = false;
        if (writable('name')) {
          const nextName = normalizeText(draft.value.name);
          if (nextName !== normalizeText(target.name)) {
            payload.name = nextName;
            changed = true;
          }
        }
        if (writable('sortOrder')) {
          const nextOrder = typeof draft.value.sortOrder === 'number' ? draft.value.sortOrder : null;
          if (nextOrder !== (target.sortOrder ?? null)) {
            payload.sortOrder = nextOrder;
            changed = true;
          }
        }
        if (writable('remark')) {
          const nextRemark = normalizeText(draft.value.remark);
          if (nextRemark !== normalizeText(target.remark)) {
            payload.remark = nextRemark;
            changed = true;
          }
        }
        if (!changed) {
          message.info('没有需要保存的修改');
          return;
        }
        await categoryApi.updateType(payload);
      } else {
        const payload: PartnerFactoryTypeAddDTO = {};
        if (writable('name')) payload.name = normalizeText(draft.value.name);
        if (writable('sortOrder') && typeof draft.value.sortOrder === 'number') {
          payload.sortOrder = draft.value.sortOrder;
        }
        if (writable('remark')) {
          const remarkVal = normalizeText(draft.value.remark);
          if (remarkVal !== null) payload.remark = remarkVal;
        }
        const res = await categoryApi.createType(payload);
        savedId = res?.data;
      }

      if (!mounted || !modalOpen.value || !isCurrentSession(snapshot)) return;
      message.success('保存成功');
      await refresh();
      if (!mounted || !modalOpen.value || !isCurrentSession(snapshot)) return;
      const latest = items.value.find((item) => item.id === savedId);
      if (!can('query') || !latest || !savedId || failed.value) {
        savedLocked.value = true;
        blocked.value = '加工类型已保存，未能读取最新资料。请关闭窗口并刷新核对。';
        return;
      }
      editingItem.value = { ...latest };
      draft.value = { ...latest };
      if (currentSelectedId.value !== savedId) emitSelection(savedId);
    } catch (error) {
      if (
        !isCurrentSession(snapshot) ||
        isStaleSessionError(error) ||
        (error && typeof error === 'object' && 'errorFields' in error)
      ) {
        return;
      }
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请关闭窗口并刷新核对后再操作';
      } else if (code === 30038) {
        blocked.value = '加工类型已发生变化，请关闭窗口并刷新核对后再操作';
      }
    } finally {
      saving.value = false;
    }
  }

  function handleDelete() {
    const target = selectedItem.value;
    if (!can('delete') || !target || props.disabled || busy.value) return;
    const snapshot = captureSession();
    Modal.confirm({
      title: '确认删除当前加工类型？',
      content: formatItemLabel(target),
      okText: '删除',
      cancelText: '取消',
      okType: 'danger',
      onOk: async () => {
        if (!isCurrentSession(snapshot)) return;
        busy.value = true;
        try {
          const payload: PartnerFactoryTypeDeleteDTO = {
            id: target.id,
            ...buildVisibleOriginals(target),
          };
          await categoryApi.deleteType(payload);
          if (isCurrentSession(snapshot)) {
            message.success('删除成功');
            clearSelection();
            await refresh();
          }
        } catch (error) {
          if (isCurrentSession(snapshot) && !isStaleSessionError(error)) {
            errorReporter.captureError(error);
          }
        } finally {
          busy.value = false;
        }
      },
    });
  }

  function getItems(): PartnerFactoryTypeVO[] {
    return items.value;
  }

  onMounted(refresh);

  defineExpose({ refresh, clearSelection, getItems });
</script>

<style scoped lang="less">
  .partner-factory-type {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .partner-factory-type__header {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .partner-factory-type__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .partner-factory-type__item-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px dashed var(--ant-color-border-secondary, #f0f0f0);
  }

  .partner-factory-type__body {
    flex: 1;
    min-height: 120px;
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--ant-color-border-secondary, #f0f0f0);
    overflow: auto;
  }

  .partner-factory-type__row {
    cursor: pointer;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 6px 10px;
    transition: background-color 0.2s;

    &.is-selected {
      background-color: var(--ant-control-item-bg-active, #e6f4ff);
      font-weight: 500;
    }
  }

  .partner-factory-type__label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .partner-factory-type__order {
    color: var(--ant-color-text-secondary, rgba(0, 0, 0, 0.45));
    font-size: 12px;
    margin-left: 8px;
    flex-shrink: 0;
  }

  .partner-factory-type__alert {
    margin-bottom: 12px;
  }

  .field-readonly-tip {
    color: var(--ant-color-error, #ff4d4f);
    font-size: 12px;
    line-height: 1.4;
    margin-top: 4px;
  }
</style>
