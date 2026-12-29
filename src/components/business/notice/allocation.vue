<template>
  <div v-if="view('allocations')" class="allocation" data-change-field="allocations">
    <template v-if="editable">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-radio-group v-model:value="manual" button-style="solid" aria-label="配库方式" :disabled="busy || pendingScan">
            <a-radio-button :value="false">自动配库</a-radio-button>
            <a-radio-button v-if="canPick" :value="true">手工选批</a-radio-button>
          </a-radio-group>
        </div>
        <span v-if="manual" class="progress">已配齐 {{ plan.completed }} / {{ lines.length }} 行</span>
      </div>
      <template v-if="!manual">
        <p class="note">点击「配库」后按可用量从大到小分配批次。配库只预占库存，领料过账后才扣减实存。</p>
        <a-alert v-if="entries.length" type="warning" show-icon message="自动配库将忽略手工填写的数量，切回手工选批可继续编辑。" />
      </template>
      <template v-else-if="canPick">
        <div class="pick">
          <a-select v-model:value="lineId" :options="lineOptions" :disabled="busy || pendingScan" aria-label="通知明细" option-filter-prop="label" show-search />
          <span v-if="current">
            通知 {{ displayDecimal(current.quantity) }} · 已配 {{ plan.totals.get(lineId)?.toFixed() ?? '0' }}
            <strong>{{ difference }}</strong>
            <span v-if="view('unit')"> {{ current.unit }}</span>
          </span>
        </div>
        <a-form class="search" @submit="load">
          <a-input v-model:value.trim="keyword" :maxlength="100" :disabled="busy" allow-clear placeholder="批次关键字" aria-label="批次关键字" />
          <a-button html-type="submit" :disabled="busy" :loading="loading"><SearchOutlined />查询</a-button>
          <a-button :disabled="busy || loading" @click="resetSearch">重置</a-button>
          <a-button :disabled="busy || loading || failed || !lots.length || pendingScan" @click="fill">补齐本行</a-button>
          <a-button :disabled="busy || loading || !selected.size" @click="clear">清空本行</a-button>
          <a-checkbox v-if="write('scanCode', true)" v-model:checked="scanning" :disabled="busy || pendingScan">批量扫码</a-checkbox>
        </a-form>
        <template v-if="scanning && write('scanCode', true)">
          <div class="search">
            <a-textarea
              v-model:value="codes"
              :disabled="busy"
              :auto-size="{ minRows: 2, maxRows: 4 }"
              aria-label="待配批号"
              placeholder="每行一个批号，可连续扫码或粘贴一列"
              allow-clear
            />
            <a-button :disabled="busy || loading || failed || !pendingScan" @click="scan">按扫码顺序配库</a-button>
          </div>
          <p class="note">仅在当前查询结果中精确匹配。按可用量依次分配，最后一批最多取待配量。批号重复或无法匹配时整批保留待核对。</p>
        </template>
        <p v-else class="note">补齐只使用查询结果中未填写的批次，保留已填数量。已选批次随查询保留，清空数量即可取消。</p>
        <p v-if="plan.issue && entries.length" class="review" role="status">{{ issueText }}</p>
        <a-alert v-if="failed" type="error" show-icon message="批次读取失败，请重新查询。" />
        <a-alert v-else-if="lots.length >= 100" type="info" show-icon message="单次最多返回 100 批，可输入关键字缩小范围。" />
        <RecordTable
          :table-id="TABLE_ID_CONST.NOTICE_PICK[kind]"
          :key="lineId"
          row-key="value"
          size="small"
          bordered
          :loading="loading"
          :columns="pickColumns"
          :data-source="available"
          :pagination="false"
          :scroll="{ y: 'max(224px, 100dvh - 545px)' }"
        >
          <template #bodyCell="{ column, record, text }">
            <DecimalNumber
              v-if="column.dataIndex === 'quantity'"
              :value="text"
              :disabled="busy || loading || failed"
              :aria-label="'本次分配 ' + record.label"
              :controls="false"
              placeholder="未分配"
              @update:value="edit(record.value, $event)"
            />
            <a-input
              v-else-if="column.tag"
              :aria-label="column.title"
              :value="record[column.dataIndex]"
              :maxlength="64"
              :disabled="busy || loading || failed || !record.quantity"
              :placeholder="column.dataIndex === 'scanCode' ? '扫描批号' : '先输入数量'"
              @update:value="tag(record.value, column.dataIndex, $event)"
            />
            <span v-else>{{ column.dataIndex === 'label' ? text : displayDecimal(text) }}</span>
          </template>
          <template #emptyText>{{ loading ? '正在读取批次' : '未找到可用批次，请核对发料仓和库存' }}</template>
        </RecordTable>
      </template>
    </template>
    <RecordTable
      :table-id="TABLE_ID_CONST.NOTICE_HISTORY[kind]"
      v-else-if="historyColumns.length"
      row-key="key"
      size="small"
      bordered
      :columns="historyColumns"
      :data-source="history"
      :pagination="false"
      :scroll="{ y: 'max(240px, 100dvh - 450px)' }"
    >
      <template #bodyCell="{ column, text, record }">
        <span v-if="column.dataIndex === 'allocatedQuantity'">{{ displayDecimal(text) }}</span>
        <router-link v-else-if="column.dataIndex === 'targetIdLabel' && text && record.targetLink" :to="record.targetLink">{{ text }}</router-link>
        <span v-else>{{ text || '—' }}</span>
      </template>
      <template #emptyText>暂无配库记录</template>
    </RecordTable>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { SearchOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { noticeApi } from '/@/api/business/notice/notice-api';
  import type { Kind, Notice, NoticeOption, AllocationInput, LotTag } from '/@/api/business/notice/notice-model';
  import { allocationPlan, fillLine, scanLine } from './allocation-plan';
  import { useAccess, lotTags, titles } from './access';

  const props = defineProps<{ kind: Kind; notice: Notice; busy: boolean }>();
  const { allowed, view, write, source, canViewTarget } = useAccess(props.kind);
  const editable = computed(() => view('allocations') && allowed(props.notice, 'allocate'));
  const canPick = computed(() => editable.value && ['lines', 'demand', 'quantity', 'remaining', 'lotId', 'allocatedQuantity'].every(view));
  const lines = computed(() => (view('lines') ? props.notice.lines ?? [] : []));
  const historyColumns = computed(() =>
    [
      { field: 'demand', dataIndex: 'demandLabel', title: '来源行', width: 220 },
      { field: 'materialId', dataIndex: 'materialIdLabel', title: '物料', width: 200 },
      { field: 'lotId', dataIndex: 'lotIdLabel', title: '库存批次', width: 240 },
      { field: 'allocatedQuantity', dataIndex: 'allocatedQuantity', title: '配库数量', width: 145, align: 'right',
        ...detailHeader(true, (row: object) => Reflect.get(row, 'allocatedQuantity')) },
      { field: 'unit', dataIndex: 'unit', title: '单位', width: 100 },
      ...lotTags.map(field => ({ field, dataIndex: field, title: titles[field], width: 150 })),
      { field: 'targetId', dataIndex: 'targetIdLabel', title: '领料单号', width: 210 },
    ].filter(
      ({ field }) =>
        view(field) && (field !== 'targetId' || canViewTarget(props.notice.sourceType)) && (field !== 'demand' || source(props.notice.sourceType))
    )
  );
  const history = computed(() => {
    const byId = new Map(lines.value.map((line) => [line.id, line]));
    return (props.notice.allocations ?? []).map((row, index) => {
      const line = byId.get(row.lineId);
      return {
        key: row.lotId ? row.lineId + '/' + row.lotId : 'allocation-' + index,
        demandLabel: line?.demandLabel,
        materialIdLabel: line?.materialIdLabel,
        unit: line?.unit,
        lotIdLabel: row.lotIdLabel,
        ...Object.fromEntries(lotTags.filter(view).map(key => [key, row[key]])),
        allocatedQuantity: row.allocatedQuantity,
        targetIdLabel: canViewTarget(props.notice.sourceType) ? row.targetIdLabel : undefined,
        targetLink:
          row.targetId && canViewTarget(props.notice.sourceType)
            ? {
                path:
                  props.notice.sourceType === 'plan'
                    ? '/business/supply/issue/list'
                    : '/business/cooperation/' + props.kind + (props.notice.sourceType === 'process' ? 'pick' : 'issue') + '/list',
                query: { usageId: row.targetId },
              }
            : undefined,
      };
    });
  });

  const pickColumns = computed(() => [
    { dataIndex: 'label', title: '库存批次', width: 230 },
    { dataIndex: 'remaining', title: '可用量', width: 126, align: 'right' },
    { dataIndex: 'others', title: '其他行已配', width: 135, align: 'right' },
    { dataIndex: 'quantity', title: '本次分配', width: 164, configurable: false },
    ...lotTags.filter(key => write(key, true)).map(key => ({ dataIndex: key, title: titles[key], width: 160, tag: true })),
  ].map(column => ({ ...column, ...detailHeader(['quantity','remaining','others'].includes(column.dataIndex), (row: object) => Reflect.get(row, column.dataIndex)) })));
  const manual = ref(false);
  const scanning = ref(false);
  const codes = ref('');
  const pendingScan = computed(() => scanning.value && write('scanCode', true) && !!codes.value.trim());
  const lineId = ref<Id>('');
  const keyword = ref('');
  const entries = ref<AllocationInput[]>([]);
  const labels = ref(new Map<Id, string>());
  const limits = ref(new Map<Id, string | undefined>());
  const lots = ref<NoticeOption[]>([]);
  const loading = ref(false);
  const failed = ref(false);
  const plan = computed(() => allocationPlan(lines.value, entries.value, limits.value));
  const issueText = computed(() => {
    const issue = plan.value.issue;
    if (!issue) return '';
    const index = lines.value.findIndex(({ id }) => id === issue.lineId);
    return (index < 0 ? '' : '第 ' + (index + 1) + ' 行，') + issue.reason;
  });
  const current = computed(() => lines.value.find((line) => line.id === lineId.value));
  const selected = computed(() => new Map(entries.value.filter((row) => row.lineId === lineId.value).map((row) => [row.lotId, row.quantity])));
  const difference = computed(() => {
    const n = plan.value.remaining.get(lineId.value);
    return !n ? '待核对' : n === '0' ? '已配齐' : n.startsWith('-') ? '超配 ' + n.slice(1) : '待配 ' + n;
  });
  const lineOptions = computed(() =>
    lines.value.map((line, index) => ({
      value: line.id,
      label: [
        '第 ' + (index + 1) + ' 行',
        view('materialId') && line.materialIdLabel,
        view('demand') && line.demandLabel,
        plan.value.remaining.get(line.id ?? '') === '0' ? '已配齐' : '待分配',
      ]
        .filter(Boolean)
        .join(' · '),
    }))
  );
  const available = computed(() => {
    const ids = new Set([...lots.value.map(({ value }) => value), ...selected.value.keys()]);
    const others = allocationPlan(
      lines.value,
      entries.value.filter((row) => row.lineId !== lineId.value),
      limits.value
    ).used;
    return [...ids].map((value) => ({
      ...entries.value.find(row => row.lineId === lineId.value && row.lotId === value),
      value,
      label: labels.value.get(value) || '—',
      remaining: limits.value.get(value),
      others: others.get(value)?.toFixed() ?? '0',
      quantity: selected.value.get(value),
    }));
  });

  let generation = 0;
  onBeforeUnmount(() => generation++);
  watch(
    [() => props.notice.id, () => props.notice.version, canPick],
    () => {
      generation++;
      scanning.value = false;
      codes.value = '';
      manual.value = false;
      entries.value = [];
      labels.value.clear();
      limits.value.clear();
      lineId.value = lines.value[0]?.id ?? '';
    },
    { immediate: true }
  );
  watch([manual, lineId], () => {
    generation++;
    loading.value = failed.value = false;
    keyword.value = '';
    lots.value = [];
    if (manual.value) void load();
  });

  async function load() {
    const line = current.value;
    const { id, sourceType, sourceId, mpsId, warehouseId } = props.notice;
    if (!canPick.value || !manual.value || !line?.demand || !warehouseId || !sourceId || !sourceType) return;
    const term = keyword.value;
    const session = captureSession(),
      seq = ++generation;
    const valid = () => seq === generation && isCurrentSession(session) && canPick.value && manual.value;
    loading.value = true;
    failed.value = false;
    lots.value = [];
    try {
      const { data } = await noticeApi(props.kind).options({
        field: 'lotId',
        sourceType,
        sourceId,
        warehouseId,
        mpsId: view('mpsId') ? mpsId : undefined,
        demand: line.demand,
        id,
        keyword: term || undefined,
      });
      if (!valid()) return;
      lots.value = data;
      // 只有无关键词且未触及上限时才是完整结果。失效批次保留录入值，禁止按旧库存提交。
      if (!term && data.length < 100) {
        const present = new Set(data.map(({ value }) => value));
        for (const id of selected.value.keys()) {
          if (!present.has(id)) {
            labels.value.set(id, '批次已不可用，请清空数量');
            limits.value.delete(id);
          }
        }
      }
      for (const lot of data) {
        labels.value.set(lot.value, lot.label);
        limits.value.set(lot.value, lot.remaining);
      }
    } catch {
      if (valid()) failed.value = true;
    } finally {
      if (seq === generation) loading.value = false;
    }
  }
  function resetSearch() {
    keyword.value = '';
    void load();
  }
  function edit(lotId: Id, quantity: string | null) {
    if (props.busy || !canPick.value || !manual.value || loading.value || failed.value) return;
    const index = entries.value.findIndex((row) => row.lineId === lineId.value && row.lotId === lotId);
    if (quantity) {
      if (index < 0) entries.value.push({ lineId: lineId.value, lotId, quantity });
      else entries.value[index].quantity = quantity;
    } else if (index >= 0) entries.value.splice(index, 1);
  }
  function tag(id: Id, key: LotTag, value: string) {
    if (!write(key, true) || props.busy || loading.value || failed.value) return;
    const entry = entries.value.find(row => row.lineId === lineId.value && row.lotId === id);
    if (entry) entry[key] = value.trim() || undefined;
  }
  function clear() {
    if (!props.busy && manual.value && canPick.value) entries.value = entries.value.filter((row) => row.lineId !== lineId.value);
  }
  function fill() {
    if (props.busy || !canPick.value || !manual.value || loading.value || failed.value) return;
    const added = fillLine(lineId.value, lots.value, plan.value, entries.value);
    if (added.length) entries.value.push(...added);
    else message.info('暂无可追加的批次，请核对待配量或调整已填数量');
  }
  function scan() {
    if (props.busy || !canPick.value || !manual.value || !pendingScan.value || loading.value || failed.value) return;
    const result = scanLine(codes.value, lineId.value, lots.value, plan.value, entries.value);
    if (result.issue) return message.warning(result.issue);
    entries.value.push(...result.added);
    codes.value = '';
  }
  function submit(): AllocationInput[] | undefined | false {
    if (!editable.value) return false;
    if (!manual.value) return undefined;
    if (pendingScan.value) {
      message.warning('请先按扫码顺序配库或清空待配批号');
      return false;
    }
    if (!canPick.value || loading.value || failed.value) {
      message.warning('请先确认批次可用量');
      return false;
    }
    const issue = plan.value.issue;
    if (issue) {
      if (issue.lineId && lines.value.some(({ id }) => id === issue.lineId)) lineId.value = issue.lineId;
      message.warning(issueText.value);
      return false;
    }
    if (entries.value.some((row) => lotTags.some((tag) => row[tag] != null && !write(tag, true)))) {
      message.warning('配库标识的填写权限已变化，请重新选批');
      return false;
    }
    return entries.value.map((row) => ({ ...row }));
  }
  defineExpose({ dirty: computed(() => entries.value.length > 0 || pendingScan.value), submit });
</script>
<style scoped>
  .allocation {
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }
  .pick,
  .search {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    margin-bottom: 12px;
  }
  .pick .ant-select {
    min-width: 0;
    flex: 1 1 300px;
  }
  .pick strong {
    color: var(--di-link);
  }
  .progress {
    color: var(--di-secondary);
  }
  .search {
    gap: 8px;
  }
  .search .ant-input-affix-wrapper,
  .search .ant-input-textarea {
    flex: 1 1 160px;
    min-width: 0;
  }
  .review {
    color: var(--di-link);
    margin: 0 0 8px;
  }
  .note {
    color: var(--di-secondary);
    margin: 0 0 12px;
  }
  .ant-alert {
    margin-bottom: 12px;
  }
  .ant-input-number {
    width: 100%;
  }
</style>
