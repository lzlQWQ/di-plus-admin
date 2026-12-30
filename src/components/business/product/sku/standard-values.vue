<template>
  <template v-for="link in standardSources" :key="link.key">
    <ReferenceValues v-if="enabled && read(link.field) && sources[link.key]"
      :source="link.source" :label="link.label" :id="sources[link.key]" :enabled="enabled && read(link.field)" />
  </template>
</template>

<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import type { SkuSources } from '/@/api/business/product/sku-model';
  import { standardSources, type ReadStandard } from './standard-sources';

  defineProps<{ sources: SkuSources; read: ReadStandard; enabled: boolean }>();
</script>
