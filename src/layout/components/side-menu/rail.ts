import { AppstoreOutlined, SettingOutlined, ToolOutlined, SkinOutlined, TeamOutlined, ShopOutlined } from '@ant-design/icons-vue';
const modules = {
  款号管理: { label: '款号', icon: SkinOutlined },
  供应商管理: { label: '供方', icon: ShopOutlined },
  人事考勤: { label: '人事', icon: TeamOutlined },
  系统管理: { label: '管理', icon: SettingOutlined },
  系统支撑: { label: '支持', icon: ToolOutlined },
  系统支持: { label: '支持', icon: ToolOutlined },
};
export function railItem(name: string) {
  return (
    modules[name.trim() as keyof typeof modules] || {
      label: Array.from(name || '')
        .slice(0, 2)
        .join(''),
      icon: AppstoreOutlined,
    }
  );
}
