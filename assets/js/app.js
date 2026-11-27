/* ============================================================
   ReviewHub — 渲染逻辑
   数据源：data/items.json
   综合分 = Σ(维度分 × 权重) / Σ(权重)，前端实时计算
   ============================================================ */

const DATA_URL = 'data/items.json';
const COMPARE_LIMIT = 3;

const state = {
  data: null,
  dims: [],
  items: [],
  query: '',
  category: '全部',
  sort: 'score',
  picked: new Set(),
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ---------- 工具函数 ---------- */

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 加权综合分，返回 0–100 */
function overallScore(item) {
  const dims = state.dims;
  const totalW = dims.reduce((s, d) => s + (Number(d.weight) || 0), 0) || 1;
  const sum = dims.reduce((s, d) => s + (Number(item.scores?.[d.key]) || 0) * (Number(d.weight) || 0), 0);
  return Math.round((sum / totalW) * 10) / 10;
}

const toTen = (v) => (v / 10).toFixed(1);

function scoreColor(v) {
  if (v >= 85) return 'var(--good)';
  if (v >= 72) return 'var(--brand)';
  if (v >= 60) return 'var(--warn)';
  return 'var(--danger)';
}

function priceText(p) {
  if (!p) return '—';
  const sym = p.currency === 'USD' ? '$' : p.currency === 'EUR' ? '€' : '¥';
  if (!p.from) return p.unit || '免费';
  return `${sym}${p.from}<span>${esc(p.unit || '')}</span>`;
}

const dateText = (d) => (d ? d.replace(/-/g, '/') : '—');

/* ---------- 雷达图 ---------- */

function radarSVG(item) {
  const size = 250, cx = size / 2, cy = size / 2, R = 86;
  const dims = state.dims;
  const n = dims.length;
  const ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i, ratio) => [cx + Math.cos(ang(i)) * R * ratio, cy + Math.sin(ang(i)) * R * ratio];

  let rings = '';
  [0.25, 0.5, 0.75, 1].forEach((r) => {
    const pts = dims.map((_, i) => pt(i, r).map((v) => v.toFixed(1)).join(',')).join(' ');
    rings += `<polygon points="${pts}" fill="none" stroke="var(--border)" stroke-width="1"/>`;
  });

  let axes = '';
  dims.forEach((_, i) => {
    const [x, y] = pt(i, 1);
    axes += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-width="1"/>`;
  });

  const dataPts = dims
    .map((d, i) => pt(i, Math.max(2, (Number(item.scores?.[d.key]) || 0)) / 100).map((v) => v.toFixed(1)).join(','))
    .join(' ');

  let labels = '';
  dims.forEach((d, i) => {
    const [lx, ly] = pt(i, 1.29);
    const c = Math.cos(ang(i));
    const anchor = c > 0.3 ? 'start' : c < -0.3 ? 'end' : 'middle';
    labels += `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}">${esc(d.label)}</text>`;
  });

  return `<svg class="radar" viewBox="0 0 ${size} ${size}" width="248" height="248" role="img" aria-label="评分雷达图">
    ${rings}${axes}
    <polygon points="${dataPts}" fill="var(--brand)" fill-opacity=".18" stroke="var(--brand)" stroke-width="2" stroke-linejoin="round"/>
    ${dims
      .map((d, i) => {
        const [x, y] = pt(i, Math.max(2, (Number(item.scores?.[d.key]) || 0)) / 100);
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="var(--brand)"/>`;
      })
      .join('')}
    ${labels}
  </svg>`;
}

/* ---------- 头部 / 统计 ---------- */

function renderHead() {
  const { meta, items } = state.data;
  document.title = `${meta.siteName} · 数据驱动测评台`;
  $('#brandName').textContent = meta.siteName;
  $('#footerBrand').textContent = meta.siteName;
  $('#footerUpdated').textContent = `更新于 ${dateText(meta.updatedAt)}`;
  $('#heroEyebrow').textContent = meta.eyebrow || '独立测评';
  $('#heroTitle').textContent = meta.title || '';
  $('#heroLede').textContent = meta.lede || '';
  $('#methodText').textContent = meta.methodText || '';
  $('#aboutText').textContent = meta.aboutText || '';

  const avg = items.length ? items.reduce((s, it) => s + overallScore(it), 0) / items.length : 0;
  const recCount = items.filter((it) => it.status === 'recommended').length;

  const stats = [
    { v: items.length, l: '收录条目' },
    { v: toTen(avg), l: '平均综合分' },
    { v: recCount, l: '推荐条目' },
    { v: state.dims.length, l: '评分维度' },
  ];
  $('#stats').innerHTML = stats
    .map((s) => `<div class="stat"><b>${esc(s.v)}</b><span>${esc(s.l)}</span></div>`)
    .join('');

  // 方法区
  const totalW = state.dims.reduce((s, d) => s + Number(d.weight || 0), 0) || 1;
  $('#methodDims').innerHTML = state.dims
    .map(
      (d) => `<div class="dim-card">
        <span class="dim-name">${esc(d.label)}</span>
        <div class="bar"><i style="width:${((Number(d.weight) / totalW) * 100).toFixed(1)}%"></i></div>
        <span class="dim-w">${(Number(d.weight) * 100).toFixed(0)}%</span>
      </div>`
    )
    .join('');
}

/* ---------- 分类 chips ---------- */

function renderChips() {
  const counts = new Map();
  state.items.forEach((it) => counts.set(it.category || '未分类', (counts.get(it.category || '未分类') || 0) + 1));
  const cats = ['全部', ...Array.from(counts.keys())];

  $('#categoryChips').innerHTML = cats
    .map((c) => {
      const n = c === '全部' ? state.items.length : counts.get(c);
      return `<button class="chip" type="button" role="tab" data-cat="${esc(c)}"
        aria-selected="${c === state.category}">${esc(c)}<span class="count">${n}</span></button>`;
    })
    .join('');
}

/* ---------- 过滤 / 排序 ---------- */

function visibleItems() {
  const q = state.query.trim().toLowerCase();
  let list = state.items.filter((it) => {
    if (state.category !== '全部' && (it.category || '未分类') !== state.category) return false;
    if (!q) return true;
    const hay = [it.name, it.vendor, it.summary, it.category, ...(it.tags || []), ...(it.regions || [])]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const by = state.sort;
  list = list.slice().sort((a, b) => {
    if (by === 'score') return overallScore(b) - overallScore(a);
    if (by === 'updated') return String(b.testedAt || '').localeCompare(String(a.testedAt || ''));
    if (by === 'price') return (a.pricing?.from ?? 0) - (b.pricing?.from ?? 0);
    if (by === 'name') return String(a.name).localeCompare(String(b.name), 'zh');
    return 0;
  });
  return list;
}

/* ---------- 卡片 ---------- */

function cardHTML(item, idx) {
  const ov = overallScore(item);
  const badge =
    item.status === 'recommended'
      ? '<span class="badge badge-rec">推荐</span>'
      : item.status === 'watch'
      ? '<span class="badge badge-watch">观察</span>'
      : '';
  const bars = state.dims.slice(0, 3)
    .map((d) => {
      const v = Number(item.scores?.[d.key]) || 0;
      return `<div class="bar-row"><span>${esc(d.label)}</span><div class="bar"><i style="width:${v}%"></i></div><b>${v}</b></div>`;
    })
    .join('');
  const tags = (item.tags || []).slice(0, 3)
    .map((t) => `<span class="tag">${esc(t)}</span>`)
    .join('');
  const picked = state.picked.has(item.id);

  return `<article class="card${picked ? ' is-picked' : ''}" tabindex="0" role="button"
      data-id="${esc(item.id)}" style="animation-delay:${Math.min(idx * 22, 260)}ms"
      aria-label="${esc(item.name)}，综合分 ${toTen(ov)}">
    <button class="pick" type="button" data-pick="${esc(item.id)}" aria-label="加入对比" aria-pressed="${picked}">
      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg>
    </button>
    <div class="card-head">
      <span class="logo" style="--logo-c:${esc(item.logoColor || 'var(--brand)')}">${esc(item.logoText || item.name.slice(0, 2))}</span>
      <div class="card-titles">
        <h3>${esc(item.name)}</h3>
        <p class="sub">${esc(item.vendor || '')} · ${esc(item.category || '未分类')}</p>
      </div>
      ${badge}
    </div>
    <p class="card-summary">${esc(item.summary || '')}</p>
    <div class="card-metrics">
      <div class="score-ring" style="--p:${ov};--ring-c:${scoreColor(ov)}">
        <div class="ring-in"><b>${toTen(ov)}</b><i>/10</i></div>
      </div>
      <div class="bars">${bars}</div>
    </div>
    <div class="card-foot">
      <div class="tags">${tags}</div>
      <div class="price">${priceText(item.pricing)}</div>
    </div>
  </article>`;
}

let hasRenderedOnce = false;

function renderGrid() {
  const list = visibleItems();
  const gridEl = $('#grid');
  gridEl.innerHTML = list.map((it, i) => cardHTML(it, i)).join('');
  gridEl.dataset.anim = hasRenderedOnce ? 'off' : 'on';
  hasRenderedOnce = true;
  $('#empty').hidden = list.length > 0;

  const total = state.items.length;
  $('#resultCount').textContent =
    list.length === total ? `共 ${total} 条` : `显示 ${list.length} / ${total} 条`;
  $('#clearFilters').hidden = !(state.query || state.category !== '全部');
}

/* ---------- 详情抽屉 ---------- */

function openDrawer(id) {
  const item = state.items.find((it) => it.id === id);
  if (!item) return;

  const ov = overallScore(item);
  const dimLines = state.dims
    .map((d) => {
      const v = Number(item.scores?.[d.key]) || 0;
      return `<div class="dim-line"><span>${esc(d.label)}</span><div class="bar"><i style="width:${v}%"></i></div><b>${v}</b></div>`;
    })
    .join('');

  const pros = (item.pros || []).map((p) => `<li>${esc(p)}</li>`).join('');
  const cons = (item.cons || []).map((p) => `<li>${esc(p)}</li>`).join('');
  const tags = (item.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  const picked = state.picked.has(item.id);

  $('#drawerInner').innerHTML = `
    <div class="drawer-top">
      <span class="logo" style="--logo-c:${esc(item.logoColor || 'var(--brand)')}">${esc(item.logoText || item.name.slice(0, 2))}</span>
      <div>
        <h2>${esc(item.name)}</h2>
        <p class="sub">${esc(item.vendor || '')} · ${esc(item.category || '未分类')}</p>
      </div>
      <button class="icon-btn drawer-close" id="drawerClose" type="button" aria-label="关闭">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </div>

    <p class="card-summary" style="display:block;-webkit-line-clamp:unset;min-height:0;margin-bottom:16px">${esc(item.summary || '')}</p>

    <div class="drawer-hero">
      <div class="score-ring" style="--p:${ov};--ring-c:${scoreColor(ov)}">
        <div class="ring-in"><b>${toTen(ov)}</b><i>/10</i></div>
      </div>
      <div class="drawer-meta">
        <span>起步价 &nbsp;<b>${priceText(item.pricing).replace(/<span>.*<\/span>/, '')}</b></span>
        <span>测评时间 &nbsp;<b>${dateText(item.testedAt)}</b></span>
        <span>覆盖地区 &nbsp;<b>${esc((item.regions || []).join('、') || '—')}</b></span>
      </div>
    </div>

    <div class="dsec">
      <h4>评分维度</h4>
      <div class="dim-list">${dimLines}</div>
    </div>

    <div class="dsec">
      <h4>能力分布</h4>
      <div class="radar-wrap">${radarSVG(item)}</div>
    </div>

    <div class="dsec">
      <h4>优点与不足</h4>
      <div class="pc-grid">
        <div class="pc-col pc-pro"><h5>优点</h5><ul>${pros || '<li>—</li>'}</ul></div>
        <div class="pc-col pc-con"><h5>不足</h5><ul>${cons || '<li>—</li>'}</ul></div>
      </div>
    </div>

    ${item.note ? `<div class="dsec"><h4>测评备注</h4><div class="note-box">${esc(item.note)}</div></div>` : ''}

    <div class="dsec">
      <h4>标签</h4>
      <div class="tags">${tags || '<span class="tag">—</span>'}</div>
    </div>

    <div class="drawer-foot">
      <a class="btn btn-primary" href="${esc(item.url || '#')}" target="_blank" rel="noopener noreferrer">访问官网 ↗</a>
      <button class="btn btn-outline" type="button" data-pick="${esc(item.id)}" ${picked ? 'disabled' : ''}>
        ${picked ? '已在对比中' : '加入对比'}
      </button>
    </div>`;

  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#overlay').hidden = false;
  document.body.style.overflow = 'hidden';
  $('#drawer').scrollTop = 0;
}

function closeDrawer() {
  $('#drawer').classList.remove('open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  $('#overlay').hidden = true;
  if ($('#modal').hidden) document.body.style.overflow = '';
}

/* ---------- 对比 ---------- */

function renderCompareBar() {
  const bar = $('#compareBar');
  const ids = Array.from(state.picked);
  bar.hidden = ids.length === 0;
  document.body.style.paddingBottom = ids.length ? '74px' : '';

  const slots = ids
    .map((id) => {
      const it = state.items.find((x) => x.id === id);
      if (!it) return '';
      return `<span class="slot">
        <span class="logo" style="--logo-c:${esc(it.logoColor || 'var(--brand)')}">${esc(it.logoText || it.name.slice(0, 2))}</span>
        ${esc(it.name)}
        <button type="button" data-unpick="${esc(id)}" aria-label="移出对比">
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </span>`;
    })
    .join('');

  const emptyCount = Math.max(0, COMPARE_LIMIT - ids.length);
  const empties = Array.from({ length: emptyCount })
    .map(() => '<span class="slot-empty">还能再加一项</span>')
    .join('');

  $('#compareSlots').innerHTML = slots + empties;
  $('#compareGo').disabled = ids.length < 2;
  $('#compareGo').textContent = ids.length < 2 ? '至少选 2 项' : `开始对比 (${ids.length})`;
}

function togglePick(id) {
  if (state.picked.has(id)) {
    state.picked.delete(id);
  } else {
    if (state.picked.size >= COMPARE_LIMIT) {
      toast(`最多同时对比 ${COMPARE_LIMIT} 项`);
      return;
    }
    state.picked.add(id);
  }
  renderGrid();
  renderCompareBar();
  const idFocus = id;
  const pickedNow = state.picked.has(idFocus);
  const drawerBtn = $('#drawerInner').querySelector(`[data-pick="${CSS.escape(idFocus)}"]`);
  if (drawerBtn && $('#drawer').classList.contains('open')) {
    drawerBtn.disabled = pickedNow;
    drawerBtn.textContent = pickedNow ? '已在对比中' : '加入对比';
  }
}

function openCompare() {
  const ids = Array.from(state.picked);
  if (ids.length < 2) return;
  const items = ids.map((id) => state.items.find((x) => x.id === id)).filter(Boolean);

  // 每行取最大值高亮；以「显示值」为准比较，避免两家都显示 8.6 却只有一家标最优
  const maxOf = (fn) => Math.max(...items.map(fn));
  const dispScore = (it) => Number(toTen(overallScore(it)));
  const overallMax = maxOf(dispScore);
  const dimMax = {};
  state.dims.forEach((d) => (dimMax[d.key] = maxOf((it) => Number(it.scores?.[d.key]) || 0)));
  const priceBest = Math.min(...items.map((it) => it.pricing?.from ?? Infinity));

  const head = `<tr><th>项目</th>${items
    .map(
      (it) => `<th><span class="cmp-name">
        <span class="logo" style="--logo-c:${esc(it.logoColor || 'var(--brand)')}">${esc(it.logoText || it.name.slice(0, 2))}</span>
        ${esc(it.name)}${dispScore(it) === overallMax ? '<span class="cmp-best-tag">最优</span>' : ''}
      </span></th>`
    )
    .join('')}</tr>`;

  const row = (label, fn) =>
    `<tr><th>${label}</th>${items.map((it) => `<td>${fn(it)}</td>`).join('')}</tr>`;

  const scoreRow = (label, key) =>
    row(label, (it) => {
      const v = Number(it.scores?.[key]) || 0;
      return `<span class="${v === dimMax[key] ? 'best' : ''}">${v}</span>`;
    });

  const html = `<table class="cmp-table">
    <thead>${head}</thead>
    <tbody>
      <tr><th>综合分</th>${items
        .map((it) => `<td><b class="${dispScore(it) === overallMax ? 'best' : ''}">${toTen(overallScore(it))}</b> / 10</td>`)
        .join('')}</tr>
      ${state.dims.map((d) => scoreRow(d.label, d.key)).join('')}
      ${row('起步价', (it) => {
        const v = it.pricing?.from ?? 0;
        return `<span class="${v === priceBest ? 'best' : ''}">${priceText(it.pricing)}</span>`;
      })}
      ${row('分类', (it) => esc(it.category || '—'))}
      ${row('覆盖地区', (it) => esc((it.regions || []).join('、') || '—'))}
      ${row('测评时间', (it) => dateText(it.testedAt))}
      ${row('主要优点', (it) => `<ul style="margin:0;padding-left:15px">${(it.pros || []).slice(0, 2).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`)}
      ${row('主要不足', (it) => `<ul style="margin:0;padding-left:15px">${(it.cons || []).slice(0, 2).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`)}
      ${row('官网', (it) => `<a class="link-btn" href="${esc(it.url || '#')}" target="_blank" rel="noopener noreferrer">打开 ↗</a>`)}
    </tbody>
  </table>`;

  $('#modalBody').innerHTML = html;
  $('#modal').hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeCompare() {
  $('#modal').hidden = true;
  if (!$('#drawer').classList.contains('open')) document.body.style.overflow = '';
}

/* ---------- Toast ---------- */

let toastTimer;
function toast(msg) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    Object.assign(el.style, {
      position: 'fixed', left: '50%', bottom: '92px', transform: 'translateX(-50%)',
      background: 'var(--text)', color: 'var(--bg)', padding: '9px 16px',
      borderRadius: '10px', fontSize: '13.5px', zIndex: '70',
      boxShadow: '0 8px 24px -8px rgba(0,0,0,.45)', transition: 'opacity .2s', opacity: '1',
    });
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.style.opacity = '0'; }, 1900);
}

/* ---------- 主题 ---------- */

function initTheme() {
  const saved = localStorage.getItem('rh-theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = saved || (prefersDark ? 'dark' : 'light');
}
function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('rh-theme', next);
}

/* ---------- 事件绑定 ---------- */

function bindEvents() {
  // 搜索
  let t;
  $('#searchInput').addEventListener('input', (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      state.query = e.target.value;
      renderGrid();
    }, 110);
  });

  // 排序
  $('#sortSelect').addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderGrid();
  });

  // 分类
  $('#categoryChips').addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    state.category = btn.dataset.cat;
    renderChips();
    renderGrid();
  });

  $('#clearFilters').addEventListener('click', () => {
    state.query = '';
    state.category = '全部';
    $('#searchInput').value = '';
    renderChips();
    renderGrid();
  });

  // 卡片交互（委托）
  $('#grid').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick]');
    if (pick) {
      e.stopPropagation();
      togglePick(pick.dataset.pick);
      return;
    }
    const card = e.target.closest('.card');
    if (card) openDrawer(card.dataset.id);
  });
  $('#grid').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('.card');
    if (card && e.target === card) {
      e.preventDefault();
      openDrawer(card.dataset.id);
    }
  });

  // 抽屉内交互
  $('#drawerInner').addEventListener('click', (e) => {
    if (e.target.closest('#drawerClose')) return closeDrawer();
    const pick = e.target.closest('[data-pick]');
    if (pick) togglePick(pick.dataset.pick);
  });

  $('#overlay').addEventListener('click', closeDrawer);

  // 对比栏
  $('#compareBar').addEventListener('click', (e) => {
    const un = e.target.closest('[data-unpick]');
    if (un) return togglePick(un.dataset.unpick);
    if (e.target.closest('#compareClear')) {
      state.picked.clear();
      renderGrid();
      renderCompareBar();
      return;
    }
    if (e.target.closest('#compareGo')) openCompare();
  });

  $('#modalClose').addEventListener('click', closeCompare);
  $('#modal').addEventListener('click', (e) => {
    if (e.target === $('#modal')) closeCompare();
  });

  // 主题
  $('#themeToggle').addEventListener('click', toggleTheme);

  // 键盘
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('#modal').hidden) closeCompare();
      else if ($('#drawer').classList.contains('open')) closeDrawer();
    }
  });
}

/* ---------- 启动 ---------- */

async function boot() {
  initTheme();
  try {
    const res = await fetch(DATA_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    state.data = data;
    state.dims = (data.dimensions || []).filter((d) => d && d.key);
    state.items = (data.items || []).filter((it) => it && it.id);

    renderHead();
    renderChips();
    renderGrid();
    renderCompareBar();
    bindEvents();
  } catch (err) {
    console.error(err);
    $('#grid').innerHTML = `<div class="empty" style="grid-column:1/-1">
      <div class="empty-mark">!</div>
      <h3>数据加载失败</h3>
      <p>无法读取 <code>data/items.json</code>。如果你是在本地直接双击打开 HTML，浏览器会拦截 file:// 下的 fetch 请求——请用本地服务器访问，或直接部署到 Pages 后查看。</p>
      <p class="muted-sm" style="margin-top:8px">错误信息：${esc(err.message)}</p>
    </div>`;
  }
}

boot();
