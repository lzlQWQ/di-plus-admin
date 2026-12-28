<template>
  <section v-if="fields.length" data-change-field="rowExtensions">
    <strong>{{ batch ? '本次新增规格共用的动态列' : '货品规格动态列' }}</strong>
    <RowFields group="skus" :row="row" :editable="editable && canWrite()" />
  </section>
</template>
<script setup lang="ts">
  import { computed, inject } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { changedValues, designKey, fieldIssue, provideDesign } from '/@/components/business/design/page-design';
  import { useRowColumns, type DetailRow } from '/@/components/business/design/row-columns';
  import RowFields from '/@/components/business/design/row-fields.vue';

  const props = defineProps<{ row: DetailRow; editable: boolean; batch?: boolean }>();
  const user = useUserStore();
  const inherited = inject(designKey, undefined);
  // 从条码管理进入时也沿用款号档案的明细定义，不写入条码页的主档扩展字段。
  const design = inherited?.resource === 'productItem' ? inherited : provideDesign('productItem');
  const columns = useRowColumns(design);
  const fields = computed(() => columns.fields('skus'));
  const canWrite = () => user.canViewField('productItem', 'skus') && user.canEditField('productItem', 'skus');
  function validate() {
    if (!canWrite()) return {};
    if (!design.schema.value) {
      message.warning('请等待规格动态列加载完成，加载失败时请刷新重试');
      return;
    }
    const values = props.row.rowExtensions ?? {};
    const issue = fieldIssue(fields.value, values, {}, true);
    if (issue) {
      message.warning(issue.message);
      return;
    }
    const rowExtensions = changedValues(fields.value, values, {}, true);
    return Object.keys(rowExtensions).length ? { rowExtensions } : {};
  }
  defineExpose({ validate });
</script>
