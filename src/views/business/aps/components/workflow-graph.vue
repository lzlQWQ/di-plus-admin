<!--
  * 排产档案共用流程图组件（供生产流程与生产周期复用）
  * 按流程行 ID 渲染前后关系实线与前置控制虚线，支持只读模式与编辑意图事件（流程页可增改删，周期页仅开编辑）。
  * 使用完整授权结构渲染，筛选时通过 highlightRowIds 突出命中行而不丢弃其他节点。
  *
  * @author lzl
  * @since 2026-12-28
  -->
<template>
  <div class="aps-workflow-graph">
    <div class="graph-toolbar">
      <div class="graph-legend">
        <span class="legend-item">
          <span class="legend-dot legend-dot-main" />
          主排产
        </span>
        <span class="legend-item">
          <span class="legend-dot legend-dot-secondary" />
          次要排产
        </span>
        <span class="legend-item">
          <span class="legend-dot legend-dot-none" />
          不排产
        </span>
        <span class="legend-item">
          <span class="legend-line legend-line-solid" />
          前后关系
        </span>
        <span class="legend-item">
          <span class="legend-line legend-line-dashed" />
          前置控制
        </span>
      </div>
      <div class="graph-actions">
        <a-button v-if="!readonly && canAdd" type="primary" :disabled="disabled" @click="emit('add')">
          <template #icon><PlusOutlined /></template>
          新增节点
        </a-button>
      </div>
    </div>

    <a-empty v-if="!rows.length" description="暂无流程节点，请先添加主排产节点" />

    <div v-else class="graph-scroll">
      <div class="graph-canvas" :style="{ width: `${layout.width}px`, height: `${layout.height}px` }">
        <svg class="graph-edges" :width="layout.width" :height="layout.height">
          <defs>
            <marker id="aps-arrow-solid" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" class="edge-arrow-solid" />
            </marker>
            <marker id="aps-arrow-dashed" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" class="edge-arrow-dashed" />
            </marker>
          </defs>
          <path
            v-for="edge in layout.edges"
            :key="edge.key"
            :d="edge.path"
            :class="['edge-path', edge.control ? 'edge-path-control' : 'edge-path-flow']"
            :marker-end="edge.control ? 'url(#aps-arrow-dashed)' : 'url(#aps-arrow-solid)'"
          />
        </svg>

        <div
          v-for="item in layout.nodes"
          :key="item.row.id"
          :class="[
            'graph-node',
            scheduleClass(item.row.scheduleType),
            {
              'graph-node-selected': selectedRowId === item.row.id,
              'graph-node-dimmed': hasHighlight && !highlightSet.has(item.row.id),
              'graph-node-highlighted': hasHighlight && highlightSet.has(item.row.id),
            },
          ]"
          :style="{ left: `${item.x}px`, top: `${item.y}px`, width: `${NODE_WIDTH}px`, minHeight: `${NODE_HEIGHT}px` }"
          @click="emit('select', item.row)"
          @dblclick="handleDoubleClick(item.row)"
        >
          <div class="node-header">
            <span class="node-title" :title="item.row.nodeName || '未命名节点'">
              {{ item.row.nodeName || '—' }}
            </span>
            <a-tag v-if="item.row.endFlag === 1" color="volcano" class="node-badge">末</a-tag>
          </div>

          <div class="node-meta">
            <a-tag :color="scheduleColor(item.row.scheduleType)" class="node-tag">
              {{ describeWorkflowOption(APS_WORKFLOW_SCHEDULE_TYPE_OPTIONS, item.row.scheduleType) }}
            </a-tag>
            <a-tag v-if="item.row.nodeType === 7" color="purple" class="node-tag">子流程</a-tag>
            <span v-if="item.row.sortOrder !== undefined" class="node-sort">#{{ item.row.sortOrder }}</span>
          </div>

          <div v-if="mode === 'period'" class="node-period-info">
            <template v-if="item.row.pendingFlag">
              <a-tag color="warning" class="node-tag">待填写</a-tag>
            </template>
            <template v-else>
              <span v-if="item.row.nodeType === 7">汇总 {{ item.row.summaryDays ?? 0 }} 天</span>
              <span v-else>准 {{ item.row.readyDays ?? 0 }} / 产 {{ item.row.productionDays ?? 0 }} 天</span>
              <span v-if="item.row.diffDays !== null && item.row.diffDays !== undefined" class="node-diff">
                差 {{ item.row.diffDays > 0 ? `+${item.row.diffDays}` : item.row.diffDays }} 天
              </span>
            </template>
          </div>

          <div v-if="!readonly && (canEdit || canDelete || (canSubProcess && item.row.nodeType === 7))" class="node-actions" @click.stop>
            <a-button v-if="canEdit" type="link" size="small" :disabled="disabled" @click="emit('edit', item.row)">
              编辑
            </a-button>
            <a-button
              v-if="canSubProcess && item.row.nodeType === 7"
              type="link"
              size="small"
              :disabled="disabled"
              @click="emit('openSubProcess', item.row)"
            >
              子流程
            </a-button>
            <a-button v-if="canDelete" type="link" size="small" danger :disabled="disabled" @click="emit('delete', item.row)">
              删除
            </a-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import type { WorkflowGraphNode } from '/@/api/business/aps/workflow/workflow-model';
  import {
    APS_WORKFLOW_SCHEDULE_TYPE_OPTIONS,
    describeWorkflowOption,
  } from '/@/constants/business/aps/workflow/workflow-const';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'WorkflowGraph' });

  interface WorkflowGraphProps {
    /** 完整授权流程行列表（筛选时不截断，防止丢失前后连线） */
    rows: WorkflowGraphNode[];
    /** 只读模式（如周期禁用态或无编辑权） */
    readonly?: boolean;
    /** 是否允许新增节点（生产流程页开启，生产周期页关闭） */
    canAdd?: boolean;
    /** 是否允许编辑节点（生产流程页与启用态周期页开启） */
    canEdit?: boolean;
    /** 是否允许删除节点（生产流程页开启，生产周期页关闭） */
    canDelete?: boolean;
    /** 是否在类型 7 节点展示子流程快捷入口 */
    canSubProcess?: boolean;
    /** 当前选中流程行主键 */
    selectedRowId?: Id;
    /** 可选筛选命中高亮行主键列表 */
    highlightRowIds?: Id[];
    /** 渲染模式：流程编排或周期天数预览 */
    mode?: 'workflow' | 'period';
    /** 异步提交中禁用动作 */
    disabled?: boolean;
  }

  const props = withDefaults(defineProps<WorkflowGraphProps>(), {
    readonly: false,
    canAdd: false,
    canEdit: false,
    canDelete: false,
    canSubProcess: false,
    selectedRowId: undefined,
    highlightRowIds: undefined,
    mode: 'workflow',
    disabled: false,
  });

  const emit = defineEmits<{
    add: [anchorRowId?: Id];
    edit: [row: WorkflowGraphNode];
    delete: [row: WorkflowGraphNode];
    select: [row: WorkflowGraphNode];
    openSubProcess: [row: WorkflowGraphNode];
  }>();

  const NODE_WIDTH = 196;
  const NODE_HEIGHT = 104;
  const COL_GAP = 72;
  const ROW_GAP = 28;
  const PADDING_X = 32;
  const PADDING_Y = 28;

  const hasHighlight = computed(() => Boolean(props.highlightRowIds && props.highlightRowIds.length > 0));
  const highlightSet = computed(() => new Set(props.highlightRowIds ?? []));

  interface PlacedNode {
    row: WorkflowGraphNode;
    x: number;
    y: number;
    layer: number;
  }

  interface PlacedEdge {
    key: string;
    path: string;
    control: boolean;
  }

  /**
   * 按主行=0层计算相对层位：
   * - 有 previousRowId 的节点位于其前置节点右侧（layer = parent + 1）；
   * - 有 nextRowId（或默认后续为主行）的节点位于其后续节点左侧（layer = parent - 1）。
   */
  const layout = computed(() => {
    const rows = props.rows ?? [];
    if (!rows.length) {
      return { width: 480, height: 220, nodes: [] as PlacedNode[], edges: [] as PlacedEdge[] };
    }
    const rowById = new Map<Id, WorkflowGraphNode>();
    let mainRow: WorkflowGraphNode | undefined;
    for (const row of rows) {
      rowById.set(row.id, row);
      if (row.scheduleType === 1) {
        mainRow = row;
      }
    }
    const mainId = mainRow?.id ?? rows[0].id;

    const layerMap = new Map<Id, number>();
    layerMap.set(mainId, 0);

    const resolveLayer = (rowId: Id, visiting: Set<Id>): number => {
      const cached = layerMap.get(rowId);
      if (cached !== undefined) {
        return cached;
      }
      if (visiting.has(rowId)) {
        return 0;
      }
      visiting.add(rowId);
      const row = rowById.get(rowId);
      if (!row) {
        return 0;
      }
      let level = 0;
      if (row.previousRowId && rowById.has(row.previousRowId)) {
        level = resolveLayer(row.previousRowId, visiting) + 1;
      } else if (row.nextRowId && rowById.has(row.nextRowId)) {
        level = resolveLayer(row.nextRowId, visiting) - 1;
      } else if (row.id !== mainId) {
        level = -1;
      }
      visiting.delete(rowId);
      layerMap.set(rowId, level);
      return level;
    };

    let minLayer = 0;
    let maxLayer = 0;
    for (const row of rows) {
      const lv = resolveLayer(row.id, new Set<Id>());
      if (lv < minLayer) minLayer = lv;
      if (lv > maxLayer) maxLayer = lv;
    }

    const columns = new Map<number, WorkflowGraphNode[]>();
    for (const row of rows) {
      const lv = (layerMap.get(row.id) ?? 0) - minLayer;
      const bucket = columns.get(lv) ?? [];
      bucket.push(row);
      columns.set(lv, bucket);
    }

    const totalCols = maxLayer - minLayer + 1;
    let maxColRows = 1;
    for (const list of columns.values()) {
      if (list.length > maxColRows) {
        maxColRows = list.length;
      }
    }

    const contentHeight = maxColRows * NODE_HEIGHT + Math.max(0, maxColRows - 1) * ROW_GAP;
    const width = Math.max(520, PADDING_X * 2 + totalCols * NODE_WIDTH + Math.max(0, totalCols - 1) * COL_GAP);
    const height = Math.max(240, PADDING_Y * 2 + contentHeight);

    const placedNodes: PlacedNode[] = [];
    const posById = new Map<Id, PlacedNode>();
    for (let col = 0; col < totalCols; col++) {
      const bucket = columns.get(col) ?? [];
      const colHeight = bucket.length * NODE_HEIGHT + Math.max(0, bucket.length - 1) * ROW_GAP;
      const startY = PADDING_Y + (contentHeight - colHeight) / 2;
      const x = PADDING_X + col * (NODE_WIDTH + COL_GAP);
      bucket.forEach((row, index) => {
        const y = startY + index * (NODE_HEIGHT + ROW_GAP);
        const placed: PlacedNode = { row, x, y, layer: col };
        placedNodes.push(placed);
        posById.set(row.id, placed);
      });
    }

    const edges: PlacedEdge[] = [];
    const seenEdge = new Set<string>();
    const addEdge = (fromId: Id, toId: Id, control: boolean) => {
      const from = posById.get(fromId);
      const to = posById.get(toId);
      if (!from || !to || fromId === toId) {
        return;
      }
      const key = `${control ? 'ctrl' : 'flow'}:${fromId}->${toId}`;
      if (seenEdge.has(key)) {
        return;
      }
      seenEdge.add(key);
      const forward = to.x >= from.x;
      const startX = forward ? from.x + NODE_WIDTH : from.x;
      const startY = from.y + NODE_HEIGHT / 2 + (control ? 14 : 0);
      const endX = forward ? to.x : to.x + NODE_WIDTH;
      const endY = to.y + NODE_HEIGHT / 2 + (control ? 14 : 0);
      const dx = Math.max(36, Math.abs(endX - startX) * 0.45);
      const c1x = forward ? startX + dx : startX - dx;
      const c2x = forward ? endX - dx : endX + dx;
      const curveOffset = control ? 24 : 0;
      const path = `M ${startX} ${startY} C ${c1x} ${startY + curveOffset}, ${c2x} ${endY + curveOffset}, ${endX} ${endY}`;
      edges.push({ key, path, control });
    };

    for (const row of rows) {
      if (row.previousRowId && posById.has(row.previousRowId)) {
        addEdge(row.previousRowId, row.id, false);
      } else if (row.nextRowId && posById.has(row.nextRowId)) {
        addEdge(row.id, row.nextRowId, false);
      } else if (row.id !== mainId && posById.has(mainId)) {
        addEdge(row.id, mainId, false);
      }
      if (row.controlRowId && posById.has(row.controlRowId)) {
        addEdge(row.controlRowId, row.id, true);
      }
    }

    return { width, height, nodes: placedNodes, edges };
  });

  function scheduleClass(scheduleType?: number): string {
    if (scheduleType === 1) return 'graph-node-main';
    if (scheduleType === 2) return 'graph-node-secondary';
    return 'graph-node-none';
  }

  function scheduleColor(scheduleType?: number): string {
    if (scheduleType === 1) return 'blue';
    if (scheduleType === 2) return 'cyan';
    return 'default';
  }

  function handleDoubleClick(row: WorkflowGraphNode): void {
    if (!props.readonly && props.canEdit && !props.disabled) {
      emit('edit', row);
    }
  }
</script>

<style scoped lang="less">
  .aps-workflow-graph {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .graph-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .graph-legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
    font-size: 12px;
    color: var(--ant-color-text-secondary, #666);
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .legend-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    display: inline-block;
  }

  .legend-dot-main {
    background: var(--ant-color-primary, #1677ff);
  }

  .legend-dot-secondary {
    background: #13c2c2;
  }

  .legend-dot-none {
    background: var(--ant-color-border, #bfbfbf);
  }

  .legend-line {
    width: 20px;
    height: 0;
    display: inline-block;
  }

  .legend-line-solid {
    border-top: 2px solid var(--ant-color-primary, #1677ff);
  }

  .legend-line-dashed {
    border-top: 2px dashed #fa8c16;
  }

  .graph-scroll {
    overflow: auto;
    border: 1px solid var(--ant-color-border-secondary, #f0f0f0);
    border-radius: 6px;
    background: var(--ant-color-fill-quaternary, #fafafa);
    min-height: 260px;
  }

  .graph-canvas {
    position: relative;
  }

  .graph-edges {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .edge-path {
    fill: none;
    stroke-width: 1.8;
  }

  .edge-path-flow {
    stroke: var(--ant-color-primary, #1677ff);
  }

  .edge-path-control {
    stroke: #fa8c16;
    stroke-dasharray: 5 4;
  }

  .edge-arrow-solid {
    fill: var(--ant-color-primary, #1677ff);
  }

  .edge-arrow-dashed {
    fill: #fa8c16;
  }

  .graph-node {
    position: absolute;
    box-sizing: border-box;
    padding: 8px 10px;
    border-radius: 6px;
    border: 1px solid var(--ant-color-border, #d9d9d9);
    background: var(--ant-color-bg-container, #fff);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 6px;
    transition: border-color 0.2s, box-shadow 0.2s, opacity 0.2s;
  }

  .graph-node-main {
    border-left: 4px solid var(--ant-color-primary, #1677ff);
  }

  .graph-node-secondary {
    border-left: 4px solid #13c2c2;
  }

  .graph-node-none {
    border-left: 4px solid var(--ant-color-border, #bfbfbf);
  }

  .graph-node-selected,
  .graph-node-highlighted {
    border-color: var(--ant-color-primary, #1677ff);
    box-shadow: 0 0 0 2px rgba(22, 119, 255, 0.16);
  }

  .graph-node-dimmed {
    opacity: 0.45;
  }

  .node-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .node-title {
    font-weight: 600;
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .node-badge,
  .node-tag {
    margin-inline-end: 0;
  }

  .node-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    font-size: 12px;
  }

  .node-sort {
    margin-left: auto;
    color: var(--ant-color-text-secondary, #8c8c8c);
  }

  .node-period-info {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 12px;
    color: var(--ant-color-text-secondary, #595959);
  }

  .node-diff {
    font-weight: 600;
    color: var(--ant-color-primary, #1677ff);
  }

  .node-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    border-top: 1px dashed var(--ant-color-border-secondary, #f0f0f0);
    padding-top: 4px;
  }
</style>
