<template>
  <a-button v-if="sources.length" :data-design-button="label" data-design-trigger="saved" :disabled="disabled" @click="show">{{ label }}</a-button>
  <a-modal v-if="visible" :open="true" :title="label" :width="quote ? 1240 : 1020" @cancel="close">
    <div class="source-panel">
      <a-radio-group v-if="!quote" v-model:value="source" button-style="solid" @change="pick()">
        <a-radio-button v-for="k in sources" :key="k" :value="k">{{ configs[k][0] }}</a-radio-button>
      </a-radio-group>
      <p class="secondary">
        {{
          quote
            ? '分开勾选费用和用料。已有用料只补物料、规格均唯一匹配的空值，保留原有金额和零值。'
            : '每张工资单只登记一名员工。选择未占用行，核实后手填单价。已核算的工作请勿通过其他来源再次登记。'
        }}
      </p>
      <SampleSourceBrowser :key="source" :kind="source" :draft="draft" :disabled="disabled || checking" @pick="pick">
        <template v-if="picked && quote">
          <div class="summary">
            <strong>单头 · {{ picked.number }}</strong>
            <span v-if="!choices.headers.length" class="secondary">没有可查看的费用或利润率</span>
            <a-checkbox
              v-for="{ key, issue } in choices.headers"
              :key="key"
              :checked="headers.includes(key)"
              :disabled="!!issue || checking"
              @change="toggle(key, $event.target.checked)"
            >
              {{ captions[key] }} {{ displayDecimal(picked[key]) }}<span v-if="issue">（{{ issue }}）</span>
            </a-checkbox>
          </div>
          <SampleImportLines
            v-if="materials.length"
            :key="picked.id"
            title="历史用料"
            :table-id="TABLE_ID_CONST.BUSINESS.SAMPLE_HISTORY_MATERIAL"
            :rows="materials"
            :columns="[...columns, ...materialFields]"
            :disabled="checking"
            @pick="rows = $event"
          />
          <a-empty v-else :description="noMaterials" />
        </template>
        <div v-else-if="picked" class="wage-lines">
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
            <span>{{ displayDecimal(line.quantity) }} 件</span>
            <span v-if="line.hours">{{ displayDecimal(line.hours) }} 小时</span>
          </label>
        </div>
      </SampleSourceBrowser>
    </div>
    <template #footer>
      <a-space wrap style="display: flex">
        <a-button @click="close">取消</a-button>
        <a-button type="primary" :loading="checking" :disabled="!canApply" @click="apply">
          {{ quote ? '补齐所选（单头 ' + headers.length + ' 项、用料 ' + rows.length + ' 行）' : '带入所选（' + selected.length + '）' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { captions, configs, sampleApi, type DocumentRow, type Line } from '/@/api/business/sample/sample-api';
  import { quoteChoices, quoteFill, wageFill, type SourceKind } from '/@/api/business/sample/sample-drafts';
  import SampleSourceBrowser from './sample-source-browser.vue';
  import { materialLinks } from './references';
  import SampleImportLines from './sample-import-lines.vue';

  const props = defineProps<{
    quote: boolean;
    draft: DocumentRow;
    disabled: boolean;
    write: (key: string) => boolean;
    view: (key: string) => boolean;
  }>();
  const emit = defineEmits<{ apply: [patch: DocumentRow, label: string] }>();
  const user = useUserStore();
  const label = computed(() => (props.quote ? '带入历史报价' : '从进度或产能带入'));
  const sources = computed<SourceKind[]>(() => {
    if (!user.permissionsReady) return [];
    if (props.quote) return user.hasPermission('sample:quote:query') && ['number', 'status', 'styleId'].every(props.view) ? ['quote'] : [];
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
  const source = ref<SourceKind>('quote');
  const visible = ref(false);
  const checking = ref(false);
  const picked = ref<DocumentRow>();
  const selected = ref<Line[]>([]);
  const headers = ref<string[]>([]);
  const rows = ref<number[]>([]);
  const choices = computed(() => quoteChoices(props.draft, picked.value ?? {}, props.write, props.view));
  const values = { quantity: '用量', price: '单价', lossRate: '损耗率' } as Record<string, string>;
  const fields = computed(() => Object.keys(values).filter(props.view));
  const columns = computed(() => [
    { title: '行', dataIndex: 'seq', width: 46, headerQuery: false },
    { title: '面辅料', dataIndex: 'materialName', width: 132, configurable: false },
    { title: '规格', dataIndex: 'spec', width: 90, configurable: false },
    { title: '带入说明', dataIndex: 'issue', width: 146, configurable: false, headerValue: (row: Line) => row.issue || row.plan },
    ...fields.value.map((key) => ({
      title: key === 'quantity' ? '用量' : key === 'lossRate' ? '损耗（%）' : captions[key],
      dataIndex: key,
      width: key === 'quantity' ? 90 : 116,
      align: 'right',
      headerCompare: compareNumber,
    })),
  ]);
  const materials = computed(() =>
    choices.value.rows.map(({ seq, row, issue, target, values: patch }) => ({
      seq,
      id: row.id,
      materialId: row.materialId,
      materialName: row.materialName,
      spec: row.spec || '通用',
      issue,
      ...Object.fromEntries(fields.value.map((key) => [key, row[key]])),
      plan:
        target == null
          ? '新增用料'
          : '第 ' +
            (target + 1) +
            ' 行补' +
            Object.keys(patch)
              .map((key) => values[key])
              .join('、'),
    }))
  );
  const noMaterials = computed(() => {
    if (!props.view('spec')) return '规格不可见，只能选择单头项目';
    if (!props.view('materialId') || !props.write('lines')) return '请核对面辅料查看权和用料修改权';
    return '该报价没有可用的用料';
  });
  const available = computed(
    () =>
      picked.value?.lines?.filter(
        (row) =>
          row.employeeName &&
          (!props.draft.employeeId || props.draft.employeeId === row.employeeId) &&
          !props.draft.lines?.some((line) => line.workLineId === row.id)
      ) ?? []
  );
  const canApply = computed(
    () =>
      visible.value &&
      !checking.value &&
      !props.disabled &&
      !!picked.value &&
      sources.value.includes(source.value) &&
      (props.quote ? headers.value.length + rows.value.length > 0 : selected.value.length > 0)
  );
  let token = 0,
    session = captureSession();
  function pick(row?: DocumentRow) {
    ++token;
    checking.value = false;
    selected.value = [];
    headers.value = [];
    rows.value = [];
    picked.value = row;
  }
  function close() {
    visible.value = false;
    pick();
  }
  function show() {
    if (visible.value || !sources.value.length || props.disabled) return;
    source.value = sources.value[0];
    session = captureSession();
    visible.value = true;
  }
  function toggle(key: string, checked: boolean) {
    if (checking.value || !choices.value.headers.some((item) => item.key === key && !item.issue)) return;
    headers.value = headers.value.filter((item) => item !== key);
    if (checked) headers.value.push(key);
  }
  async function apply() {
    const from = picked.value;
    if (!canApply.value || !from?.id || !isCurrentSession(session)) return;
    let patch: DocumentRow | undefined;
    if (source.value === 'quote') {
      const selection = { headers: [...headers.value], rows: [...rows.value] };
      const preview = quoteFill(props.draft, from, props.write, selection, props.view);
      if (!Object.keys(preview).length) return message.warning('没有可补齐的空字段，请核对用料和权限');
      const current = ++token;
      checking.value = true;
      try {
        const { data } = await sampleApi('quote').detail(from.id, true);
        if (token !== current || props.disabled || !sources.value.includes('quote') || !isCurrentSession(session)) return;
        if (rows.value.length !== selection.rows.length || !rows.value.every((seq) => selection.rows.includes(seq))) return;
        patch = quoteFill(props.draft, data, props.write, selection, props.view);
        if (data.id !== from.id || data.version !== from.version || JSON.stringify(patch) !== JSON.stringify(preview)) {
          close();
          return message.warning('历史报价或权限已变化，请重新选择');
        }
      } finally {
        if (current === token) checking.value = false;
      }
    } else {
      patch = wageFill(props.draft, from, source.value, selected.value);
    }
    if (!patch) return message.warning('请重新选择同一员工的未占用行');
    if ((patch.lines?.length ?? 0) > 500) return message.warning('最多支持 500 行，请减少所选行数');
    emit('apply', patch, label.value);
    close();
  }
  watch(() => [props.draft, props.draft.styleId, props.draft.employeeId, props.disabled, sources.value], close);
  onBeforeUnmount(close);

  const materialFields = useSourceColumns(() => materials.value,
    () => visible.value && !!picked.value && source.value === 'quote' && sources.value.includes('quote'),
    materialLinks<{ materialId: unknown }>((row) => row.materialId, () => props.view('materialId') && props.view('lines')), 'detail');
</script>

<style scoped>
  .source-panel {
    margin-top: 12px;
  }
  .summary,
  .source-line {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .summary {
    margin-bottom: 10px;
  }
  .secondary {
    margin: 8px 0 12px;
    color: var(--di-text-secondary);
  }
  .wage-lines {
    max-height: min(54dvh, 440px);
    overflow: auto;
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
</style>
