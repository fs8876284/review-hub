# ReviewHub — 数据驱动测评站模板

一个不需要后端、不需要数据库的测评展示站。所有内容都在 `data/items.json` 一个文件里，代码只负责渲染。改完 JSON 推送，GitHub Actions 自动发布到 Pages。

**能力清单**

- 卡片墙：logo 色块、综合分环形进度、三维度迷你条、标签、价格
- 筛选：关键词搜索 + 分类 chip 计数 + 四种排序
- 详情抽屉：加权评分条、SVG 雷达图、优缺点双栏、测评备注
- 对比：勾选最多 3 项，生成横向对比表，逐行自动标出最优值
- 深浅色切换（跟随系统 + 手动覆盖，记忆在 localStorage）
- 响应式，移动端单列

---

## 目录结构

```
review-hub/
├── index.html              页面骨架（不含任何业务数据）
├── assets/
│   ├── css/style.css       全部样式，含 light/dark 双主题变量
│   └── js/app.js           渲染、评分计算、筛选、对比、雷达图
├── data/
│   └── items.json          ← 你唯一需要改的文件
├── tools/serve.mjs         本地预览用的小服务器
└── .github/workflows/deploy.yml
```

---

## 改数据

`data/items.json` 分三块：`meta`（站点文案）、`dimensions`（评分维度与权重）、`items`（条目）。

### meta —— 站点文案

| 字段 | 说明 |
|---|---|
| `siteName` | 顶部和页脚显示的站名 |
| `eyebrow` | Hero 上方那行小字 |
| `title` / `lede` | Hero 的主标题与副标题 |
| `methodText` | 「测评方法」区块的说明文字 |
| `aboutText` | 「关于」区块的说明文字 |
| `updatedAt` | 最近更新日期，`YYYY-MM-DD` |

### dimensions —— 评分维度

```json
{ "key": "performance", "label": "性能", "weight": 0.3 }
```

- `key` 要和 `items[].scores` 里的键完全一致
- `weight` 不用凑成 1，程序按 `Σ(分×权重)/Σ(权重)` 归一化
- **增删维度会自动生效**：卡片取前 3 个维度画条，雷达图和详情页画全部
- 建议保持 5 个维度，雷达图最好看；3–7 个都在可用范围内

### items —— 条目

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | ✅ | 唯一标识，小写英文短横线，用于对比和详情定位 |
| `name` | ✅ | 名称 |
| `vendor` | | 厂商，显示在名称下方 |
| `summary` | | 一句话简介，卡片上截断为 2 行 |
| `url` | | 官网链接，详情页「访问官网」按钮 |
| `logoText` | | logo 色块里的字，不填取名称前两字 |
| `logoColor` | | logo 底色，十六进制，如 `#4f46e5` |
| `category` | | 分类，自动生成筛选 chip |
| `tags` | | 标签数组，卡片显示前 3 个 |
| `regions` | | 覆盖地区数组，对比表和详情页展示 |
| `pricing` | | `{ "from": 39, "currency": "CNY", "unit": "月起" }`，`from` 为 0 时显示 `unit` |
| `scores` | ✅ | `{ 维度key: 0-100 }` |
| `pros` / `cons` | | 优点 / 不足，各 2–3 条最佳 |
| `note` | | 测评备注，一段话，写在详情页左侧竖线框里 |
| `testedAt` | | 测评日期 `YYYY-MM-DD`，用于「最近更新」排序 |
| `status` | | `recommended`（推荐徽章）/ `normal`（无徽章）/ `watch`（观察徽章） |

综合分不用手填，前端按权重实时算出来，所以不存在「维度分和总分对不上」的问题。

---

## 本地预览

`fetch` 读取 JSON 在 `file://` 下会被浏览器拦截，必须走 http。

```bash
node tools/serve.mjs          # 默认 http://localhost:5173
node tools/serve.mjs 8080     # 指定端口
```

然后打开 http://localhost:5173 。

---

## 部署到 GitHub Pages

1. 在 GitHub 新建一个 public 仓库（名字随意，比如 `review-hub`）
2. 把本目录全部文件推上去，默认分支为 `main`
3. 仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**
4. 推送到 `main` 会自动触发 workflow；也可以到 **Actions** 页手动 Run workflow
5. 等 Actions 变绿，访问 `https://<用户名>.github.io/<仓库名>/`

workflow 里已经带了 `enablement: true`，多数情况下第 3 步会自动完成；如果 Actions 报 Pages 未启用的错，手动去 Settings 里点一下即可。

### 绑定自定义域名

Settings → Pages → Custom domain 填入域名，然后按提示在 DNS 加一条 CNAME 记录指向 `<用户名>.github.io`。仓库根目录建议同时放一个 `CNAME` 文件写上域名。

### 路由说明

本站是单页 + hash 锚点，没有前端路由，所以不需要 404 重写规则，也不会有刷新 404 的问题。

---

## 二次开发提示

- **换配色**：只改 `assets/css/style.css` 顶部 `:root` 和 `[data-theme="dark"]` 里的变量，全站跟着变
- **加字段**：`data/items.json` 里加键，然后在 `app.js` 的 `cardHTML()` 或 `openDrawer()` 里插一行模板
- **接 CMS**：把 `DATA_URL` 换成一个能返回同结构 JSON 的接口即可，渲染逻辑不用动
- **数据量大时**：超过 500 条建议加虚拟滚动或分页，当前是全量渲染

---

## 许可

模板代码可自由使用和修改。
