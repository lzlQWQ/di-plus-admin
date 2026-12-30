<template>
  <InlineFields :projection-only="!editable" :disabled="!editable || disabled" />
</template>

<script setup lang="ts">
  import { watch } from 'vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import type { Profile, Application } from '/@/api/business/srm/profile/profile-model';
  const props = defineProps<{ resource: 'srmProfile' | 'srmProfileChange'; record?: Profile | Application; editable: boolean; disabled?: boolean }>();
  const extra = useInlineFields(props.resource);
  let pending: Promise<unknown> | undefined;
  function load() {
    const row = props.record;
    pending = extra.load(row?.id, row?.version, false, row, props.editable, !!pending);
  }
  async function settled(renew = false) {
    // 同一档案可以连续发起多次变更。申请扩展没有 record，每次成功后也必须重新建基线。
    if (renew) load();
    const ticket = pending;
    await ticket;
    return ticket === pending && extra.ready.value && !extra.problem.value;
  }
  watch(
    () => [props.record, props.editable],
    load,
    { immediate: true }
  );
  defineExpose({
    settled,
    validate: extra.validate,
    dirty: extra.dirty,
    ready: extra.ready,
    patch: () => extra.attach<Pick<Profile, 'extensions'>>({}).extensions,
  });
</script>
