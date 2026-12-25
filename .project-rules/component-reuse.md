# 管理端自定义组件复用规则

## 适用场景

- 开发或修改管理端列表页、查询条件、表单弹窗/抽屉、详情展示、文件上传预览或自定义通用组件

## 核心复用原则

开发页面、表单、查询条件或表格前，必须先检查 `src/components/**`。现有组件能够满足需求时必须复用，禁止直接使用 Ant Design Vue 基础组件重复实现同类的数据加载、值转换、上传预览或表格列配置逻辑。组件统一通过 `/@/components/...` 显式导入；调用前必须阅读组件当前源码核对 `props`、值类型、事件参数和 `defineExpose` 接口，不得凭组件名称猜测契约。

## 场景与组件映射

- **枚举与布尔**：枚举字段使用 `framework/enum-select`、`framework/enum-radio`、`framework/enum-checkbox` 或只读标签 `framework/enum-tag`；布尔字段使用 `framework/boolean-select` 或启停开关 `framework/enable-switch`。传入注册在常量中的 `enum-name`，禁用或隐藏项使用组件既有的 `disabled-option`、`hidden-option` 属性。
- **数据字典**：字典值选择、字典编码选择和只读展示分别使用 `support/dict-select`、`support/dict-code-select`、`support/dict-label`，传入项目常量中的 `dict-code`，禁止在页面内重复请求字典或手写字典映射。
  - 受业务字段权限控制的分类使用 `DictSelect` 的 `options` 接收业务接口裁剪结果。一次加载当前可见分类，空列表不得回退全量字典。新增入口用 `allow-add`、`option-name` 和 `@add`，同时核对业务操作、字段修改和新增选项权。明确告知共享生效范围，确认后回填，取消不提交。款号示例见 [item-fields.vue](../src/views/business/product/item/components/item-fields.vue)。
- **系统与业务下拉选择**：
  - 菜单树、部门树与职位选择分别使用 `system/menu-tree-select`、`system/department-tree-select`、`system/position-select`。
  - 平铺远程实体下拉（包括人员 `user`、用户组 `userGroup`、部门 `department` 等）统一使用 `<CommonSelect type="..." v-model:value="..." />`（扩展规则见 `.project-rules/common-select.md`）。`system/user-select` 为历史存量组件，新增功能禁止继续使用；需表格多选人员时使用 `system/user-table-select-modal`。
- **双向绑定与日期清空**：
  - 选择类组件默认使用 `v-model:value` 并以 `@change` 承接联动；富文本 `framework/wangeditor` 使用 `modelValue` / `update:modelValue`。
  - `a-date-picker`、`a-range-picker` 等可清空日期组件须将状态类型声明含 `null | undefined`，禁止未判空直接索引或解构。范围日期查询通过 `@change` 的 `dateStrings` 同步起止字段，清空时同步恢复为 `undefined`。
- **文件上传与预览**：上传使用 `support/file-upload`（`default-file-list` 回显、`@change` 同步完整列表，按业务设 `folder`、`accept`、`max-size`、`max-upload-size`）；文件展示、图片预览与下载统一使用 `support/file-preview` 或 `support/file-preview-modal`。
- **图片布局验收**：产品图片使用 `business/product/product-photo.vue`，其他图片复用公共预览。缩略图等比居中，图片、占位和悬停遮罩共用同一尺寸，隐藏的预览触发器不能占行。检查窄列、多图换行、页面缩放和详情换行。点击放大或按 Esc 关闭预览不得触发行操作或关闭底层详情。
- **表格工具、审计与其他支撑组件**：
  - 列刷新、全屏与列配置使用 `support/table-operator`（`v-model` 绑定响应式列数组，传入刷新函数及匹配的 `TABLE_ID_CONST`；明确不持久化列配置时传 `null`）；表头筛选、排序、调宽和表体滚动使用 `framework/record-list/record-table.vue`。
  - 行选择、批量操作和详情导航使用 `framework/record-list`，侧边表单及详情使用 `framework/record-panel/index.vue`，参见[列表页统一规范](list-page-standard.md)和[表单页布局](form-page-layout.md)。
  - 富文本、数据变更记录、文本省略、复制、图标选择、Excel 导入分别复用 `framework/wangeditor`、`support/data-change-log`、`framework/text-ellipsis`、`framework/copy-icon`、`framework/icon-select`、`support/excel-import`。
  - 页面级全局加载使用 `framework/loading`，`Loading.show()` 必须与 `finally` 中的 `Loading.hide()` 成对出现，异常交由既有 `errorReporter` 处理。
- **组件实例方法调用**：通过 `ref` 调用子组件时，仅调用其 `defineExpose` 已声明的方法（如业务弹窗 `showModal`、预览弹窗 `showPreview`/`close`、菜单树 `queryMenuTree`/`getMenuListByIdList`、部门树 `queryDepartmentTree`、上传组件 `clear`、导入组件 `open`）。

## 新增通用组件边界

新增通用组件前必须确认现有组件无法通过 `props`、`slots`、`events` 或向后兼容的小范围扩展满足需求。确需新增时按职责归入 `src/components/` 下的 `framework`（基础通用）、`support`（平台支撑）、`system`（系统管理）或 `business`（具体业务领域），禁止建立语义含糊的杂项公共目录。

## 侧栏功能搜索

传统和展开侧栏共用 `layout/components/side-menu/menu-search.vue`。基于当前会话的可见菜单树与可路由页面取交集。禁用、隐藏、未授权的页面和按钮不参搜。菜单授权刷新后同步重算，跳转复用原路由及缓存处理。

## 品牌外观与亮暗模式

- 《品牌色彩规范》2.1 至 2.3 的数字应用色为星环紫 `#9F82FD`、光遇黄 `#FEDE45`。标志及登录辅助图形取自原始矢量稿，放在 `public/brand/`。浅底使用彩色稿，深底使用反白稿。保留告警、成功、失败等语义色和用户录入的色号、图片原色。
- 网站设置的外观默认为跟随系统，可固定亮色或暗色。旧配置的颜色索引和夜间开关不参与新外观计算。菜单可跟随外观或固定暗色。不得把系统偏好计算结果持久化为手动模式。切换时不重载路由、不重建业务组件、不清空表单。
- [主题入口](../src/theme/color.ts) 统一配置 Ant Design Vue、静态弹窗和页面变量。组件优先使用响应式 `theme.useToken()`，公共样式可使用 `--di-surface`、`--di-canvas`、`--di-text`、`--di-secondary`、`--di-line`、`--di-link` 等语义变量。小字号正文、主按钮及选中文字与背景对比度至少为 4.5。
- 检查系统切换、手动覆盖、刷新、恢复默认、菜单折叠、表格选中、抽屉草稿和浮层。表单提交、权限及自定义内容的颜色语义保持原有行为。

## 浏览器偏好

- 网站设置统一交给 `bindAppPreferences`，浏览器按站点和运行环境保存。登录前读取，同源标签页同步，退出或切换账号时保留。不得把账号、令牌、权限、全屏状态或档案草稿写入该设置。
- 外观只持久化用户选的跟随系统、亮色或暗色。跟随系统实时读取浏览器报告的配色偏好。存储损坏或不可写时仍可打开页面并使用当前设置。

## 动态字段与公司页面设计

新业务页面、嵌入分类、主从详情和行编辑矩阵必须按[动态字段复用规范](dynamic-fields.md)选择已有组件，禁止另建一套字段配置、临时补录弹窗或当前页筛选逻辑。详见[档案页面设计](../docs/档案页面设计.md)。
