<template>
  <RecordPanel v-if="visible" :open="visible" :dirty="false" :dialog-width="840" title="选择来源单据" @close="close">
    <div class="origins">
      <div class="summary">
        <strong v-if="partnerName">{{ partnerName }}</strong>
        <ReferenceValues v-if="partnerName && partner" v-bind="partner" inline :enabled="view('partnerType') && view('partnerId', partnerType)" />
        <span v-if="currencyName">{{ currencyName }}</span>
        <ReferenceValues v-if="currencyName" source="basicCurrency" label="币种" :id="currencyId" inline :enabled="view('currencyId')" />
        <span>仅显示相同往来对象和币种的可用单据，已带入的来源自动排除。</span>
      </div>
      <a-radio-group
        :value="type"
        :options="options"
        option-type="button"
        button-style="solid"
        aria-label="来源类型"
        class="source-types"
        @update:value="switchType"
      />
      <div v-if="kind === 'prepayment'" class="summary">
        {{
          type === 'FABRIC_PURCHASE' || type === 'ACCESSORY_PURCHASE'
            ? '采购单须已审核或已财审，未标币种的旧单仅用本位币。'
            : '请选择已审核的单据，外购与加工仅用本位币。'
        }}
        金额默认带入可用余额，可在明细中改为本次预付金额。
        <span v-if="showDates">分期日期取自采购计划，已到期的期次需自行核对付款记录。</span>
      </div>
      <form class="search" @submit.prevent="query">
        <a-input v-model:value="keyword" allow-clear :maxlength="100" aria-label="来源单号" placeholder="输入来源单号" />
        <a-button html-type="submit" type="primary" :loading="loading">查询</a-button>
        <a-button @click="reset">重置</a-button>
        <a-button v-if="sourceTable?.hasQuery" @click="sourceTable.reset()">清除表头筛选与排序</a-button>
      </form>
      <a-alert v-if="failed" type="error" show-icon message="来源单据加载失败，请重新查询" />
      <div v-if="limited" class="summary">仅返回前 100 条，请输入更完整的单号查询。</div>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        ref="sourceTable"
        :table-id="TABLE_ID_CONST.EMBEDDED.FINANCE_SOURCE"
        v-if="!failed"
        :row-key="key"
        size="small"
        bordered
        :columns="columns"
        :data-source="rows"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'max(165px, calc(100dvh - 390px))' }"
        v-bind="list.table"
      >
        <template #bodyCell="{ record, column }">
          <span v-if="column.dataIndex === 'sourceLabel'">{{ record.sourceLabel }}</span>
          <span v-else-if="column.dataIndex === 'installmentDates'">{{ showDates ? record.installmentDates || '—' : '—' }}</span>
          <span v-else>{{ displayDecimal(record[column.dataIndex]) }}</span>
        </template>
        <template #emptyText>{{ loading ? '正在查询来源单据' : rows.length ? '当前筛选没有匹配的来源' : '没有可带入的单据，请核对单号、权限及可用额度' }}</template>
      </RecordTable>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="close">取消</a-button>
        <a-button type="primary" :disabled="loading || !list.targets.length" @click="pick">
          {{ list.selected.length ? '带入 ' + list.selected.length + ' 条' : '带入当前行' }}
        </a-button>
        <span class="summary">双击带入单条，勾选后可批量带入。筛选隐藏的行会取消选择。</span>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { financeApi, type Kind, type Origin } from '/@/api/business/finance/finance-api';
  import { originNames, useFinanceAccess } from '/@/api/business/finance/finance-model';
  import { financeOrigin, financeOriginId } from './reference-fields';
  import { useFinanceColumns } from './reference-columns';
  import { documentReference } from './document-references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';

  const props = defineProps<{
    kind: Kind;
    partnerType: string;
    partnerId: Id;
    partnerName?: string;
    currencyId: Id;
    currencyName?: string;
    creating: boolean;
    types: string[];
    excluded: string[];
  }>();
  const emit = defineEmits<{ picked: [rows: Origin[]] }>();
  const { canPick, view, canViewInstallments } = useFinanceAccess(props.kind);
  const api = financeApi(props.kind);
  const partner = computed(() => documentReference(props, 'partnerId'));
  const visible = ref(false);
  const loading = ref(false);
  const failed = ref(false);
  const limited = ref(false);
  const type = ref('');
  const keyword = ref('');
  const rows = ref<Origin[]>([]);
  const sourceTable = ref<{ hasQuery: boolean; reset(): void }>();
  const key = (row: Origin) => row.sourceType + ':' + row.sourceId;
  const list = useRecordList(() => rows.value, {
    key,
    disabled: () => loading.value,
    open(row) {
      if (list.selected.some((item) => key(item) !== key(row))) {
        message.info('已勾选其他单据，请点击带入按钮，或先取消勾选再双击。');
        return;
      }
      pick();
    },
  });
  // 最后一个勾选被筛掉时，不把另一个高亮行自动当成此次选择。
  watch(() => list.selected.length, (count, previous) => {
    if (!count && previous) list.locate(undefined);
  }, { flush: 'sync' });
  const allowed = (value: string) => props.types.includes(value) && canPick(value, props.partnerType, props.creating);
  const options = computed(() => props.types.filter(allowed).map((value) => ({ value, label: originNames[value] })));
  const showDates = computed(() =>
    props.kind === 'prepayment' && canViewInstallments(type.value) && rows.value.some((row) => row.installmentDates)
  );
  const rowAnchors = useReferenceAnchors();
  const references = useFinanceColumns<Origin>({
    source: () => financeOrigin(type.value),
    get label() { return originNames[type.value] ?? '来源单据'; },
    slot: 'origin',
    rows: () => rows.value,
    id: (row) => row.sourceType === type.value ? financeOriginId(row) : undefined,
    enabled: () => visible.value && !loading.value && !failed.value && !!rows.value.length
      && view('sourceType') && view('sourceId') && allowed(type.value) && rowAnchors.visible('sourceLabel'),
  });
  const columns = computed(() => [
    ...[
      { title: '来源单号', dataIndex: 'sourceLabel', width: 235 },
      ...(view('sourceAmount') ? [{ title: '原单金额（原币）', dataIndex: 'sourceAmount', width: 180, align: 'right' }] : []),
      ...(view('sourceRemaining') ? [{ title: '可用金额（原币）', dataIndex: 'sourceRemaining', width: 180, align: 'right' }] : []),
      ...(showDates.value ? [{ title: '采购分期日期', dataIndex: 'installmentDates', width: 250 }] : []),
    ].map((column) => ({
      ...column,
      ...detailHeader(['sourceAmount', 'sourceRemaining'].includes(column.dataIndex), (row: object) => Reflect.get(row, column.dataIndex)),
    })),
    ...references.value,
  ]);
  let epoch = 0;
  let session: ReturnType<typeof captureSession>;
  function open() {
    if (!props.partnerId || !props.currencyId || !options.value.length) return;
    session = captureSession();
    visible.value = true;
    type.value = options.value[0].value;
    reset();
  }
  function close() {
    epoch++;
    visible.value = false;
    loading.value = false;
    rows.value = [];
    list.clear();
    list.locate(undefined);
  }
  onBeforeUnmount(close);
  watch(
    () =>
      [props.kind, props.partnerType, props.partnerId, props.currencyId, props.creating, props.types.join(','), props.excluded.join(',')].join('|'),
    close
  );
  watch(
    () => visible.value && !active(),
    (blocked) => {
      if (blocked) close();
    }
  );
  function switchType(next: string) {
    if (next === type.value || !allowed(next)) return;
    type.value = next;
    reset();
  }
  function reset() {
    keyword.value = '';
    sourceTable.value?.reset?.();
    void query();
  }
  function active() {
    return visible.value && isCurrentSession(session) && allowed(type.value);
  }
  async function query() {
    if (!active()) return;
    const ticket = ++epoch;
    const { partnerType, partnerId, currencyId } = props;
    loading.value = true;
    failed.value = limited.value = false;
    list.clear();
    list.locate(undefined);
    rows.value = [];
    try {
      const { data } = await api.origins({ partnerType, partnerId, currencyId, sourceType: type.value, keyword: keyword.value.trim() });
      if (ticket !== epoch || !active()) return;
      limited.value = data.length >= 100;
      const seen = new Set(props.excluded);
      rows.value = data.filter((row) => {
        if (row.sourceType !== type.value || !row.sourceId || !row.sourceLabel || row.sourceVersion == null || seen.has(key(row))) return false;
        seen.add(key(row));
        return true;
      });
    } catch {
      if (ticket === epoch && active()) failed.value = true;
    } finally {
      if (ticket === epoch) loading.value = false;
    }
  }
  function pick() {
    if (!active() || loading.value || !list.targets.length) return;
    const selected = list.targets;
    if (selected.some((row) => row.sourceType !== type.value || props.excluded.includes(key(row)))) return;
    close();
    // 采购分期只在来源选择器中提示，不复制进财务草稿或保存请求。
    emit('picked', selected.map((row) => {
      const source = { ...row };
      delete source.installmentDates;
      return source;
    }));
  }
  defineExpose({ open });
</script>

<style scoped>
  .origins {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .summary,
  .source-types,
  .search {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .source-types {
    column-gap: 0;
  }
  .summary {
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  .summary strong {
    color: var(--di-text);
  }
  .search > :first-child {
    flex: 1 1 140px;
    min-width: 0;
    max-width: 360px;
  }
</style>
