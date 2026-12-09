# 脚本拦截看板

登记跨域脚本拦截规则，核对启用前后的请求过滤及安全风险处置。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 拦截规则 | `filtr` | 拦截规则 | 规则名称、匹配模式、生效范围 |
| 跨域白名单 | `domain` | 跨域白名单 | 域名、通配范围、协议限制 |
| 脚本标签 | `script` | 脚本标签 | 标签来源、脚本摘要、哈希校验 |
| CSP策略 | `csp` | CSP策略 | 策略名称、允许来源、报告端点 |
| 违规事件 | `violation` | 违规事件 | 受侵资源、违规类型、发生时刻 |
| 注入检测 | `inject` | 注入检测 | 检测规则、目标元素、检测时刻 |
| 沙箱隔离 | `sandbox` | 沙箱隔离 | 隔离标识、宿主页面、隔离等级 |
| 内嵌框架 | `iframe` | 内嵌框架 | 框架来源、权限声明、嵌套深度 |
| Cookie策略 | `cookie` | Cookie策略 | 站点范围、跨站行为、安全标记 |
| 重定向链 | `redirect` | 重定向链 | 起始URL、跳转次数、最终目标 |
| 表单提交 | `form` | 表单提交 | 表单编号、提交目标、字段加密 |
| 存储审计 | `storage` | 存储审计 | 存储类型、键名列表、数据体积 |
| Worker审查 | `worker` | Worker审查 | Worker脚本、消息端口、终止条件 |
| eval追踪 | `eval` | eval追踪 | 调用来源、参数预览、异常处理 |
| 导航策略 | `nav` | 导航策略 | 目标URL、打开方式、来源验证 |
| 协议检查 | `protoc` | 协议检查 | 请求URL、协议版本、证书链 |
| 资源哈希 | `hash` | 资源哈希 | 资源路径、算法名称、哈希数值 |
| 污点汇集 | `sink` | 污点汇集 | 汇点路径、来源分支、流经标记 |

## 内嵌框架 · 范围审阅

`iframe` 模块的「确认框架」不再直接流转为已确认，必须先完成与**框架记录逐条绑定**的范围审阅：

1. 在 `/iframe` 列表点击某条框架的「范围审阅」（也可访问 `/iframe?review=<id>` 直接打开）。
2. 弹窗依次核对该框架对应的**稿件**（如 `ART-NLR-01`《北岭步道开放公告》）、**房间**（东门房间 / 西门房间）与**可呈现区域**（开放时间、稿件正文段落、对应路线区域）。
3. 弹窗内的框架预览是把站内同源、无脚本样页按本次范围过滤后写入 `iframe srcdoc` 的真实框架文档：
   - `frontend/public/samples/north-ridge.html`：普通样页，含开放时间、正常段落、东门 / 西门两条路线和仅供编辑的内部校对说明；
   - `frontend/public/samples/north-ridge-east.html`、`north-ridge-west.html`：东门 / 西门房间样页。
   - 过滤逻辑在 `src/domain/scope-document.ts`：整棵移除 `[data-editor-only]` 等内部校对说明，`[data-area-id]` 只保留本房间允许的区域，脚本与事件属性兜底剔除。因此确认后的框架 DOM 只含允许区域与正常段落，两个路线区域不会同时出现，内部校对说明不在 DOM 中。
4. 点击「完成范围审阅」写入审阅留痕（localStorage 键 `script-guard-desk:iframe-scope-reviews`，含审阅单号、范围指纹），再点「用本次范围审阅确认框架」才会把该记录置为「已确认」并写回确认单号与房间 / 区域。
5. 审阅只对当前框架记录（按行 id + 范围指纹）有效：另一条**同名框架**即使稿件、房间、区域完全相同，也不能沿用该审阅，直接点「确认框架」会被拦截并打开它自己的审阅。
6. 同一稿件在另一标签页的 `/sandbox` 提交的房间隔离变更（如西门房间版）会通过 `storage` 事件与窗口聚焦自动出现在审阅弹窗的「同一稿件的可审阅范围与跨页变更」中，带「新提交」标记；跨标签页写入采用「先读磁盘再合并」，不会覆盖另一页的沙箱记录及其办理状态。

业务逻辑集中在 `src/domain/scope-world.ts`（稿件 / 房间 / 区域目录与关联辨认）、`src/domain/scope-document.ts`（样页过滤）与 `src/api/scope-service.ts`（审阅留痕与确认门禁），界面在 `src/views/IframeScopeReview.vue`，由共享的 `WorkbenchView.vue` 仅对 `iframe` 模块挂载。

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `script-guard-desk:entries` 这一项，或调用 `resetModule(模块)`。
