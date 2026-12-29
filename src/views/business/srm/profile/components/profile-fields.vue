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
  watch(
    () => [props.record, props.editable],
    () => {
      const row = props.record;
      void extra.load(row?.id, row?.version, false, row, props.editable);
    },
    { immediate: true }
  );
  defineExpose({
    validate: extra.validate,
    dirty: extra.dirty,
    ready: extra.ready,
    patch: () => extra.attach<Pick<Profile, 'extensions'>>({}).extensions,
  });
</script>
