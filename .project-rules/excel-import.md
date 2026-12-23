# 业务 Excel 导入接入手册（管理端）

> 基础档案允许导入历史业务编码。编码按文本保留，可为空，空白在写入阶段经 `BizNoUtil` 发号。非空时要求编码修改权并检查长度及数据库唯一范围。主键、自动编码来源、审计和归属字段继续由服务端控制。


## 适用范围与必读源码

为业务模块增加“下载模板 → 上传并导入 → 错误行修正 → 整批重新校验”时使用本手册。必须复用公共组件，不在业务页面重新实现上传弹窗、解析 Excel、错误分页或导入状态机。

以下路径相对管理端工程根目录：

| 文件 | 阅读目的 |
| --- | --- |
| `src/components/support/excel-import/ExcelImport.vue` | 公共交互、属性、插槽、事件及公开方法 |
| `src/components/support/excel-import/types.ts` | API、列定义、请求及结果类型 |
| `src/components/support/excel-import/state.ts` | 可编辑字段判断、按行号修改和全量重传 |
| `src/components/support/excel-import/__tests__/state.test.ts` | 错误字段编辑、原文保留与全量重传断言 |

后端配套规则见 [服务端接入手册](../../di-plus-server/.project-rules/excel-import.md)。实施前仍须阅读组件当前源码；手册不替代源码契约。

## 先确定业务字段和接口

1. 与后端确定导入字段、顺序、表头、必填与长度、枚举文本、日期格式及地区名称或编码语义。前端 `columns.field` 必须等于后端 DTO 属性及 `columns().fieldName`，表头与顺序保持一致。
2. 输入类型的所有字段都使用 `string`，包括数字、日期、手机号、证件号和枚举。保留错误原文供用户修正，不把普通新增 DTO 或实体当成导入类型。
3. 只声明用户可填写字段。机构、状态、主键、编号、审计字段由服务端决定，不随导入数据提交。
4. 确定业务资源基础路径和导入权限码。以下 `/admin/sample` 为业务资源占位路径，接入时必须替换为实际模块路径和权限。

| API 方法 | 业务接口约定 | 输入及输出 |
| --- | --- | --- |
| `downloadTemplate()` | `GET /admin/sample/import-template` | 通过 `getDownload` 下载文件 |
| `importExcel(file)` | `POST /admin/sample/imports/excel` | `FormData`，字段名 `file`；返回解包后的导入结果 |
| `importRows(rows)` | `POST /admin/sample/imports` | JSON `{ rows }`；返回解包后的导入结果 |

`ExcelImportApi<T>` 的两个导入方法必须返回 `ExcelImportResultVO<T>`，即统一请求封装返回值的 `response.data`，不能返回带 `code` 的响应外壳。

## 最小接入示例

以下 `sample` 为占位业务，需要替换为真实模块、字段和权限；示例分为 API 与业务导入组件两个文件。

在业务 API 文件中声明原始输入类型并适配公共接口：

```ts
import { getDownload, postRequest } from '/@/lib/axios';
import type { ExcelImportApi, ExcelImportResultVO } from '/@/components/support/excel-import/types';

export type SampleImportDTO = Record<'name' | 'submitDate', string>;

export const sampleImportApi: ExcelImportApi<SampleImportDTO> = {
  downloadTemplate: () => getDownload('/admin/sample/import-template'),
  async importExcel(file) {
    const data = new FormData();
    data.append('file', file);
    const response = await postRequest('/admin/sample/imports/excel', data);
    return response.data as ExcelImportResultVO<SampleImportDTO>;
  },
  async importRows(rows) {
    const response = await postRequest('/admin/sample/imports', { rows });
    return response.data as ExcelImportResultVO<SampleImportDTO>;
  },
};
```

在业务 `components/sample-import.vue` 中组合公共组件（API 路径需按模块替换）：

```vue
<template>
  <ExcelImport ref="importRef" title="业务数据导入" :columns="columns" :api="sampleImportApi" @success="emit('success')" />
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import { sampleImportApi, type SampleImportDTO } from '/@/api/business/sample/sample-api';

  const emit = defineEmits<{ success: [] }>();
  const importRef = ref<{ open(): void }>();
  const columns: ExcelImportColumn<SampleImportDTO>[] = [
    { field: 'name', title: '姓名', width: 180 },
    { field: 'submitDate', title: '提交日期' },
  ];
  defineExpose({ open: () => importRef.value?.open() });
</script>
```

列表页显式导入 `SampleImport`，声明 `ref<InstanceType<typeof SampleImport>>()`。在 `table-operate-block` 内放置默认尺寸按钮：

```vue
<a-button v-privilege="'sample:import'" @click="importRef?.open()">导入</a-button>
<SampleImport ref="importRef" @success="queryData" />
```

其中 `queryData` 使用当前列表查询函数。按钮属于表格上方业务操作区；弹窗组件可放在列表模板末尾。公共组件只公开 `open()`，成功事件 `success` 不携带参数，不要推测存在 `showModal()`、`close()` 或 `reloadList`。

## 列与自定义编辑器

`ExcelImportColumn<T>` 支持 `field`、`title`、可选 `width` 和 `editor: 'text' | 'slot'`；默认文本编辑器，默认宽度 200。需要选择器时设置 `editor: 'slot'`，使用 `#editor`：

| 插槽参数 | 使用方式 |
| --- | --- |
| `field` | 当前业务字段名，据此选择业务组件 |
| `value` | 当前编辑值，用于组件绑定 |
| `originalValue` | 最新一轮响应中的原值，编辑期间保持不变 |
| `disabled` | 必须传给编辑器，包含处理中、结果未知及字段不可编辑状态 |
| `update` | 调用 `update(字符串)` 写回，清空时写入 `''` |

必须复用现有枚举、地区等组件。是否能用选择器应依据 `originalValue` 判断：原值能匹配选项则使用选择器，无法匹配则保留文本输入；不要根据正在变化的 `value` 反复切换编辑器。同一单元格只渲染一个编辑器。

导入字段保留原始字符串。编辑器写回值必须遵守当前业务的后端转换契约；日期与数字输入同样保持字符串，由后端判断合法性。

## 公共协议和不可绕过的行为

- 文件支持 `.xls`、`.xlsx`，单文件最多 10 MiB（界面显示 10 MB），1 至 1000 条非全空数据行；只读取第一张工作表，第一行为固定表头。行号使用 Excel 物理行号，不能按错误列表或分页重新编号。
- 结果包含 `status`、`totalCount`、`validCount`、`invalidCount`、`savedCount`、`rows`。每行包含 `rowNumber`、原始 `data`、`valid`、`validationFailureReasons` 和 `invalidFields`。
- `VALIDATION_FAILED` 表示整批未保存，`savedCount = 0`；正确行也必须保留。`SUCCESS` 表示整批已经保存，组件关闭、清空并通知列表刷新，不需要再调用保存接口或二次确认。
- 公共组件只展示错误行，每页 20 条；只有本轮 `invalidFields` 内的字段允许编辑。不得通过解析中文错误原因、用户修改后的值或客户端校验推断可编辑字段。
- 修改后保留旧错误并标记“待重新校验”，不能自行将 `valid` 改成 `true`。重传包括原正确行和所有分页修改，只发送 `{ rows: [{ rowNumber, data }] }`，不回传旧校验结论，不仅发送错误行或修改行。
- 文件选择复用 `FileUpload` 的 `upload-handler`，只暂存 `File`，点击导入才调用业务接口，不上传到通用附件存储。不在浏览器解析 Excel 或持久化原始行。
- 公共组件负责忙碌互斥、关闭或替换文件的放弃确认。无响应的请求异常会进入“结果未知”状态，禁止自动重试，须先核对业务列表；按钮防重复不等于后端严格幂等。
- 模板下载和导入使用统一请求封装。异常日志不得传入携带全量原始行、证件号等信息的请求对象。

## 接入验收清单

- 核对前端字段、表头、顺序、值格式与后端一致；三个接口路径、响应解包和导入权限正确。
- 下载模板、填写上传、首次全正确自动保存、错误行回显、修正后整批保存均可完成，成功后列表刷新。
- 正确行不丢失；错误行只有指定字段可改；超过一页时修改不丢失；原始非法枚举、地区和日期能保留并修正。
- 关闭或替换文件会清空旧数据；请求中不可重复提交；结果未知时不自动重发；无权限时不能操作。
- 按主约束执行相关构建和静态检查；公共状态逻辑如被修改，运行 `npm run test:unit -- src/components/support/excel-import/__tests__/state.test.ts`。联调尚未执行时明确记录，不把静态检查当作联调通过。

当前组件没有可配置容量、服务端暂存、批次查询、异步导入、断点恢复、严格幂等或部分成功保存能力。业务要求这些行为时，需要单独明确需求与公共能力变更范围，不能只在业务包装层声称已支持。

## 面辅料整档导入

面辅料按 30 列固定表头导入，明细按单元格内换行和竖线分列。字段、权限、转义、旧模板与往返示例见服务端 `docs/02-业务领域/物料领域/面辅料与款号操作指南.md`。面辅料显式兼容旧版四列表头，不放宽其他业务表头校验。导入不可覆盖现有编码，导出不会携带款号快照。

## 款号整档

54 列工作表显式兼容原编码与名称两列，详见服务端 `docs/02-业务领域/产品领域/款号档案操作与待办.md`。新增字段时同步核对 DTO、导出 VO、导出注册、模板、前端纠错列和权限。明细使用公共 ExcelDetailCells 转义。业务字段只接收固定白名单，禁用客户端提交快照正文。导出按已执行查询及字段权限裁剪。保留自动编号和历史非标准编码兼容性。
