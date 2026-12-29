import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useAppConfigStore } from '/@/store/modules/system/app-config';

// 传统、展开、分组布局共用相同的可见空间，窄屏收起不改变桌面端的展开状态。
export function useSideNavigation() {
  const config = useAppConfigStore();
  const route = useRoute();
  const windowHeight = ref(window.innerHeight);
  const viewportWidth = ref(window.innerWidth);
  const narrow = computed(() => viewportWidth.value <= 600);
  const desktopCollapsed = ref(false);
  const mobileCollapsed = ref(true);
  const collapsed = computed({
    get: () => (narrow.value ? mobileCollapsed.value : desktopCollapsed.value),
    set: (value: boolean) => {
      if (narrow.value) mobileCollapsed.value = value;
      else desktopCollapsed.value = value;
    },
  });
  // 至少为顶栏保留一个可选分组及展开按钮的位置。
  const sideMenuWidth = computed(() => Math.min(420, Math.max(144, viewportWidth.value - 160), Math.max(184, config.sideMenuWidth)));
  function resizeLayout() {
    windowHeight.value = window.innerHeight;
    viewportWidth.value = window.innerWidth;
  }
  onMounted(() => window.addEventListener('resize', resizeLayout));
  onBeforeUnmount(() => window.removeEventListener('resize', resizeLayout));
  watch(() => route.name, () => {
    if (narrow.value) mobileCollapsed.value = true;
  });
  return { collapsed, sideMenuWidth, windowHeight };
}
