<template>
  <RecordPanel
    ref="panel"
    :open="true"
    :title="heading"
    :dialog-width="840"
    :dirty="dirty"
    :draft="draft"
    :change-labels="temporaryLabels"
    :tracking-ready="!loading"
    :busy="busy"
    :save-changes="editable && !busy ? save : undefined"
    @close="close"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
    <a-skeleton v-else-if="loading" active :paragraph="{ rows: 6 }" />
    <template v-else>
      <p v-if="!original.id" class="temporary-hint">保存后生成临时码，可在「待开发面料」中勾选。正式入档前不能用于采购和库存。</p>
      <p v-else-if="!editable" class="temporary-hint">{{ readonlyReason }}</p>
      <p v-else class="temporary-hint">转单前可修改临时资料。已勾选这项面料的开发单须重新核对最新版本。</p>
      <a-form :model="draft" :disabled="busy || !editable" layout="vertical" @finish="save">
        <a-row :gutter="16">
          <a-col v-for="key in visible" :key="key" :xs="24" :md="12">
            <a-form-item
              :label="temporaryLabels[key]"
              :name="key"
              :required="writable(key) && temporaryRequired.includes(key)"
              :data-change-field="key"
            >
              <CategoryTreeSelect
                v-if="key === 'categoryId'"
                archive="materialItem"
                material
                :disabled="busy || !writable(key)"
                v-model:value="draft.categoryId"
              />
              <DictSelect
                v-else-if="key === 'purchaseUnitId' || key === 'processUnitId'"
                v-model:value="draft[key]"
                :disabled="busy || !writable(key)"
                use-id
                mode="default"
                width="100%"
                :dict-code="MATERIAL_UNIT"
              />
              <DecimalNumber
                v-else-if="numericKeys.includes(key)"
                :value="draft[key]"
                :disabled="busy || !writable(key)"
                :controls="false"
                style="width: 100%"
                @update:value="draft[key] = $event ?? undefined"
              />
              <a-input
                v-else
                v-model:value="draft[key]"
                allow-clear
                :maxlength="key === 'name' ? 160 : key === 'composition' ? 200 : 100"
                :disabled="busy || !writable(key)"
              />
              <span v-if="editable && !writable(key)" class="temporary-hint">无填写权限</span>
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
      <div v-if="lineView('colors')" data-change-field="colors">
        <TemporaryColors ref="colorTable" v-model:value="draft.colors" :disabled="busy" :editable="writable('colors')" @edit="editColor" />
      </div>
    </template>
    <template #footer="{ close: requestClose }">
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">{{ dirty ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" :loading="saving" type="primary" :disabled="busy || !dirty" @click="save">保存临时面料</a-button>
        <a-button v-if="original.id && canCreateTemporary() && !blocked" :disabled="busy || dirty" @click="another">另建临时面料</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import TemporaryColors from '/@/views/business/material/development/components/temporary-colors.vue';
  import { captureSession, getSessionGeneration, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { materialColorIssue } from '/@/api/business/material/item/item-model';
  import { developmentApi } from '/@/api/business/material/development/development-api';
  import type { TemporaryInput, TemporaryVO } from '/@/api/business/material/development/development-model';
  import type { Id } from '/@/types/id';
  import {
    developmentAccess,
    temporaryKeys,
    temporaryRequired,
    numericKeys,
    temporaryLabels,
    colorPayload,
    maxColors,
    temporaryPatch,
  } from '/@/constants/business/material/development/development-const';

  const props = defineProps<{ id?: Id }>();
  const emit = defineEmits<{ close: []; saved: [id?: Id]; observed: [id: Id, version: number, editable?: boolean] }>();
  const user = useUserStore();
  const { canCreateTemporary, canManageTemporary, canChooseTemporary, lineView, lineWrite, temporaryView } = developmentAccess(user);
  const panel = shallowRef<InstanceType<typeof RecordPanel>>(),
    colorTable = shallowRef<InstanceType<typeof TemporaryColors>>();
  const draft = ref<Partial<TemporaryInput>>({}),
    original = shallowRef<Partial<TemporaryVO>>({});
  const loading = ref(!!props.id),
    saving = ref(false),
    blocked = ref('');
  const busy = computed(() => loading.value || saving.value);
  const visible = computed(() =>
    temporaryKeys.filter(
      (key): key is Exclude<keyof TemporaryInput, 'colors'> => key !== 'colors' && temporaryView(key)
    )
  );
  const canWrite = (key: keyof TemporaryInput) => temporaryView(key) && lineWrite(key);
  const editable = computed(
    () =>
      !blocked.value &&
      !loading.value &&
      (original.value.id ? original.value.temporaryEditable === true && canManageTemporary() && temporaryKeys.some(canWrite) : canCreateTemporary())
  );
  const heading = computed(
    () =>
      (blocked.value || loading.value ? '' : !original.value.id ? '新增' : editable.value ? '编辑' : '查看') +
      '临时面料' +
      (original.value.temporaryCode ? ' · ' + original.value.temporaryCode : '')
  );
  const writable = (key: keyof TemporaryInput) => editable.value && canWrite(key);
  const readonlyReason = computed(() =>
    !canManageTemporary()
      ? '当前账号没有临时面料维护权限，资料只读。'
      : original.value.temporaryEditable === false
      ? '已转开发单，原临时面料只读。'
      : '当前没有可修改的资料，请核对字段权限。'
  );
  const patch = computed(() => temporaryPatch(draft.value, original.value, writable));
  const dirty = computed(() => editable.value && Object.keys(patch.value).length > 0);
  const session = captureSession();
  let active = true,
    epoch = 0;
  const valid = (seq = epoch) => active && seq === epoch && isCurrentSession(session);
  function editColor(index: number, key: 'code' | 'name', value: string) {
    if (!valid() || busy.value || !writable('colors') || !draft.value.colors?.[index]) return;
    draft.value.colors[index][key] = value;
  }
  function close() {
    if (!active) return;
    active = false;
    ++epoch;
    emit('close');
  }
  function another() {
    if (!valid() || busy.value || dirty.value || !original.value.id || blocked.value || !canCreateTemporary()) return;
    ++epoch;
    original.value = {};
    draft.value = {};
    colorTable.value?.reveal(0);
    void nextTick(() => panel.value?.resetChanges?.());
  }
  function lock(reason: string) {
    draft.value = {};
    original.value = {};
    blocked.value = reason;
  }
  async function read(id: Id | undefined, seq: number, afterSave = false) {
    const allowed = () => canManageTemporary() || canChooseTemporary() || (afterSave && canCreateTemporary());
    const min = original.value.version ?? 0;
    try {
      if (!id || !allowed()) throw new Error('缺少临时面料主键或回读权限');
      const { data } = await developmentApi.temporaryDetail(id);
      if (!valid(seq)) return false;
      if (!allowed() || data?.id !== id || !Number.isSafeInteger(data.version) || data.version < min) throw new Error('临时面料版本异常');
      const next: Partial<TemporaryInput> = {};
      for (const key of visible.value) if (data[key] != null) next[key] = data[key];
      if (lineView('colors')) next.colors = colorPayload(data.colors);
      original.value = { ...next, id, version: data.version, temporaryCode: data.temporaryCode, temporaryEditable: data.temporaryEditable };
      draft.value = { ...next, colors: next.colors?.map((item) => ({ ...item })) };
      if (!afterSave) emit('observed', id, data.version, data.temporaryEditable);
      return true;
    } catch (error) {
      if (valid(seq)) {
        lock(afterSave ? '临时面料已保存，未能读取最新资料，请关闭后重新查询。' : '临时面料已变化或不可访问，请关闭后重新查询。');
        errorReporter.captureError(error);
      }
      return false;
    }
  }
  onMounted(async () => {
    if (!props.id) return;
    const seq = ++epoch;
    await read(props.id, seq);
    if (!valid(seq)) return;
    loading.value = false;
    await nextTick();
    if (valid(seq)) panel.value?.resetChanges?.();
  });
  function validate() {
    for (const key of visible.value) {
      if (!writable(key) || (original.value.id && !(key in patch.value))) continue;
      const value = draft.value[key]?.trim();
      if (temporaryRequired.includes(key) && !value) return '请填写' + temporaryLabels[key];
      if (value && numericKeys.includes(key) && !/^\d{1,14}(?:\.\d{1,8})?$/.test(value))
        return temporaryLabels[key] + '须为非负数，整数最多 14 位，小数最多 8 位';
    }
    const colors = patch.value.colors;
    if (!colors) return;
    if (colors.length > maxColors) return '颜色最多可添加 ' + maxColors + ' 行';
    const issue = materialColorIssue(colors);
    if (issue || colors.some((c) => c.code.length > 100 || c.name.length > 100)) {
      const index = colors.findIndex((c, i) => c.code.length > 100 || c.name.length > 100 || !!materialColorIssue(colors.slice(0, i + 1)));
      colorTable.value?.reveal(index);
      return '第' + (index + 1) + '行' + (issue || '色号和颜色名称各最多 100 个字');
    }
  }
  async function save() {
    if (!valid() || busy.value || !dirty.value || !editable.value) return false;
    const issue = validate();
    if (issue) {
      message.warning(issue);
      return false;
    }
    const seq = ++epoch;
    const restore = panel.value?.captureScroll?.();
    saving.value = true;
    try {
      let id = original.value.id;
      if (id && original.value.version != null) await developmentApi.updateTemporary({ ...patch.value, id, version: original.value.version });
      else if (!id) id = (await developmentApi.createTemporary(patch.value as TemporaryInput))?.data;
      else return false;
      if (!valid(seq)) return false;
      if (typeof id !== 'string' || !id || id === '0' || id.trim() !== id) id = undefined;
      const loaded = await read(id, seq, true);
      if (!valid(seq)) return false;
      emit('saved', id);
      await nextTick();
      if (!valid(seq)) return false;
      panel.value?.resetChanges?.();
      if (!loaded) return false;
      message.success('临时面料已保存');
      if (restore) await restore().catch((error) => errorReporter.captureError(error));
    } catch (error) {
      if (!valid(seq)) return false;
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) lock('保存结果未知，请关闭后刷新临时面料列表核对。');
      else if ([30002, 30005, 30038].includes(code)) lock('资料或权限已变化，请关闭后重新查询。');
      errorReporter.captureError(error);
      return false;
    } finally {
      if (valid(seq)) saving.value = false;
    }
  }
  watch(() => [user.permissionVersion, user.fieldPermissionMap, getSessionGeneration()], close);
  onBeforeUnmount(() => {
    active = false;
    ++epoch;
  });
</script>
<style scoped>
  .temporary-hint {
    color: var(--di-secondary);
  }
</style>
