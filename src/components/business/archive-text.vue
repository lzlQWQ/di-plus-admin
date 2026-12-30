<template>
  <a-space-compact class="archive-text" block>
    <a-input
      v-model:value="value"
      :disabled="disabled"
      :readonly="!!linkedId"
      :allow-clear="!linkedId"
      :placeholder="placeholder"
      :aria-label="placeholder"
      :maxlength="maxlength"
      :title="linkedId ? '已关联档案，双击更换或点击手填解除关联' : undefined"
      @dblclick="linkMode && open()"
    />
    <a-button v-if="linkedId && !disabled" :aria-label="'解除' + placeholder + '关联并保留文字'" title="解除关联并保留文字" @click="emit('unlink')">
      手填
    </a-button>
    <a-button v-if="sources.length && !disabled" :aria-label="'选择' + placeholder" :title="'选择' + placeholder" @click="open">
      <SearchOutlined />
    </a-button>
  </a-space-compact>
  <ReferenceValues
    v-if="referenceActive && linkMode && linkedId && (kind === 'subject' || kind === 'covenant') && sources.length"
    :source="sources[0]"
    :label="labels[sources[0]]"
    :id="linkedId"
    :enabled="user.permissionsReady"
    inline
  />
  <a-modal
    v-if="visible"
    :open="visible"
    :title="'选择' + placeholder"
    :width="440"
    :confirm-loading="loading"
    :ok-button-props="{ disabled: !id || disabled }"
    :ok-text="value ? '确认替换' : '带入'"
    @cancel="visible = false"
    @ok="apply"
  >
    <a-space direction="vertical" size="middle" style="width: 100%">
      <a-radio-group v-if="sources.length > 1" v-model:value="source" :disabled="loading" button-style="solid" @change="id = undefined">
        <a-radio-button v-for="key in sources" :key="key" :value="key">{{ labels[key] }}</a-radio-button>
      </a-radio-group>
      <a-tree-select
        v-if="source === 'basicWarehouse' && sources.includes(source)"
        v-model:value="id"
        :tree-data="warehouseTree"
        v-bind="treeScrollProps(warehouseTree)"
        :tree-data-simple-mode="{ id: 'value', pId: 'parentId' }"
        :loading="loading"
        :disabled="loading"
        style="width: 100%"
        show-search
        tree-default-expand-all
        tree-node-filter-prop="title"
        placeholder="搜索仓库名称"
        @dropdown-visible-change="warehouseHint.dropdown"
      >
        <template #title="{ title, value: key }">{{ title }}<ReferenceLabel :detail="warehouseHint.text(key)" /></template>
      </a-tree-select>
      <CommonSelect
        v-else-if="source !== 'basicWarehouse' && sources.includes(source)"
        :key="source"
        v-model:value="id"
        :type="source"
        :disabled="loading"
        :params="enabledOnly"
        :placeholder="'搜索' + labels[source]"
      />
      <ReferenceLabel v-if="source === 'basicWarehouse'" :detail="warehouseHint.selection()" />
      <a-typography-text v-if="value" type="secondary">将替换当前内容「{{ value }}」</a-typography-text>
    </a-space>
  </a-modal>
</template>

<script setup lang="ts">
  import ReferenceLabel from './design/reference-label.vue';
  import ReferenceValues from './design/reference-values.vue';
  import { useArchiveOptions } from './basic/archive-reference';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { computed, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { SearchOutlined } from '@ant-design/icons-vue';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import { basicCovenantApi } from '/@/api/business/basic/covenant/covenant-api';
  import { canSelectArchive, canSelectSubject } from './delivery/linked-archive';
  import { supplyApi } from '/@/api/business/supply/supply-api';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { productStandardApi } from '/@/api/business/product/standard/standard-api';
  import { processOutsourceApi } from '/@/api/business/process/outsource/outsource-api';
  import { processOperationApi } from '/@/api/business/process/operation/operation-api';
  import { processPartApi } from '/@/api/business/process/part/part-api';
  import { PROCESS_ENABLE_STATUS_ENUM } from '/@/constants/business/process/process-const';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';

  const props = defineProps<{
    kind: 'warehouse' | 'subject' | 'part' | 'operation' | 'standard' | 'covenant';
    context: object;
    disabled?: boolean;
    maxlength: number;
    placeholder: string;
    linkMode?: boolean;
    referenceActive?: boolean;
    linkedId?: Id | null;
  }>();
  const emit = defineEmits<{ link: [id: Id, label: string]; unlink: [] }>();
  const value = defineModel<string | null>('value');
  const labels = { basicCovenant: '合同条款', basicWarehouse: '仓库档案', supplySubject: '凭证科目', processPart: '部位档案', processOperation: '工序档案', processOutsource: '外发工序', productStandard: '执行标准' };
  type Source = keyof typeof labels;
  const user = useUserStore();
  const sources = computed<Source[]>(() => {
    if (props.kind === 'warehouse') {
      return user.hasPermission('basic:warehouse:query') && ['name', 'enabled'].every((field) => user.canViewField('basicWarehouse', field))
        ? ['basicWarehouse'] : [];
    }
    if (props.kind === 'subject') return canSelectSubject(user) ? ['supplySubject'] : [];
    if (props.kind === 'covenant') return canSelectArchive(user, 'covenantId') ? ['basicCovenant'] : [];
    if (props.kind === 'standard') {
      return user.hasPermission('product:standard:query') && ['name', 'standard'].every((k) => user.canViewField('productStandard', k))
        ? ['productStandard'] : [];
    }
    const candidates = props.kind === 'operation' ? (['processOutsource', 'processOperation'] as const) : (['processPart'] as const);
    return candidates.filter((key) =>
      user.hasPermission('process:' + key.slice('process'.length).toLowerCase() + ':query') &&
      ['name', 'status'].every((field) => user.canViewField(key, field))
    );
  });
  const visible = ref(false);
  const loading = ref(false);
  const enabledOnly = { onlyEnabled: true };
  const id = ref<Id>();
  const source = ref<Source>('processPart');
  let generation = 0;
  watch([() => props.context, () => props.disabled, () => sources.value.join(',')], () => (visible.value = false));
  const warehouseTree = ref<{ value: Id; parentId?: Id | null; title: string; disabled: boolean }[]>([]);
  const warehouseHint = useArchiveOptions({
    source: 'basicWarehouse', label: '仓库', slot: 'warehouse', view: 'detail',
    enabled: () => visible.value && !loading.value && !props.disabled && source.value === 'basicWarehouse' && sources.value.includes('basicWarehouse'),
    selected: () => id.value,
    options: () => warehouseTree.value.map((node) => node.value),
  });
  async function open() {
    if (!sources.value.length || props.disabled) return;
    generation++;
    loading.value = false;
    id.value = undefined;
    source.value = sources.value[0];
    visible.value = true;
    if (source.value !== 'basicWarehouse') return;
    const token = generation;
    const session = captureSession();
    warehouseTree.value = [];
    loading.value = true;
    try {
      const { data } = await warehouseApi.queryTree({});
      if (token !== generation || !isCurrentSession(session) || !visible.value || !sources.value.includes('basicWarehouse')) return;
      warehouseTree.value = data.map((row) => ({
        value: row.id,
        parentId: row.parentId,
        title: row.name || '—',
        disabled: row.root !== false || !row.enabled || !row.name,
      }));
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (token === generation) loading.value = false;
    }
  }

  async function apply() {
    const key = source.value, selection = id.value, previous = value.value, token = generation, target = props.context;
    if (!selection || !sources.value.includes(key) || loading.value || props.disabled) return;
    const session = captureSession();
    loading.value = true;
    try {
      if (key === 'basicCovenant') {
        const { data } = await basicCovenantApi.queryReference(selection);
        if (token !== generation || !isCurrentSession(session) || !visible.value || target !== props.context ||
            props.disabled || !sources.value.includes(key) || id.value !== selection || previous !== value.value) return;
        if (data.value !== selection || !data.label?.trim()) return message.warning('合同条款已失效，请重新选择');
        emit('link', selection, data.label);
        visible.value = false;
        return;
      }
      if (key === 'basicWarehouse' || key === 'supplySubject') {
        const result = key === 'basicWarehouse'
          ? (await warehouseApi.queryDetail(selection)).data
          : (await supplyApi('Subject').detail(selection)).data;
        if (token !== generation || !isCurrentSession(session) || !visible.value || target !== props.context ||
            props.disabled || !sources.value.includes(key) || id.value !== selection || previous !== value.value) return;
        const active = 'status' in result ? result.status === 'APPROVED' : result.enabled === true && !result.root;
        if (!active || result.id !== selection || typeof result.name !== 'string' || !result.name.trim() || result.name.length > props.maxlength)
          return message.warning('档案已失效或名称超过可填长度');
        if (key === 'supplySubject' && props.linkMode) {
          if (!('number' in result) || !result.number) return message.warning('无法读取凭证科目编码，请重新选择');
          emit('link', selection, result.number + ' · ' + result.name);
        } else {
          value.value = result.name;
        }
        visible.value = false;
        return;
      }
      const result = key === 'productStandard'
        ? (await productStandardApi.queryReference(selection)).data
        : (await ({ processPart: processPartApi, processOperation: processOperationApi, processOutsource: processOutsourceApi })[key].queryDetail(selection)).data;
      if (token !== generation || !isCurrentSession(session) || !visible.value || target !== props.context ||
          props.disabled || !sources.value.includes(key) || id.value !== selection || previous !== value.value) return;
      if (!result || result.id !== selection || (key !== 'productStandard' && (!('status' in result) || result.status !== PROCESS_ENABLE_STATUS_ENUM.ENABLED.value))) {
        return message.warning('来源已失效，请重新选择');
      }
      const text = key === 'productStandard' ? ('standard' in result ? result.standard : null) : result.name;
      if (!text?.trim() || text.length > props.maxlength) return message.warning('内容为空或超过 ' + props.maxlength + ' 字，未带入');
      value.value = text;
      visible.value = false;
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (token === generation) loading.value = false;
    }
  }
</script>
<style scoped>
  .archive-text { min-width: 0; }
  .archive-text > :first-child { flex: 1; min-width: 0; }
</style>
