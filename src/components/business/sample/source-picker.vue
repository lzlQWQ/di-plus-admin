<template>
  <a-button v-if="sources.length" :data-design-button="label" data-design-trigger="saved" :disabled="disabled" @click="show">{{ label }}</a-button>
  <a-modal
    v-model:open="visible"
    :title="label"
    :width="850"
    :ok-text="quote ? '补齐空值' : '带入所选（' + selected.length + '）'"
    :ok-button-props="{ disabled: loading || !picked || disabled || (!quote && !selected.length) }"
    @ok="apply"
    @cancel="close"
  >
    <div class="source-panel">
      <div class="source-tools">
        <a-radio-group v-if="!quote" v-model:value="source" button-style="solid" @change="search">
          <a-radio-button v-for="k in sources" :key="k" :value="k">{{ configs[k][0] }}</a-radio-button>
        </a-radio-group>
        <a-input-search v-model:value="keyword" allow-clear placeholder="搜索已审核单号" @search="search" />
      </div>
      <div class="source-info">
        {{
          quote
            ? '仅补同款报价的空白费用和利润率。无用料时带入可填写的明细，已有用料按物料和规格唯一匹配。规格不可见时不带入明细。'
            : '每张工资单只登记一名员工。选择未占用行，核实后手填单价。已核算的工作请勿通过其他来源再次登记。'
        }}
      </div>
      <a-spin :spinning="loading">
        <div class="source-grid">
          <div class="source-docs">
            <a-empty v-if="!rows.length" description="没有匹配的已审单据" />
            <button v-for="row in rows" :key="row.id" type="button" :aria-pressed="picked?.id === row.id" @click="select(row)">
              <strong>{{ row.number }}</strong>
              <span>{{ [row.date, quote ? row.customerName : row.sourceName].filter(Boolean).join(' · ') }}</span>
            </button>
            <a-pagination v-if="total > perPage" v-model:current="page" size="small" simple :page-size="perPage" :total="total" @change="load" />
          </div>
          <div class="source-lines">
            <a-empty v-if="!picked" description="请选择来源单据" />
            <template v-else-if="quote">
              <div class="summary">
                <span v-for="k in ['laborCost', 'otherCost', 'profitRate'].filter((k) => picked?.[k] != null)" :key="k"
                  >{{ captions[k] }} {{ picked[k] }}</span
                >
              </div>
              <div v-for="line in picked.lines?.filter((r: Line) => r.materialName)" :key="line.id" class="source-line">
                <strong>{{ line.materialName }}</strong>
                <span>{{ line.spec || '通用' }}</span>
                <span v-if="line.quantity != null">用量 {{ line.quantity }}</span>
                <span v-if="line.price != null">¥ {{ line.price }}</span>
              </div>
            </template>
            <template v-else>
              <a-empty v-if="!available.length" description="暂无可带入的计件行" />
              <label v-for="line in available" :key="line.id" class="source-line">
                <a-checkbox
                  :disabled="!!selected.length && selected[0].employeeId !== line.employeeId"
                  :checked="selected.includes(line)"
                  @change="selected = $event.target.checked ? [...selected, line] : selected.filter((r: Line) => r !== line)"
                />
                <strong>{{ line.employeeName }}</strong>
                <span>{{ line.nodeName || '产能登记' }}</span>
                <span v-if="line.workCode">工作号 {{ line.workCode }}</span>
                <span>{{ line.quantity }} 件</span>
                <span v-if="line.hours">{{ line.hours }} 小时</span>
              </label>
            </template>
          </div>
        </div>
      </a-spin>
    </div>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { captions, configs, sampleApi, type DocumentRow, type Line } from '/@/api/business/sample/sample-api';
  import { quoteFill, wageFill, type SourceKind } from '/@/api/business/sample/sample-drafts';

  const props = defineProps<{ quote: boolean; draft: DocumentRow; disabled: boolean; write: (key: string) => boolean }>();
  const emit = defineEmits<{ apply: [patch: DocumentRow, label: string] }>();
  const user = useUserStore();
  const label = computed(() => (props.quote ? '带入历史报价' : '从进度或产能带入'));
  const sources = computed<SourceKind[]>(() => {
    if (!user.permissionsReady) return [];
    if (props.quote) return user.canViewField('sampleQuote', 'number') && user.canViewField('sampleQuote', 'status') ? ['quote'] : [];
    if (!user.hasPermission('sample:wage:transfer')) return [];
    return (['progress', 'capacity'] as const).filter((k) => {
      const resource = k === 'progress' ? 'sampleProgress' : 'sampleCapacity';
      return (
        user.hasPermission('sample:' + k + ':query') &&
        ['number', 'status', 'lines', 'sourceId', 'employeeId', 'quantity'].every((key) => user.canViewField(resource, key)) &&
        (k === 'capacity' || (user.hasPermission('support:dict:query') && user.canViewField(resource, 'nodeId')))
      );
    });
  });
  const source = ref<SourceKind>('quote'),
    visible = ref(false),
    loading = ref(false);
  const page = ref(1),
    total = ref(0),
    perPage = ref(PAGE_SIZE),
    keyword = ref('');
  const rows = ref<DocumentRow[]>([]),
    picked = ref<DocumentRow>(),
    selected = ref<Line[]>([]);
  const available = computed(
    () =>
      picked.value?.lines?.filter(
        (row) =>
          row.employeeName &&
          (!props.draft.employeeId || props.draft.employeeId === row.employeeId) &&
          !props.draft.lines?.some((line) => line.workLineId === row.id)
      ) ?? []
  );
  let token = 0,
    session = captureSession();
  function close() {
    ++token;
    loading.value = visible.value = false;
    rows.value = selected.value = [];
    picked.value = undefined;
  }
  function show() {
    if (!sources.value.length || props.disabled) return;
    source.value = sources.value[0];
    visible.value = true;
    keyword.value = '';
    session = captureSession();
    search();
  }
  function search() {
    page.value = 1;
    void load();
  }
  async function load() {
    const current = ++token;
    rows.value = [];
    total.value = 0;
    selected.value = [];
    picked.value = undefined;
    loading.value = true;
    try {
      const { data } = await sampleApi(source.value).page({
        pageNum: page.value,
        pageSize: perPage.value,
        status: 'APPROVED',
        keyword: keyword.value,
        ...(props.quote ? { styleId: props.draft.styleId } : { employeeId: props.draft.employeeId }),
      });
      if (token !== current || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
    } finally {
      if (token === current) loading.value = false;
    }
  }
  async function select(row: DocumentRow) {
    if (!row.id || props.disabled || !sources.value.includes(source.value)) return;
    const current = ++token;
    selected.value = [];
    picked.value = undefined;
    loading.value = true;
    try {
      const { data } = await sampleApi(source.value).detail(row.id, true);
      if (token !== current || !isCurrentSession(session)) return;
      if (data.status !== 'APPROVED' || data.version !== row.version || (props.quote && data.styleId !== props.draft.styleId)) {
        message.warning('来源单据已变化，请重新查询');
        return;
      }
      picked.value = data;
    } finally {
      if (token === current) loading.value = false;
    }
  }
  function apply() {
    if (loading.value || props.disabled || !isCurrentSession(session) || !sources.value.includes(source.value) || !picked.value) return;
    const patch =
      source.value === 'quote'
        ? quoteFill(props.draft, picked.value, props.write, user.canViewField('sampleQuote', 'spec'))
        : wageFill(props.draft, picked.value, source.value, selected.value);
    if (!patch || !Object.keys(patch).length)
      return message.warning(props.quote ? '没有可补齐的空字段，请核对用料和权限' : '请重新选择同一员工的未占用行');
    if ((patch.lines?.length ?? 0) > 500) return message.warning('最多支持 500 行，请减少所选行数');
    emit('apply', patch, label.value);
    close();
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (PAGE_SIZE_OPTIONS.includes(String(perPage.value))) return;
      perPage.value = PAGE_SIZE;
      page.value = 1;
      if (visible.value) void load();
    }
  );
  watch(() => [props.draft.styleId, props.draft.employeeId, sources.value], close);
  onBeforeUnmount(close);
</script>

<style scoped>
  .source-panel,
  .source-docs,
  .source-lines {
    display: grid;
    gap: 10px;
    min-width: 0;
    align-content: start;
  }
  .source-panel {
    margin-top: 16px;
  }
  .source-tools,
  .summary,
  .source-line {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .source-tools .ant-input-search {
    width: min(260px, 100%);
  }
  .source-info,
  .source-docs span {
    color: var(--di-text-secondary);
  }
  .source-grid {
    display: grid;
    grid-template-columns: minmax(200px, 0.85fr) minmax(0, 1.5fr);
    gap: 16px;
  }
  .source-docs,
  .source-lines {
    max-height: min(54dvh, 440px);
    overflow: auto;
    padding: 2px;
  }
  .source-docs button {
    display: grid;
    gap: 4px;
    text-align: left;
    color: inherit;
    cursor: pointer;
    background: none;
    border: 1px solid var(--di-border);
    border-radius: 6px;
    padding: 8px 12px;
    overflow-wrap: anywhere;
  }
  .source-docs button[aria-pressed='true'] {
    border-color: var(--ant-color-primary);
    background: var(--ant-color-primary-bg);
  }
  .source-line {
    min-height: 42px;
    padding: 8px 0;
    border-bottom: 1px solid var(--di-border);
  }
  .source-line strong {
    margin-right: auto;
    overflow-wrap: anywhere;
  }
  @media (max-width: 680px) {
    .source-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .source-docs {
      max-height: 24dvh;
    }
    .source-lines {
      max-height: 32dvh;
    }
  }
</style>
