<!--  * 底部：版权、公司等信息  *  * @author lzl  * @date 2026-08-19-->
<template>
  <div class="version">
    <span class="copyright"> ©{{ currentYear }} {{ websiteName }} </span>
  </div>
</template>
<script setup lang="ts">
  import dayjs from 'dayjs';
  import { computed } from 'vue';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  const currentYear = dayjs().year();
  const websiteName = computed(() => useAppConfigStore().websiteName);
</script>
<style lang="less" scoped>
  .version {
    font-size: 14px;
    color: var(--di-subtle);
    span {
      color: var(--di-subtle);
    }
    span:hover {
      color: @primary-color;
    }
  }
</style>
