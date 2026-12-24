<template>
  <a-card v-if="view('composition')" size="small" v-show="tab === '成分明细'" data-section="成分明细" title="成分明细">
    <template #extra
      ><a-button v-if="writable('composition')" size="small" :disabled="busy || (elements?.length ?? 0) >= 100" @click="add('elements')"
        >添加成分</a-button
      ></template
    >
    <div v-if="!elements?.length" class="empty">暂无成分明细</div>
    <div v-for="(row, index) in elements" :key="index" class="detail-line">
      <div class="number">{{ index + 1 }}</div>
      <div class="inputs">
        <label
          ><span>层次</span
          ><a-input
            :value="row.levelName"
            :maxlength="60"
            :disabled="busy || !writable('composition')"
            @update:value="patch('elements', index, 'levelName', $event)"
        /></label>
        <label
          ><span>成分名称</span
          ><a-input
            :value="row.name"
            :maxlength="80"
            :disabled="busy || !writable('composition')"
            @update:value="patch('elements', index, 'name', $event)"
        /></label>
        <label
          ><span>英文名称</span
          ><a-input
            :value="row.nameEn"
            :maxlength="140"
            :disabled="busy || !writable('composition')"
            @update:value="patch('elements', index, 'nameEn', $event)"
        /></label>
        <label
          ><span>占比（%）</span
          ><a-input-number
            :formatter="decimalInput"
            :value="row.ratio"
            :precision="2"
            :min="0.01"
            :max="100"
            :disabled="busy || !writable('composition')"
            @update:value="patch('elements', index, 'ratio', $event)"
        /></label>
        <label
          ><span>备注</span
          ><a-input
            :value="row.remark"
            :maxlength="300"
            :disabled="busy || !writable('composition')"
            @update:value="patch('elements', index, 'remark', $event)"
        /></label>
      </div>
      <a-space v-if="writable('composition')" :size="8" wrap>
        <a-button size="small" :disabled="busy || index === 0" @click="move('elements', index, -1)">上移</a-button>
        <a-button size="small" :disabled="busy || index + 1 === elements?.length" @click="move('elements', index, 1)">下移</a-button>
        <a-button size="small" danger :disabled="busy" @click="move('elements', index, 0)">移除</a-button>
      </a-space>
    </div>
    <a-space wrap
      ><a-tag v-for="[level, sum] in totals" :key="level" :color="sum === 10000 ? 'green' : 'orange'"
        >{{ level || '未填层次' }} · {{ sum / 100 }}%</a-tag
      ><span class="empty">每层合计须为 100%，保存后更新成分摘要</span></a-space
    ></a-card
  >
  <a-card v-if="view('attributes')" size="small" v-show="tab === '扩展属性'" data-section="扩展属性" title="扩展属性">
    <template #extra
      ><a-button v-if="writable('attributes')" size="small" :disabled="busy || (attributes?.length ?? 0) >= 100" @click="add('attributes')"
        >添加属性</a-button
      ></template
    >
    <div v-if="!attributes?.length" class="empty">暂无扩展属性</div>
    <div v-for="(row, index) in attributes" :key="index" class="detail-line">
      <div class="number">{{ index + 1 }}</div>
      <div class="inputs">
        <label
          ><span>属性名称</span
          ><a-input
            :value="row.name"
            :maxlength="80"
            :disabled="busy || !writable('attributes')"
            @update:value="patch('attributes', index, 'name', $event)"
        /></label>
        <label
          ><span>属性值</span
          ><a-input
            :value="row.valueText"
            :maxlength="500"
            :disabled="busy || !writable('attributes')"
            @update:value="patch('attributes', index, 'valueText', $event)"
        /></label>
      </div>
      <a-space v-if="writable('attributes')" :size="8" wrap>
        <a-button size="small" :disabled="busy || index === 0" @click="move('attributes', index, -1)">上移</a-button>
        <a-button size="small" :disabled="busy || index + 1 === attributes?.length" @click="move('attributes', index, 1)">下移</a-button>
        <a-button size="small" danger :disabled="busy" @click="move('attributes', index, 0)">移除</a-button>
      </a-space>
    </div>
  </a-card>
  <a-card v-if="view('risks')" size="small" v-show="tab === '风险评估'" data-section="风险评估" title="风险评估">
    <template #extra
      ><a-button v-if="writable('risks')" size="small" :disabled="busy || (risks?.length ?? 0) >= 100" @click="add('risks')"
        >添加风险</a-button
      ></template
    >
    <div v-if="!risks?.length" class="empty">暂无风险评估</div>
    <div v-for="(row, index) in risks" :key="index" class="detail-line">
      <div class="number">{{ index + 1 }}</div>
      <div class="inputs">
        <label
          ><span>风险类型</span
          ><a-input
            :value="row.riskType"
            :maxlength="80"
            :disabled="busy || !writable('risks')"
            @update:value="patch('risks', index, 'riskType', $event)"
        /></label>
        <label
          ><span>风险内容</span
          ><a-input
            :value="row.content"
            :maxlength="500"
            :disabled="busy || !writable('risks')"
            @update:value="patch('risks', index, 'content', $event)"
        /></label>
        <label
          ><span>应对方案</span
          ><a-input
            :value="row.advice"
            :maxlength="500"
            :disabled="busy || !writable('risks')"
            @update:value="patch('risks', index, 'advice', $event)"
        /></label>
        <label
          ><span>备注</span
          ><a-input
            :value="row.remark"
            :maxlength="300"
            :disabled="busy || !writable('risks')"
            @update:value="patch('risks', index, 'remark', $event)"
        /></label>
      </div>
      <a-space v-if="writable('risks')" :size="8" wrap>
        <a-button size="small" :disabled="busy || index === 0" @click="move('risks', index, -1)">上移</a-button>
        <a-button size="small" :disabled="busy || index + 1 === risks?.length" @click="move('risks', index, 1)">下移</a-button>
        <a-button size="small" danger :disabled="busy" @click="move('risks', index, 0)">移除</a-button>
      </a-space>
    </div>
  </a-card>
</template>
<script setup lang="ts">
  import { decimalInput } from '/@/lib/decimal';
  import { computed } from 'vue';
  import { message } from 'ant-design-vue';
  import type { MaterialElement, MaterialAttribute, MaterialRisk } from '/@/api/business/material/item/item-model';
  type Group = 'elements' | 'attributes' | 'risks';
  type Permission = 'composition' | 'attributes' | 'risks';
  const emit = defineEmits<{ switch: [tab: string] }>();
  const props = defineProps<{ tab: string; view: (key: Permission) => boolean; writable: (key: Permission) => boolean; busy: boolean }>();
  const elements = defineModel<MaterialElement[]>('elements');
  const attributes = defineModel<MaterialAttribute[]>('attributes');
  const risks = defineModel<MaterialRisk[]>('risks');
  const models = { elements, attributes, risks };
  const totals = computed(() => {
    const sums = new Map<string, number>();
    for (const row of elements.value ?? []) {
      const name = row.levelName?.trim() ?? '';
      sums.set(name, (sums.get(name) ?? 0) + Math.round(Number(row.ratio ?? 0) * 100));
    }
    return sums;
  });
  function add(group: Group) {
    const rows = models[group];
    const next = group === 'elements' ? { levelName: elements.value?.at(-1)?.levelName || '面层' } : {};
    rows.value = [...(rows.value ?? []), next];
  }
  // 整行替换，保留打开档案时的快照用于差异提交。
  function patch(group: Group, index: number, field: string, value: unknown) {
    const rows = models[group];
    rows.value = rows.value?.map((row, i) => (i === index ? { ...row, [field]: value } : row));
  }
  function move(group: Group, index: number, step: number) {
    const rows = models[group];
    const next = [...(rows.value ?? [])];
    const [row] = next.splice(index, 1);
    if (step) next.splice(index + step, 0, row);
    rows.value = next;
  }
  function validate() {
    let problem = '';
    let target = '成分明细';
    const editable = (key: Permission) => props.view(key) && props.writable(key);
    if (editable('composition') && elements.value?.some((row) => !row.levelName?.trim() || !row.name?.trim() || !(Number(row.ratio) > 0)))
      problem = '请填写成分层次、名称和占比';
    else if (editable('composition') && [...totals.value.values()].some((sum) => sum !== 10000)) problem = '每层成分占比合计须为 100%';
    else if (editable('attributes') && attributes.value?.some((row) => !row.name?.trim() || !row.valueText?.trim())) {
      target = '扩展属性';
      problem = '请填写属性名称和属性值';
    } else if (editable('risks') && risks.value?.some((row) => !row.riskType?.trim() || !row.content?.trim())) {
      target = '风险评估';
      problem = '请填写风险类型和风险内容';
    }
    if (problem) {
      emit('switch', target);
      message.warning(problem);
    }
    return !problem;
  }
  defineExpose({ validate });
</script>
<style scoped lang="less">
  .detail-line {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    padding: 8px 0;
    border-bottom: 1px solid var(--ant-color-split, var(--di-line));
    margin-bottom: 8px;
  }
  .number,
  .empty,
  label span {
    color: var(--ant-color-text-secondary, var(--di-secondary));
    font-size: 13px;
  }
  .inputs {
    display: grid;
    flex: 1 1 420px;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
    gap: 10px;
  }
  .inputs label {
    min-width: 0;
  }
  .inputs :deep(.ant-input-number) {
    width: 100%;
  }
</style>
