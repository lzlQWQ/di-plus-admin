<template>
  <div class="snapshot" :class="{ compare }">
    <template v-if="compare"><strong>字段</strong><strong>原值</strong><strong>申请值</strong></template>
    <template v-for="field in visibleFields" :key="field">
      <span :class="{ changed: changes.has(field) }">{{ labels[field] }}</span>
      <div
        v-for="(row, index) in snapshots"
        :key="index"
        :class="{ changed: changes.has(field) && index === 1 }"
      >
        <template v-if="!row">—</template>
        <EnumTag v-else-if="enums[field] && row[field] != null" :enum-name="enums[field]!" :value="enumValue(row, field)" />
        <template v-else-if="field === 'licenseFileId' || field === 'invoiceFileId'">
          <FilePreview v-if="file(row, field)" :file-list="[file(row, field)!]" />
          <span v-else>—</span>
        </template>
        <a
          v-else-if="field === 'website' && checkedWebsite(row.website)"
          :href="checkedWebsite(row.website)?.href"
          target="_blank"
          rel="noopener noreferrer"
          >{{ checkedWebsite(row.website)?.host }}</a
        >
        <template v-else>{{ value(row, field) ?? '—' }}</template>
        <template v-if="row && field === 'categoryIds'">
          <template v-for="(id, i) in row.categoryIds" :key="id">
            <div v-if="categoryText(id)" class="reference">{{ row.categoryPaths?.[i] }} · {{ categoryText(id) }}</div>
          </template>
        </template>
        <div v-if="row && field === 'primaryCategoryId' && categoryText(row.primaryCategoryId)" class="reference">
          {{ categoryText(row.primaryCategoryId) }}
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { archiveLabels, checkedWebsite, fieldLabels, type Profile, type ArchiveType } from '/@/api/business/srm/profile/profile-model';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useIdReferences } from '/@/components/business/srm/references';

  const props = defineProps<{ previous?: Profile; proposed?: Profile; compare?: boolean; archiveType: ArchiveType }>();
  const user = useUserStore();
  const snapshots = computed(() => (props.compare ? [props.previous, props.proposed] : [props.proposed]));
  const labels = {
    ...fieldLabels,
    status: '启停状态',
    categoryIds: '供货分类',
    primaryCategoryId: '主要分类',
    relationCount: '受影响组合数',
    transitCount: '未结采购单',
    openPayableCount: '近五年未结应付单',
    pendingChangeCount: '未结组合申请',
    exited: '清退状态',
  };
  type Key = keyof typeof labels;
  function enumValue(row: Profile, key: Key) {
    const value = row[key];
    return Array.isArray(value) ? undefined : value;
  }
  const enums: Partial<Record<Key, string>> = {
    invoiceAbility: 'SRM_PROFILE_ABILITY_ENUM',
    invoiceKind: 'SRM_PROFILE_KIND_ENUM',
    supplyType: 'SRM_PROFILE_SUPPLY_ENUM',
    status: 'PARTNER_SUPPLIER_STATUS_ENUM',
  };
  const fields = computed(() =>
    (Object.keys(labels) as Key[]).filter((key) => {
      const source = key in archiveLabels || key === 'status' ? (props.archiveType === 1 ? 'partnerSupplier' : 'partnerFactory') : 'srmProfile';
      if (!user.canViewField(source, key)) return false;
      if (key === 'supplyType' && props.archiveType === 1 && !user.canViewField('partnerSupplier', 'supplierType')) return false;
      if (key === 'relationCount' && !user.hasPermission('srm:relation:query')) return false;
      if (['ownerId', 'introducerId'].includes(key) && !user.canViewField('systemUser', 'realName')) return false;
      if (['licenseFileId', 'invoiceFileId'].includes(key) && !user.hasPermission('srm:profile:proof')) return false;
      if (
        ['categoryIds', 'primaryCategoryId'].includes(key) &&
        (!user.hasPermission('srm:directory:query') || !['mainName', 'firstName', 'name'].every((k) => user.canViewField('srmDirectory', k)))
      )
        return false;
      return snapshots.value.some((row) => value(row, key) != null);
    })
  );
  const file = (row: Profile, key: Key) => (key === 'licenseFileId' ? row.licenseFile : row.invoiceFile);
  // 对比只在可见字段内进行，启停与清退等实际变化排在相同资料前面。
  const changes = computed(() => {
    const result = new Set<Key>();
    if (props.compare && props.previous && props.proposed) {
      for (const key of fields.value) {
        if (value(props.previous, key) !== value(props.proposed, key)) result.add(key);
      }
    }
    return result;
  });
  const visibleFields = computed(() => [...changes.value, ...fields.value.filter((key) => !changes.value.has(key))]);
  // 快照仍以审批当时的路径比较，当前源字段仅作对照，不参与差异判定。
  const categoryText = useIdReferences({
    source: 'srmDirectory', slot: 'snapshotCategory', label: '当前供货分类', view: 'detail',
    enabled: () => user.hasPermission('srm:profile:query') &&
      (fields.value.includes('categoryIds') || fields.value.includes('primaryCategoryId')),
    ids: () => snapshots.value.flatMap((row) => [
      ...(fields.value.includes('categoryIds') ? row?.categoryIds ?? [] : []),
      ...(fields.value.includes('primaryCategoryId') && row?.primaryCategoryId ? [row.primaryCategoryId] : []),
    ]),
  });
  function value(row: Profile | undefined, key: Key) {
    if (!row) return;
    if (key === 'ownerId') return row.ownerName;
    if (key === 'introducerId') return row.introducerName;
    if (key === 'categoryIds') return row.categoryPaths?.filter(Boolean).join('、') || undefined;
    if (key === 'primaryCategoryId') return row.primaryCategoryPath;
    if (key === 'invoiceRate' || key === 'actualRate') return row[key] == null ? undefined : displayDecimal(row[key]);
    if (key === 'exited') return row.exited == null ? undefined : row.exited ? '已清退' : '未清退';
    if (key === 'relationCount' || key === 'transitCount' || key === 'openPayableCount' || key === 'pendingChangeCount') return row[key]?.toString();
    if (key === 'licenseFileId' || key === 'invoiceFileId') return file(row, key)?.fileName;
    return row[key];
  }
</script>

<style scoped>
  .snapshot {
    display: grid;
    grid-template-columns: minmax(84px, 24%) minmax(0, 1fr);
    border-top: 1px solid var(--di-line);
  }
  .compare {
    grid-template-columns: minmax(80px, 24%) repeat(2, minmax(0, 1fr));
  }
  .snapshot > * {
    padding: 8px;
    overflow-wrap: anywhere;
    border-bottom: 1px solid var(--di-line);
  }
  .snapshot > span,
  .snapshot > strong {
    background: var(--di-canvas);
  }
  .snapshot > .changed {
    color: var(--di-link);
    background: color-mix(in srgb, var(--di-link) 9%, var(--di-canvas));
    font-weight: 600;
  }
  .reference {
    color: var(--di-secondary);
    font-weight: normal;
    margin-top: 4px;
  }
</style>
