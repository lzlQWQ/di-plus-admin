<!--  * 标签页  *  * @author lzl  * @date 2026-08-19-->
<template>
  <!-- 标签页，共两部分：1、标签 ；2、标签操作区 -->
  <a-row style="position: relative" v-show="pageTagFlag">
    <a-dropdown :trigger="['contextmenu']">
      <div class="page-tag">
        <a-tabs style="width: 100%" tab-position="top" :active-key="selectedKey" size="small" @change="selectTab">
          <a-tab-pane v-for="item in tagNav" :key="item.menuName">
            <template #tab>
              <span class="page-tag-span" :title="item.menuTitle">
                <home-outlined v-if="item.menuName === HOME_PAGE_NAME" class="page-tag-close page-tag-icon" />
                <component class="page-tag-icon" v-else :is="$antIcons[item.menuIcon ?? '']" /> {{ item.menuTitle }}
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
  .page-tag-span:first-child {
    padding-right: 15px;
    .page-tag-icon {
      font-size: 12px;
    }
  }
  .page-tag {
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-content: center;
    align-items: center;
    justify-content: space-between;
    min-height: @page-tag-height;
    min-width: 0;
    padding-inline: 10px;
    user-select: none;
    width: calc(100% - @page-tag-operate-width);
    .page-tag-icon {
      margin-right: 4px;
    }
    .page-tag-close {
      margin-left: 5px;
      font-size: 10px;
      color: var(--di-secondary);
    } /**  覆盖 ant design vue的 tabs 样式，变小一点 **/
    :deep(.ant-tabs-nav) {
      margin: 0;
      padding: 0 0 2px 0;
      max-height: 32px;
      &::before {
        border-bottom: none !important;
      }
    }
    :deep(.ant-tabs-small > .ant-tabs-nav .ant-tabs-tab) {
      padding: 5px 8px 3px 20px;
      border-radius: v-bind("token.borderRadius + 'px'");
      margin: 0 0 0 5px !important;
    }
    :deep(.ant-tabs-tab-active) {
      background-color: @color-primary-bg;
      .page-tag-close {
        color: @color-primary;
      }
    }
    :deep(.ant-tabs-nav .ant-tabs-tab:hover) {
      background-color: @color-primary-bg;
      .page-tag-close {
        color: @color-primary;
      }
    }
  }
</style>
