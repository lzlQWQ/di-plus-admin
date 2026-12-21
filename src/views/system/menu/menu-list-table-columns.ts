/* *  菜单表格列 * * @author lzl * @date 2026-08-19 */ import { ref } from 'vue';
export const columns = ref([
  { title: '菜单编码', dataIndex: 'menuNo', width: 160, ellipsis: true },
  { title: '名称', dataIndex: 'menuName', key: 'ID', width: 220 },
  { title: '类型', dataIndex: 'menuType', width: 100, align: 'center' },
  { title: '状态', dataIndex: 'disabledFlag', width: 96, align: 'center' },
  { title: '图标', dataIndex: 'icon', width: 50 },
  { title: '路径', dataIndex: 'path', ellipsis: true },
  { title: '组件', dataIndex: 'component', ellipsis: true },
  { title: '后端权限', dataIndex: 'apiPerms', ellipsis: true },
  { title: '前端权限', dataIndex: 'webPerms', ellipsis: true },
  { title: '顺序', dataIndex: 'sort', width: 80 },
  { title: '备注', dataIndex: 'remark', width: 200 },
  { title: '操作', dataIndex: 'operate', width: 170, align: 'center' },
]);
