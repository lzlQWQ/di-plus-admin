export const WORKDAY_KIND_ENUM = {
  WORK: { value: 'WORK', desc: '工作', color: 'processing' },
  REST: { value: 'REST', desc: '休息', color: 'default' },
  HOLIDAY: { value: 'HOLIDAY', desc: '节假日', color: 'warning' },
  EXTRA: { value: 'EXTRA', desc: '调班上班', color: 'success' },
} as const;
export const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
export const workdayFields = [
  { dataIndex: 'day', title: '日期', width: 146 },
  { dataIndex: 'kind', title: '日类型', width: 130 },
  { dataIndex: 'remark', title: '备注', width: 214 },
  { dataIndex: 'monthWeek', title: '月内周次', width: 128 },
  { dataIndex: 'beginDate', title: '本周起始', width: 146 },
  { dataIndex: 'endDate', title: '本周截止', width: 146 },
  { dataIndex: 'weekYear', title: 'ISO 周年', width: 130 },
  { dataIndex: 'weekNo', title: 'ISO 周次', width: 130 },
  { dataIndex: 'createByName', title: '创建人', width: 136, grant: 'createBy' },
  { dataIndex: 'createTime', title: '创建时间', width: 185 },
  { dataIndex: 'updateByName', title: '更新人', width: 136, grant: 'updateBy' },
  { dataIndex: 'updateTime', title: '更新时间', width: 185 },
];
