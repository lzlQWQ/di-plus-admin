<template>
  <a-button v-if="can('count', 'collect')" :disabled="disabled || loading" @click="show(false)">按条件建盘</a-button>
  <a-button v-if="modes.length" :disabled="disabled || loading" @click="show(true)">PDA 扫码</a-button>
  <a-modal
    v-model:open="open"
    :title="scanning ? '扫码盘点' : '按条件建盘'"
    :width="580"
    :mask-closable="false"
    :closable="!loading"
    :keyboard="!loading"
    :destroy-on-close="true"
    @cancel="reset"
  >
    <a-form layout="vertical" :disabled="loading">
      <template v-if="scanning">
        <a-form-item label="扫码方式">
          <a-radio-group v-model:value="mode" :options="modes" @change="clearCode" />
        </a-form-item>
        <a-form-item v-if="mode === 'scan'" label="实盘数量（可留空后在明细填写）">
          <a-input v-model:value="quantity" inputmode="decimal" allow-clear :maxlength="37" placeholder="可填 0" />
        </a-form-item>
        <a-form-item label="条码">
          <a-input
            ref="scanner"
            v-model:value="code"
            :maxlength="160"
            placeholder="扫码后回车，可连续扫不同批次"
            allow-clear
            @press-enter.prevent="request"
          />
        </a-form-item>
        <p v-if="mode === 'scanFrame'">整框带入全部批次，逐行填写实盘数量。已在明细中的批次会阻止重复扫码。</p>
        <span role="status">{{ feedback }}</span>
      </template>
      <template v-else>
        <a-form-item label="商品类别">
          <a-select v-model:value="filters.goods" :options="categories" allow-clear placeholder="全部有权类别" @change="clearResults" />
        </a-form-item>
        <a-form-item label="批号、物料或款号">
          <a-input v-model:value="filters.keyword" :maxlength="255" allow-clear placeholder="包含关键词" @change="clearResults" />
        </a-form-item>
        <a-row :gutter="12">
          <a-col v-for="[key, title] in extraFilters" :key="key" :xs="24" :sm="8">
            <a-form-item :label="title">
              <a-input v-model:value="filters[key]" :maxlength="255" allow-clear placeholder="精确匹配" @change="clearResults" />
            </a-form-item>
          </a-col>
        </a-row>
        <p v-if="results">符合条件 {{ results.length }} 批，排除本单已有批次后剩 {{ available.length }} 批。</p>
        <p v-else>不填条件可查询当前仓库全部有权批次。实盘数量可在明细逐行填写。</p>
        <a-form-item v-if="groups.length > 1" label="单张上限 500 行，请分单带入">
          <a-select v-model:value="part" :options="groups" />
        </a-form-item>
      </template>
    </a-form>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="loading" @click="reset">{{ scanning ? '完成' : '取消' }}</a-button>
        <a-button :loading="loading" :disabled="disabled" :type="results ? 'default' : 'primary'" @click="request">
          {{ scanning ? '扫码带入' : '查询全部' }}
        </a-button>
        <a-button v-if="results" type="primary" :disabled="disabled || !selected.length || loading" @click="collect">
          带入 {{ selected.length }} 批
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { countApi, type Selection } from '/@/api/business/stock/count-api';
  import { can, canView, type Line, type Option } from '/@/api/business/stock/stock-api';
  import { numberIssue, type LotChoice } from '/@/components/business/stock/components/detail-lines';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ warehouse?: Id; lines: Line[]; disabled: boolean }>();
  const emit = defineEmits<{ append: [rows: LotChoice[]] }>();
  const user = useUserStore();
  const modes = computed(() => {
    const options = [];
    if (can('count', 'scan')) options.push({ value: 'scan', label: '按匹或唯一码' });
    if (
      can('count', 'scanFrame') &&
      can('count', 'accessory') &&
      can('frame', 'query') &&
      ['frameCode', 'status', 'lines', 'barcode', 'warehouseId'].every((key) => user.canViewField('stockFrame', key))
    ) {
      options.push({ value: 'scanFrame', label: '按框' });
    }
    return options;
  });
  const categories = computed(() =>
    [
      { value: 'fabric', label: '面料' },
      { value: 'accessory', label: '辅料' },
      { value: 'finished', label: '成品' },
    ].filter((item) => can('count', item.value) && canView('count', item.value === 'finished' ? 'styleId' : 'materialId'))
  );
  const extraFilters = computed(() =>
    (
      [
        ['bin', '货位'],
        ['color', '颜色'],
        ['po', 'PO'],
      ] as const
    ).filter(([key]) => canView('count', key === 'bin' ? 'binId' : key))
  );
  const filters = ref<Omit<Selection, 'warehouseId'>>({});
  const open = ref(false),
    scanning = ref(false),
    loading = ref(false);
  const mode = ref(''),
    quantity = ref(''),
    code = ref(''),
    feedback = ref('');
  const scanner = ref<{ focus(): void }>();
  const results = ref<Option[]>();
  const part = ref(0);
  const available = computed(() => {
    const inUse = new Set(props.lines.map((row) => row.lotId));
    return (results.value ?? []).filter((row) => !inUse.has(row.value));
  });
  const capacity = computed(() => Math.max(0, 500 - props.lines.length));
  const groups = computed(() => {
    const size = capacity.value;
    return size
      ? Array.from({ length: Math.ceil(available.value.length / size) }, (_, index) => ({
          value: index,
          label: '第 ' + (index * size + 1) + ' 至 ' + Math.min((index + 1) * size, available.value.length) + ' 批',
        }))
      : [];
  });
  const selected = computed(() => available.value.slice(part.value * capacity.value, (part.value + 1) * capacity.value));
  let generation = 0;
  function clearCode() {
    code.value = quantity.value = feedback.value = '';
    void nextTick(() => scanner.value?.focus());
  }
  function clearResults() {
    part.value = 0;
    results.value = undefined;
  }
  function reset() {
    generation++;
    open.value = loading.value = false;
    filters.value = {};
    clearResults();
    clearCode();
  }
  function show(scan: boolean) {
    if (props.disabled || loading.value) return;
    if (!capacity.value) return message.warning('本单已满 500 行，请新建盘点单');
    scanning.value = scan;
    mode.value = modes.value[0]?.value ?? '';
    open.value = true;
    clearCode();
  }
  watch(() => [props.warehouse, user.permissionVersion], reset);
  onBeforeUnmount(reset);
  function collect() {
    if (props.disabled || loading.value || !selected.value.length || !can('count', 'collect')) return;
    emit('append', selected.value);
    reset();
  }
  async function request() {
    if (loading.value || props.disabled || !open.value || !props.warehouse) return;
    const frame = mode.value === 'scanFrame';
    const take = quantity.value.trim();
    const token = ++generation;
    const session = captureSession();
    const current = () => token === generation && isCurrentSession(session) && open.value && !props.disabled;
    loading.value = true;
    try {
      if (!scanning.value) {
        if (!can('count', 'collect')) return;
        const query: Selection = { warehouseId: props.warehouse, goods: filters.value.goods, keyword: filters.value.keyword?.trim() || undefined };
        for (const [key] of extraFilters.value) query[key] = filters.value[key]?.trim() || undefined;
        clearResults();
        const rows = await countApi.collect(query);
        if (current()) results.value = rows;
        return;
      }
      if (!code.value.trim() || !modes.value.some((item) => item.value === mode.value)) return message.warning('请扫描条码');
      if (!frame && take) {
        const issue = numberIssue('count', 'quantity', take);
        if (issue) return message.warning('实盘数量' + issue);
      }
      const rows = await countApi.scan(props.warehouse, code.value.trim(), frame);
      if (!current()) return;
      if (!rows.length || (!frame && rows.length !== 1)) return message.warning('未找到唯一有效条码，请核对仓库、条码及权限');
      if (rows.length > capacity.value) return message.warning('超过每单 500 行，请分单盘点');
      const existing = new Set(props.lines.map((row) => row.lotId));
      if (rows.some((row) => existing.has(row.value)) || new Set(rows.map((row) => row.value)).size !== rows.length) {
        return message.warning('批次已在明细中，本次没有重复带入');
      }
      emit(
        'append',
        rows.map((row) => ({ ...row, take: frame ? undefined : take || undefined }))
      );
      feedback.value = '已带入 ' + rows.length + ' 批，请在明细核对实盘数量';
      code.value = quantity.value = '';
    } catch {
      if (current()) feedback.value = '取批失败，请核对权限和来源';
    } finally {
      if (token === generation) {
        loading.value = false;
        void nextTick(() => scanner.value?.focus());
      }
    }
  }
</script>
