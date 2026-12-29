<template>
  <a-tabs v-if="user.hasPermission('srm:score:query')" :active-key="tab" @change="switchPage">
    <a-tab-pane key="scores" tab="分类评分档案">
      <ArchiveScores ref="scores" @changed="changed('scores')" />
    </a-tab-pane>
    <a-tab-pane key="requests" tab="评分申请与审批">
      <Applications ref="requests" @changed="changed('requests')" />
    </a-tab-pane>
    <a-tab-pane v-if="canApprove" key="mine" tab="待我审批">
      <Applications ref="mine" mine @changed="changed('mine')" />
    </a-tab-pane>
  </a-tabs>
  <a-result v-else status="403" title="没有分类评分查询权限" />
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import ArchiveScores from '/@/views/business/srm/score/components/archive-scores.vue';
  import Applications from '/@/views/business/srm/score/components/applications.vue';
  defineOptions({ name: 'SrmScoreList' });
  const user = useUserStore();
  const canApprove = computed(() => user.hasPermission('srm:score:approve') && user.canViewField('srmScore', 'status'));
  const scores = shallowRef<InstanceType<typeof ArchiveScores>>();
  const requests = shallowRef<InstanceType<typeof Applications>>();
  const mine = shallowRef<InstanceType<typeof Applications>>();
  const pages = { scores, requests, mine };
  type Tab = keyof typeof pages;
  const tab = ref<Tab>('scores');
  const pendingRefresh = new Set<Tab>();
  function changed(source: Tab) {
    // 各页签分别保留筛选和翻页。首次挂载会自动查询，已打开的页签只在返回时刷新。
    for (const key of Object.keys(pages) as Tab[]) {
      if (source !== key && pages[key].value) pendingRefresh.add(key);
    }
  }
  async function switchPage(key: string | number) {
    if (key !== 'scores' && key !== 'requests' && key !== 'mine') return;
    const current = pages[tab.value].value;
    if (current && !(await current.requestClose())) return;
    if (key === 'mine' && !canApprove.value) return;
    tab.value = key;
    if (pendingRefresh.delete(key)) await pages[key].value?.reload();
  }
  watch(canApprove, (allowed) => {
    if (!allowed && tab.value === 'mine') tab.value = 'scores';
  });
</script>
