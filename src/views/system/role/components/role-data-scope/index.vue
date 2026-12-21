<!--
  * 角色数据范围
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <div>
    <div class="btn-group">
      <a-button v-privilege="'system:role:dataScope:update'" class="button-style" type="primary" :loading="saving" @click="updateDataScope">
        保存
      </a-button>
      <a-button v-privilege="'system:role:dataScope:update'" class="button-style" :loading="loading" :disabled="saving" @click="getDataScope">
        刷新
      </a-button>
    </div>
    <a-alert
      class="scope-tip"
      type="info"
      show-icon
      message="数据范围说明：可按业务类型配置角色的可见数据范围，支持仅本人、本部门、本部门及以下、指定部门与全部。"
    />
    <a-row class="header">
      <a-col class="tab-margin" :span="4">业务单据</a-col>
      <a-col class="tab-data" :span="8">查看数据范围</a-col>
      <a-col class="tab-margin" :span="12" />
    </a-row>
    <a-spin :spinning="loading">
      <div class="data-container">
        <a-row v-for="(item, index) in dataScopeList" :key="item.dataScopeType" class="data" align="middle" justify="center">
          <a-col class="tab-margin" :span="4"> {{ item.dataScopeTypeName }} </a-col>
          <a-col class="tab-data" :span="8">
            <a-radio-group v-if="selectedDataScopeList[index]" v-model:value="selectedDataScopeList[index].viewType">
              <a-radio class="radio-style" :value="undefined">未授权</a-radio>
              <a-radio
                v-for="scope in item.viewTypeList"
                :key="`${item.dataScopeType}-${scope.viewType}`"
                class="radio-style"
                :value="scope.viewType"
              >
                {{ scope.viewTypeName }}
              </a-radio>
            </a-radio-group>
            <DepartmentTreeSelect
              v-if="selectedDataScopeList[index]?.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value"
              v-model:value="selectedDataScopeList[index].departmentIds"
              :multiple="true"
              placeholder="请选择允许查看的部门"
            />
          </a-col>
          <a-col class="tab-margin tab-desc" :span="12">
            <p>{{ item.dataScopeTypeDesc }}</p>
          </a-col>
        </a-row>
      </div>
    </a-spin>
  </div>
</template>
<script setup lang="ts">
  import { message } from 'ant-design-vue';
  import { inject, onMounted, ref, watch, type Ref } from 'vue';
  import { roleApi } from '/@/api/system/role-api';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';

  defineProps({ value: Number });
  defineEmits(['update:value']);

  interface ScopeItem {
    dataScopeType: number;
    viewType?: number;
    departmentIds: string[];
  }
  interface ScopeDefinition {
    dataScopeType: number;
    dataScopeTypeName: string;
    dataScopeTypeDesc: string;
    viewTypeList: { viewType: number; viewTypeName: string }[];
  }

  const userStore = useUserStore();
  const selectRoleId = inject<Ref<string | undefined>>('selectRoleId')!;
  const dataScopeList = ref<ScopeDefinition[]>([]);
  const selectedDataScopeList = ref<ScopeItem[]>([]);
  const loading = ref(false);
  const saving = ref(false);
  let scopeRequestSeq = 0;

  function buildScopeSelection(definitions: ScopeDefinition[], roleScopes: ScopeItem[] = []): ScopeItem[] {
    return definitions.map((item) => {
      const matched = roleScopes.find((entry) => entry.dataScopeType === item.dataScopeType);
      return {
        dataScopeType: item.dataScopeType,
        viewType: matched ? matched.viewType : undefined,
        departmentIds: matched?.departmentIds ? [...matched.departmentIds] : [],
      };
    });
  }

  watch(
    () => selectRoleId.value,
    () => {
      void getRoleDataScope();
    }
  );
  onMounted(getDataScope);

  async function getDataScope() {
    if (!userStore.hasPermission('system:role:dataScope:update')) return;
    const requestId = ++scopeRequestSeq;
    loading.value = true;
    try {
      const result = await roleApi.queryScopes();
      if (requestId !== scopeRequestSeq) return;
      const definitions: ScopeDefinition[] = result.data || [];
      dataScopeList.value = definitions;
      const currentRoleId = selectRoleId.value;
      if (!currentRoleId) {
        selectedDataScopeList.value = buildScopeSelection(definitions);
        return;
      }
      const roleResult = await roleApi.queryRoleScope(currentRoleId);
      if (requestId !== scopeRequestSeq || selectRoleId.value !== currentRoleId) return;
      selectedDataScopeList.value = buildScopeSelection(definitions, roleResult.data || []);
    } catch (error) {
      if (requestId === scopeRequestSeq) {
        errorReporter.captureError(error);
      }
    } finally {
      if (requestId === scopeRequestSeq) {
        loading.value = false;
      }
    }
  }

  async function getRoleDataScope() {
    if (!userStore.hasPermission('system:role:dataScope:update')) return;
    const currentRoleId = selectRoleId.value;
    if (!currentRoleId) {
      scopeRequestSeq += 1;
      loading.value = false;
      selectedDataScopeList.value = buildScopeSelection(dataScopeList.value);
      return;
    }
    if (!dataScopeList.value.length) {
      await getDataScope();
      return;
    }
    const requestId = ++scopeRequestSeq;
    loading.value = true;
    try {
      const result = await roleApi.queryRoleScope(currentRoleId);
      if (requestId !== scopeRequestSeq || selectRoleId.value !== currentRoleId) return;
      selectedDataScopeList.value = buildScopeSelection(dataScopeList.value, result.data || []);
    } catch (error) {
      if (requestId === scopeRequestSeq) {
        errorReporter.captureError(error);
      }
    } finally {
      if (requestId === scopeRequestSeq) {
        loading.value = false;
      }
    }
  }

  async function updateDataScope() {
    if (saving.value || !selectRoleId.value || !userStore.hasPermission('system:role:dataScope:update')) return;
    const missing = selectedDataScopeList.value.find(
      (item) => item.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value && !item.departmentIds.length
    );
    if (missing) {
      message.warning('请为指定部门范围选择部门');
      return;
    }
    saving.value = true;
    try {
      const data = {
        roleId: selectRoleId.value,
        dataScopeItemList: selectedDataScopeList.value
          .filter((entry) => entry.viewType !== undefined)
          .map((item) => ({
            dataScopeType: item.dataScopeType,
            viewType: item.viewType,
            departmentIds: item.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value ? [...item.departmentIds] : [],
          })),
      };
      await roleApi.updateScope(data);
      message.success('保存成功');
      await getDataScope();
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      saving.value = false;
    }
  }
</script>
<style scoped lang="less">
  .btn-group {
    text-align: right;
  }
  .button-style {
    margin: 0 10px;
  }
  .scope-tip {
    margin: 10px 0;
  }
  .header {
    border-bottom: 1px solid #f2f2f2;
    font-weight: 600;
    margin: 10px 0px;
  }
  .tab-data {
    margin: 10px 0px;
  }
  .data-container {
    height: 680px;
    overflow-y: scroll;
  }
  .data {
    border-bottom: 1px solid #f2f2f2;
    margin: 10px 0px;
  }
  .radio-style {
    display: block;
    height: 30px;
    line-height: 30px;
  }
  .tab-margin {
    text-align: center;
    margin: 10px 0px;
  }
  .tab-desc {
    line-height: 30px;
    font-size: 16px;
    text-align: left;
  }
</style>
