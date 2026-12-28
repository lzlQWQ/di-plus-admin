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

## 使用与协作

- [列表、分页与详情操作](docs/列表与详情操作.md)
- [款号用料与包装、档案关联、转单和样衣](docs/档案关联与转单.md)
- [供应商结算和本方账户](docs/供应商结算档案操作.md)
- [款号条码与价格](docs/款号条码与价格.md)
- [面辅料检验与收退](docs/面辅料检验与收退.md)
- [外协、外购与物料加工](docs/外协管理操作.md)
- [库存、成品配货与退货、月结](docs/库存管理操作.md)
- [应收应付与预收款](docs/财务往来操作.md)
- [档案页面设计与动态字段授权](docs/档案页面设计.md)
- [开发规范](AGENTS.md)
- 同一工作区中的[正式业务说明](../di-plus-server/docs/02-业务领域/README.md)、[开放平台](../di-plus-server/docs/03-开放平台/开放平台接入指南.md)和[数据库说明](../di-plus-server/sql/mysql/README.md)由服务端工程维护。单独检出管理端时，请从服务端仓库对应目录查阅。
