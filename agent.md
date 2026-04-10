# 干饭雷达 🍚📡

> 一个移动端优先的 PWA 应用，帮用户记录每一次外卖体验——推荐好吃的宝藏好店（种草分享），私密标记踩坑的店铺（仅自己可见），下单前搜索历史评价，下次不纠结。

## 产品定位

- **核心定位**：个人美食档案 / 外卖记忆助手
- **正面导向**：以「推荐好店」为主，默认新增记录为推荐类型
- **踩坑笔记**：体验不好的店私密标记，仅自己可见，不做公开差评
- **Slogan**：「记录每一顿，下次不纠结」

## 技术栈

- **纯前端**：HTML + CSS + JavaScript，无框架、无构建工具
- **数据持久化**：localStorage（全部数据存浏览器本地）
- **PWA**：manifest.json + Service Worker（可安装到手机桌面、离线可用）
- **部署**：GitHub Pages（仓库名 `ganfan-radar`）

## 项目结构

```
├── index.html          # 主页面（SPA 单页应用，所有页面都在这一个文件里）
├── style.css           # 样式文件（CSS Variables 设计系统，深色主题 + 玻璃拟态）
├── app.js              # 核心逻辑（数据 CRUD、Canvas 标注引擎、搜索、统计）
├── manifest.json       # PWA 配置
├── sw.js               # Service Worker（网络优先策略，支持自动更新）
├── icons/              # PWA 图标
│   ├── icon-192.png
│   └── icon-512.png
├── agent.md            # 本文件 - AI 助手上下文
└── .gitignore
```

## 核心功能

1. **截图上传 + Canvas 标记**：用户上传外卖截图，用画笔/圆圈/打叉/箭头标记
2. **快速记录**：店名（必填）、菜品名、评分(1-5星)、平台(美团/饿了么/其他)、体验感受
3. **智能搜索**：首页搜索框输入店名，实时匹配已有记录，踩坑黄色提示 / 推荐绿色提示
4. **分类列表**：踩坑笔记(私密) / 宝藏好店(可分享)，支持排序
5. **数据统计**：总记录数、踩坑率、常用平台等
6. **导出/导入**：JSON 格式备份恢复

## 数据模型

```javascript
{
  id: string,          // 唯一 ID（时间戳+随机数）
  shopName: string,    // 店名（必填）
  dishName: string,    // 菜品名
  type: "blacklist" | "recommend",  // 踩坑笔记 or 推荐好店（内部字段名保持不变）
  rating: number,      // 1-5 星评分
  platform: "meituan" | "eleme" | "other",  // 平台
  note: string,        // 体验感受
  photo: string,       // 标注后的图片（base64 JPEG）
  createdAt: string    // ISO 时间戳
}
```

localStorage key: `waimai_records`，值为上述对象的 JSON 数组。

**注意**：`type` 字段内部仍使用 `blacklist` / `recommend`，但 UI 上展示为「踩坑笔记」/「宝藏好店」。默认新增记录类型为 `recommend`（推荐好店）。

## 页面结构（SPA）

底部 4 个 Tab 导航：
- **首页**(`#page-home`)：搜索框 + 最近记录列表
- **笔记**(`#page-blacklist`)：踩坑笔记列表（私密），支持排序
- **好店**(`#page-recommend`)：宝藏好店列表（可分享），支持排序
- **统计**(`#page-stats`)：干饭档案 + 导出导入

浮层：
- **添加记录**(`#sheet`)：Bottom Sheet 弹出表单，默认推荐类型
- **记录详情**(`#detail-modal`)：点击卡片查看详情
- **确认弹窗**(`#confirm-overlay`)：删除确认

## 设计规范

- **主题**：深色模式（`--bg-primary: #0a0a0f`）
- **踩坑色**：红色系（`--danger: #ff4757`）— 仅个人私密标记
- **推荐色**：绿色系（`--success: #2ed573`）— 主推，正面导向
- **强调色**：紫色系（`--accent: #5f5fff`）
- **字体**：Noto Sans SC（Google Fonts）
- **卡片**：玻璃拟态 + 左侧彩色边框区分类型
- **交互**：Bottom Sheet 弹出表单，FAB 悬浮按钮

## Service Worker 更新策略

- **网络优先**：有网时拉最新资源并更新缓存，断网时用缓存
- 更新代码后改 `sw.js` 里的 `CACHE_VERSION` 数字可强制清旧缓存
- 每次打开 App 自动调用 `reg.update()` 检查更新

## 注意事项

- 图片存为 base64 在 localStorage 里，压缩到 800px 宽 + 0.6 质量
- localStorage 有 5-10MB 限制，大量带图记录可能满，后续可考虑 IndexedDB
- iOS Safari 的 PWA 不支持推送通知、后台同步等高级 API
- Canvas 标注引擎在 `app.js` 的 `Annotator` 对象里，支持画笔/圆圈/打叉/箭头/撤销/清除
- **内部字段命名**（`blacklist`/`recommend`）与 UI 展示名称（踩坑笔记/宝藏好店）不同，修改 UI 文案时注意保持数据兼容性
