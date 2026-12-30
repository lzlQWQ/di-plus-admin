<template>
  <div class="supplier-choice">
    <template v-if="enabled === false">
      <PartnerSelect
        v-if="canReference('supplier') && (value || picking || library)"
        :value="value"
        :label="name"
        kind="supplier"
        placeholder="搜索供应商档案"
        :disabled="!editable || disabled || !!fixed"
        @pick="setPartner"
      />
      <span v-else-if="library">{{ name || '无供应商档案查看权限' }}</span>
      <a-input
        v-else
        :value="name"
        :disabled="!editable || disabled || !!fixed"
        :maxlength="160"
        allow-clear
        placeholder="手填供应商名称"
        @update:value="emit('update:name', $event)"
      />
      <small v-if="library && !value && name && canReference('supplier')">原文字 · {{ name }}</small>
      <a-button v-if="library && editable && !value && name && !fixed" :disabled="disabled" @click="clear">清空原文字</a-button>
      <a-button v-if="editable && canReference('supplier') && !fixed && !library" :disabled="disabled" @click="toggle">
        {{ value || picking ? '转手填' : '选档案' }}
      </a-button>
    </template>
    <template v-else>
      <span>{{ name || (value ? '已关联供方' : '尚未选商') }}</span>
      <a-button v-if="enabled && editable && authorized && (transfer || fixed)" :disabled="disabled || checking || !categoryId" @click="choose">
        {{ fixed ? '确认供方' : value ? '重新选商' : '选择供方' }}
      </a-button>
      <a-button v-if="enabled && editable && (value || name) && transfer && !fixed && authorized" :disabled="disabled || checking" @click="clear">
        清空
      </a-button>
    </template>
  </div>
  <ReferenceValues v-if="enabled && value" source="partnerSupplier" label="当前供应商档案" :id="value"
    :enabled="!!active && canReference('supplier')" />
  <a-button v-if="failed" type="link" @click="reload">选商校验失败，重试</a-button>
  <small v-else-if="checking">正在核对供货范围…</small>
  <template v-else-if="enabled">
    <small v-if="!authorized && editable">请核对选商和供应商、评分、分类、合作状态查看权限</small>
    <small v-else-if="!categoryId && editable">请先选择物料分类</small>
    <small v-else-if="value && !candidate && authorized">当前供方不在本分类的可选范围内</small>
    <template v-if="candidate && authorized">
      <div v-for="line in candidate.lines" :key="line.categoryId" class="grade">
        <a-tag>{{ gradeLabel(line.grade) }}</a-tag
        >{{ stateLabel(line.state) }}
        <div>{{ [line.mainName, line.firstName, line.categoryName].join(' / ') }}</div>
        <div v-for="field in directory.columns.value" :key="field.dataIndex">{{ field.title }} · {{ field.companyDisplay(line) }}</div>
        <div v-if="line.explanation && user.canViewField('srmScore', 'gradeReason')">{{ line.explanation }}</div>
      </div>
      <a v-if="website" :href="website.href" rel="noopener noreferrer" target="_blank">{{ website.host }}</a>
      <small v-if="choice?.reason">选用原因 · {{ choice.reason }}</small>
    </template>
    <small v-if="editable && !transfer">更换或清空原供方需要转供权限</small>
    <SupplierPicker v-if="authorized && editable && categoryId" :key="categoryId" ref="picker" @select="pick" />
  </template>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { canReference } from '/@/components/business/partner/reference';
  import SupplierPicker from '/@/components/business/srm/supplier-picker.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { selectionApi } from '/@/api/business/srm/selection/selection-api';
  import {
    canSelect,
    gradeLabel,
    stateLabel,
    supplierWebsite,
    type SupplierChoice,
    type Candidate,
    type CandidateLine,
  } from '/@/api/business/srm/selection/selection-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';

  const props = defineProps<{
    active?: boolean;
    showCategory?: boolean;
    accessory: boolean;
    library?: boolean;
    editable: boolean;
    disabled: boolean;
    fixed?: Id;
    categoryId?: Id | null;
    value?: Id | null;
    name?: string | null;
    originalId?: Id | null;
    originalCategory?: Id | null;
  }>();
  const emit = defineEmits<{ 'update:value': [id: Id | null]; 'update:name': [name: string | null] }>();
  const user = useUserStore();
  const picker = ref<InstanceType<typeof SupplierPicker>>();
  const enabled = ref<boolean>();
  const authorized = computed(() => canSelect('MATERIAL'));
  const checking = ref(false);
  const failed = ref(false);
  const candidate = shallowRef<Candidate>();
  const directory = useReferenceFields<CandidateLine>({
    source: 'srmDirectory', label: '当前供货分类', slot: 'materialCandidateDirectory', view: 'detail',
    rows: () => candidate.value?.lines ?? [], id: (line) => line.categoryId,
    enabled: () => !!props.active && !!props.showCategory && !!enabled.value && authorized.value &&
      !!props.value && candidate.value?.archiveId === props.value && user.hasPermission('srm:directory:query'),
  });
  const choice = shallowRef<SupplierChoice>();
  const website = computed(() => (user.canViewField('srmProfile', 'website') ? supplierWebsite(candidate.value?.website) : undefined));
  const picking = ref(false);
  const transfer = computed(
    () => !props.originalId || user.hasPermission(props.accessory ? 'material:accessory:transfer' : 'material:item:transfer')
  );
  const changed = computed(() => (props.value ?? null) !== (props.originalId ?? null) || props.categoryId !== props.originalCategory);
  function setPartner(row?: { id: Id; name: string }) {
    if (props.disabled || !props.editable || props.fixed) return;
    emit('update:value', row?.id ?? null);
    emit('update:name', row?.name ?? null);
  }
  function toggle() {
    picking.value = !(props.value || picking.value);
    if (!picking.value) emit('update:value', null);
  }
  function clear() {
    choice.value = candidate.value = undefined;
    setPartner();
  }
  function choose() {
    if (!enabled.value || !props.editable || !authorized.value || !props.categoryId || props.disabled || !transfer.value) return;
    picker.value?.showModal({ scene: 'MATERIAL', materialCategoryId: props.categoryId, archiveId: props.fixed });
  }
  function pick(row: SupplierChoice) {
    if (!authorized.value || !transfer.value || !props.editable || props.disabled || (props.fixed && row.archiveId !== props.fixed)) return;
    choice.value = candidate.value = row;
    emit('update:value', row.archiveId);
    emit('update:name', row.name);
  }
  let seq = 0;
  onBeforeUnmount(() => {
    seq++;
  });
  async function reload() {
    const token = ++seq;
    const session = captureSession();
    const active = () => token === seq && isCurrentSession(session);
    const { value: archiveId, categoryId } = props;
    candidate.value = choice.value = undefined;
    checking.value = true;
    failed.value = false;
    try {
      const response = await selectionApi.status('MATERIAL');
      if (!active()) return;
      enabled.value = response.data;
      if (!response.data || !authorized.value || !categoryId || !archiveId) return;
      const { data } = await selectionApi.candidates({ scene: 'MATERIAL', materialCategoryId: categoryId, archiveId });
      if (!active() || !authorized.value || !data.enabled) return;
      const row = data.candidates.find((entry) => entry.archiveId === archiveId);
      candidate.value = row;
      if (!row && changed.value && props.editable && transfer.value && !props.fixed) {
        clear();
        message.warning('当前供方无法供应新分类，已清空，请重新选商');
      } else if (row && changed.value && props.editable) {
        if (!row.limited && !row.warning) choice.value = { ...row, confirmed: false };
        else message.info('请按当前分类重新确认供方及选用原因');
      }
    } catch (error) {
      if (active()) {
        failed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (active()) checking.value = false;
    }
  }
  // 重新读取已保存物料后，旧选商凭据不再适用。按最新基线核对，不能沿用上一笔确认。
  watch([() => props.categoryId, () => props.originalId, () => props.originalCategory, authorized, () => user.permissionVersion], reload, {
    immediate: true,
  });
  function validate() {
    if (!changed.value || (!props.value && !props.originalId && !props.fixed && !props.name)) return;
    if (checking.value || failed.value || enabled.value == null) return '请先完成供方校验';
    if (!enabled.value) {
      if (props.library && !props.value && props.name) return '请选择有效供应商档案，或清空来源供方';
      return;
    }
    if (!authorized.value) return '当前无选商权限，请核对';
    if (!transfer.value && props.value !== props.originalId) return '当前无转供权限';
    if (!props.value && (props.name || props.fixed)) return '请按规范分类选择有效供应商档案';
    if (props.value && (!choice.value?.stamp || choice.value.archiveId !== props.value)) return '请按当前分类重新确认供应商';
  }
  defineExpose({ choice, validate });
</script>
<style scoped>
  .supplier-choice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .supplier-choice > :first-child {
    flex: 1 1 144px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .grade,
  small {
    display: block;
    margin-block: 6px;
    overflow-wrap: anywhere;
    color: var(--di-secondary);
  }
</style>
