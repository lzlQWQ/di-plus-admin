<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :dialog-width="ratio ? 860 : 620"
    :busy="busy"
    :navigation="original ? navigation : undefined"
    :title="panelTitle"
    :draft="draft"
    :change-labels="labels"
    :dirty="dirty"
    :tracking-ready="!loading"
    :save-changes="editableDraft && !stale ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="failed" type="warning" :message="failed" show-icon>
        <template #action v-if="retryTarget && can('query')">
          <a-button :loading="loading" :disabled="busy" @click="retryRead">重新读取</a-button>
        </template>
      </a-alert>
      <a-form v-else-if="isOpen && !loading" layout="vertical" :model="draft" :disabled="locked" @finish="save">
        <a-alert v-if="stale" type="warning" :message="stale" show-icon />
        <a-alert v-if="ratio && original?.state === 1 && view('state')" type="info" message="已启用的价格系数需先停用才能修改。" show-icon />
        <a-row :gutter="16">
          <a-col v-for="key in visible" :key="key" :xs="24" :sm="12" :lg="ratio ? 8 : 12">
            <a-form-item :label="labels[key]" :name="key" :required="writable(key) && (required.includes(key) || (key === 'code' && !!original))" :data-change-field="key">
              <a-input v-if="!writable(key)" disabled :value="original ? display(original, key) : ''" />
              <a-select
                v-else-if="key === 'warehouseId'"
                v-model:value="draft.warehouseId"
                :options="warehouses"
                allow-clear
                show-search
                option-filter-prop="label"
                placeholder="请选择车间仓库"
              >
                <template #option="{ value, label }">{{ label }}<ReferenceLabel :detail="warehouseFields(value)" /></template>
              </a-select>
              <CategoryTreeSelect v-else-if="key === 'categoryId'" v-model:value="draft.categoryId" :historical-label="original?.categoryName" :disabled="locked" />
              <a-date-picker v-else-if="key === 'effectiveDate'" v-model:value="draft.effectiveDate" value-format="YYYY-MM-DD" style="width: 100%" />
              <EnumSelect v-else-if="key === 'specialType'" v-model:value="draft.specialType" :options="specials" width="100%" :disabled="locked" />
              <a-switch
                v-else-if="key === 'addNumber' || key === 'addClothingNotes'"
                v-model:checked="draft[key]"
                checked-children="是"
                un-checked-children="否"
              />
              <a-input
                v-else-if="key === 'multiple' || key === 'minQty' || key === 'maxQty'"
                v-model:value.trim="draft[key]"
                inputmode="decimal"
                :maxlength="17"
                :placeholder="key === 'multiple' ? '非负数，最多四位小数' : '最多六位小数'"
              />
              <a-input
                v-else
                :value="text(key)"
                :maxlength="limit(key)"
                :placeholder="key === 'code' && !original ? '留空自动生成' : undefined"
                @update:value="(value: string) => setText(key, value)"
              />
            </a-form-item>
          </a-col>
        </a-row>
        <ReferenceValues v-if="ratio && draft.warehouseId && view('warehouseId')" source="basicWarehouse" label="车间仓库"
          :id="draft.warehouseId" :enabled="can('query')" />
        <ReferenceValues v-if="ratio && !writable('categoryId') && draft.categoryId && view('categoryId')"
          source="productCategory" label="款号分类" :id="draft.categoryId" :enabled="can('query')" />
        <ArchiveSummary :fields="summary" />
        <InlineFields :unsaved="dirty" :disabled="!editableDraft || locked" />
      </a-form>
    </a-spin>
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editableDraft && (!original || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editableDraft"
          type="primary"
          data-design-button="保存"
          :loading="saving"
          :disabled="locked || (!!original && !dirty) || !extra.ready.value || !!extra.problem.value"
          @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import type { Rule } from '/@/api/business/product/price-ratio/price-ratio-model';
  import { priceRatioApi } from '/@/api/business/product/price-ratio/price-ratio-api';
  import { sizeTranslateApi } from '/@/api/business/product/size-translate/size-translate-api';
  import { access, labels, types, audit, changes, issue, limit, display, type Field, type Resource } from './rules';

  const props = defineProps<{ resource: Resource; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ saved: [id?: Id] }>();
  const { ratio, title, editable, required, can, view, write, permitted } = access(props.resource, useUserStore());
  const api = ratio ? priceRatioApi : sizeTranslateApi;
  const extra = useInlineFields(props.resource);
  const specials = types.map((desc, value) => ({ desc, value }));
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const draft = ref<Partial<Rule>>({}),
    original = ref<Rule>();
  const initial = ref<Partial<Rule>>({});
  const warehouses = ref<{ value: Id; label: string; disabled?: boolean }[]>([]);
  const visible = computed(() => editable.filter(view));
  const summary = computed(() => {
    const row = original.value;
    const keys: Field[] = ratio ? ['state', ...audit] : audit;
    return row ? keys.filter(view).map((key) => ({ key, title: labels[key], text: display(row, key) })) : [];
  });
  const loading = ref(false),
    saving = ref(false),
    failed = ref(''),
    stale = ref(''),
    isOpen = ref(false);
  const retryTarget = ref<{ id: Id; version?: number }>();
  const busy = computed(() => loading.value || saving.value);
  const locked = computed(() => busy.value || !!stale.value);
  const mayEdit = (row?: Rule) => (row ? permitted('update', row) : can('add') && required.every((key) => write(key)));
  const editableDraft = computed(() => isOpen.value && !loading.value && !failed.value && mayEdit(original.value) &&
    (extra.writable.value || editable.some((key) => write(key, original.value))));
  const writable = (key: Field) => editableDraft.value && write(key, original.value);
  const panelTitle = computed(() =>
    loading.value || failed.value ? title : !original.value ? '新建' + title : editableDraft.value ? '编辑' + title : title + '详情'
  );
  const patch = computed(() => changes(draft.value, original.value, editable, writable));
  const dirty = computed(
    () =>
      editableDraft.value &&
      (extra.dirty.value || (original.value ? Object.keys(patch.value).length > 0 :
        editable.some((key) => writable(key) && Reflect.get(initial.value, key) !== Reflect.get(draft.value, key))))
  );
  const text = (key: Field) => String(Reflect.get(draft.value, key) ?? '');
  function setText(key: Field, value: string) {
    if (!locked.value && writable(key)) Reflect.set(draft.value, key, value);
  }
  let sequence = 0;
  let session = captureSession();
  const current = (token: number) => token === sequence && isOpen.value && isCurrentSession(session) && can('query');
  function clearValues() {
    extra.discardLoad();
    original.value = undefined;
    draft.value = {};
    initial.value = {};
    warehouses.value = [];
  }
  function close() {
    if (busy.value) return;
    sequence++;
    isOpen.value = false;
    retryTarget.value = undefined;
    failed.value = '';
    stale.value = '';
    clearValues();
  }
  async function requestClose() {
    if (!isOpen.value) return true;
    if (busy.value) return false;
    return panel.value?.requestClose() ?? false;
  }
  // 初次打开与保存后回读共用同一套权限、默认值和扩展字段基线。回读时不卸载原表单。
  async function load(token: number, id?: Id, previousVersion?: number) {
    const row = id ? (await api.detail(id)).data : undefined;
    if (!current(token)) return false;
    if (id && (!row || row.id !== id || !Number.isSafeInteger(row.version) || row.version < (previousVersion ?? 0))) {
      throw new Error('参数身份或版本不可用');
    }
    const source: Partial<Rule> =
      row ??
      (ratio
        ? { minQty: '0', multiple: '1', effectiveDate: dayjs().format('YYYY-MM-DD'), specialType: 0 }
        : { addNumber: false, addClothingNotes: false });
    const values: Partial<Rule> = {};
    for (const key of visible.value) {
      const value = Reflect.get(source, key);
      if (value != null && (row || write(key))) Reflect.set(values, key, value);
    }
    let options: typeof warehouses.value = [];
    if (ratio && mayEdit(row) && write('warehouseId', row)) {
      const { data } = await warehouseApi.queryTree({ purpose: 'material' });
      if (!current(token)) return false;
      // material 选项由仓库服务按权限过滤为启用的非根节点，不返回完整档案的启用字段。
      options = data.flatMap((item) =>
        item.root === false && item.name ? [{ value: item.id, label: [item.code, item.name].filter(Boolean).join(' · ') }] : []
      );
      if (row?.warehouseId && !options.some((item) => item.value === row.warehouseId)) {
        options.push({ value: row.warehouseId, label: row.warehouseName || '原仓库不可用', disabled: true });
      }
    }
    await extra.load(row?.id, row?.version, false, row, mayEdit(row));
    if (!current(token)) return false;
    if (retryTarget.value && (!extra.ready.value || extra.problem.value)) throw new Error('最新扩展字段未就绪');
    original.value = row;
    warehouses.value = options;
    draft.value = values;
    initial.value = { ...values };
    retryTarget.value = undefined;
    failed.value = '';
    loading.value = false;
    await nextTick();
    if (!current(token)) return false;
    panel.value?.resetChanges();
    return true;
  }
  async function open(id?: Id) {
    if (busy.value || isOpen.value || !can('query') || (!id && !mayEdit())) return;
    const token = ++sequence;
    session = captureSession();
    isOpen.value = true;
    loading.value = true;
    try {
      await load(token, id);
    } catch (error) {
      if (!current(token)) return;
      failed.value = '参数加载失败，请关闭后重试';
      errorReporter.captureError(error);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function readSaved(token: number) {
    const target = retryTarget.value;
    if (!target || !current(token)) return false;
    try {
      return await load(token, target.id, target.version);
    } catch (error) {
      if (current(token)) {
        clearValues();
        if (readSaveFailure(error).code === 30005) {
          retryTarget.value = undefined;
          failed.value = title + '已保存，当前已无权查看该记录。';
        } else failed.value = title + '已保存，未能读取最新详情。请重新读取，无需再次保存。';
        errorReporter.captureError(error);
      }
      return false;
    }
  }
  async function retryRead() {
    if (busy.value || !retryTarget.value || !current(sequence)) return;
    const token = ++sequence;
    loading.value = true;
    try {
      await readSaved(token);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function save() {
    const token = sequence;
    if (locked.value || !editableDraft.value || !current(token) || !mayEdit(original.value)) return false;
    const row = original.value,
      values = patch.value;
    const problem = issue(draft.value, required, (key) => writable(key) && (!row || Object.hasOwn(values, key)));
    if (problem) {
      message.warning(problem);
      return false;
    }
    if (row && Object.hasOwn(values, 'code') && !values.code) {
      message.warning('系数编码不可清空');
      return false;
    }
    if (!extra.validate()) return false;
    if (row && !Object.keys(values).length && !extra.dirty.value) {
      message.info('没有需要保存的修改');
      return true;
    }
    saving.value = true;
    let started = false;
    let saved = false;
    let id = row?.id;
    try {
      const restore = panel.value?.captureScroll?.();
      const input = extra.attach(row ? { ...values, id: row.id, version: row.version } : values);
      started = true;
      if (row) await api.update(input);
      else id = (await api.add(input))?.data;
      if (!current(token)) return false;
      saved = true;
      if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) {
        id = undefined;
        clearValues();
        failed.value = title + '已保存，但未获得有效记录编号。请关闭后到列表核对，无需重新创建。';
        return false;
      }
      retryTarget.value = { id, version: row?.version };
      if (!(await readSaved(token)) || !current(token)) return false;
      message.success(title + '已保存');
      await restore?.();
      return current(token);
    } catch (error) {
      if (!current(token)) return false;
      if (started && !saved) {
        const { code } = readSaveFailure(error);
        if (code === 30005) {
          clearValues();
          failed.value = title + '操作权限已变化，请关闭后重新查询。';
        } else if (!code || code === 30004) stale.value = '保存结果未知。请关闭后在列表核对，避免重复提交。';
        else if (code === 30038) stale.value = '参数或权限已变化，请关闭后重新查询。';
      }
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === sequence) saving.value = false;
      if (saved && current(token)) emit('saved', id);
    }
  }
  onBeforeUnmount(() => {
    sequence++;
  });
  const recordId = computed(() => original.value?.id ?? retryTarget.value?.id);
  defineExpose({ open, isOpen, busy, dirty, recordId, requestClose });

  const warehouseFields = useReferenceOptions({
    source: 'basicWarehouse', label: '车间仓库', rows: () => warehouses.value,
    enabled: () => ratio && can('query') && isOpen.value && !loading.value && !failed.value && view('warehouseId') && writable('warehouseId'),
  });
</script>
