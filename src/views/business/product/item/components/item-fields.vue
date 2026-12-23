<template>
  <component :is="group.main ? ArchiveColumns : 'div'" v-for="group in visibleGroups" :key="group.title">
    <a-card v-if="group.fields.length" :title="group.title" size="small" :bordered="false">
      <a-row :gutter="16">
        <a-col
          v-for="key in group.fields"
          :key="key"
          :xs="24"
          :sm="group.main ? 24 : 12"
          :lg="group.main ? 24 : wide.has(key) ? 12 : 8"
          :xxl="group.main ? 24 : wide.has(key) ? 12 : 6"
        >
          <a-form-item
            :data-change-field="key"
            :label="fieldNames[key]"
            :required="key === 'name' || (key === 'code' && !!draft.id && !draft.autoCode)"
          >
            <template v-if="key === 'categoryId'">
              <CategoryTreeSelect v-if="user.hasPermission('product:category:query')" v-model:value="draft.categoryId" :disabled="locked(key)" />
              <span v-else>{{ draft.categoryId || '—' }}</span>
            </template>
            <template v-else-if="key === 'styleId'">
              <a-space-compact v-if="user.hasPermission('product:style:query')" block>
                <CommonSelect v-model:value="draft.styleId" type="productStyle" :disabled="locked(key)" />
                <a-button
                  v-if="!readonly && !locked('productionMinutes') && user.canViewField('productStyle', 'workMinutes')"
                  :disabled="!draft.styleId"
                  :loading="copying"
                  @click="copyMinutes"
                  >带入工时</a-button
                >
              </a-space-compact>
              <span v-else>{{ draft.styleId || '—' }}</span>
            </template>
            <template v-else-if="key === 'sizeGroupId'">
              <CommonSelect
                v-if="user.hasPermission('product:sizeGroup:query')"
                v-model:value="draft.sizeGroupId"
                type="productSizeGroup"
                :disabled="locked(key)"
              />
              <span v-else>{{ draft.sizeGroupId || '—' }}</span>
            </template>
            <template v-else-if="key === 'setFlag' || key === 'splitBrandFlag'">
              <BooleanSelect
                v-model:value="draft[key]"
                :true-label="key === 'setFlag' ? '套装' : '按品牌生成'"
                :false-label="key === 'setFlag' ? '普通款' : '不分品牌'"
                :placeholder="key === 'setFlag' ? '默认普通款' : '默认不分品牌'"
                :width="165"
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
                :options="choices.filter((row) => row.field === key)"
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
              v-else-if="key.endsWith('Price') || key === 'productionMinutes'"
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
              :placeholder="key === 'code' && !draft.id ? '留空自动生成，也可输入旧款号' : undefined"
              allow-clear
              :disabled="locked(key)"
              @update:value="setText(key, $event)"
            />
            <div v-if="!readonly && !edit(key)" class="denied">【无修改权限】</div>
          </a-form-item>
        </a-col>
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
    :footer="null"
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
      <a-space>
        <a-button :disabled="saving" @click="cancelAdd">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="!adding.dataLabel.trim() || !canAdd(adding.field)" @click="confirmAdd">
          确认新增并选用
        </a-button>
      </a-space>
    </a-form>
  </a-modal>
</template>
<script setup lang="ts">
  import ArchiveColumns from '/@/components/business/archive-columns.vue';
  import { decimalInput } from '/@/lib/decimal';
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import type { ProductOption, OptionInput } from '/@/api/business/product/item/item-model';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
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

  const props = defineProps<{ readonly: boolean }>();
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
  const groups: { title: string; fields: Field[] }[] = [
    {
      title: '款号资料',
      fields: [
        'code',
        'name',
        'categoryId',
        'styleId',
        'sizeGroupId',
        'unitId',
        'setFlag',
        'splitBrandFlag',
        'productYear',
        'seasonId',
        'seriesId',
        'waveId',
        'genderId',
        'theme',
        'sampleStageId',
      ],
    },
    { title: '价格（元）', fields: ['tagPrice', 'outPrice', 'costPrice', 'processingPrice', 'developmentPrice', 'bulkPrice'] },
    { title: '设计与译名', fields: ['designNo', 'designer', 'designDescription', 'nameEn', 'nameTw', 'nameVi', 'nameJa'] },
    {
      title: '生产与面料',
      fields: [
        'productionType',
        'productionMinutes',
        'technologistId',
        'markerMakerId',
        'patternMakerId',
        'draftsmanId',
        'fabricSeriesId',
        'composition1',
        'composition2',
        'composition3',
        'washing',
        'executionStandard',
        'safetyCategory',
      ],
    },
    { title: '其他资料', fields: ['referenceUrl', 'description', 'remark'] },
  ];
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
    groups
      .map((g, index) => ({ ...g, main: index === 0, fields: g.fields.filter((key) => user.canViewField('productItem', key)) }))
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
    (key === 'code' && !!draft.value.autoCode) ||
    (key === 'setFlag' && !!draft.value.ownerSetId) ||
    (!!draft.value.skus?.length && ['code', 'setFlag', 'splitBrandFlag', 'sizeGroupId'].includes(key));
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
      if (visibleGroups.value.some((group) => group.fields.some(isDict))) void loadOptions();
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
  const copying = ref(false);
  async function copyMinutes() {
    const target = draft.value;
    const id = target.styleId;
    if (
      !id ||
      copying.value ||
      locked('productionMinutes') ||
      !user.hasPermission('product:style:query') ||
      !user.canViewField('productStyle', 'workMinutes')
    )
      return;
    const session = captureSession();
    copying.value = true;
    try {
      const { data } = await productStyleApi.queryDetail(id);
      if (!isCurrentSession(session) || target !== draft.value || id !== target.styleId) return;
      if (data.workMinutes == null) message.info('该风格未设置参考工时');
      else target.productionMinutes = data.workMinutes;
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      copying.value = false;
    }
  }
</script>
