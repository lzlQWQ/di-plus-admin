<!--  * chrome样式 <a-tabs> 组件  *  * @author lzl  * @date 2026-08-19-->
<template>
  <!-- 标签页，共两部分：1、标签 ；2、标签操作区 -->
  <a-row style="position: relative" v-show="pageTagFlag">
    <a-dropdown :trigger="['contextmenu']">
      <div class="page-tag">
        <a-tabs style="width: 100%" tab-position="top" :active-key="selectedKey" size="small" @change="selectTab">
          <a-tab-pane v-for="item in tagNav" :key="item.menuName">
            <template #tab>
              <span class="page-tag-content" :title="item.menuTitle">
                <home-outlined style="font-size: 12px" v-if="item.menuName === HOME_PAGE_NAME" class="page-tag-close" />
                <component class="page-tag-icon" v-else :is="$antIcons[item.menuIcon ?? '']" />
                <span class="page-tag-title">{{ item.menuTitle }}</span>
                <CloseOutlined :title="`关闭${item.menuTitle}`" @click.stop="closeTag(item)" v-if="item.menuName !== HOME_PAGE_NAME" class="page-tag-close" />
              </span>
            </template>
          </a-tab-pane>
        </a-tabs>
      </div>
      <template #overlay>
        <a-menu>
          <a-menu-item @click="closeByMenu(false)">关闭其他</a-menu-item> <a-menu-item @click="closeByMenu(true)">关闭所有</a-menu-item>
        </a-menu>
      </template>
    </a-dropdown>
    <a-dropdown>
      <!--标签页操作区-->
      <div class="page-tag-operate">
        <div class="page-tag-operate-icon"><AppstoreOutlined /></div>
      </div>
      <template #overlay>
        <a-menu>
          <a-menu-item @click="closeByMenu(false)">关闭其他</a-menu-item> <a-menu-item @click="closeByMenu(true)">关闭所有</a-menu-item>
        </a-menu>
      </template>
    </a-dropdown>
  </a-row>
</template>
<script setup lang="ts">
  import { usePageTabs } from '../use-page-tabs';
  import { AppstoreOutlined, CloseOutlined } from '@ant-design/icons-vue';
  import { computed } from 'vue';
  import { HOME_PAGE_NAME } from '/@/constants/system/home-const';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { theme } from 'ant-design-vue'; //标签页 是否显示
  const pageTagFlag = computed(() => useAppConfigStore().$state.pageTagFlag);
  const { tagNav, selectedKey, selectTab, closeTag, closeByMenu } = usePageTabs();
  const { useToken } = theme;
  const { token } = useToken();

</script>
<style scoped lang="less">
  @page-tag-operate-width: 40px;
  @color-primary: v-bind('token.colorPrimary');
  @color-primary-bg: v-bind('token.colorPrimaryBg');
  .page-tag-operate {
    width: @page-tag-operate-width;
    height: @page-tag-height;
    display: grid;
    place-items: center;
    font-size: 17px;
    cursor: pointer;
    .page-tag-operate-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
    }
  }
  .page-tag-operate:hover {
    color: @color-primary;
  }
  .page-tag {
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-content: center;
    align-items: flex-end;
    justify-content: space-between;
    min-height: @page-tag-height;
    min-width: 0;
    padding-inline: 10px;
    user-select: none;
    width: calc(100% - @page-tag-operate-width);
    .page-tag-close {
      margin-left: 5px;
      font-size: 12px;
      color: var(--di-secondary);
    } /**  覆盖 ant design vue的 tabs 样式，变小一点 **/
    :deep(.ant-tabs-nav) {
      margin: 0; //
      padding: 0;
      min-height: 35px;
      min-width: 0;
      box-sizing: border-box;
      &::before {
        border-bottom: none !important;
      }
    }
    :deep(.ant-tabs-small > .ant-tabs-nav .ant-tabs-tab) {
      height: 35px;
      align-self: flex-end;
      padding: 5px 18px 3px 24px;
      border-radius: 8px 8px 0 0;
      position: relative;
      z-index: 0;
      margin: 0 0 0 5px;
      &:nth-child(1) {
        margin-left: 0 !important;
      }
      &:nth-last-child(2) {
        margin-right: 0 !important;
      }
    }
    .page-tag-content {
      display: inline-block;
      position: relative;
      z-index: 1;
      min-width: 100px;
      white-space: nowrap;
      .page-tag-icon {
        margin-right: 5px;
      }
      .page-tag-title {
        position: relative;
        z-index: 1;
      }
    }
    :deep(.ant-tabs-tab-active) {
      position: relative;
      z-index: 1; // 中间填充改为 tab 自身的全高背景，保证从 tab 顶部到底部分隔线连续覆盖
      background: linear-gradient(@color-primary-bg, @color-primary-bg) center / 60% 100% no-repeat;
      &::before {
        content: '';
        mask: url(/@/assets/images/nav/active_bg2.svg) no-repeat left;
        background-color: @color-primary-bg;
        width: 50%;
        height: 35px;
        position: absolute;
        left: -4px;
        bottom: 0;
        z-index: 0;
        pointer-events: none;
      }
      &::after {
        content: '';
        mask: url(/@/assets/images/nav/active_bg2.svg) no-repeat left;
        background-color: @color-primary-bg;
        width: 50%;
        height: 35px;
        transform: scaleX(-1);
        position: absolute;
        right: -4px;
        bottom: 0;
        z-index: 0;
        pointer-events: none;
      }
      .page-tag-close {
        color: @color-primary;
      }
    }
    :deep(.ant-tabs-ink-bar) {
      display: none;
    }
    :deep(.ant-tabs-nav .ant-tabs-tab:hover) {
      &:not(.ant-tabs-tab-active) {
        // hover 态与激活态一致：中间填充使用 tab 自身全高背景
        background: linear-gradient(@color-primary-bg, @color-primary-bg) center / 60% 100% no-repeat;
        &::before {
          content: '';
          mask: url(/@/assets/images/nav/active_bg2_default.svg) no-repeat left;
          background-color: @color-primary-bg;
          width: 50%;
          height: 35px;
          position: absolute;
          left: -4px;
          bottom: 0;
          z-index: 0;
          pointer-events: none;
        }
        &::after {
          content: '';
          mask: url(/@/assets/images/nav/active_bg2_default.svg) no-repeat left;
          background-color: @color-primary-bg;
          width: 50%;
          height: 35px;
          transform: scaleX(-1);
          position: absolute;
          right: -4px;
          bottom: 0;
          z-index: 0;
          pointer-events: none;
        }
        .page-tag-content {
          color: @color-primary;
        }
      }
      .page-tag-close {
        color: @color-primary;
      }
    }
  }
</style>
