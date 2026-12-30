<template>
  <RecordPanel :open="open" :title="title" :dialog-width="850" @close="close">
    <template v-if="open">
      <div class="table-btn-block">
        <div class="table-operate-block">按当前有效供货组合去重，仅显示有权查看的供方</div>
        <div class="table-setting-block">
          <TableOperator
            v-model="columns"
            :table-id="TABLE_ID_CONST.SRM.DIRECTORY_PARTNERS"
            :refresh="load"
            :show-fullscreen="false"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" show-icon type="error" message="供方名单加载失败，请刷新重试" />
      <RecordTable
        v-else
        row-key="archiveId"
        size="small"
        bordered
        :columns="personalListColumns"
        :data-source="rows"
        :pagination="false"
        :loading="busy"
        :local-page="page"
        :local-value="display"
        :scroll="{ x: 'max-content' }"
        v-bind="list.table"
        @query-change="page.current = 1"
        @local-total="total = $event"
        @rows-change="visible = $event"
      >
        <template #bodyCell="{ column, text }">
          <EnumTag v-if="column.dataIndex === 'cooperationState'" enum-name="SRM_RELATION_STATE_ENUM" :value="text" />
          <template v-else-if="column.dataIndex === 'selectable'">{{ text == null ? '—' : text ? '是' : '否' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 家</span>
        <a-pagination
          v-model:current="page.current"
          v-model:page-size="page.pageSize"
          show-size-changer
          show-quick-jumper
          show-less-items
          :total="total"
          :show-total="showTableTotal"
          :page-size-options="PAGE_SIZE_OPTIONS"
        />
      </div>
    </template>
    <template #footer="{ close: leave }"
      ><a-space style="margin-right: auto"><a-button @click="leave()">关闭</a-button></a-space></template
    >
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, reactive, ref, shallowRef, watch } from 'vue';
  import { directoryApi } from '/@/api/business/srm/directory/directory-api';
  import type { DirectoryVO, DirectoryPartner } from '/@/api/business/srm/directory/directory-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { countLabels, directoryLabel, inspectAllowed, filterPartners, type CountKey } from '/@/constants/business/srm/directory/directory-const';
  import { SRM_RELATION_STATE_ENUM } from '/@/constants/business/srm/relation/relation-const';
  import { archiveTypeOf, usePartyReferences } from '/@/components/business/srm/references';
  const user = useUserStore();
  const category = shallowRef<DirectoryVO>();
  const key = ref<CountKey>('partnerCount');
  const open = computed(() => !!category.value && inspectAllowed(user, category.value, key.value));
  const title = computed(() => (category.value ? [directoryLabel(category.value), countLabels[key.value]].filter(Boolean).join(' · ') : ''));
  const busy = ref(false);
  const failed = ref(false);
  const page = reactive({ current: 1, pageSize: PAGE_SIZE });
  const columns = shallowRef<TableColumn[]>([]);
  const rows = shallowRef<DirectoryPartner[]>([]);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => undefined, () => [...columns.value, ...partyColumns.value], () => false,
  );
  const partyColumns = usePartyReferences<DirectoryPartner>({
    refreshKey: () => rows.value,
    enabled: () => open.value && !busy.value && !failed.value && user.canViewField('srmRelation', 'archiveId') && referenceVisible('name', 'code'),
    rows: () => rows.value, id: (row) => row.archiveId, type: () => archiveTypeOf(category.value?.mainName),
  });
  const visible = shallowRef<DirectoryPartner[]>([]);
  const total = ref(0);
  const list = useRecordList(() => visible.value, { key: (row) => row.archiveId, disabled: () => busy.value, open: () => {} });
  const display = (row: DirectoryPartner, field: string) =>
    field === 'cooperationState'
      ? Object.values(SRM_RELATION_STATE_ENUM).find((state) => state.value === row.cooperationState)?.desc
      : Reflect.get(row, field);
  let sequence = 0;
  async function load() {
    if (!open.value || !category.value) return;
    const seq = ++sequence;
    const session = captureSession();
    busy.value = true;
    try {
      const { data } = await directoryApi.partners(category.value.id);
      if (seq !== sequence || !isCurrentSession(session) || !open.value) return;
      failed.value = false;
      rows.value = filterPartners(data, key.value);
      page.current = 1;
    } catch (error) {
      if (seq !== sequence || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = visible.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (seq === sequence) busy.value = false;
    }
  }
  function showModal(row: DirectoryVO, field: CountKey) {
    if (!inspectAllowed(user, row, field)) return;
    key.value = field;
    category.value = row;
    columns.value = [
      { title: '供方名称', dataIndex: 'name', width: 250 },
      { title: '供方编码', dataIndex: 'code', width: 150 },
      { title: '合作状态', dataIndex: 'cooperationState', width: 140 },
      ...(user.canViewField('srmDirectory', 'selectableCount') ? [{ title: '可选', dataIndex: 'selectable', width: 105 }] : []),
    ];
    void load();
  }
  function close() {
    ++sequence;
    category.value = undefined;
    busy.value = failed.value = false;
    rows.value = visible.value = [];
    total.value = 0;
  }
  watch([() => user.permissionVersion, () => user.loginStamp], close);
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(page.pageSize))) Object.assign(page, { current: 1, pageSize: PAGE_SIZE });
    }
  );
  defineExpose({ showModal });
</script>
