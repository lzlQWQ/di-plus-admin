<template>
  <div class="archive-columns"><slot /></div>
</template>

<style scoped lang="less">
  .archive-columns {
    container-type: inline-size;
    display: grid;
    // 以实际内容宽度分栏，为常用表格列和表单标签保留空间。
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 334px), 1fr));
    &.material-columns {
      grid-template-columns: minmax(0, 1fr);
      @container material (min-width: 900px) {
        &:has(> :nth-child(2)) {
          grid-template-columns: minmax(326px, 30%) minmax(0, 1fr);
        }
      }
    }
    align-items: start;
    gap: 12px;
    min-width: 0;

    :deep(> .ant-card),
    :deep(> .material-left > .ant-card) {
      min-width: 0;
      margin-block-start: 0;
      overflow-wrap: anywhere;
      border: 1px solid var(--record-border);
      box-shadow: none;
      .ant-card-head-wrapper {
        flex-wrap: wrap;
        gap: 6px;
      }
      .ant-form-item {
        margin-bottom: 10px;
      }
    }
    // 三列时让款号资料跨两行，概览接在款码、款色下方。只有完整四块时才指定位置。
    @container (min-width: 1026px) and (max-width: 1371.98px) {
      &:has(> .item-overview-card:nth-child(4):last-child) {
        :deep(> .ant-card:first-child) {
          grid-row: 1 / span 2;
          grid-column: 1;
        }
        :deep(> .item-overview-card) {
          grid-column: 2 / -1;
          grid-row: 2;
        }
      }
    }
    @container (min-width: 680px) {
      :deep(> .ant-card),
      :deep(> .material-left > .ant-card) {
        max-height: max(396px, calc(100cqh - 96px));
        overflow: auto;
        scrollbar-width: thin;
        scroll-padding-top: 52px;
        .ant-card-head {
          position: sticky;
          top: 0;
          z-index: 2;
          background: var(--record-panel-bg);
        }
      }
    }
    @container (min-width: 318px) {
      :deep(> .ant-card),
      :deep(> .material-left > .ant-card) {
        .ant-form-item-row {
          flex-flow: row nowrap;
          align-items: baseline;
          column-gap: 8px;
          .ant-form-item-label {
            flex: 0 0 86px;
            padding: 0;
            text-align: end;
            white-space: normal;
            label {
              height: auto;
            }
          }
          .ant-form-item-control {
            flex: 1 1 0;
            min-width: 0;
          }
          .ant-select {
            max-width: 100%;
          }
        }
      }
    }
  }
</style>
