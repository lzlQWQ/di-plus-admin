/* * 布局格式 * * @author lzl * @date 2026-08-19 */ import { EnumDefinition } from '/@/types/enum';
export const LAYOUT_ENUM: EnumDefinition<string> = {
  SIDE: { value: 'side', desc: '传统' },
  SIDE_EXPAND: { value: 'side-expand', desc: '展开' },
  TOP: { value: 'top', desc: '顶部' },
  TOP_EXPAND: { value: 'top-expand', desc: '分组' },
};
export const PAGE_TAG_ENUM: EnumDefinition<string> = {
  DEFAULT: { value: 'default', desc: '默认' },
  ANTD: { value: 'antd', desc: 'Ant Design' },
  CHROME: { value: 'chrome', desc: 'Chrome' },
};
