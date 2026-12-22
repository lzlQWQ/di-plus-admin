<!--  *  客服人员弹窗   *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :open="visible" title="联系客服人员" :dirty="false" @close="hide">
    <a-row><div style="margin-left: 180px; font-weight: bolder">请通过公司内部服务台提交问题。</div> </a-row> <br />
    <template #footer> <a-button type="primary" @click="hide">知道了</a-button> </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { ref } from 'vue';
  defineExpose({ show });
const visible = ref(false);
function show() {
    visible.value = true;
  }
function hide() {
    visible.value = false;
  }
</script>
<style lang="less" scoped>
  .app-qr-box {
    display: flex;
    height: 170px;
    align-items: center;
    justify-content: space-around;
    .app-qr {
      display: flex;
      align-items: center;
      width: 33%;
      justify-content: center;
      flex-direction: column;
      > img {
        width: 100%;
        max-width: 150px;
        height: 100%;
        max-height: 150px;
      }
      .strong {
        font-weight: 600;
      }
      .qr-desc {
        display: flex;
        align-items: center;
        font-size: 12px;
        text-align: center;
        overflow-x: hidden;
        > img {
          width: 15px;
          height: 18px;
          margin-right: 9px;
        }
      }
    }
  }
  .ant-carousel :deep(.slick-slide) {
    text-align: center;
    height: 120px;
    line-height: 120px;
    width: 120px;
    background: #364d79;
    overflow: hidden;
  }
  .ant-carousel :deep(.slick-slide h3) {
    color: #fff;
  }
</style>
