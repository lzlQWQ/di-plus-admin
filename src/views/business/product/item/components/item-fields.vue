<template>
  <component :is="group.main ? ArchiveColumns : 'div'" v-for="group in visibleGroups" :key="group.title">
    <a-card v-if="group.fields.length" :title="group.title" size="small" :bordered="false">
      <a-row :gutter="16">
        <template v-for="key in group.fields" :key="key">
          <a-col v-if="key === 'executionStandard' && (canApplyStandard || canCopyCategory)" :xs="24" :sm="12" :lg="8" :xxl="6">
            <a-form-item label="执行标准来源">
              <a-space-compact v-if="canApplyStandard" block>
                <CommonSelect type="productStandard" v-model:value="standardId" :disabled="applyingStandard" placeholder="选择已启用的标准" />
                <a-button data-design-button="带入" :disabled="!standardId" :loading="applyingStandard" @click="applyStandard">带入</a-button>
              </a-space-compact>
              <a-button data-design-button="带入当前分类标准" v-if="canCopyCategory" type="link" size="small" :loading="copying" @click="copyReference('executionStandard')">
                带入当前分类标准
              </a-button>
            </a-form-item>
          </a-col>
          <a-col v-if="user.canViewField('productItem',key) && design.shown(key)" :xs="24" :sm="group.main ? 24 : 12" :lg="group.main ? 24 : wide.has(key) ? 12 : 8" :xxl="group.main ? 24 : wide.has(key) ? 12 : 6">
            <a-form-item
              :data-design-field="key" :data-change-field="key"
              :label="fieldNames[key]"
              :required="edit(key) && ((!!draft.id && (key === 'name' || key === 'code')) || isRequired(design.schema.value?.appearance, key))"
            >
              <template v-if="key === 'categoryId'">
                <CategoryTreeSelect v-if="user.hasPermission('product:category:query')" v-model:value="draft.categoryId" :disabled="locked(key)" />
                <span v-else>—</span>
              </template>
              <template v-else-if="key === 'styleId'">
                <a-space-compact v-if="user.hasPermission('product:style:query')" block>
                  <CommonSelect v-model:value="draft.styleId" type="productStyle" :disabled="locked(key)" />
                  <a-button data-design-button="带入工时"
                    v-if="!readonly && !locked('productionMinutes') && user.canViewField('productStyle', 'workMinutes')"
                    :disabled="!draft.styleId"
                    :loading="copying"
                    @click="copyReference('productionMinutes')"
                    >带入工时</a-button
                  >
                </a-space-compact>
                <span v-else>—</span>
              </template>
              <template v-else-if="key === 'sizeGroupId'">
                <SwitchSizeGroup
                  v-if="user.hasPermission('product:sizeGroup:query')"
                  v-model="draft"
                  :disabled="locked(key)"
                />
                <span v-else>—</span>
              </template>
              <template v-else-if="key === 'setFlag' || key === 'splitBrandFlag'">
                <BooleanSelect
                  v-model:value="draft[key]"
                  :true-label="key === 'setFlag' ? '套装' : '按品牌生成'"
                  :false-label="key === 'setFlag' ? '普通款' : '不分品牌'"
                  :placeholder="key === 'setFlag' ? '默认普通款' : '默认不分品牌'"
                  style="width: 100%"
                  :disabled="locked(key)"
                />
              </template>
              <EnumSelect
                v-else-if="key === 'productionType'"
                v-model:value="draft.productionType"
                enum-name="PRODUCT_PRODUCTION_ENUM"
                :disabled="locked(key)"
              />
              <a-select
                v-else-if="key === 'productYear'"
                v-model:value="draft.productYear"
                allow-clear
                show-search
                option-filter-prop="label"
                :options="years"
                :disabled="locked(key)"
                style="width: 100%"
              />
              <template v-else-if="isDict(key)">
                <DictSelect
                  :value="draft[key]"
                  :options="choices.filter((row: ProductOption) => row.field === key)"
                  :loading="loading"
                  :allow-add="canAdd(key)"
                  :option-name="fieldNames[key]"
                  @open="loadOptions"
                  @add="startAdd(key, $event)"
                  @change="setText(key, $event)"
                  :dict-code="PRODUCT_DICT[key]"
                  :use-id="key !== 'theme'"
                  mode=""
                  width="100%"
                  :disabled="locked(key)"
                />
              </template>
              <template v-else-if="key.endsWith('Id')">
                <CommonSelect
                  v-if="!locked(key) && user.hasPermission('system:user:query') && user.canViewField('systemUser', 'realName')"
                  :value="textValue(key)"
                  type="user"
                  :disabled="locked(key)"
                  @change="setText(key, $event)"
                />
                <span v-else>{{ staffName(key) }}</span>
                <span v-if="draft.id && user.administratorFlag && draft[key]">（ID {{ draft[key] }}）</span>
              </template>
              <a-input-number
                :formatter="decimalInput"
                v-else-if="key.endsWith('Price') || key === 'productionMinutes' || key === 'volume'"
                :value="textValue(key)"
                string-mode
                :precision="4"
                :min="0"
                :disabled="locked(key)"
                style="width: 100%"
                @change="setText(key, $event)"
              />
              <a-textarea
                v-else-if="wide.has(key)"
                :value="textValue(key)"
                :disabled="locked(key)"
                :auto-size="{ minRows: 1, maxRows: 4 }"
                @update:value="setText(key, $event)"
              />
              <a-input
                v-else
                :value="textValue(key)"
                :title="key === 'code' ? textValue(key) : undefined"
                :class="{ 'item-code': key === 'code' }"
                :placeholder="!draft.id && key === 'name' ? '必填，启用自动款名时可留空' : !draft.id && key === 'code' ? '留空自动生成，也可输入旧款号' : undefined"
                :maxlength="key === 'code' ? 64 : undefined"
                allow-clear
                :disabled="locked(key)"
                @update:value="setText(key, $event)"
              >
                <template v-if="key === 'code' && stageName && user.canViewField('productItem', 'designFlag')" #suffix>
                  <span class="item-stage">{{ stageName }}</span>
                </template>
              </a-input>
              <div v-if="!readonly && !edit(key)" class="denied">【无修改权限】</div>
            </a-form-item>
          </a-col>
          <FieldSlot :after="key" :full="group.main" :disabled="readonly" />
        </template>
      </a-row>
    </a-card>
    <slot v-if="group.main" name="adjacent" />
  </component>
  <a-modal
    v-if="adding"
    :open="true"
    :title="'新增' + fieldNames[adding.field]"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    :width="420"
    @cancel="cancelAdd"
  >
    <a-alert type="info" show-icon message="确认后选项将立即共享。当前款号需另行保存，放弃修改不会删除该选项。" />
    <a-form layout="vertical" style="margin-top: 16px" @submit.prevent>
      <a-form-item label="显示名称" required>
        <a-input v-model:value="adding.dataLabel" :maxlength="100" :disabled="saving" autofocus placeholder="请输入选项名称" />
      </a-form-item>
      <a-form-item label="字典键" extra="同一分类内唯一，留空时使用显示名称">
        <a-input v-model:value="adding.dataValue" :maxlength="100" :disabled="saving" :placeholder="adding.dataLabel.trim() || '默认使用显示名称'" />
      </a-form-item>
    </a-form>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="saving" @click="cancelAdd">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="!adding.dataLabel.trim() || !canAdd(adding.field)" @click="confirmAdd">
          确认新增并选用
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import FieldSlot from '/@/components/business/design/field-slot.vue';
  import { useDesign } from '/@/components/business/design/page-design';
  import { isRequired } from '/@/components/business/design/required-fields';
  const design=useDesign();
  import ArchiveColumns from '/@/components/business/archive-columns.vue';
  import { decimalInput, displayDecimal } from '/@/lib/decimal';
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import type { ProductOption, OptionInput } from '/@/api/business/product/item/item-model';
  import { message, Modal } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { productStandardApi } from '/@/api/business/product/standard/standard-api';
  import { productCategoryApi } from '/@/api/business/product/category/category-api';
  import { productStyleApi } from '/@/api/business/product/style/style-api';
  import { fieldNames, type ItemFields, type Draft } from '/@/api/business/product/item/item-model';
  import { PRODUCT_DICT } from '/@/constants/business/product/item/item-const';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  import { itemGroups } from './item-sections';
  import SwitchSizeGroup from './switch-size-group.vue';
  const props = defineProps<{ readonly: boolean; section: string; stageName?: string }>();
  const draft = defineModel<Draft>({ required: true });
  import { useDictStore } from '/@/store/modules/system/dict';
  import { MATERIAL_YEAR } from '/@/constants/support/dict-const';
  const dict = useDictStore();
  const years = computed(() =>
    (dict.getDictData(MATERIAL_YEAR) as { dataLabel: string; dataValue: string; disabledFlag?: boolean }[])
      .filter((d) => !d.disabledFlag && /^[1-9]\d{0,3}$/.test(d.dataValue))
      .map((d) => ({ value: parseInt(d.dataValue, 10), label: d.dataLabel }))
      .sort((a, b) => b.value - a.value)
  );
  const user = useUserStore();
  type Field = keyof ItemFields;
  function staffName(key: Field) {
    if (!user.canViewField('systemUser', 'realName')) return '—';
    const names = {
      technologistId: draft.value.technologistName,
      markerMakerId: draft.value.markerMakerName,
      patternMakerId: draft.value.patternMakerName,
      draftsmanId: draft.value.draftsmanName,
    };
    return names[key as keyof typeof names] || '—';
  }
  const visibleGroups = computed(() =>
    itemGroups
      .filter((group) => group.section === props.section)
      .map((g) => ({ ...g, main: g.section === 'base', fields: g.fields.filter((key) => user.canViewField('productItem', key) || design.fields.value.some(item=>item.field.anchor===key)) }))
      .filter((g) => g.main || g.fields.length)
  );
  const wide = new Set<Field>([
    'designDescription',
    'composition1',
    'composition2',
    'composition3',
    'washing',
    'description',
    'remark',
    'referenceUrl',
  ]);
  const edit = (key: Field) => user.canEditField('productItem', key);
  const locked = (key: Field) =>
    props.readonly ||
    !edit(key) ||
    (key === 'setFlag' && !!draft.value.ownerSetId) ||
    (!!draft.value.skus?.length && ['setFlag', 'splitBrandFlag', 'sizeGroupId'].includes(key));
  const textValue = (key: Field) => (typeof draft.value[key] === 'string' ? (draft.value[key] as string) : undefined);
  const isDict = (key: Field): key is keyof typeof PRODUCT_DICT => Object.hasOwn(PRODUCT_DICT, key);
  function setText(key: Field, value: unknown) {
    if (!locked(key)) Object.assign(draft.value, { [key]: typeof value === 'string' ? value : undefined });
  }
  const choices = ref<ProductOption[]>([]);
  const loading = ref(false);
  const saving = ref(false);
  const adding = ref<OptionInput>();
  const optionSession = captureSession();
  let generation = 0;
  let request = 0;
  const canAdd = (key: keyof typeof PRODUCT_DICT) =>
    !locked(key) &&
    user.canViewField('productItem', key) &&
    user.hasPermission('product:item:option:add') &&
    (draft.value.id ? user.hasPermission('product:item:query') && user.hasPermission('product:item:update') : user.hasPermission('product:item:add'));

  // 换行、授权变化及关闭后，旧响应不得回填下一条记录。
  function invalidate() {
    generation++;
    request++;
    adding.value = undefined;
    choices.value = [];
    loading.value = false;
    saving.value = false;
  }
  watch(
    () => [draft.value.id, user.permissionVersion, user.fieldPermissionMap] as const,
    () => {
      invalidate();
      // 已选值需要回显名称。空白新建和没有已选值的分组等展开下拉框再加载。
      const needsLabel = (key: Field) => isDict(key) && user.canViewField('productItem', key) && !!draft.value[key];
      if (visibleGroups.value.some((group) => group.fields.some(needsLabel))) void loadOptions();
    },
    { immediate: true }
  );
  onBeforeUnmount(invalidate);

  async function loadOptions() {
    if (loading.value || saving.value || !isCurrentSession(optionSession)) return;
    const token = ++request;
    loading.value = true;
    try {
      const { data } = await itemApi.options(optionSession);
      if (token === request && isCurrentSession(optionSession)) {
        choices.value = data.filter((row) => user.canViewField('productItem', row.field));
      }
    } catch (error) {
      if (token === request && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (token === request) loading.value = false;
    }
  }
  function cancelAdd() {
    if (!saving.value) adding.value = undefined;
  }
  function startAdd(field: keyof typeof PRODUCT_DICT, text: string) {
    if (!canAdd(field) || !isCurrentSession(optionSession) || saving.value) return;
    const { id, ownerSetId } = draft.value;
    adding.value = { id, ownerSetId, field, dataLabel: text.slice(0, 100), dataValue: '' };
  }
  async function confirmAdd() {
    const input = adding.value;
    if (!input || saving.value || !canAdd(input.field) || !isCurrentSession(optionSession)) return;
    const dataLabel = input.dataLabel.trim();
    if (!dataLabel) return;
    const dataValue = input.dataValue.trim() || dataLabel;
    if (choices.value.some((row) => row.field === input.field && row.dataValue === dataValue)) {
      message.warning('该分类已有相同的键，请选择已有选项或修改字典键');
      return;
    }
    const token = generation;
    request++;
    loading.value = false;
    saving.value = true;
    try {
      const { data } = await itemApi.addOption({ ...input, dataLabel, dataValue }, optionSession);
      if (token !== generation || !isCurrentSession(optionSession) || !canAdd(input.field) || data.field !== input.field) return;
      choices.value.push(data);
      setText(input.field, input.field === 'theme' ? data.dataValue : data.id);
      adding.value = undefined;
      message.success('已新增并选用，请保存款号');
    } catch (error) {
      if (token !== generation || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      if (!(error as { code?: number })?.code) {
        adding.value = undefined;
        message.warning('请重新打开下拉框核实新增结果，避免重复新增');
      }
    } finally {
      if (token === generation) saving.value = false;
    }
  }
  // 款号保存自己的文字快照，历史手填值不依赖来源是否仍然启用。
  const standardId = ref<Id>();
  const applyingStandard = ref(false);
  const canApplyStandard = computed(
    () =>
      !locked('executionStandard') &&
      user.canViewField('productItem', 'executionStandard') &&
      user.hasPermission('product:standard:query') &&
      user.hasPermission('product:item:query') &&
      user.canViewField('productStandard', 'name') &&
      user.canViewField('productStandard', 'standard')
  );
  watch([draft, canApplyStandard], () => (standardId.value = undefined));
  async function applyStandard() {
    const id = standardId.value;
    if (!canApplyStandard.value || !id || applyingStandard.value) return;
    const target = draft.value;
    const { executionStandard, safetyCategory } = target;
    const session = captureSession();
    applyingStandard.value = true;
    try {
      const { data } = await productStandardApi.queryReference(id);
      if (!isCurrentSession(session) || target !== draft.value || id !== standardId.value || !canApplyStandard.value || data.id !== id) return;
      if (target.executionStandard !== executionStandard || target.safetyCategory !== safetyCategory) {
        return message.info('内容已修改，如需覆盖请重新带入');
      }
      if (!data.standard || data.standard.length > 200) return message.warning('请核对执行标准，款号最多支持 200 个字符');
      const includeSafe =
        !locked('safetyCategory') && user.canViewField('productItem', 'safetyCategory') && user.canViewField('productStandard', 'safe');
      if (includeSafe && data.safe && data.safe.length > 100) return message.warning('安全类别超过 100 个字符，请修改后再带入');
      const apply = (replace: boolean) => {
        if (!isCurrentSession(session) || target !== draft.value || id !== standardId.value || !canApplyStandard.value) return;
        if (target.executionStandard !== executionStandard || target.safetyCategory !== safetyCategory) {
          return message.info('内容已修改，请重新带入');
        }
        if (replace || !executionStandard) target.executionStandard = data.standard ?? undefined;
        if (includeSafe && data.safe && (replace || !safetyCategory) && !locked('safetyCategory')) target.safetyCategory = data.safe;
        standardId.value = undefined;
        if(target.executionStandard!==executionStandard||target.safetyCategory!==safetyCategory)design.queue('详情·带入');
        message.success('已带入所选标准资料');
      };
      const replace = (executionStandard && executionStandard !== data.standard) || (includeSafe && data.safe && safetyCategory && safetyCategory !== data.safe);
      if (!replace) return apply(false);
      Modal.confirm({
        title: '标准资料与已填内容不同',
        content: '确认替换已有内容？取消后保留原值。',
        okText: '确认替换',
        cancelText: '取消',
        onOk: () => apply(true),
      });
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      applyingStandard.value = false;
    }
  }
  const copying = ref(false);
  const canCopyCategory = computed(() =>
    !!draft.value.categoryId && !locked('executionStandard') && user.canViewField('productItem', 'categoryId') &&
    user.canViewField('productItem', 'executionStandard') && user.hasPermission('product:category:query') &&
    user.canViewField('productCategory', 'standard')
  );
  async function copyReference(field: 'executionStandard' | 'productionMinutes') {
    const category = field === 'executionStandard';
    const target = draft.value;
    const source = category ? 'categoryId' : 'styleId';
    const id = target[source];
    const previous = target[field];
    const session = captureSession();
    const active = () => isCurrentSession(session) && target === draft.value && id === target[source] &&
      target[field] === previous && (category ? canCopyCategory.value :
        !locked(field) && user.hasPermission('product:style:query') && user.canViewField('productStyle', 'workMinutes') &&
        user.canViewField('productItem', source) && user.canViewField('productItem', field));
    if (!id || copying.value || !active()) return;
    copying.value = true;
    try {
      const text = category ? (await productCategoryApi.queryDetail(id)).data.standard : (await productStyleApi.queryDetail(id)).data.workMinutes;
      if (!active()) return;
      if (text == null || text === '') return message.info(category ? '该分类未设置执行标准' : '该风格未设置参考工时');
      if (category && text.length > 200) return message.warning('款号执行标准最多支持 200 个字符');
      const apply = () => {
        if(active()&&previous!==text){target[field]=text;design.queue(category?'详情·带入当前分类标准':'详情·带入工时')}
      };
      if (!category && previous != null && displayDecimal(previous) === displayDecimal(text)) return;
      if (!previous || previous === text) return apply();
      Modal.confirm({
        title: category ? '替换已有执行标准？' : '替换已有生产工时？',
        content: category ? previous + ' → ' + text : displayDecimal(previous) + ' → ' + displayDecimal(text),
        okText: '确认替换',
        cancelText: '取消',
        onOk: apply,
      });
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      copying.value = false;
    }
  }
</script>
<style scoped>
  .item-code { width: 100%; min-width: 0; }
  .item-code :deep(input) { min-width: 0; }
  .item-code :deep(input:not(:focus)) { text-overflow: ellipsis; }
  .item-code :deep(.ant-input-suffix) { flex-shrink: 0; }
  .item-stage {
    margin-inline-start: 3px;
    color: var(--di-danger, #d32029);
    font-size: 18px;
    font-weight: 700;
    line-height: 1;
    white-space: nowrap;
  }
</style>
