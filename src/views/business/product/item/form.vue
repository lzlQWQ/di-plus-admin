<template>
  <RecordPanel :open="open" :title="title" :busy="busy" :navigation="navigation" :dirty="dirty" @close="close">
    <a-spin :spinning="loading">
      <a-form v-if="ready" layout="vertical" class="item-editor" @submit.prevent>
        <a-alert
          v-if="draft.skus?.length"
          show-icon
          type="info"
          message="已生成规格，款号、款号类型、品牌规则和尺码组已锁定。调整默认价格后，可在规格页更新未审核价格。"
        />
        <a-tabs v-model:active-key="tab" size="large">
          <a-tab-pane key="base" tab="基础资料">
            <ItemFields v-model="draft" :readonly="readonly" />
          </a-tab-pane>
          <a-tab-pane v-if="view('colors') || view('sizes')" key="variants" :tab="'款色与款码' + variantCount">
            <ItemVariants v-model="draft" :readonly="readonly" />
          </a-tab-pane>
          <a-tab-pane v-if="view('brands') || view('images')" key="relations" tab="品牌与图片">
            <ItemRelations v-model="draft" :readonly="readonly" />
          </a-tab-pane>
          <a-tab-pane v-if="view('parts') && (draft.setFlag || draft.parts.length)" key="parts" tab="套装组成">
            <SetParts v-model="draft" :readonly="readonly" />
          </a-tab-pane>
        </a-tabs>
      </a-form>
      <a-result v-else-if="!loading" status="warning" title="款号资料已变更或无法加载，请重新打开核对" />
    </a-spin>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button :disabled="busy" @click="requestClose()">{{ readonly ? '关闭' : '取消' }}</a-button>
        <a-button v-if="ready && !readonly && allowed()" type="primary" :loading="busy" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { computed, ref, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { buildItemInput, draftOf, fieldNames, type Item, type Draft, type Identity } from '/@/api/business/product/item/item-model';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import ItemFields from './components/item-fields.vue';
  import ItemVariants from './components/item-variants.vue';
  import ItemRelations from './components/item-relations.vue';
  import SetParts from './components/set-parts.vue';

  const emit = defineEmits<{ reloadList: [] }>();
  defineProps<{ navigation?: RecordNavigation }>();
  const user = useUserStore();
  const view = (key: string) => user.canViewField('productItem', key);
  const edit = (key: string, resource = 'productItem') => user.canEditField(resource, key);
  const original = shallowRef<Item>();
  const draft = ref<Draft>(draftOf());
  const open = ref(false);
  const ready = ref(false);
  const loading = ref(false);
  const busy = ref(false);
  const readonly = ref(false);
  const tab = ref('base');
  const title = computed(() =>
    !ready.value
      ? '款号档案'
      : !original.value
      ? '新建款号'
      : (readonly.value ? '款号详情' : '编辑款号') + ' · ' + (original.value.code || original.value.id)
  );
  const variantCount = computed(() =>
    [view('colors') ? draft.value.colors.length + ' 色' : '', view('sizes') ? draft.value.sizes.length + ' 码' : '']
      .filter(Boolean)
      .join(' / ')
      .replace(/^(.+)$/, '（$1）')
  );
  let seq = 0;
  let session = captureSession();
  function allowed() {
    return original.value
      ? user.hasPermission('product:item:query') && user.hasPermission('product:item:update')
      : user.hasPermission('product:item:add');
  }
  function close() {
    if (busy.value) return;
    ++seq;
    open.value = false;
    ready.value = false;
    draft.value = draftOf();
    original.value = undefined;
  }
  async function showModal(row?: Identity, display = false) {
    if (busy.value || (row && (!user.hasPermission('product:item:query') || (!display && !user.hasPermission('product:item:update'))))) return;
    if (!row) {
      if (!user.hasPermission('product:item:add')) return;
      const missing = (['code', 'name'] as const).filter((key) => !edit(key)).map((key) => fieldNames[key]);
      if (missing.length) {
        message.warning('缺少必填字段修改权：' + missing.join('、'));
        return;
      }
    }
    session = captureSession();
    const request = ++seq;
    open.value = true;
    readonly.value = display;
    ready.value = false;
    loading.value = !!row;
    tab.value = 'base';
    try {
      const item = row ? (await itemApi.detail(row.id, row.ownerSetId)).data : undefined;
      if (request !== seq || !isCurrentSession(session)) return;
      original.value = item;
      draft.value = draftOf(structuredClone(item));
      baseline.value = JSON.stringify(draft.value);
      ready.value = true;
    } catch (error) {
      if (request === seq && isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (request === seq) loading.value = false;
    }
  }
  function invalid(section: string, reason: string) {
    tab.value = section;
    message.warning(reason);
    return false;
  }
  function validate() {
    const d = draft.value;
    for (const key of ['code', 'name'] as const) {
      if (edit(key) && !d[key]?.trim()) return invalid('base', '请填写' + fieldNames[key]);
    }
    for (const key of ['colors', 'sizes'] as const) {
      if (!edit(key)) continue;
      const label = key === 'colors' ? '款色' : '款码';
      if (d[key].some((row) => !row.code?.trim() || !row.name?.trim())) return invalid('variants', label + '的编码和名称不能为空');
      if (new Set(d[key].map((row) => row.code.trim())).size !== d[key].length) return invalid('variants', label + '编码不能重复');
    }
    if (edit('colors') && d.colors.some((row) => !!row.liningColorCode?.trim() !== !!row.liningColorName?.trim()))
      return invalid('variants', '内胆色号和色名须同时填写或清空');
    if (edit('brands') && d.brands.some((row) => !row.brandId)) return invalid('relations', '请选择关联品牌');
    if (edit('parts') && d.parts.some((row) => !row.childItemId && (!row.childCode?.trim() || !row.childName?.trim())))
      return invalid('parts', '内建子款须填写款号和款名');
    return true;
  }
  async function save() {
    if (!ready.value || busy.value || readonly.value || !allowed() || !isCurrentSession(session)) return;
    busy.value = true;
    try {
      if (!validate()) return;
      const input = buildItemInput(draft.value, original.value, edit, user.hasPermission('product:item:status'));
      if (!Object.keys(input).length) {
        message.info('没有需要保存的变更');
        return;
      }
      if (original.value) await itemApi.update(input);
      else await itemApi.create(input);
      if (!isCurrentSession(session)) return;
      message.success('款号已保存');
      open.value = false;
      ready.value = false;
      emit('reloadList');
    } catch (error) {
      if (!isCurrentSession(session) || isStaleSessionError(error)) return;
      const { code } = readSaveFailure(error);
      if (code === 30038 || code === 30004 || !code) {
        ready.value = false;
        emit('reloadList');
      }
      errorReporter.captureError(error);
    } finally {
      busy.value = false;
    }
  }
  const baseline = ref('');
  const dirty = computed(() => open.value && ready.value && !readonly.value && JSON.stringify(draft.value) !== baseline.value);
  defineExpose({ showModal, close, open, busy, dirty });
</script>
<style scoped>
  .item-editor :deep(.ant-card + .ant-card) {
    margin-top: var(--ant-margin, 16px);
  }
  .item-editor :deep(.ant-form-item) {
    margin-bottom: 12px;
  }
  .item-editor :deep(.denied) {
    color: var(--ant-color-error, #ff4d4f);
    font-size: 12px;
  }
  .item-editor :deep(.ant-card-head) {
    flex-wrap: wrap;
  }
  .item-editor :deep(.ant-card-head-wrapper) {
    flex-wrap: wrap;
    padding: 8px 0;
    gap: 8px;
  }
</style>
