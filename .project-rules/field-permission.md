# 管理端字段权限接入规则

## 先向用户确认范围

新增模块、增改字段或改变授权范围时，列出业务字段及其读写入口，集中询问用户：**是否接入字段权限？哪些字段不单独控制，哪些仅可授予查看，哪些还可授予修改？可修改的字段允许在哪些操作中写入？** 未确认的部分等用户答复后再设计、实现，不得自行决定接入或跳过。已确认且未改变的范围直接沿用，跨端共用一次确认结果。

## 页面如何判断权限

使用服务端声明的 `resourceCode` 和 `fieldCode`，复用 [useUserStore](../src/store/modules/system/user.ts)。`permissionsReady` 表示字段权限已加载，`canViewField` 判断查看，`canEditField` 判断修改。两种判断都已检查加载状态。登录结果缺少 `fieldPermissions` 或权限尚未加载时，受控内容不显示、不开放填写；空数组表示未授予任何字段。

```ts
// 员工的部门编号和名称共用 systemUser.departmentId
const userStore = useUserStore();
const showDepartment = computed(() => userStore.canViewField('systemUser', 'departmentId'));
const canMoveUsers = computed(() =>
  userStore.hasPermission('system:user:updateDepartment') &&
  userStore.canEditField('systemUser', 'departmentId')
);
```

- 页面、操作和字段权限分别核对。操作入口和发送请求时使用一致的操作权；修改受控字段的专用动作还要检查修改权。不能从角色名、部门、菜单、接口是否返回值或超级管理员标记推算字段权，也不在页面重算角色和个人权限的并集。
- 展示关联资料时沿用来源字段标识。例如部门的 `managerName` 使用 `systemUser.realName`，而非创建新字段权。只展示服务端在允许范围内返回的值，不从其他接口、缓存或历史选项补齐。登录与个人中心的本人资料按各自契约处理。
- [接口模型](../src/api/system/user-api.ts) 中受控响应属性允许缺失，如 `disabledFlag?: boolean`。未返回和业务上的 `null`、`false`、`0` 含义不同，缺失状态不能当成启用。ID 使用 `Id`，高精度数值遵守项目的跨端序列化契约。

## 列表、详情与关联选择

1. 从原始列定义中筛出有查看权的列，再交给 [TableOperator](../src/components/support/table-operator/index.vue)。恢复个人设置或接收列变更时，只保留仍有权显示的列。权限变化要重建列、清除旧选择。参考[员工列表](../src/views/system/user/components/user-list/index.vue)的 `buildVisibleBaseColumns` 和 `handleColumnsChange`。
2. 详情、展开行、嵌入表格、选人窗口、已选标签、提示、复制和确认弹窗共用相同的查看规则。无可见名称时，只能用契约允许的标识定位对象，如员工 ID。字段不可见不等于取消原有搜索、筛选、排序或统计能力。
3. 导出沿用[文件导出规则](excel-export.md)。按操作权开放入口，提交原筛选条件，由服务端限定记录和可见列。个人列设置不能授权导出。无可见列或无数据时展示业务提示，不把错误响应下载为文件。

## 表单与提交

| 状态 | 页面、校验和请求 |
| --- | --- |
| 不可查看 | 不渲染表单项，不加载该项候选、不设默认值、不校验、不提交。 |
| 可查看、不可修改 | 禁用控件并在下方用红字显示【无修改权限】。只回显已获准的值，不参与输入校验和提交。 |
| 可修改 | 仅在当前操作允许填写时启用，按业务规则加载候选、校验和提交。业务只读限制始终有效。 |

- **新增**：打开前检查所有必须由用户填写的字段，一次列出缺少的修改权并阻止打开。系统可赋值的字段按约定省略，不能用页面预选值代填。
- **编辑**：保留可见值的初始副本。按相同规则规范化初值和当前值，只提交定位参数及有修改权、当前操作允许且实际改变的属性。不要展开整行数据或整个表单；不得回传脱敏占位值。无差异不发写请求。
- **清空**：按接口区分省略、`null` 和空集合，保留有效的 `false`、`0`。如员工 `roleIdList` 省略、`null` 或仅顺序改变均不改关系；明确移除全部角色才提交 `[]`。参考[员工表单](../src/views/system/user/components/user-form-modal/index.vue)的 `buildCreatePayload` 和 `buildUpdatePayload`。
- **快捷操作**：启停和批量调部门分别核对 `disabledFlag` 和 `departmentId` 修改权。角色设置中的成员分配是独立操作，沿用分配权限。创建或重置密码的结果和复制内容仅在能查看 `username` 时包含登录名。

## 授权页面与会话切换

- **配置授权**：使用[接口返回的目录和授权模型](../src/api/system/permission-model.ts)，不能用操作者自己的字段权限裁剪可授目录。`editable` 是业务是否允许修改；勾选修改须同时勾选查看，取消查看同步取消该来源的修改。只有角色查询权时只读，修改角色字段须有 `system:role:field:update`。个人授权读写须有 `system:user:permission:update`，只编辑 `directPermissions`，`effectivePermissions` 仅展示。
- **核对保存目标**：角色字段和个人授权只提交变化项及 `before`、`after`，角色功能和数据范围各按整栏核对。切换目标先清除旧数据、选择和原值；新目标加载失败时不能操作旧内容。加载和保存响应均核对目标、请求顺序和会话，防止切回同一目标后旧响应覆盖新数据。
- **绑定登录身份**：复用 [session-response.ts](../src/lib/session-response.ts) 和 [axios.ts](../src/lib/axios.ts)。弹窗打开或异步校验前用 `captureSession` 固定原会话，发送前及异步完成后用 `isCurrentSession` 核对。失效请求不得提交、回填、提示、下载或清除新登录。
- **退出、重登或跨标签换账号**：清除旧路由页面、字段索引、列、筛选、选择、候选、表单和弹窗。独立创建的 `Modal.confirm` 等也须关闭，不能只在确认时拦截提交。当前操作使本人下线时，先交付保存结果；重置本人密码要允许复制后再引导重新登录。

保存时遵守[防重复提交规则](duplicate-submission.md)，按响应 `code` 处理，不能从提示文字猜测结果：

| 结果 | 如何处理 |
| --- | --- |
| `0` | 用返回结果更新当前配置与原值。无配置返回且会话仍有效时重新查询。 |
| `30038` | 原值冲突或请求权限已过期，停用旧表单，重新加载并核对。 |
| `30039` | 保存已生效但清理未完成，展示 `data.failedUserIds`。仅有强制下线权且目标在范围内时可重试清理，不重发原操作；重试只更新清单，不能取回已生成的密码。 |
| `30004`、超时、断网等结果未知 | 提示“请求结果未知，请刷新核对后再操作”，不自动重试。 |

## 交付检查

按改动核对实际响应、页面和发出的请求。测试参考[员工字段权限](../src/views/system/user/components/__tests__/user-field-permission.test.ts)和[选人窗口](../src/components/system/user-table-select-modal/__tests__/field-permission.test.ts)。

- [ ] 接入范围及可授予的动作经用户确认，字段标识与服务端一致；未加载、无权、只读、可修改四种状态均符合预期。
- [ ] 个人列设置、关联标签、选人、复制、弹窗和导出不会恢复受限内容；原筛选、排序和计数仍按业务规则工作。
- [ ] 新增缺权有明确提示；编辑请求只含差异，覆盖清空、`false`、`0` 和无变化；快捷操作的按钮与请求权限一致。
- [ ] 涉及授权或会话时验证切换目标失败、旧请求迟到、双标签换账号、保存冲突和只重试清理；旧界面不能继续显示或提交。
