<template>
  <div class="month-grid" :style="{ '--accent': token.colorPrimary, '--selected': token.colorPrimaryBg, '--line': token.colorBorderSecondary }">
    <strong v-for="name in weekdays" :key="name" class="weekday">周{{ name }}</strong>
    <template v-for="(cell, index) in cells" :key="index">
      <div v-if="!cell?.row" class="outside">{{ cell?.n }}</div>
      <div v-else class="date-cell" :class="{ active: current === cell.day, checked: selected.includes(cell.day), today: today === cell.day }">
        <a-checkbox
          v-if="cell.row.id"
          :aria-label="'选择 ' + cell.day"
          :checked="selected.includes(cell.day)"
          :disabled="disabled"
          @change="emit('toggle', cell.day)"
        />
        <button type="button" :disabled="disabled" :aria-label="describe(cell.row)" :title="describe(cell.row)" @click="emit('open', cell.row)">
          <b>{{ cell.n }}</b>
          <small v-if="cell.row.monthWeek && (cell.n === 1 || index % 7 === 0)">第{{ cell.row.monthWeek }}周</small>
          <span v-if="kindVisible" class="kind" :style="{ color: color(cell.row.kind) }">{{ typeName(cell.row) }}</span>
          <span v-if="cell.row.remark" class="note">{{ cell.row.remark }}</span>
        </button>
      </div>
    </template>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import dayjs from 'dayjs';
  import { theme } from 'ant-design-vue';
  import { weekdays } from '/@/constants/business/workday/workday-const';
  import type { Workday, WorkdayKind } from '/@/api/business/workday/workday-model';
  import { calendarCells, typeName } from '../calendar';
  const props = defineProps<{
    month: string;
    rows: readonly Workday[];
    current?: string;
    selected: string[];
    disabled: boolean;
    kindVisible: boolean;
  }>();
  const emit = defineEmits<{ open: [row: Workday]; toggle: [day: string] }>();
  const { token } = theme.useToken();
  const today = dayjs().format('YYYY-MM-DD');
  const cells = computed(() => calendarCells(props.month, props.rows));
  function color(kind?: WorkdayKind) {
    return kind === 'HOLIDAY'
      ? token.value.colorWarningText
      : kind === 'EXTRA'
      ? token.value.colorSuccessText
      : kind === 'WORK'
      ? token.value.colorText
      : token.value.colorTextSecondary;
  }
  const describe = (row: Workday) => [row.day, props.kindVisible ? typeName(row) : '', row.remark].filter(Boolean).join(' · ');
</script>
<style scoped>
  .month-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    border: 1px solid var(--line);
    border-bottom: 0;
    border-right: 0;
    container-type: inline-size;
  }
  .month-grid > div,
  .weekday {
    border-right: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }
  .weekday,
  .outside {
    text-align: center;
    padding: 8px 0;
    background: var(--di-muted);
    color: var(--di-text-secondary);
  }
  .outside {
    opacity: 0.6;
  }
  .date-cell {
    position: relative;
    min-height: clamp(86px, 11vh, 145px);
  }
  .date-cell button {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 3px 10px;
    width: 100%;
    height: 100%;
    align-content: start;
    align-items: center;
    border: 0;
    background: none;
    text-align: left;
    padding: 10px 12px;
    color: inherit;
    cursor: pointer;
  }
  .date-cell button:disabled {
    cursor: default;
  }
  .date-cell button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .date-cell b {
    font-size: 16px;
    font-variant-numeric: tabular-nums;
  }
  .date-cell small {
    font-size: 12px;
    color: var(--di-text-secondary);
    padding-right: 22px;
    overflow: hidden;
    white-space: nowrap;
  }
  .date-cell :deep(.ant-checkbox-wrapper) {
    position: absolute;
    right: 10px;
    top: 12px;
  }
  .kind,
  .note {
    grid-column: 1/-1;
    font-size: 13px;
  }
  .note {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--di-text-secondary);
  }
  .date-cell:hover,
  .checked {
    background: var(--selected);
  }
  .active {
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .today b {
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  @container (max-width:820px) {
    .date-cell button {
      padding: 8px 4px;
      gap: 6px 0;
    }
    .date-cell small {
      display: none;
    }
    .date-cell b {
      font-size: 13px;
    }
    .date-cell :deep(.ant-checkbox-wrapper) {
      top: 7px;
      right: 4px;
    }
    .kind,
    .note {
      font-size: 12px;
    }
  }
  @container (max-width:415px) {
    .date-cell button {
      padding-top: 28px;
      text-align: center;
    }
    .date-cell b {
      grid-column: 1/-1;
    }
    .date-cell :deep(.ant-checkbox-wrapper) {
      top: 5px;
      right: 50%;
      transform: translateX(50%);
    }
  }
</style>
