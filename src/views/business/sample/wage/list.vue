<template>
  <SampleList ref="list" kind="wage">
    <template #followup>
      <a-button v-if="allowed" :disabled="list?.locked" @click="form?.showModal()">生产单批量转工资</a-button>
    </template>
  </SampleList>
  <WageForm v-if="allowed" ref="form" @reload-list="list?.refresh()" />
</template>
<script setup lang="ts">
  import SampleList from '/@/components/business/sample/list.vue';
  import WageForm from '/@/views/business/sample/wage/form.vue';
  import { computed, ref } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  const user = useUserStore();
  const form = ref<InstanceType<typeof WageForm>>(),
    list = ref<InstanceType<typeof SampleList>>();
  const allowed = computed(
    () =>
      ['query', 'add', 'batch', 'transfer', 'amount'].every((k) => user.hasPermission('sample:wage:' + k)) &&
      ['date', 'employeeId', 'lines', 'workLineId', 'sourceId', 'workName', 'quantity', 'price'].every(
        (k) => user.canViewField('sampleWage', k) && user.canEditField('sampleWageCreate', k)
      ) &&
      user.canViewField('sampleWage', 'amount')
  );
  defineOptions({ name: 'SampleWageList' });
</script>
