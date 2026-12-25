<!--  * 更新日志  *   * @author lzl  * @date 2026-08-19  *-->
<template>
  <DefaultHomeCard v-if="$privilege('support:changeLog:query')" extra="更多" icon="FlagOutlined" title="更新日志" @extraClick="onMore">
    <a-empty v-if="$lodash.isEmpty(data)" />
    <ul v-else>
      <template v-for="item in data" :key="item.id">
        <li class="un-read">
          <a class="content" @click="goDetail(item)">
            <a-badge status="geekblue" /> {{ $enumPlugin.getDescByValue('CHANGE_LOG_TYPE_ENUM', item.type) }}：{{ item.updateVersion }} 版本
          </a>
          <span class="time"> {{ item.publicDate }}</span>
        </li>
      </template>
    </ul>
  </DefaultHomeCard>
  <ChangeLogForm ref="modalRef" />
</template>
<script setup lang="ts">
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, ref } from 'vue';
  import { useRouter } from 'vue-router';
  import { errorReporter } from '/@/lib/error-reporter';
  import { changeLogApi } from '/@/api/support/change-log-api';
  import DefaultHomeCard from '/@/views/system/home/components/default-home-card.vue';
  import ChangeLogForm from '/@/views/support/change-log/view/form.vue';
  const router = useRouter();
const queryForm = { pageNum: 1, pageSize: PAGE_SIZE, searchCount: false };
  type ChangeLog = { id: string; type: number; updateVersion: string; publicDate: string; content: string; link: string };
  const data = ref<ChangeLog[]>([]);
const loading = ref(false); // 查询列表
  async function queryChangeLog() {
    if (!useUserStore().hasPermission('support:changeLog:query')) return;
    loading.value = true;
    try {
      let queryResult = await changeLogApi.queryPage(queryForm);
      data.value = queryResult.data.list.slice(0, 8);
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      loading.value = false;
    }
  }
onMounted(queryChangeLog); // 查看更多
  function onMore() {
    router.push({ path: '/support/change-log/list' });
  } // 进入详情
  const modalRef = ref();
function goDetail(data: ChangeLog) {
    modalRef.value.show(data);
  }
</script>
<style lang="less" scoped>
  ul li {
    margin-bottom: 8px;
    display: flex;
    justify-content: space-between;
    .content {
      white-space: nowrap;
      text-overflow: ellipsis;
      overflow: hidden;
      word-break: break-all;
    }
    .time {
      flex-shrink: 0;
      min-width: 75px;
    }
  }
</style>
