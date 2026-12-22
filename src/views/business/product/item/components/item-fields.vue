<template>
  <a-card v-for="group in visibleGroups" :key="group.title" :title="group.title" size="small" :bordered="false">
    <a-row :gutter="16">
      <a-col v-for="key in group.fields" :key="key" :xs="24" :sm="12" :lg="wide.has(key) ? 12 : 8" :xxl="wide.has(key) ? 12 : 6">
        <a-form-item :data-change-field="key" :label="fieldNames[key]" :required="key === 'name' || key === 'code'">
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
          <a-input-number
            v-else-if="key === 'productYear'"
            v-model:value="draft.productYear"
            :min="1"
            :max="9999"
            :precision="0"
            :disabled="locked(key)"
            style="width: 100%"
          />
          <template v-else-if="isDict(key)">
            <DictSelect
              v-if="user.hasPermission('support:dict:query')"
              v-model:value="draft[key]"
              :dict-code="PRODUCT_DICT[key]"
              use-id
              mode=""
              width="100%"
              :disabled="locked(key)"
            />
            <span v-else>{{ draft[key] || '—' }}</span>
          </template>
          <template v-else-if="key.endsWith('Id')">
            <CommonSelect
              v-if="user.hasPermission('system:user:query')"
              :value="textValue(key)"
              type="user"
              :disabled="locked(key)"
              @change="setText(key, $event)"
            />
            <span v-else>{{ draft[key] || '—' }}</span>
          </template>
          <a-input-number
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
          <a-input v-else :value="textValue(key)" allow-clear :disabled="locked(key)" @update:value="setText(key, $event)" />
          <div v-if="!readonly && !edit(key)" class="denied">【无修改权限】</div>
        </a-form-item>
      </a-col>
    </a-row>
  </a-card>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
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
  const visibleGroups = computed(() =>
    groups.map((g) => ({ ...g, fields: g.fields.filter((key) => user.canViewField('productItem', key)) })).filter((g) => g.fields.length)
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
    (!!draft.value.skus?.length && ['code', 'setFlag', 'splitBrandFlag', 'sizeGroupId'].includes(key));
  const textValue = (key: Field) => (typeof draft.value[key] === 'string' ? (draft.value[key] as string) : undefined);
  const isDict = (key: Field): key is keyof typeof PRODUCT_DICT => key in PRODUCT_DICT;
  function setText(key: Field, value: unknown) {
    if (!locked(key)) Object.assign(draft.value, { [key]: typeof value === 'string' ? value : undefined });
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
