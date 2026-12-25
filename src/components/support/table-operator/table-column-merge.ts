export interface TableColumn {
  dataIndex: string;
  title: string;
  width?: number;
  fixed?: unknown;
  dragAndDropFlag?: boolean;
  columnKey?: string;
  sort?: number;
  showFlag?: boolean;
}
export interface SavedColumn {
  columnKey: string;
  sort: number;
  width?: number;
  showFlag: boolean;
}

/* *  表格列设置 * * @author lzl
 * @date 2026-08-19
 */ import _ from 'lodash';
/** * 将原视表格列和用户表格列进行合并、排序 * @param {*} originalTableColumnArray * @param {*} userTableColumnArray */ export function mergeColumn(
  originalTableColumnArray: TableColumn[],
  userTableColumnArray: SavedColumn[]
) {
  let saveFlag = false;
  if (!userTableColumnArray) {
    userTableColumnArray = [];
  } //第一步：将用户的列数据转为Map，以后备使用

  const userTableColumnMap = new Map<string, SavedColumn>();
  for (const item of userTableColumnArray) {
    userTableColumnMap.set(item.columnKey, item);
  } //第二步：以前端的table columns列为基础，将用户后端的数据填充到前端表格列里

  let fontColumnSort = 1;
  let newColumns: (TableColumn & { columnKey: string })[] = [];
  for (const fontColumn of originalTableColumnArray) {
    //原始表格列默认显示

    const column = Object.assign(fontColumn, { columnKey: fontColumn.dataIndex });
    fontColumn.showFlag = true;
    fontColumn.sort = fontColumnSort; // 如果用户存在此列，则覆盖 sort和width、showFlag字段

    const userColumn = userTableColumnMap.get(column.columnKey);
    if (userColumn) {
      fontColumn.sort = userColumn.sort;
      fontColumn.showFlag = userColumn.showFlag;
      if (fontColumn.dragAndDropFlag) {
        saveFlag = true;
        delete fontColumn.dragAndDropFlag;
      } else {
        if (userColumn.width) {
          fontColumn.width = userColumn.width;
        }
      }
    }
    newColumns.push(column);
    fontColumnSort++;
  } //第三步：前端列进行排序

  newColumns = _.sortBy(newColumns, (e) => e.sort);
  return { newColumns, saveFlag };
}
