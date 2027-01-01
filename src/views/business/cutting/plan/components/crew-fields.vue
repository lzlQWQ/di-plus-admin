<template>
  <section v-if="visible.length" class="crew" aria-label="裁剪责任人">
    <div class="crew-grid">
      <a-form-item
        v-for="role in visible"
        :key="role.key"
        :name="role.key"
        :label="role.label"
        :data-change-field="role.key"
        :required="required(role.key)"
      >
        <CommonSelect
          v-if="writable(role.key)"
          type="personnelEmployee"
          multiple
          remote-search
          :value="draft[role.key]"
          :historical-labels="previousNames(original, role)"
          :disabled="disabled"
          :aria-label="role.label"
          :placeholder="'选择' + role.label"
          @update:value="assign(role, $event)"
        />
        <span v-else-if="original">{{ crewText(original, role.key) }}</span>
      </a-form-item>
    </div>
    <div v-if="references.length" class="crew-references">
      <span v-for="column in references" :key="column.key">
        <span class="note">{{ column.title }}</span> {{ column.companyDisplay(draft) }}
      </span>
    </div>
    <p v-if="visible.some((role) => writable(role.key))" class="note">同岗可选多人，按选择顺序登记。责任人不参与自动计薪。</p>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { message } from 'ant-design-vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import type { Id } from '/@/types/id';
  import type { CuttingFields, CuttingPlan } from '/@/api/business/cutting/plan/plan-model';
  import { complete, crewText, duties, previousNames, validMembers, type CrewKey, type Duty } from '/@/constants/business/cutting/plan/crew';

  const props = defineProps<{
    draft: CuttingFields;
    original?: CuttingPlan;
    scopeKey: string;
    shown: (key: string) => boolean;
    writable: (key: string) => boolean;
    required: (key: string) => boolean;
    disabled: boolean;
  }>();
  const emit = defineEmits<{ assign: [scopeKey: string, key: CrewKey, employees: Id[]] }>();
  const visible = computed(() => duties.filter((role) =>
    props.shown(role.key) && (props.original ? complete(props.original, role) : props.writable(role.key))));
  const references = useProductionReferences<CuttingFields>(() => [props.draft], duties.map((role) => ({
    source: 'personnelEmployee' as const, label: role.label, slot: role.key,
    enabled: () => visible.value.includes(role) && !!props.draft[role.key]?.length, id: (row: CuttingFields) => row[role.key],
  })), 'detail');

  function assign(role: Duty, value: Id | Id[] | undefined) {
    if (props.disabled || !visible.value.includes(role) || !props.writable(role.key)) return;
    const employees = value ?? [];
    if (!validMembers(employees)) {
      message.warning('请核对所选员工，同一岗位不能重复');
      return;
    }
    emit('assign', props.scopeKey, role.key, [...employees]);
  }
</script>

<style scoped>
  .crew-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(215px, 100%), 1fr));
    gap: 0 16px;
  }
  .crew-references {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    overflow-wrap: anywhere;
    margin-bottom: 8px;
  }
  .crew-grid :deep(.ant-form-item) {
    min-width: 0;
    margin-bottom: 10px;
  }
  .note {
    color: var(--di-secondary);
  }
</style>
