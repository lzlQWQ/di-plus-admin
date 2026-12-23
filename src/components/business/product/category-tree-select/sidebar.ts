import { onScopeDispose, ref } from 'vue';

export function useCategorySidebar() {
  const media = window.matchMedia('(min-width: 1280px)');
  const wide = ref(media.matches);
  const update = () => {
    wide.value = media.matches;
  };
  media.addEventListener('change', update);
  onScopeDispose(() => media.removeEventListener('change', update));
  return wide;
}
