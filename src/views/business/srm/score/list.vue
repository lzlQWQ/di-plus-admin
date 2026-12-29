<template>
  <a-tabs v-if="user.hasPermission('srm:score:query')" :active-key="tab" @change="switchPage">
    <a-tab-pane key="scores" tab="分类评分档案">
      <ArchiveScores ref="scores" @changed="pendingRefresh = true" />
    </a-tab-pane>
    <a-tab-pane key="requests" tab="评分申请与审批">
      <Applications ref="requests" @changed="pendingRefresh = true" />
    </a-tab-pane>
  </a-tabs>
  <a-result v-else status="403" title="没有分类评分查询权限" />
</template>
<script setup lang="ts">
  import { ref, shallowRef } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import ArchiveScores from '/@/views/business/srm/score/components/archive-scores.vue';
  import Applications from '/@/views/business/srm/score/components/applications.vue';
  defineOptions({ name: 'SrmScoreList' });
  const user = useUserStore();
  const tab = ref('scores');
  const pendingRefresh = ref(false);
  const scores = shallowRef<InstanceType<typeof ArchiveScores>>();
  const requests = shallowRef<InstanceType<typeof Applications>>();
  async function switchPage(key: string | number) {
    const current = tab.value === 'scores' ? scores.value : requests.value;
    if (current && !(await current.requestClose())) return;
    tab.value = String(key);
    if (pendingRefresh.value) {
      pendingRefresh.value = false;
      await (key === 'scores' ? scores.value : requests.value)?.reload();
    }
  }
</script>
