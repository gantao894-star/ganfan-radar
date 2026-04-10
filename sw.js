// 版本号 - 每次更新代码后改这个数字即可触发更新
const CACHE_VERSION = 2;
const CACHE_NAME = `waimai-v${CACHE_VERSION}`;

const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json'
];

// 安装阶段：缓存所有资源
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
  // 跳过等待，新 SW 立即激活
  self.skipWaiting();
});

// 激活阶段：清除旧版本缓存
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k.startsWith('waimai-') && k !== CACHE_NAME)
          .map(k => caches.delete(k))
      )
    )
  );
  // 立即接管所有页面
  self.clients.claim();
});

// 请求拦截：网络优先策略（保证拿到最新资源）
self.addEventListener('fetch', (event) => {
  // 只处理 GET 请求
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request)
      .then(response => {
        // 网络成功 → 更新缓存并返回
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => {
          cache.put(event.request, clone);
        });
        return response;
      })
      .catch(() => {
        // 网络失败 → 使用缓存
        return caches.match(event.request);
      })
  );
});
