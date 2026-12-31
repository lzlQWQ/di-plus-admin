<template>
  <a-modal
    :open="true"
    :title="process ? (requiredProcess === 'EMBROIDERY' ? '选择已审外协加工单（仅绣花工序）' : '选择已审外协加工单') : '选择已审样品订单'"
    :mask-closable="false"
    width="min(760px,96vw)"
    @cancel="emit('cancel')"
  >
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="单据编号" class="query-form-item"><a-input v-model:value.trim="query.keyword" allow-clear /></a-form-item>
        <a-form-item class="query-form-item"
          ><a-space><a-button html-type="submit" type="primary">查询</a-button><a-button @click="reset">重置</a-button></a-space></a-form-item
        >
      </a-row>
    </a-form>
    <a-alert v-if="failed" type="error" message="来源加载失败，请重新查询" show-icon />
    <RecordTable
      @column-visibility="rowAnchors.changed"
      v-else
      :table-id="process ? TABLE_ID_CONST.SRM.BID_COOPERATION : TABLE_ID_CONST.SRM.BID_SAMPLE"
      :query="query"
      :columns="[...columns, ...sourceColumns, ...styleColumns, ...factoryColumns, ...processColumns]"
      :data-source="rows"
      :loading="loading"
      :pagination="false"
      :scroll="{ x: 'max-content', y: '38dvh' }"
      row-key="id"
      size="small"
      bordered
      :custom-row="list.customRow"
      @query-change="search"
    />
    <div v-if="!failed" class="query-table-page">
      <span class="record-count" role="status">{{ list.current ? '已选：' + list.current.number : '请选择一条记录' }}</span>
      <a-pagination
        :current="query.pageNum"
        :page-size="query.pageSize"
        :total="total"
        :show-total="showTableTotal"
        :page-size-options="PAGE_SIZE_OPTIONS"
        show-size-changer
        show-less-items
        show-quick-jumper
        @change="page"
      />
    </div>
    <template #footer
      ><a-space style="display: flex"
        ><a-button @click="emit('cancel')">取消</a-button
        ><a-button type="primary" :disabled="loading || !list.current" @click="choose(list.current)">选用此单</a-button></a-space
      ></template
    >
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { ref, computed, watch, onBeforeUnmount, onMounted } from 'vue';
  import { sampleApi, type DocumentRow } from '/@/api/business/sample/sample-api';
  import { useSrmReference } from '/@/components/business/srm/references';
  import { cooperationApi, canView } from '/@/api/business/cooperation/cooperation-api';
  import { bidAccess } from '/@/api/business/srm/bid/bid-model';
  import type { Id } from '/@/types/id';
  import type { PageParamModel } from '/@/api/base-model/page-param-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { message } from 'ant-design-vue';
  import { errorReporter } from '/@/lib/error-reporter';
  const props = defineProps<{ process?: boolean; factoryId?: Id; requiredProcess?: 'ANY' | 'EMBROIDERY' }>();
  const emit = defineEmits<{ cancel: []; pick: [id: Id, label: string] }>();
  const user = useUserStore();
  const { view, create, write, can } = bidAccess(user);
  const allowed = computed(() =>
    props.process
      ? !!props.factoryId &&
        can('transfer') &&
        view('kind') &&
        write('cooperationId') &&
        (props.requiredProcess === 'ANY' || (props.requiredProcess === 'EMBROIDERY' && user.canViewField('processOutsource', 'businessType'))) &&
        ['number', 'status', 'factoryId', 'processId'].every((k) => canView('process', k))
      : create('sampleId')
  );
  const columns = computed(() =>
    !allowed.value
      ? []
      : [
          { dataIndex: 'number', title: '单据编号', width: 190 },
          ...(props.process
            ? [
                { dataIndex: 'factoryName', title: '加工厂', width: 205 },
                { dataIndex: 'processName', title: '外协工序', width: 160 },
              ]
            : view('styleName')
            ? [{ dataIndex: 'styleName', title: '款号及款名', width: 210 }]
            : []),
          ...((props.process ? canView('process', 'date') : user.canViewField('sampleOrder', 'date'))
            ? [{ dataIndex: 'date', title: '业务日期', width: 130 }]
            : []),
        ]
  );
  const query = ref<PageParamModel & { keyword?: string }>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = ref<DocumentRow[]>([]),
    loading = ref(false),
    failed = ref(false),
    total = ref(0);
  const list = useRecordList(() => rows.value, { open: choose, disabled: () => loading.value });
  const available = () => allowed.value && !failed.value && !loading.value;
  const rowAnchors = useReferenceAnchors();
  const sourceColumns = useSrmReference<DocumentRow>({
    source: () => props.process ? 'cooperationProcess' : 'sampleOrder', slot: 'document', label: props.process ? '外协加工单' : '样品订单',
    rows: () => rows.value, id: (row) => row.id, enabled: () => available() && rowAnchors.visible('number'),
  });
  const styleColumns = useSrmReference<DocumentRow>({
    source: 'productItem', slot: 'style', label: '款号', rows: () => rows.value,
    id: (row) => typeof row.styleId === 'string' ? row.styleId : undefined,
    enabled: () => available() && !props.process && view('styleName') && rowAnchors.visible('styleName'),
  });
  const factoryColumns = useSrmReference<DocumentRow>({
    source: 'partnerFactory', slot: 'factory', label: '加工厂', rows: () => rows.value,
    id: (row) => row.factoryId === props.factoryId ? props.factoryId : undefined,
    enabled: () => available() && !!props.process && canView('process', 'factoryId') && rowAnchors.visible('factoryName'),
  });
  const processColumns = useSrmReference<DocumentRow>({
    source: 'processOutsource', slot: 'process', label: '外协工序', rows: () => rows.value,
    id: (row) => typeof row.processId === 'string' ? row.processId : undefined,
    enabled: () => available() && !!props.process && canView('process', 'processId') && rowAnchors.visible('processName'),
  });
  let seq = 0;
  const session = captureSession();
  function choose(row?: DocumentRow) {
    if (!allowed.value || loading.value || !row?.id || !row.number || row.status !== 'APPROVED' || !isCurrentSession(session)) return;
    if (!rows.value.includes(row)) return;
    if (props.process && (!row.processId || row.factoryId !== props.factoryId)) {
      message.warning('请选择同工厂且已设置工序的加工单');
      return;
    }
    emit('pick', row.id, [row.number, props.process ? row.factoryName : view('styleName') ? row.styleName : undefined].filter(Boolean).join(' · '));
  }
  async function load() {
    const token = ++seq;
    if (!allowed.value || !isCurrentSession(session)) return;
    list.locate(undefined);
    rows.value = [];
    total.value = 0;
    loading.value = true;
    failed.value = false;
    try {
      const params = { ...query.value, status: 'APPROVED' };
      const { data } = await (props.process
        ? cooperationApi('process').page({ ...params, factoryId: props.factoryId, requiredProcess: props.requiredProcess })
        : sampleApi('order').page(params));
      if (token !== seq || !allowed.value || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
    } catch (error) {
      if (token === seq && isCurrentSession(session)) {
        failed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  function search() {
    query.value.pageNum = 1;
    void load();
  }
  function reset() {
    query.value = { pageNum: 1, pageSize: query.value.pageSize };
    void load();
  }
  function page(pageNum: number, pageSize: number) {
    Object.assign(query.value, { pageNum, pageSize });
    void load();
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(query.value.pageSize))) page(1, PAGE_SIZE);
    }
  );
  watch([allowed, () => props.factoryId, () => props.requiredProcess], ([permitted]) => {
    if (!permitted) {
      seq++;
      list.locate(undefined);
      rows.value = [];
      total.value = 0;
      emit('cancel');
    } else reset();
  });
  onMounted(load);
  onBeforeUnmount(() => {
    seq++;
  });
</script>
