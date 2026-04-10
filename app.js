/* ========================================
   外卖避雷助手 - Core Application Logic
   ======================================== */

(function () {
  'use strict';

  // ============ DATA LAYER ============
  const STORAGE_KEY = 'waimai_records';

  function loadRecords() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
      return [];
    }
  }

  function saveRecords(records) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  }

  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
  }

  function addRecord(record) {
    const records = loadRecords();
    record.id = generateId();
    record.createdAt = new Date().toISOString();
    records.unshift(record);
    saveRecords(records);
    return record;
  }

  function deleteRecord(id) {
    let records = loadRecords();
    records = records.filter(r => r.id !== id);
    saveRecords(records);
  }

  function getRecords(type, sort) {
    let records = loadRecords();
    if (type) records = records.filter(r => r.type === type);
    switch (sort) {
      case 'oldest':
        records.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        break;
      case 'rating-low':
        records.sort((a, b) => (a.rating || 3) - (b.rating || 3));
        break;
      case 'rating-high':
        records.sort((a, b) => (b.rating || 3) - (a.rating || 3));
        break;
      default: // newest
        records.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
    return records;
  }

  function searchRecords(query) {
    if (!query || query.trim().length === 0) return [];
    const q = query.trim().toLowerCase();
    const records = loadRecords();
    return records.filter(r =>
      r.shopName.toLowerCase().includes(q) ||
      (r.dishName && r.dishName.toLowerCase().includes(q)) ||
      (r.note && r.note.toLowerCase().includes(q))
    );
  }

  // ============ IMAGE COMPRESSION ============
  function compressImage(file, maxWidth = 800, quality = 0.6) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let w = img.width;
          let h = img.height;
          if (w > maxWidth) {
            h = (maxWidth / w) * h;
            w = maxWidth;
          }
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ============ CANVAS ANNOTATION ENGINE ============
  const Annotator = {
    canvas: null,
    ctx: null,
    baseImage: null,
    drawing: false,
    enabled: false,
    tool: 'pen',
    color: '#ff4757',
    lineWidth: 4,
    startX: 0,
    startY: 0,
    history: [],  // array of canvas state snapshots
    baseSnapshot: null,
    currentPath: [],
    cropEndX: 0,
    cropEndY: 0,
    targetInput: null,
    onCropDone: null,

    init(canvasEl) {
      this.canvas = canvasEl;
      this.ctx = canvasEl.getContext('2d', { willReadFrequently: true });
      this.history = [];
      this.bindEvents();
    },

    loadImage(dataUrl) {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          this.baseImage = img;
          // Set canvas size based on container width
          const wrapper = this.canvas.parentElement;
          const containerWidth = wrapper.clientWidth;
          const ratio = img.height / img.width;
          this.canvas.width = containerWidth;
          this.canvas.height = containerWidth * ratio;
          this.redraw();
          this.baseSnapshot = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
          this.history = [];
          resolve();
        };
        img.src = dataUrl;
      });
    },

    redraw() {
      if (!this.baseImage) return;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.ctx.drawImage(this.baseImage, 0, 0, this.canvas.width, this.canvas.height);
    },

    getPos(e) {
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = this.canvas.width / rect.width;
      const scaleY = this.canvas.height / rect.height;
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
      };
    },

    saveState() {
      this.history.push(this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height));
      if (this.history.length > 30) this.history.shift();
    },

    undo() {
      if (this.history.length > 0) {
        const state = this.history.pop();
        this.ctx.putImageData(state, 0, 0);
      } else if (this.baseSnapshot) {
        this.ctx.putImageData(this.baseSnapshot, 0, 0);
      }
    },

    clearAnnotations() {
      this.history = [];
      if (this.baseSnapshot) {
        this.ctx.putImageData(this.baseSnapshot, 0, 0);
      } else {
        this.redraw();
      }
    },

    onStart(e) {
      if (!this.enabled) return;
      if (this.tool === 'scroll') return;
      e.preventDefault();
      if (this.tool === 'undo') { this.undo(); return; }
      if (this.tool === 'clear') { this.clearAnnotations(); return; }
      this.drawing = true;
      const pos = this.getPos(e);
      this.startX = pos.x;
      this.startY = pos.y;
      if (this.tool !== 'crop') {
        this.saveState();
      }
      if (this.tool === 'pen') {
        this.currentPath = [pos];
        this.ctx.beginPath();
        this.ctx.moveTo(pos.x, pos.y);
        this.ctx.strokeStyle = this.color;
        this.ctx.lineWidth = this.lineWidth;
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
      }
    },

    onMove(e) {
      if (!this.enabled) return;
      if (this.tool === 'scroll') return;
      e.preventDefault();
      if (!this.drawing) return;
      const pos = this.getPos(e);

      if (this.tool === 'crop') {
        // Redraw base image + previous annotations
        const lastState = this.history[this.history.length - 1] || this.baseSnapshot;
        if (lastState) this.ctx.putImageData(lastState, 0, 0);
        // Draw crop rectangle overlay
        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
        this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        
        const x = Math.min(this.startX, pos.x);
        const y = Math.min(this.startY, pos.y);
        const w = Math.abs(pos.x - this.startX);
        const h = Math.abs(pos.y - this.startY);
        
        // Clear inner box
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.rect(x, y, w, h);
        this.ctx.clip();
        if (lastState) this.ctx.putImageData(lastState, 0, 0); // Restore just inside
        this.ctx.restore();
        
        // Draw dashed border
        this.ctx.strokeStyle = '#00a8ff';
        this.ctx.lineWidth = 2;
        this.ctx.setLineDash([5, 5]);
        this.ctx.strokeRect(x, y, w, h);
        this.ctx.setLineDash([]);
        
        this.cropEndX = pos.x;
        this.cropEndY = pos.y;
        return;
      }

      if (this.tool === 'pen') {
        this.currentPath.push(pos);
        this.ctx.lineTo(pos.x, pos.y);
        this.ctx.stroke();
      } else {
        // Preview shapes
        const lastState = this.history[this.history.length - 1];
        if (lastState) this.ctx.putImageData(lastState, 0, 0);
        this.drawShape(pos);
      }
    },

    onEnd(e) {
      if (!this.enabled) return;
      if (this.tool === 'scroll') return;
      e.preventDefault();
      if (!this.drawing) return;
      this.drawing = false;
      
      if (this.tool === 'crop') {
        // We have a selection box.
        const lastState = this.history[this.history.length - 1] || this.baseSnapshot;
        if (lastState) this.ctx.putImageData(lastState, 0, 0); // Restore image without rect overlay
        
        const x = Math.min(this.startX, this.cropEndX);
        const y = Math.min(this.startY, this.cropEndY);
        const w = Math.abs(this.cropEndX - this.startX);
        const h = Math.abs(this.cropEndY - this.startY);
        
        if (w > 10 && h > 10 && this.onCropDone) {
           this.onCropDone({ x, y, w, h });
        }
        return;
      }
      if (this.tool === 'pen') {
        this.ctx.closePath();
      }
    },

    setEnabled(val) {
      this.enabled = val;
      const wrapper = this.canvas.parentElement;
      if (val) {
        wrapper.classList.add('annotating');
      } else {
        wrapper.classList.remove('annotating');
      }
    },

    drawShape(endPos) {
      this.ctx.strokeStyle = this.color;
      this.ctx.lineWidth = this.lineWidth;
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';

      switch (this.tool) {
        case 'circle': {
          const rx = Math.abs(endPos.x - this.startX) / 2;
          const ry = Math.abs(endPos.y - this.startY) / 2;
          const cx = (this.startX + endPos.x) / 2;
          const cy = (this.startY + endPos.y) / 2;
          this.ctx.beginPath();
          this.ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          this.ctx.stroke();
          break;
        }
        case 'cross': {
          const padding = 4;
          this.ctx.beginPath();
          this.ctx.moveTo(this.startX + padding, this.startY + padding);
          this.ctx.lineTo(endPos.x - padding, endPos.y - padding);
          this.ctx.stroke();
          this.ctx.beginPath();
          this.ctx.moveTo(endPos.x - padding, this.startY + padding);
          this.ctx.lineTo(this.startX + padding, endPos.y - padding);
          this.ctx.stroke();
          break;
        }
        case 'arrow': {
          const angle = Math.atan2(endPos.y - this.startY, endPos.x - this.startX);
          const headLen = 16;
          this.ctx.beginPath();
          this.ctx.moveTo(this.startX, this.startY);
          this.ctx.lineTo(endPos.x, endPos.y);
          this.ctx.stroke();
          // Arrowhead
          this.ctx.beginPath();
          this.ctx.moveTo(endPos.x, endPos.y);
          this.ctx.lineTo(
            endPos.x - headLen * Math.cos(angle - Math.PI / 6),
            endPos.y - headLen * Math.sin(angle - Math.PI / 6)
          );
          this.ctx.moveTo(endPos.x, endPos.y);
          this.ctx.lineTo(
            endPos.x - headLen * Math.cos(angle + Math.PI / 6),
            endPos.y - headLen * Math.sin(angle + Math.PI / 6)
          );
          this.ctx.stroke();
          break;
        }
      }
    },

    getAnnotatedImage(quality = 0.7) {
      return this.canvas.toDataURL('image/jpeg', quality);
    },

    bindEvents() {
      // Mouse events
      this.canvas.addEventListener('mousedown', (e) => this.onStart(e));
      this.canvas.addEventListener('mousemove', (e) => this.onMove(e));
      this.canvas.addEventListener('mouseup', (e) => this.onEnd(e));
      this.canvas.addEventListener('mouseleave', (e) => this.onEnd(e));
      // Touch events
      this.canvas.addEventListener('touchstart', (e) => this.onStart(e), { passive: false });
      this.canvas.addEventListener('touchmove', (e) => this.onMove(e), { passive: false });
      this.canvas.addEventListener('touchend', (e) => this.onEnd(e), { passive: false });
    }
  };

  // ============ UI CONTROLLER ============

  // State
  let currentPage = 'home';
  let currentType = 'recommend';
  let currentRating = 0;
  let currentPlatform = 'meituan';
  let currentImageData = null;
  let viewingRecordId = null;
  let confirmCallback = null;

  // DOM refs
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  // --- Navigation ---
  function switchPage(page) {
    currentPage = page;
    $$('.page').forEach(p => p.classList.remove('active'));
    $(`#page-${page}`).classList.add('active');
    $$('.nav-item').forEach(n => n.classList.remove('active'));
    $(`.nav-item[data-page="${page}"]`).classList.add('active');

    // Refresh page content
    if (page === 'home') renderHomePage();
    else if (page === 'blacklist') renderBlacklistPage();
    else if (page === 'recommend') renderRecommendPage();
    else if (page === 'stats') renderStatsPage();
  }

  // --- Bottom Sheet ---
  function openSheet(editRecord = null) {
    $('#sheet-overlay').classList.add('active');
    $('#sheet').classList.add('active');
    $('#fab').classList.add('open');
    document.body.style.overflow = 'hidden';

    if (editRecord) {
      // TODO: edit mode
    } else {
      resetForm();
    }
  }

  function closeSheet() {
    $('#sheet-overlay').classList.remove('active');
    $('#sheet').classList.remove('active');
    $('#fab').classList.remove('open');
    document.body.style.overflow = '';
  }

  function resetForm() {
    currentType = 'recommend';
    currentRating = 0;
    currentPlatform = 'meituan';
    currentImageData = null;

    $('#input-shop').value = '';
    $('#input-dish').value = '';
    $('#input-note').value = '';

    // Reset type toggle
    $$('.type-btn').forEach(b => b.classList.remove('active'));
    $('#type-recommend').classList.add('active');

    // Reset rating
    $$('#rating-stars .star').forEach(s => s.classList.remove('filled'));

    // Reset platform
    $$('.platform-btn').forEach(b => b.classList.remove('active'));
    $('#plat-meituan').classList.add('active');

    // Reset image
    $('#image-preview-container').style.display = 'none';
    $('#upload-area').style.display = '';

    // Reset annotation mode
    Annotator.setEnabled(false);
    $$('.ocr-trigger-btn').forEach(b => b.style.display = 'none');

    // Reset submit button
    updateSubmitButton();
  }

  function updateSubmitButton() {
    const btn = $('#btn-save');
    if (currentType === 'blacklist') {
      btn.className = 'btn-submit blacklist-submit';
      btn.textContent = '📝 记为踩坑笔记';
    } else {
      btn.className = 'btn-submit recommend-submit';
      btn.textContent = '⭐ 推荐好店';
    }
  }

  // --- Toast ---
  function showToast(msg, type = 'success') {
    const toast = $('#toast');
    toast.textContent = msg;
    toast.className = `toast ${type}-toast active`;
    setTimeout(() => toast.classList.remove('active'), 2200);
  }

  // --- Confirm Dialog ---
  function showConfirm(text, callback) {
    $('#confirm-text').textContent = text;
    $('#confirm-overlay').classList.add('active');
    confirmCallback = callback;
  }

  function closeConfirm() {
    $('#confirm-overlay').classList.remove('active');
    confirmCallback = null;
  }

  // --- Detail Modal ---
  function openDetail(record) {
    viewingRecordId = record.id;

    if (record.photo) {
      $('#detail-image').src = record.photo;
      $('#detail-image').style.display = 'block';
    } else {
      $('#detail-image').style.display = 'none';
    }

    $('#detail-shop').textContent = record.shopName;
    $('#detail-dish').textContent = record.dishName || '';

    // Badge
    const badgeContainer = $('#detail-badge-container');
    badgeContainer.innerHTML = '';
    const typeBadge = document.createElement('span');
    typeBadge.className = `badge ${record.type === 'blacklist' ? 'danger' : 'success'}`;
    typeBadge.textContent = record.type === 'blacklist' ? '📝 踩坑' : '⭐ 推荐';
    badgeContainer.appendChild(typeBadge);

    const platBadge = document.createElement('span');
    platBadge.className = 'badge platform';
    platBadge.textContent = platformLabel(record.platform);
    badgeContainer.appendChild(platBadge);

    // Rating
    const ratingEl = $('#detail-rating');
    ratingEl.innerHTML = '';
    if (record.rating) {
      for (let i = 1; i <= 5; i++) {
        const star = document.createElement('span');
        star.className = `star ${i <= record.rating ? 'filled' : ''}`;
        star.textContent = '★';
        ratingEl.appendChild(star);
      }
    }

    // Note
    if (record.note) {
      $('#detail-note').textContent = record.note;
      $('#detail-note').style.display = 'block';
    } else {
      $('#detail-note').style.display = 'none';
    }

    // Meta
    $('#detail-meta').textContent = formatDate(record.createdAt);

    $('#detail-overlay').classList.add('active');
    $('#detail-modal').classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function closeDetail() {
    $('#detail-overlay').classList.remove('active');
    $('#detail-modal').classList.remove('active');
    document.body.style.overflow = '';
    viewingRecordId = null;
  }

  // --- Utility ---
  function platformLabel(platform) {
    const labels = { meituan: '🟡 美团', eleme: '🔵 饿了么', other: '📱 其他' };
    return labels[platform] || platform;
  }

  function formatDate(iso) {
    const d = new Date(iso);
    const now = new Date();
    const diffMs = now - d;
    const diffMin = Math.floor(diffMs / 60000);
    const diffHr = Math.floor(diffMs / 3600000);
    const diffDay = Math.floor(diffMs / 86400000);
    if (diffMin < 1) return '刚刚';
    if (diffMin < 60) return `${diffMin}分钟前`;
    if (diffHr < 24) return `${diffHr}小时前`;
    if (diffDay < 7) return `${diffDay}天前`;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function createRecordCard(record, highlight = false) {
    const card = document.createElement('div');
    card.className = `record-card ${record.type}${highlight ? ' pulse' : ''}`;
    card.dataset.id = record.id;

    const stars = record.rating ? '★'.repeat(record.rating) + '☆'.repeat(5 - record.rating) : '';

    card.innerHTML = `
      <div class="card-header">
        ${record.photo
        ? `<img class="card-thumbnail" src="${record.photo}" alt="${record.shopName}" loading="lazy">`
        : `<div class="no-image-placeholder">${record.type === 'blacklist' ? '🚫' : '⭐'}</div>`
      }
        <div class="card-info">
          <div class="card-shop-name">
            ${record.shopName}
            <span class="badge ${record.type === 'blacklist' ? 'danger' : 'success'}">${record.type === 'blacklist' ? '踩坑' : '推荐'}</span>
          </div>
          ${record.dishName ? `<div class="card-dish-name">${record.dishName}</div>` : ''}
          ${record.note ? `<div class="card-note">${record.note}</div>` : ''}
          <div class="card-meta">
            ${stars ? `<span class="stars-text" style="color:var(--gold);font-size:0.75rem;">${stars}</span>` : ''}
            <span>${platformLabel(record.platform)}</span>
            <span>${formatDate(record.createdAt)}</span>
          </div>
        </div>
      </div>
    `;

    card.addEventListener('click', () => openDetail(record));
    return card;
  }

  // ============ PAGE RENDERERS ============

  function renderHomePage() {
    const all = getRecords(null, 'newest');
    const recent = all.slice(0, 10);
    const list = $('#home-records-list');
    const empty = $('#home-empty');
    const count = $('#home-count');

    list.innerHTML = '';
    if (recent.length === 0) {
      empty.style.display = 'block';
      count.textContent = '';
    } else {
      empty.style.display = 'none';
      count.textContent = `共 ${all.length} 条`;
      recent.forEach(r => list.appendChild(createRecordCard(r)));
    }
  }

  function renderBlacklistPage() {
    const sort = $('#blacklist-sort').value;
    const records = getRecords('blacklist', sort);
    const list = $('#blacklist-records');
    const empty = $('#blacklist-empty');
    const count = $('#blacklist-count');

    list.innerHTML = '';
    count.textContent = `共 ${records.length} 条笔记`;
    if (records.length === 0) {
      empty.style.display = 'block';
    } else {
      empty.style.display = 'none';
      records.forEach(r => list.appendChild(createRecordCard(r)));
    }
  }

  function renderRecommendPage() {
    const sort = $('#recommend-sort').value;
    const records = getRecords('recommend', sort);
    const list = $('#recommend-records');
    const empty = $('#recommend-empty');
    const count = $('#recommend-count');

    list.innerHTML = '';
    count.textContent = `共 ${records.length} 条推荐`;
    if (records.length === 0) {
      empty.style.display = 'block';
    } else {
      empty.style.display = 'none';
      records.forEach(r => list.appendChild(createRecordCard(r)));
    }
  }

  function renderStatsPage() {
    const all = loadRecords();
    const blacklist = all.filter(r => r.type === 'blacklist');
    const recommend = all.filter(r => r.type === 'recommend');

    $('#stat-total').textContent = all.length;
    $('#stat-blacklist').textContent = blacklist.length;
    $('#stat-recommend').textContent = recommend.length;

    // Ratio
    if (all.length > 0) {
      const ratio = Math.round((blacklist.length / all.length) * 100);
      $('#stat-ratio').textContent = ratio + '%';
      $('#ratio-bar').style.width = ratio + '%';
    } else {
      $('#stat-ratio').textContent = '-';
      $('#ratio-bar').style.width = '0%';
    }

    // Most blacklisted platform
    if (blacklist.length > 0) {
      const platforms = {};
      blacklist.forEach(r => {
        platforms[r.platform] = (platforms[r.platform] || 0) + 1;
      });
      const top = Object.entries(platforms).sort((a, b) => b[1] - a[1])[0];
      $('#most-platform-value').textContent = `${platformLabel(top[0])}（${top[1]}次）`;
    } else {
      $('#most-platform-value').textContent = '暂无数据';
    }

    // Recent activity
    if (all.length > 0) {
      const latest = all.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
      $('#recent-activity-value').textContent = `${latest.shopName} · ${formatDate(latest.createdAt)}`;
    } else {
      $('#recent-activity-value').textContent = '暂无';
    }
  }

  // ============ SEARCH ============
  function handleSearch() {
    const query = $('#search-input').value.trim();
    const alertEl = $('#search-alert');
    const resultsSection = $('#search-results');
    const resultsList = $('#search-results-list');
    const recentSection = $('#home-recent');

    if (!query) {
      alertEl.classList.remove('active');
      alertEl.innerHTML = '';
      resultsSection.style.display = 'none';
      recentSection.style.display = 'block';
      return;
    }

    const results = searchRecords(query);
    const blacklistResults = results.filter(r => r.type === 'blacklist');
    const recommendResults = results.filter(r => r.type === 'recommend');

    // Show alert
    if (blacklistResults.length > 0) {
      alertEl.className = 'search-alert danger-alert active';
      alertEl.innerHTML = `
        <div class="alert-icon">💡</div>
        <div class="alert-title">你之前标记过 ${blacklistResults.length} 条踩坑笔记</div>
        <div class="alert-desc">上次体验不太好，要不要换一家试试？</div>
      `;
    } else if (recommendResults.length > 0) {
      alertEl.className = 'search-alert success-alert active';
      alertEl.innerHTML = `
        <div class="alert-icon">👍</div>
        <div class="alert-title">找到 ${recommendResults.length} 条推荐记录</div>
        <div class="alert-desc">你之前觉得不错，可以放心点！</div>
      `;
    } else {
      alertEl.className = 'search-alert active';
      alertEl.style.background = 'var(--bg-glass)';
      alertEl.style.border = '1px solid var(--border)';
      alertEl.innerHTML = `
        <div class="alert-icon">🤔</div>
        <div class="alert-title">没有找到相关记录</div>
        <div class="alert-desc">这家店你还没有记录过</div>
      `;
    }

    // Show results
    if (results.length > 0) {
      recentSection.style.display = 'none';
      resultsSection.style.display = 'block';
      resultsList.innerHTML = '';
      results.forEach(r => {
        resultsList.appendChild(createRecordCard(r, r.type === 'blacklist'));
      });
    } else {
      resultsSection.style.display = 'none';
      recentSection.style.display = 'block';
    }
  }

  // ============ SAVE RECORD ============
  function handleSave() {
    const shopName = $('#input-shop').value.trim();
    if (!shopName) {
      showToast('请输入店铺名称！', 'danger');
      $('#input-shop').focus();
      return;
    }

    // Get annotated image if available
    let photo = null;
    if (currentImageData) {
      photo = currentImageData;
    }

    const record = {
      shopName,
      dishName: $('#input-dish').value.trim(),
      type: currentType,
      rating: currentRating,
      platform: currentPlatform,
      note: $('#input-note').value.trim(),
      photo
    };

    addRecord(record);
    closeSheet();
    showToast(currentType === 'blacklist' ? '📝 已记录踩坑笔记' : '⭐ 已加入宝藏好店！');

    // Refresh current page
    switchPage(currentPage);
  }

  // ============ EXPORT / IMPORT ============
  function exportData() {
    const records = loadRecords();
    if (records.length === 0) {
      showToast('没有数据可导出', 'danger');
      return;
    }
    const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `外卖避雷_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('📤 数据已导出');
  }

  function importData(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (!Array.isArray(data)) throw new Error();
        const existing = loadRecords();
        const existingIds = new Set(existing.map(r => r.id));
        let imported = 0;
        data.forEach(r => {
          if (!existingIds.has(r.id) && r.shopName) {
            existing.push(r);
            imported++;
          }
        });
        saveRecords(existing);
        showToast(`📥 成功导入 ${imported} 条记录`);
        switchPage(currentPage);
      } catch {
        showToast('导入失败，文件格式错误', 'danger');
      }
    };
    reader.readAsText(file);
  }

  // ============ EVENT BINDINGS ============
  function init() {
    // Init annotator
    Annotator.init($('#fs-canvas'));

    // Navigation
    $$('.nav-item').forEach(item => {
      item.addEventListener('click', () => switchPage(item.dataset.page));
    });

    // FAB
    $('#fab').addEventListener('click', () => {
      if ($('#sheet').classList.contains('active')) {
        closeSheet();
      } else {
        openSheet();
      }
    });

    // Sheet overlay close
    $('#sheet-overlay').addEventListener('click', closeSheet);
    $('#btn-close-sheet').addEventListener('click', closeSheet);

    // Type toggle
    $$('.type-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('.type-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentType = btn.dataset.type;
        updateSubmitButton();
      });
    });

    // Rating stars
    $$('#rating-stars .star').forEach(star => {
      star.addEventListener('click', () => {
        const val = parseInt(star.dataset.star);
        currentRating = val;
        $$('#rating-stars .star').forEach(s => {
          s.classList.toggle('filled', parseInt(s.dataset.star) <= val);
        });
      });
    });

    // Platform
    $$('.platform-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('.platform-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentPlatform = btn.dataset.platform;
      });
    });

    // Image upload
    const uploadArea = $('#upload-area');
    const imageInput = $('#image-input');

    uploadArea.addEventListener('click', () => imageInput.click());

    uploadArea.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadArea.classList.add('dragover');
    });
    uploadArea.addEventListener('dragleave', () => {
      uploadArea.classList.remove('dragover');
    });
    uploadArea.addEventListener('drop', (e) => {
      e.preventDefault();
      uploadArea.classList.remove('dragover');
      if (e.dataTransfer.files.length > 0) {
        handleImageUpload(e.dataTransfer.files[0]);
      }
    });

    imageInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        handleImageUpload(e.target.files[0]);
      }
    });

    async function handleImageUpload(file) {
      if (!file.type.startsWith('image/')) {
        showToast('请上传图片文件', 'danger');
        return;
      }
      const compressed = await compressImage(file, 800, 0.7);
      currentImageData = compressed;
      uploadArea.style.display = 'none';
      $('#image-preview-container').style.display = 'block';
      $('#form-preview-img').src = compressed;
      
      $$('.ocr-trigger-btn').forEach(b => b.style.display = 'inline-block');
      
      await Annotator.loadImage(compressed);
    }

    // --- CROP OCR ---
    Annotator.onCropDone = async (rect) => {
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = rect.w;
      tempCanvas.height = rect.h;
      const ctx = tempCanvas.getContext('2d');
      ctx.drawImage(Annotator.canvas, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
      const croppedDataUrl = tempCanvas.toDataURL('image/jpeg', 0.9);
      
      showToast('正在识别选中区域...', 'success');
      
      try {
        if (typeof Tesseract === 'undefined') throw new Error('OCR uninitialized');
        const worker = await Tesseract.createWorker('chi_sim');
        const { data: { text } } = await worker.recognize(croppedDataUrl);
        await worker.terminate();
        
        const result = text.replace(/[\r\n\s]+/g, '');
        if (result) {
          if (Annotator.targetInput) {
            $(Annotator.targetInput).value = result;
          }
          showToast('识别成功: ' + result);
        } else {
          showToast('未能识别文字', 'danger');
        }
      } catch (e) {
        showToast('OCR识别失败', 'danger');
      }
      
      $('#fs-annotator').classList.remove('active');
      document.body.style.overflow = '';
      Annotator.setEnabled(false);
    };

    // Annotation toggle
    $('#btn-annotate-fullscreen').addEventListener('click', () => {
      $('#fs-annotator').classList.add('active');
      document.body.style.overflow = 'hidden';
      $('#fs-title').textContent = '图片标注';
      $('#fs-toolbar').style.display = 'flex';
      Annotator.setEnabled(true);
      Annotator.tool = 'scroll';
      $$('.fs-toolbar .tool-btn').forEach(b => b.classList.remove('active'));
      $('.fs-toolbar .tool-btn[data-tool="scroll"]').classList.add('active');
    });
    
    $$('.ocr-trigger-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        $('#fs-annotator').classList.add('active');
        document.body.style.overflow = 'hidden';
        $('#fs-title').textContent = '拖拉框选对应的文字';
        $('#fs-toolbar').style.display = 'none';
        Annotator.setEnabled(true);
        Annotator.tool = 'crop';
        Annotator.targetInput = '#' + btn.dataset.target;
      });
    });

    $('#btn-fs-cancel').addEventListener('click', () => {
      $('#fs-annotator').classList.remove('active');
      document.body.style.overflow = '';
      Annotator.clearAnnotations();
      Annotator.setEnabled(false);
    });

    $('#btn-fs-done').addEventListener('click', () => {
      $('#fs-annotator').classList.remove('active');
      document.body.style.overflow = '';
      const annotated = Annotator.getAnnotatedImage(0.6);
      currentImageData = annotated;
      $('#form-preview-img').src = annotated;
      Annotator.setEnabled(false);
    });

    // Reupload
    $('#btn-reupload').addEventListener('click', () => {
      currentImageData = null;
      $('#image-preview-container').style.display = 'none';
      uploadArea.style.display = '';
      imageInput.value = '';
      $$('.ocr-trigger-btn').forEach(b => b.style.display = 'none');
    });

    // Annotation toolbar
    $$('.fs-toolbar .tool-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tool = btn.dataset.tool;
        if (tool === 'undo') {
          Annotator.undo();
          return;
        }
        $$('.fs-toolbar .tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        Annotator.tool = tool;
      });
    });

    // Color dots
    $$('.color-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        $$('.color-dot').forEach(d => d.classList.remove('active'));
        dot.classList.add('active');
        Annotator.color = dot.dataset.color;
      });
    });

    // Save
    $('#btn-save').addEventListener('click', handleSave);

    // Search
    let searchTimer;
    $('#search-input').addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(handleSearch, 200);
    });

    // Sort
    $('#blacklist-sort').addEventListener('change', renderBlacklistPage);
    $('#recommend-sort').addEventListener('change', renderRecommendPage);

    // Detail modal
    $('#detail-overlay').addEventListener('click', closeDetail);
    $('#btn-detail-close').addEventListener('click', closeDetail);
    $('#btn-detail-delete').addEventListener('click', () => {
      showConfirm('确定要删除这条记录吗？', () => {
        deleteRecord(viewingRecordId);
        closeDetail();
        showToast('已删除');
        switchPage(currentPage);
      });
    });

    // Confirm dialog
    $('#btn-confirm-cancel').addEventListener('click', closeConfirm);
    $('#btn-confirm-ok').addEventListener('click', () => {
      if (confirmCallback) confirmCallback();
      closeConfirm();
    });

    // Export / Import
    $('#btn-export').addEventListener('click', exportData);
    $('#btn-import').addEventListener('click', () => $('#import-file').click());
    $('#import-file').addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        importData(e.target.files[0]);
        e.target.value = '';
      }
    });

    // Initial render
    renderHomePage();
  }

  // ============ BOOT ============
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
