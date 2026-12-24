<!--  * 首页 用户头部信息  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <a-card class="user-header">
    <a-page-header :title="welcomeSentence">
      <template #subTitle>
        <a-typography-text v-if="identityLabel" type="secondary" style="margin-inline-start: 0">{{ identityLabel }}</a-typography-text>
      </template>
      <template #extra>
        <a-typography-text type="secondary">{{ dayInfo }}</a-typography-text>
      </template>
      <a-row class="content">
        <span class="left-content">
          <p class="workbench-message">{{ websiteName }}</p>
        </span>
      </a-row>
    </a-page-header>
  </a-card>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { useUserStore } from '/@/store/modules/system/user';
  import { Solar, Lunar } from 'lunar-javascript';
  const userStore = useUserStore();
  const websiteName = computed(() => useAppConfigStore().websiteName);
  const identityLabel = computed(() => userStore.departmentName || ''); // 欢迎语
  const welcomeSentence = computed(() => {
    let sentence = '';
    let now = new Date().getHours();
    if (now > 0 && now <= 6) {
      sentence = '午夜好，';
    } else if (now > 6 && now <= 11) {
      sentence = '早上好，';
    } else if (now > 11 && now <= 14) {
      sentence = '中午好，';
    } else if (now > 14 && now <= 18) {
      sentence = '下午好，';
    } else {
      sentence = '晚上好，';
    }
    return sentence + (userStore.$state.realName || '');
  }); //日期、节日、节气
  const dayInfo = computed(() => {
    //阳历
    let solar = Solar.fromDate(new Date());
    let day = solar.toString();
    let week = solar.getWeekInChinese(); //阴历
    let lunar = Lunar.fromDate(new Date());
    let lunarMonth = lunar.getMonthInChinese();
    let lunarDay = lunar.getDayInChinese(); //节气
    let jieqi = lunar.getJieQi();
    let next = lunar.getNextJieQi();
    let nextJieqi = next.getName() + ' ' + next.getSolar().toYmd();
    return `${day} 星期${week}，农历${lunarMonth}月${lunarDay}${jieqi ? ' · ' + jieqi : ''} · ${nextJieqi}`;
  });
</script>
<style scoped lang="less">
  .user-header {
    width: 100%;
    margin-bottom: 5px;
    :deep(.ant-page-header-heading) {
      flex-wrap: wrap;
      column-gap: 16px;
      .ant-page-header-heading-left {
        flex-wrap: wrap;
        gap: 4px 8px;
      }
      .ant-page-header-heading-extra {
        min-width: 0;
        white-space: normal;
        overflow-wrap: anywhere;
        margin-inline-start: 0;
      }
    }
    @container home (max-width: 620px) {
      :deep(.ant-page-header) {
        padding: 12px;
      }
      :deep(.ant-page-header-heading-title) {
        font-size: 17px;
        white-space: normal;
      }
    }
    padding: 0;
    :deep(.ant-card-body) {
      padding: 0;
    }
    .left-content {
      width: 100%;
      h3 {
        color: var(--di-text);
      }
    }
    .content {
      display: flex;
      justify-content: space-between;
    }
    .workbench-message {
      font-size: 13px;
      color: var(--di-text);
      overflow-wrap: break-word;
      padding: 0;
      margin: 1px 0 0 0;
    }
  }
</style>
