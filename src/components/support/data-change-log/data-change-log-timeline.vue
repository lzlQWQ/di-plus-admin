<!--  * 数据变更记录，以 timeline 形式显示  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-timeline>
    <a-timeline-item v-for="record in tableData" :key="record.id">
      <div class="trace-div">
        <div>
          <!-- 变更摘要由服务端按安全规则生成，避免在组件中拼接敏感内容。 -->
          <div class="operate-content" v-html="record.changeSummary"></div>
          <a href="javascript:void(0)" v-if="record.changeDetail?.fields?.length || record.beforeData || record.afterData" @click="showDetail(record)"
            >（查看修改）</a
          >
        </div>
        <div class="ip-font">
          {{ record.createTime }} | {{ record.operatorUserName }} | {{ record.clientIpRegion }} | {{ record.clientIp }} | {{ record.browser }} |
          {{ record.os }}
        </div>
      </div>
    </a-timeline-item>
  </a-timeline>
</template>
<script setup lang="ts">
  import type { IdInput } from '/@/types/id';

  // 时间线只声明实际展示字段，同时保留旧调用方的数字主键。
  interface TimelineRecord {
    id: IdInput;
    changeSummary?: string | null;
    beforeData?: string | null;
    afterData?: string | null;
    changeDetail?: {
      fields?: { field: string; label?: string; before?: unknown; after?: unknown }[];
    } | null;
    createTime?: string | null;
    operatorUserName?: string | null;
    clientIpRegion?: string | null;
    clientIp?: string | null;
    browser?: string | null;
    os?: string | null;
  }
  defineProps<{ tableData?: TimelineRecord[] }>();
  const emit = defineEmits<{ showDetail: [record: TimelineRecord] }>();
  function showDetail(record: TimelineRecord) {
    emit('showDetail', record);
  }
</script>
<style scoped lang="less">
  .operate-content {
    font-size: 14px;
    display: inline;
  }
  .ip-font {
    margin-top: 5px;
    font-size: 12px;
    color: var(--di-subtle);
    display: block;
  }
</style>
