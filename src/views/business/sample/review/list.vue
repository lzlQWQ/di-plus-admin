<template>
  <div class="sample-workspace">
    <SampleList kind="review">
      <template #dispatch="{ review, disabled }">
        <a-button v-if="schedule?.canDispatch" type="primary" :disabled="disabled || schedule.locked" @click="schedule?.openFromReview(review)">
          返修派工
        </a-button>
      </template>
    </SampleList>
    <SampleList ref="schedule" kind="schedule" embedded />
  </div>
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import SampleList from '/@/components/business/sample/list.vue';
  defineOptions({ name: 'SampleReviewList' });
  const schedule = ref<InstanceType<typeof SampleList>>();
</script>
<style scoped>
  .sample-workspace {
    height: 100%;
    min-height: 0;
    min-width: 0;
  }
</style>
