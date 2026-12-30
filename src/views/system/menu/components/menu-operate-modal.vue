<!--  * 菜单 表单弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :draft="form"
    :save-changes="writable ? () => onSubmit(false) : undefined"
    :title="form.id ? '菜单详情' : '新建菜单'"
    :navigation="form.id && navigation?.recordKey === form.id ? navigation : undefined"
    :open="visible"
    :busy="submitting"
    :dirty="dirty"
    @close="onClose"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="savedNotice || '保存未确认，请先核对列表，再关闭此窗口重新打开。'" />
    <a-form ref="formRef" :disabled="!writable || submitting" :labelCol="{ span: 5 }" :labelWrap="true" :model="form" :rules="rules">
      <a-form-item label="菜单类型" name="menuType">
        <a-radio-group :disabled="!writable || submitting" v-model:value="form.menuType" button-style="solid">
          <a-radio-button v-for="item in MENU_TYPE_ENUM" :key="item.value" :value="item.value"> {{ item.desc }} </a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item name="parentId" data-change-field="parentId" :label="form.menuType === MENU_TYPE_ENUM.CATALOG.value ? '上级目录' : '上级菜单'">
        <MenuTreeSelect :disabled="!writable || submitting || (!!form.id && form.menuType !== MENU_TYPE_ENUM.POINTS.value)" ref="parentMenuTreeSelect" v-model:value="form.parentId" />
      </a-form-item>
      <!--      目录 菜单 start   -->
      <template v-if="form.menuType === MENU_TYPE_ENUM.CATALOG.value || form.menuType === MENU_TYPE_ENUM.MENU.value">
        <a-form-item label="菜单编码" name="menuNo">
          <a-input :disabled="!writable || submitting" v-model:value="form.menuNo" :maxlength="50" placeholder="请输入菜单编码" />
        </a-form-item>
        <a-form-item label="菜单名称" name="menuName">
          <a-input :disabled="!writable || submitting" v-model:value="form.menuName" placeholder="请输入菜单名称" />
        </a-form-item>
        <a-form-item label="菜单图标" name="icon" data-change-field="icon">
          <IconSelect v-if="writable" @updateIcon="selectIcon">
            <template #iconSelect>
              <a-input :disabled="!writable || submitting" v-model:value="form.icon" placeholder="请输入菜单图标" style="width: 200px" />
              <component v-if="form.icon" :is="($antIcons as Record<string, unknown>)[form.icon]" class="margin-left15" style="font-size: 20px" />
            </template>
          </IconSelect>
          <a-input v-else :value="form.icon" disabled />
        </a-form-item>
        <a-form-item v-if="form.menuType === MENU_TYPE_ENUM.MENU.value" label="路由地址" name="path">
          <a-input :disabled="!writable || submitting" v-model:value="form.path" placeholder="请输入路由地址" />
        </a-form-item>
        <template v-if="form.menuType === MENU_TYPE_ENUM.MENU.value">
          <a-form-item v-if="form.frameFlag" label="外链地址" name="frameUrl">
            <a-input :disabled="!writable || submitting" v-model:value="form.frameUrl" placeholder="请输入外链地址" />
          </a-form-item>
          <a-form-item v-else label="组件地址" name="component" help="比如 菜单管理：/system/menu/list.vue">
            <a-input :disabled="!writable || submitting" v-model:value="form.component" placeholder="请输入组件地址 默认带有开头/@/views" />
          </a-form-item>
        </template>
        <a-form-item v-if="form.menuType === MENU_TYPE_ENUM.MENU.value" label="是否缓存" name="cacheFlag">
          <a-switch :disabled="!writable || submitting" v-model:checked="form.cacheFlag" checked-children="开启缓存" un-checked-children="不缓存" />
        </a-form-item>
        <a-form-item v-if="form.menuType === MENU_TYPE_ENUM.MENU.value" label="是否外链" name="frameFlag">
          <a-switch :disabled="!writable || submitting" v-model:checked="form.frameFlag" checked-children="是外链" un-checked-children="不是外链" />
        </a-form-item>
        <a-form-item label="显示状态" name="visibleFlag">
          <a-switch :disabled="!writable || submitting" v-model:checked="form.visibleFlag" checked-children="显示" un-checked-children="不显示" />
        </a-form-item>
        <a-form-item label="禁用状态" name="disabledFlag">
          <a-switch
            :disabled="!writable || submitting"
            v-model:checked="form.disabledFlag"
            :checkedValue="false"
            :unCheckedValue="true"
            checked-children="启用"
            un-checked-children="禁用"
          />
        </a-form-item>
      </template>
      <!--      目录 菜单 end   -->
      <!--      功能点 start   -->
      <template v-if="form.menuType === MENU_TYPE_ENUM.POINTS.value">
        <a-form-item label="功能点名称" name="menuName">
          <a-input :disabled="!writable || submitting" v-model:value="form.menuName" placeholder="请输入功能点名称" />
        </a-form-item>
        <a-form-item label="功能点关联菜单" name="contextMenuId" data-change-field="contextMenuId">
          <MenuTreeSelect :disabled="!writable || submitting" ref="contextMenuTreeSelect" v-model:value="form.contextMenuId" />
        </a-form-item>
        <a-form-item label="功能点状态" name="disabledFlag">
          <a-switch
            :disabled="!writable || submitting"
            v-model:checked="form.disabledFlag"
            :checkedValue="false"
            :unCheckedValue="true"
            checked-children="启用"
            un-checked-children="禁用"
          />
        </a-form-item>
        <a-form-item label="权限类型" name="permsType">
          <a-radio-group :disabled="!writable || submitting" v-model:value="form.permsType">
            <a-radio v-for="item in MENU_PERMS_TYPE_ENUM" :key="item.value" :value="item.value"> {{ item.desc }} </a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="前端权限" name="webPerms" help="用于前端按钮等功能的展示和隐藏，搭配v-privilege使用">
          <a-input :disabled="!writable || submitting" v-model:value="form.webPerms" placeholder="请输入前端权限" />
        </a-form-item>
        <a-form-item label="后端权限" name="apiPerms" help="后端@SaCheckPermission中的权限字符串，多个以英文逗号,分割">
          <a-input :disabled="!writable || submitting" v-model:value="form.apiPerms" placeholder="请输入后端权限" />
        </a-form-item>
      </template>
      <!--      功能点 end   -->
      <a-form-item v-if="form.menuType === MENU_TYPE_ENUM.POINTS.value" label="功能点顺序" name="sort" help="仅影响功能点的展示次序">
        <a-input-number :disabled="!writable || submitting" v-model:value="form.sort" :min="0" placeholder="请输入排序" style="width: 100px" />
      </a-form-item>
      <a-form-item v-if="form.menuType !== MENU_TYPE_ENUM.POINTS.value" label="导航位置">
        {{ form.id ? '在菜单列表中选择「拖动排序」调整位置和上级目录。' : '默认排在同级末尾，可在保存后拖动调整。' }}
      </a-form-item>
      <a-form-item label="备注" name="remark">
        <a-textarea :disabled="!writable || submitting" v-model:value="form.remark" :maxlength="500" :rows="3" show-count placeholder="请输入备注" />
      </a-form-item>
    </a-form>
    <template #footer="{ close }">
      <a-space>
        <a-button :disabled="submitting" @click="close">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writable" type="primary" :loading="submitting" :disabled="submitting" @click="onSubmit(false)"> 保存 </a-button>
        <a-button v-if="writable && !form.id" type="primary" :loading="submitting" :disabled="submitting" @click="onSubmit(true)">
          保存并添加下一个
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import type { RecordNavigation } from '/@/components/framework/record-list';
  defineProps<{ navigation?: RecordNavigation }>();
  import { usePanelDraft } from '/@/views/system/use-panel-draft';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { message } from 'ant-design-vue';
  import { computed, nextTick, reactive, ref, watch } from 'vue';
  import MenuTreeSelect from './menu-tree-select.vue';
  import { menuApi } from '/@/api/system/menu-api';
  import IconSelect from '/@/components/framework/icon-select/index.vue';
  import { MENU_DEFAULT_PARENT_ID, MENU_PERMS_TYPE_ENUM, MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete } from '/@/lib/session-response';
  import { Loading } from '/@/components/framework/loading'; // ----------------------- 以下是字段定义 emits props ------------------------
  import { ROOT_ID } from '/@/types/id';
  // emit
  const emit = defineEmits(['reloadList']); // ----------------------- 展开、隐藏编辑窗口 ------------------------
  const userStore = useUserStore();
  // 是否展示抽屉
  const visible = ref(false);
  const submitting = ref(false);
  const contextMenuTreeSelect = ref();
  const parentMenuTreeSelect = ref(); //展开编辑窗口
  async function showDrawer(rowData?: {
    id?: string;
    menuNo?: string;
    menuType: number;
    parentId?: string;
    contextMenuId?: string;
    remark?: string;
  }) {
    if (visible.value && !(await requestClose())) return;
    fill(rowData);
    markSaved();
    visible.value = true;
  }
  function fill(rowData?: Parameters<typeof showDrawer>[0]) {
    Object.assign(form, formDefault);
    if (rowData) {
      Object.assign(form, {
        ...rowData,
        id: rowData.id ?? undefined,
        parentId: rowData.parentId ?? ROOT_ID,
        contextMenuId: rowData.contextMenuId ?? undefined,
        menuNo: rowData.menuType === MENU_TYPE_ENUM.POINTS.value ? '' : rowData.menuNo ?? '',
        remark: rowData.remark ?? '',
      });
      if (form.parentId === MENU_DEFAULT_PARENT_ID) {
        form.parentId = null;
      }
    }

  }
  function refreshParentAndContext() {
    nextTick(() => {
      if (contextMenuTreeSelect.value) {
        contextMenuTreeSelect.value.queryMenuTree();
      }
      if (parentMenuTreeSelect.value) {
        parentMenuTreeSelect.value.queryMenuTree();
      }
    });
  } // 隐藏窗口
  function onClose() {
    Object.assign(form, formDefault);
    formRef.value?.resetFields();
    visible.value = false;
  } // ----------------------- form表单相关操作 ------------------------
  const formRef = ref();
  const formDefault = {
    id: undefined,
    menuNo: '',
    remark: '',
    menuName: undefined,
    menuType: MENU_TYPE_ENUM.CATALOG.value,
    icon: undefined as string | undefined,
    parentId: undefined as string | null | undefined,
    path: undefined,
    permsType: MENU_PERMS_TYPE_ENUM.SA_TOKEN.value,
    webPerms: undefined as string | undefined,
    apiPerms: undefined,
    sort: undefined,
    visibleFlag: true,
    cacheFlag: false,
    component: undefined,
    contextMenuId: undefined as string | undefined,
    disabledFlag: false,
    frameFlag: false,
    frameUrl: undefined,
  };
  let form = reactive({ ...formDefault });
  const { panel, dirty, markSaved, blocked, requestClose, beginSave, savedNotice } = usePanelDraft(form, visible, submitting);
  const writable = computed(() => !blocked.value && (form.id ? useUserStore().hasPermission('system:menu:update') : useUserStore().hasPermission('system:menu:add')));
  function continueResetForm() {
    refreshParentAndContext();
    const menuType = form.menuType;
    const parentId = form.parentId;
    const webPerms = form.webPerms;
    Object.assign(form, formDefault);
    formRef.value.resetFields();
    form.menuType = menuType;
    form.parentId = parentId;
    if (form.menuType === MENU_TYPE_ENUM.POINTS.value) {
      form.contextMenuId = parentId ?? undefined;
    } // 移除最后一个：后面的内容
    if (webPerms && webPerms.includes(':')) {
      form.webPerms = webPerms.substring(0, webPerms.lastIndexOf(':') + 1);
    }
  }
  const rules = {
    remark: [{ max: 500, message: '备注最多500个字符', trigger: 'blur' }],
    menuType: [{ required: true, message: '菜单类型不能为空' }],
    permsType: [{ required: true, message: '权限类型不能为空' }],
    menuNo: [
      { required: true, whitespace: true, message: '菜单编码不能为空' },
      { max: 50, message: '菜单编码不能大于50个字符', trigger: 'blur' },
    ],
    menuName: [
      { required: true, message: '菜单名称不能为空' },
      { max: 20, message: '菜单名称不能大于20个字符', trigger: 'blur' },
    ],
    frameUrl: [
      { required: true, message: '外链地址不能为空' },
      { max: 500, message: '外链地址不能大于500个字符', trigger: 'blur' },
    ],
    path: [
      { required: true, message: '路由地址不能为空' },
      { max: 100, message: '路由地址不能大于100个字符', trigger: 'blur' },
    ],
  };
  watch(
    () => form.menuType,
    (menuType) => {
      if (menuType === MENU_TYPE_ENUM.POINTS.value) {
        form.menuNo = '';
      }
    }
  );
  function validateForm(formRef: { validate(): Promise<unknown> }) {
    return new Promise((resolve) => {
      formRef
        .validate()
        .then(() => {
          resolve(true);
        })
        .catch(() => {
          resolve(false);
        });
    });
  }
  const onSubmit = async (continueFlag: boolean) => {
    const isUpdate = Boolean(form.id);
    if (!writable.value || !userStore.hasPermission(isUpdate ? 'system:menu:update' : 'system:menu:add') || submitting.value) return;
    const snapshot = captureSession(userStore.getToken);
    const state = beginSave();
    submitting.value = true;
    let loadingShown = false;
    try {
      const validateFormRes = await validateForm(formRef.value);
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      if (!validateFormRes) {
        message.error('参数验证错误，请仔细填写表单数据!');
        return;
      }
      Loading.show();
      loadingShown = true;
      const params = { ...form }; // 若无父级 ID 默认设置为根节点
      if (!params.parentId) {
        params.parentId = ROOT_ID;
      }
      params.menuNo = params.menuType === MENU_TYPE_ENUM.POINTS.value ? '' : params.menuNo.trim();
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      if (!writable.value) return;
      if (!state.current()) return false;
      const result = params.id ? await menuApi.update(params) : await menuApi.create(params);
      if (!state.current() || !isCurrentSession(snapshot, userStore.getToken)) return false;
      const id = params.id ?? result?.data;
      message.success(isUpdate ? '修改成功' : '添加成功');
      emit('reloadList');
      if (continueFlag && !isUpdate && writable.value) {
        continueResetForm();
        await nextTick();
        markSaved();
        return true;
      }
      return await state.accept(async () => {
        if (!id) return;
        const { data } = await menuApi.queryList();
        return (data as NonNullable<Parameters<typeof fill>[0]>[]).find((row) => row.id === id);
      }, (row) => {
        fill(row);
        refreshParentAndContext();
      }, () => userStore.hasPermission('system:menu:query'));
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: `${isUpdate ? '菜单修改' : '菜单添加'}已保存，但部分账号权限缓存刷新未完成`,
          mode: 'saved',
        });
        markSaved();
        blocked.value = true;
        savedNotice.value = '菜单已保存，请关闭后重新打开核对最新权限。';
        emit('reloadList');
      } else if (failure.code === 30038 || failure.code === 30002 || failure.code === 30005) {
        blocked.value = true;
        emit('reloadList');
        errorReporter.captureError(error);
      } else if (failure.code === 30001 || failure.code === 30003) {
        errorReporter.captureError(error);
      } else if (failure.code === 30004 || !failure.code) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        blocked.value = true;
        emit('reloadList');
        errorReporter.captureError(error);
      } else {
        errorReporter.captureError(error);
      }
    } finally {
      if (loadingShown) {
        Loading.hide();
      }
      submitting.value = false;
    }
  };
  function selectIcon(icon: string) {
    if (!writable.value || submitting.value) return;
    form.icon = icon;
  } // ----------------------- 以下是暴露的方法内容 ------------------------
  defineExpose({ visible, requestClose, showDrawer });
</script>
