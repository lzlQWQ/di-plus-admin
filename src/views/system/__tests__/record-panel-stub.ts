import { defineComponent, h } from 'vue';

// 无 DOM 渲染器只替换 Teleport 外壳，保留业务组件插槽和受控开关事件。
export default defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots, emit }) {
    function close() {
      if (attrs.busy || attrs.confirmLoading) return;
      emit('update:open', false);
      emit('cancel');
      emit('close');
    }
    return () => attrs.open
      ? h('record-panel', attrs, [
          ...(slots.default?.() || []),
          ...(slots.footer?.({ close }) || []),
        ])
      : null;
  },
});
