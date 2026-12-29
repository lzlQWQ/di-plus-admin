<template>
  <a-button :disabled="disabled || !rows.length" @click="start">按组派工</a-button>
  <a-modal v-model:open="open" title="按组派工" ok-text="分配到排期" :ok-button-props="{ disabled: !preview || disabled }" @ok="apply">
    <a-form layout="vertical">
      <a-form-item label="排期明细" required>
        <a-select v-model:value="index" :options="tasks" @change="init" />
      </a-form-item>
      <a-form-item label="派工组" required>
        <a-input v-model:value="name" :maxlength="120" placeholder="输入派工组名称" />
      </a-form-item>
      <a-form-item label="人员" required>
        <a-select v-model:value="picked" mode="multiple" show-search :options="options" :filter-option="false" :loading="loading" @search="load" />
      </a-form-item>
    </a-form>
    <a-alert v-if="!preview" type="info" message="请补齐节点、日期、正整数件数、派工组和人员。每人至少分配一件。" />
    <template v-else>
      <p>计划 {{ current?.quantity }} 件，按所选顺序均分。首行保留原备注与扩展字段，其余行请另行补充。</p>
      <a-space wrap><a-tag v-for="row in preview" :key="String(row.employeeId)">{{ row.employeeName }} · {{ row.quantity }} 件</a-tag></a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { sampleApi, type Option, type Line } from '/@/api/business/sample/sample-api';
  import { distributeTask } from '/@/api/business/sample/repair';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  const props = defineProps<{ rows: Line[]; disabled: boolean; repair: boolean }>();
  const emit = defineEmits<{ apply: [rows: Line[]] }>();
  const open = ref(false),
    loading = ref(false),
    index = ref(0),
    name = ref(''),
    picked = ref<string[]>([]),
    people = ref<Option[]>([]);
  let epoch = 0,
    session = captureSession();
  const tasks = computed(() =>
    props.rows.map((row, i) => ({
      value: i,
      label: '第 ' + (i + 1) + ' 行 · ' + (row.nodeName ?? '未选节点') + ' · ' + (row.quantity ?? 0) + ' 件',
      disabled: !props.repair && !!row.repairLineId,
    }))
  );
  const current = computed(() => props.rows[index.value]);
  const options = computed(() => people.value.map((p) => ({ value: p.id, label: p.label })));
  const preview = computed(() => {
    const row = current.value;
    if (!row || (row.repairLineId && !props.repair)) return;
    const selected = picked.value.flatMap((id) => people.value.filter((person) => person.id === id));
    return selected.length === picked.value.length ? distributeTask(row, name.value, selected) : undefined;
  });
  function init() {
    name.value = String(current.value?.teamName ?? '');
    picked.value = [];
  }
  function start() {
    if (props.disabled || !props.rows.length) return;
    index.value = 0;
    init();
    session = captureSession();
    open.value = true;
    people.value = [];
    void load('');
  }
  async function load(term: string) {
    const token = ++epoch;
    loading.value = true;
    try {
      const { data } = await sampleApi('schedule').options('employeeId', term);
      if (token !== epoch || !open.value || !isCurrentSession(session)) return;
      const prior = people.value.filter((p) => picked.value.includes(p.id) && !data.some((row) => row.id === p.id));
      people.value = [...prior, ...data];
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function apply() {
    if (!preview.value || !open.value || props.disabled || !isCurrentSession(session)) return;
    if (preview.value.length + props.rows.length > 501) return message.warning('排期明细最多 500 行');
    const rows = [...props.rows];
    rows.splice(index.value, 1, ...preview.value);
    emit('apply', rows);
    open.value = false;
  }
  onBeforeUnmount(() => ++epoch);
</script>
