# CommonSelect 使用与扩展规则

## 适用范围

本规则仅适用于平铺、小数据量、需要异步加载的业务实体引用下拉，以及 `common-select` 的类型和 `options` 接口扩展。复杂业务选择场景应先重新评估组件边界，不得直接套用本规则。

## 组件选择边界

- 枚举、数据字典、布尔、树形、级联和表格批量选择继续使用各自的专用组件，不迁移到 `common-select`。
- 小数据量的平铺远程实体引用使用 `CommonSelect`；后续新增人员下拉统一使用 PascalCase 形式的 `<CommonSelect type="user" v-model:value="..." />`。
- `user-select` 是存量组件；不得在新增页面或新增功能中继续使用。

## 调用方契约

- 调用方不得向 `common-select` 传入 URL、请求函数或字段映射。
- 页面不得直接请求 `options`，也不得在页面中拼接或维护选项的 label。
- `options` 的 Id 必须使用字符串类型；选择类组件按现有契约使用 `v-model:value`。

## 新类型与接口扩展

- 新增 `common-select` 类型时，必须同时具备后端 Controller 方法级 `/options` 接口、前端 API 和 loader map。
- `CommonSelectType` 必须从 loader map 推导，禁止单独维护一份重复的类型联合。
- 创建或修改 `options` 请求时，保持请求、API、loader map 与页面调用的职责边界；复杂场景先重评组件方案。

## 验证

完成相关改动后，至少执行与变更相符的命令：

```powershell
npm run check:api-paths
npx vue-tsc --noEmit
npx eslint src
npm run build:test
```

如任一命令受本地环境限制无法执行，应说明原因和未覆盖的验证范围。
