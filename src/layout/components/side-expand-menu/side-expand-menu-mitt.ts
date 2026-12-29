/* * 展开菜单 event bus * * @author lzl * @date 2026-08-19 */ import mitt from 'mitt';
import type { MenuVo } from '/@/types/user';
export default mitt<{ selectTopMenu: MenuVo | undefined; sideMenuChange: boolean | undefined }>();
