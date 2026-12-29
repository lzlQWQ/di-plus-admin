<template>
  <div class="centers">
    <section v-for="group in groups" :key="group.center">
      <strong>{{ centers[group.center].desc }}</strong>
      <a-tag v-if="group.manual != null">{{ group.manual ? '已人工评分' : '待首次评分' }}</a-tag>
      <span v-if="group.score != null"> {{ displayDecimal(group.score) }} 分</span>
      <span v-if="group.coverage != null"> · 覆盖 {{ displayDecimal(group.coverage) }}%</span>
      <span v-if="group.version != null"> · 版本 {{ group.version }}</span>
      <div v-for="(item, index) in group.items" :key="item.code ?? index" class="item">
        <span v-if="view('name')">{{ item.name }}</span>
        <span v-if="view('weight') && item.weight != null">{{ displayDecimal(item.weight) }}%</span>
        <b v-if="view('score')">{{ displayDecimal(item.score) }}</b>
        <div v-if="view('reason') && item.reason">{{ item.reason }}</div>
      </div>
      <p v-if="group.remark">评价备注 {{ group.remark }}</p>
    </section>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { SRM_SCORE_CENTER_ENUM as centers } from '/@/constants/business/srm/score/score-const';
  import type { Score } from '/@/api/business/srm/score/score-model';
  const props = defineProps<{ row: Score }>();
  const user = useUserStore();
  const view = (k: string) => user.canViewField('srmScore', k);
  const groups = computed(() =>
    (['DEV', 'SUPPLY'] as const)
      .map((center) => {
        const prefix = center === 'DEV' ? 'dev' : 'supply';
        const read = (k: keyof Score) => (view(k) ? props.row[k] : undefined);
        return {
          center,
          score: read(`${prefix}Score`),
          manual: read(`${prefix}Manual`),
          coverage: read(`${prefix}Coverage`),
          version: read(`${prefix}Version`),
          remark: read(`${prefix}Remark`),
          items: view('items') && view('center') ? (props.row.items ?? []).filter((i) => i.center === center) : [],
        };
      })
      .filter((g) => g.score != null || g.manual != null || g.coverage != null || g.items.length || g.remark || g.version != null)
  );
</script>
<style scoped>
  .centers {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(285px, 100%), 1fr));
    gap: 16px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  strong {
    margin-right: 8px;
  }
  .item {
    display: grid;
    grid-template-columns: 1fr auto auto;
    gap: 4px 12px;
    padding: 6px 0;
    border-bottom: 1px solid var(--di-line);
  }
  .item div {
    grid-column: 1/-1;
    color: var(--di-secondary);
  }
  p {
    margin: 8px 0 0;
  }
</style>
