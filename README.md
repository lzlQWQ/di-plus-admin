# DiPlus管理后台

Vue 3、TypeScript、Vite 5、Ant Design Vue，使用 npm。

## 开发与检查

```powershell
npm install
npm run localhost
npm run build:test
npm run lint -- vite.config.ts vitest.config.ts
npm run test:unit
npm run check:api-paths
```

开发入口为 [管理后台](http://localhost:18300)，后端默认 [8300 端口](http://localhost:8300)。Vite 仅代理 `/admin` 与 `/support` 接口前缀，浏览器仅接收白名单公开配置；客户端缓存按应用和构建环境隔离。

开发命令启动后保持终端运行，`Ctrl+C` 停止自己启动的 Vite。端口占用时先确认归属。首次部署按服务端 SQL 说明初始化后，以模板账号 `admin` 登录，并修改初始密码。

## 功能范围

通用底座管理端提供部门管理、用户管理、用户组管理、岗位管理、角色与数据范围管理、菜单管理及通用支撑模块。

Vitest 使用 Node 环境，源码相邻测试命名为 `*.test.ts` 或 `*.spec.ts`。

外观回归参见[品牌主题与亮暗模式 Playwright 验收记录](docs/品牌主题与亮暗模式-Playwright验收.md)，包含测试清单、截图、复现步骤及未覆盖范围。

人员权限、小数显示、列表间距及主从详情参见[界面与权限验收记录](docs/人员字段、数值精度与界面布局验收.md)。

[档案联动与回归验收](docs/档案联动与回归验收.md)说明客户地区和币种、工艺选填、单据带入、删除保护及验收边界。

[往来单位与业务档案联调](docs/往来单位与业务档案联调.md)涵盖加工厂、供应商、模板兼容、演示入口与待办。

[衣智业务档案对照与验收](docs/衣智业务档案对照.md)涵盖 20261223.12 至 15 的档案扩展、权限及操作示例。

[采购与生产单据操作与验收](docs/采购与生产单据操作与验收.md)包含合同条款、银行账号、执行标准、面辅料申购与采购及生产订单的入口、流程和测试记录。

[订单物料计划操作与验收](docs/订单物料计划操作与验收.md)说明按生产单、PO 和订单 BOM 核对用量、生成申购及直接采购的操作。
