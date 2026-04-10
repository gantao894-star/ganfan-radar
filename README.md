# 🍚 干饭雷达

**干饭避雷神器** — 记录难吃的外卖，推荐好吃的店铺，下单前扫一扫，干饭不踩雷。

> 📱 在线体验：[https://gantao894-star.github.io/ganfan-radar/](https://gantao894-star.github.io/ganfan-radar/)

---

## ✨ 功能亮点

| 功能 | 说明 |
|------|------|
| 📸 **截图标记** | 上传外卖截图，用画笔、圆圈、打叉、箭头标记问题菜品 |
| 🔍 **智能搜索** | 输入店名实时匹配，避雷红色警告 / 推荐绿色提示 |
| 🚫 **避雷名单** | 难吃的店一键拉黑，红色醒目，再也不会重复踩雷 |
| ⭐ **推荐好店** | 好吃的店收藏记录，方便复购 |
| 📊 **外卖档案** | 踩雷率、最踩雷平台等趣味统计 |
| 💾 **数据备份** | 支持 JSON 导出/导入，换手机不丢数据 |
| 📱 **手机安装** | PWA 支持，添加到桌面像原生 App 一样使用 |

## 📱 手机使用

### iPhone
1. 用 **Safari** 打开上面的链接
2. 点底部 **⬆️ 分享** → **添加到主屏幕**
3. 桌面出现 App 图标，点开即用

### Android
1. 用 **Chrome** 打开链接
2. 点 **菜单 ⋮** → **添加到主屏幕** / **安装应用**

## 🛠 技术栈

- 纯 HTML + CSS + JavaScript，无框架无依赖
- localStorage 本地存储
- Canvas API 图片标注
- PWA（Service Worker + Manifest）
- GitHub Pages 部署

## 📂 项目结构

```
├── index.html       # 主页面（SPA）
├── style.css        # 样式（深色主题 + 玻璃拟态）
├── app.js           # 核心逻辑
├── manifest.json    # PWA 配置
├── sw.js            # Service Worker
├── icons/           # 应用图标
└── agent.md         # AI 助手上下文
```

## 📄 License

MIT
