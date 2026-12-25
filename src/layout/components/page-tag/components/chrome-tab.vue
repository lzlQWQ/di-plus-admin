<!--  * chrome样式 <a-tabs> 组件  *  * @author lzl  * @date 2026-08-19-->
<template>
  <!-- 标签页，共两部分：1、标签 ；2、标签操作区 -->
  <a-row style="position: relative" v-show="pageTagFlag">
    <a-dropdown :trigger="['contextmenu']">
      <div class="page-tag">
        <a-tabs style="width: 100%" :tab-position="mode" v-model:activeKey="selectedKey" size="small" @tabClick="selectTab">
          <a-tab-pane v-for="item in tagNav" :key="item.menuName">
            <template #tab>
              <span class="page-tag-content">
                <home-outlined style="font-size: 12px" v-if="item.menuName === HOME_PAGE_NAME" class="page-tag-close" />
                <component class="page-tag-icon" v-else :is="$antIcons[item.menuIcon ?? '']" />
                <span class="page-tag-title">{{ item.menuTitle }}</span>
                <close-outlined @click.stop="closeTag(item, false)" v-if="item.menuName !== HOME_PAGE_NAME" class="page-tag-close" />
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
  import type { UserTagNav } from '/@/types/user';
  import { AppstoreOutlined, CloseOutlined } from '@ant-design/icons-vue';
  import { computed, ref, watch } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { HOME_PAGE_NAME } from '/@/constants/system/home-const';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { useUserStore } from '/@/store/modules/system/user';
  import { theme } from 'ant-design-vue'; //标签页 是否显示
  const pageTagFlag = computed(() => useAppConfigStore().$state.pageTagFlag);
const router = useRouter();
const route = useRoute();
const mode = ref('top');
const tagNav = computed(() => useUserStore().getTagNav || []);
const selectedKey = ref(route.name);
watch(
    () => route.name,
    (newValue) => {
      selectedKey.value = newValue;
    },
    { immediate: true }
  ); //选择某个标签页
  function selectTab(name: string) {
    if (selectedKey.value === name) {
      return;
    } // 寻找tag
    let tag = tagNav.value.find((e) => e.menuName === name);
    if (!tag) {
      router.push({ name: HOME_PAGE_NAME });
      return;
    } // router.push({ name, query: Object.assign({ _keepAlive: 1 }, tag.menuQuery) });
    router.push({ name, query: tag.menuQuery });
  } //通过菜单关闭
  function closeByMenu(closeAll: boolean) {
    let find = tagNav.value.find((e) => e.menuName === selectedKey.value);
    if (!find || closeAll) {
      closeTag(null, true);
    } else {
      closeTag(find, true);
    }
  } //直接关闭
  function closeTag(item: UserTagNav | null, closeAll: boolean) {
    // 关闭单个tag
    if (item && !closeAll) {
      let goName = HOME_PAGE_NAME;
      let goQuery = undefined;
      if (item.fromMenuName && item.fromMenuName !== item.menuName && tagNav.value.some((e) => e.menuName === item.fromMenuName)) {
        goName = item.fromMenuName;
        goQuery = item.fromMenuQuery;
      } else {
        // 查询左侧tag
        let index = tagNav.value.findIndex((e) => e.menuName === item.menuName);
        if (index > 0) {
          // 查询左侧tag
          let leftTagNav = tagNav.value[index - 1];
          goName = leftTagNav.menuName;
          goQuery = leftTagNav.menuQuery;
        }
      } // router.push({ name: goName, query: Object.assign({ _keepAlive: 1 }, goQuery) });
      router.push({ name: goName, query: goQuery });
    } else if (!item && closeAll) {
      // 关闭所有tag
      router.push({ name: HOME_PAGE_NAME });
    } // 关闭其他tag不做处理 直接调用closeTagNav
    useUserStore().closeTagNav(item ? item.menuName : null, closeAll);
  }
const { useToken } = theme;
  const { token } = useToken();

</script>
<style scoped lang="less">
  @page-tag-operate-width: 40px;
  @color-primary: v-bind('token.colorPrimary');
  @color-primary-bg: v-bind('token.colorPrimaryBg');
  .page-tag-operate {
    width: @page-tag-operate-width;
    height: @page-tag-operate-width;
    font-size: 17px;
    text-align: center;
    vertical-align: middle;
    line-height: @page-tag-operate-width;
    padding-right: 10px;
    cursor: pointer;
    .page-tag-operate-icon {
      width: 20px;
      height: 20px;
      transition: all 1s;
      transform-origin: 10px 20px;
    }
    .page-tag-operate-icon:hover {
      width: 20px;
      height: 20px;
      transform: rotate(360deg);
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
    padding-right: 20px;
    padding-left: 20px;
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
      min-width: 120px;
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
