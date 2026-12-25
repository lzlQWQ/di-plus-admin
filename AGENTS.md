# DiPlus管理端前端工程约束

## 验证与静态检查

- 提交或交付前按改动范围执行：`npm run check:api-paths`（接口路径契约检查）、`npx vue-tsc --noEmit`、`npx eslint src`、`npm run test:unit` 及 `npm run build:test`。
- 单元测试放在相邻 `__tests__` 目录或 `*.spec.ts` 中。

## 编码风格与命名约定

- **模板与导入**：SFC 模板中自定义组件标签统一使用 PascalCase（如 `<EnumSelect />`、`<CommonSelect />`，保持自闭合），属性使用 kebab-case，禁止混用 kebab-case 组件标签；源码导入统一使用 `/@/` 路径别名。
- **页面拆分与目录命名**：业务页面按功能建目录，文件固定命名为列表页 `list.vue`、新增/编辑/弹窗详情 `form.vue`、路由详情页 `detail.vue`，禁止在文件名重复上级模块名；列表页与表单/详情弹窗必须拆分为独立文件，父组件通过 `ref`（如 `showModal`）打开弹窗，子组件通过 `emit('reloadList')` 刷新列表；辅助子组件放入 `components/` 并用描述性 kebab-case 命名。
- **表单按钮顺序**：表单页、模态框与抽屉底部操作按钮统一左对齐，取消在前、保存/确定在后，使用 `a-space` 分隔。
- **枚举注册**：新增枚举常量文件后，必须在 `src/constants/index.ts` 中引入并展开注册，否则 `enumPlugin` 无法加载选项。
- **生成器 5 文件基线**：常规业务模块收敛在 `src/views/business/<模块>/<功能>/list.vue`、`form.vue`、`src/api/business/<模块>/<功能>/<功能>-api.ts`、`<功能>-model.ts` 及 `src/constants/business/<模块>/<功能>/<功能>-const.ts` 5 个标准文件内演进，禁止无故拆出零散 `*-types.ts`、`*-helper.ts`、单处 `use-*.ts` 或微型子组件。修改疑似生成器产物前，先核对 `../di-plus-server/di-plus-base/src/main/resources/code-generator-template/`。
- **菜单 SQL 同步**：新增菜单或按钮权限时，按[数据库版本管理](../di-plus-server/sql/mysql/README.md#版本管理)交付增量。只有更新全量基线时才调整 `di_plus.sql`。
- **主键与高精度数值类型**：后端响应 `id`/`xxxId` 一律按 `Id`（`string`）建模和比较，禁止对后端响应二次调用 `toId`/`toIdList`/`String`/`Number`（`toId` 仅用于路由参数或第三方 `number` 输入边界）；后端 `BigDecimal` 遵循根目录《跨端序列化契约》，高精度金额 `<a-input-number>` 开启 `:string-mode="true"`。

## 上下文路由

子约束存放在 `.project-rules/` 下，跨端架构与表结构文档查阅 `../di-plus-server/docs/`。当任务涉及以下任一场景时，**必须先读取对应的子约束文件**，再给出方案、修改文件或开展审查，并在交付前对照子约束核对全部受影响的页面、组件与模板：

- **自定义组件复用与选用**：当涉及开发或修改页面、查询条件、表单项、文件上传预览、表格工具或通用组件时，必须先读取 `.project-rules/component-reuse.md`，确认复用 `src/components/**` 既有组件及源码契约后再修改代码。
- **通用单号与旧编码**：基础档案编码遵守 [通用单号接入约定](.project-rules/field-permission.md#通用单号与旧编码)，与后端 `BizNoUtil`、`BizOrderTypeEnum` 保持一致。
- **新业务页面与动态字段**：新建、改造或复制业务档案、单据、分类、矩阵和只读来源页面前，必须读取[动态字段复用规范](.project-rules/dynamic-fields.md)，复用已有设计、授权、保存和筛选能力，交付前逐项验收。
- **字段权限**：新增业务模块、新增或修改业务字段，或涉及接口模型、列表、详情、表单、关联选择与回显、提交、Excel 导出、角色与个人授权、数据范围或登录态时，必须先读取 [字段权限接入规则](.project-rules/field-permission.md) 再设计、开发或审查。是否接入及各字段可授予的权限须由用户确认；未明确时先询问用户，不得自行决定。交付前按末尾清单核对。
- **列表页、嵌入式列表与表格顶部工具区**：当涉及新增、修改或审查管理端列表页、嵌入式列表、表格顶部工具区及对应生成器模板或公共布局样式时，必须先读取 `.project-rules/list-page-standard.md`，再制定方案或修改文件。
- **表单页、弹窗、抽屉及详情表单布局**：当涉及新增、修改或审查表单页、模态框、抽屉、详情表单及对应生成器模板时，必须先读取 `.project-rules/form-page-layout.md`，按默认宽度、多板块划分与窄屏适配要求开展设计与实现。侧拉详情同样按分类切换 Tab，主数据可收起，禁止多个子表纵向堆成长页。
- **平铺异步业务下拉与 `/options` 扩展**：当涉及实现平铺异步业务下拉、扩展 `CommonSelect` 的 `type` 或创建/修改 `/options` 请求时，必须先读取 `.project-rules/common-select.md`，再给出方案或修改代码。
- **业务 Excel 导入与文件导出**：当涉及业务 Excel 导入、模板下载或错误行重传时，必须先读取 `.project-rules/excel-import.md`；当涉及列表导出按钮、`exportExcel` API 或文件流下载时，必须先读取 `.project-rules/excel-export.md`，读取后再给出方案或修改代码。
- **防重复提交**：当涉及新建业务单据提交逻辑或按钮防连点、结果未明处理时，必须先读取 `.project-rules/duplicate-submission.md`，再给出方案或修改代码，并按末尾检查清单核对。

## 提交与环境安全

- Git 提交采用简短动词开头主题（如 `修复用户列表分页`），单次提交聚焦单一变更，不包含敏感环境配置或无关格式化改动；环境变量通过 `.env.*` 注入，禁止在源码中硬编码密钥或生产地址。

## 功能文档和跨档案接入

新增功能时，在[所属领域](../di-plus-server/docs/02-业务领域/README.md)维护菜单入口、实际依赖、字段与记录范围，并更新索引。通用页面操作归[管理端操作说明](docs/列表与详情操作.md)。涉及 SQL 时与后端核对版本、依赖顺序和重复执行结果。验收证据和未完成项按[文档归属](../AGENTS.md#文档归属)记录。人员姓名、小数展示、主从布局、按钮和分页在新模块中同样适用。关联选择器须复核来源权限，只显示授权的名称或编码。

## 开放平台与验收

新增或修改业务功能、菜单及授权时，必须先读并遵守[开放平台与验收](../di-plus-server/AGENTS.md#开放平台与验收)。管理页按分类、模块和单项分批加载，按真实授权核对可操作项和变更差异。
