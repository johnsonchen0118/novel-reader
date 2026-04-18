(function() {

interface Chapter {
  title: string;
  startIndex: number;
  endIndex: number;
}

interface Bookmark {
  chapterIndex: number;
  position: number;
  label: string;
  createdAt: number;
}

interface Novel {
  id: string;
  title: string;
  coverPath: string;
  filePath: string;
  chapters: Chapter[];
  bookmarks: Bookmark[];
  lastReadChapter: number;
  lastReadPosition: number;
}

let novel: Novel | null = null;
let currentChapter = 0;
let settings: any = {};
let chapterWordCounts: number[] = [];

// Track which chapters have been loaded
const loadedChapters = new Set<number>();
const loadingChapters = new Set<number>();

// Debounced novel save
let saveNovelTimer: any = null;
function saveNovelDebounced() {
  if (!novel) return;
  clearTimeout(saveNovelTimer);
  saveNovelTimer = setTimeout(() => {
    if (novel) api.updateNovel(novel);
  }, 1500);
}

// Content search state
let searchMatches: HTMLElement[] = [];
let searchActiveIndex = -1;

// DOM elements
const novelTitleEl = document.getElementById('novelTitle')!;
const readingContent = document.getElementById('readingContent')!;
const readingScroll = document.getElementById('readingScroll')!;
const tocList = document.getElementById('tocList')!;
const tocOverlay = document.getElementById('tocOverlay')!;
const tocFab = document.getElementById('tocFab')!;
const tocSearch = document.getElementById('tocSearch') as HTMLInputElement;
const tocCount = document.getElementById('tocCount')!;
const bookmarkPanel = document.getElementById('bookmarkPanel')!;
const bookmarkListEl = document.getElementById('bookmarkList')!;
const settingsOverlay = document.getElementById('settingsOverlay')!;
const settingsFab = document.getElementById('settingsFab')!;

// Settings controls
const fontSizeDisplay = document.getElementById('fontSizeDisplay')!;
const lineHeightRange = document.getElementById('lineHeightRange') as HTMLInputElement;
const lineHeightDisplay = document.getElementById('lineHeightDisplay')!;
const letterSpacingRange = document.getElementById('letterSpacingRange') as HTMLInputElement;
const letterSpacingDisplay = document.getElementById('letterSpacingDisplay')!;
const fontFamilySelect = document.getElementById('fontFamilySelect') as HTMLSelectElement;

function escapeHtml(str: string): string {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function setTheme(theme: string) {
  document.documentElement.setAttribute('data-theme', theme);
  settings.theme = theme;
  document.querySelectorAll('.theme-chip').forEach(chip => {
    chip.classList.toggle('active', (chip as HTMLElement).dataset.theme === theme);
  });
}

function applySettings() {
  const root = document.documentElement;
  const fontSize = settings.fontSize || 18;
  const lineHeight = settings.lineHeight || 2;
  const letterSpacing = settings.letterSpacing || 0.5;
  const fontColor = settings.fontColor || '';
  const bgColor = settings.bgColor || '';

  root.style.setProperty('--font-size', fontSize + 'px');
  root.style.setProperty('--line-height', String(lineHeight));
  root.style.setProperty('--letter-spacing', letterSpacing + 'px');

  if (fontColor) root.style.setProperty('--reader-text', fontColor);
  else root.style.removeProperty('--reader-text');
  if (bgColor) root.style.setProperty('--reader-bg', bgColor);
  else root.style.removeProperty('--reader-bg');

  const fontFamily = settings.fontFamily || '';
  if (fontFamily) root.style.setProperty('--reader-font-family', fontFamily);
  else root.style.removeProperty('--reader-font-family');
  fontFamilySelect.value = fontFamily;

  fontSizeDisplay.textContent = fontSize + 'px';
  lineHeightRange.value = String(lineHeight);
  lineHeightDisplay.textContent = lineHeight.toFixed(1);
  letterSpacingRange.value = String(letterSpacing);
  letterSpacingDisplay.textContent = letterSpacing + 'px';

  setTheme(settings.theme || 'light');

  document.querySelectorAll('.font-color').forEach(dot => {
    dot.classList.toggle('active', (dot as HTMLElement).dataset.color === fontColor);
  });
  document.querySelectorAll('.bg-color').forEach(dot => {
    dot.classList.toggle('active', (dot as HTMLElement).dataset.color === bgColor);
  });
}

function countWords(textLines: string[]): number {
  return textLines.reduce((sum, l) => sum + l.length, 0);
}

function formatWordCount(count: number): string {
  if (count >= 10000) return (count / 10000).toFixed(1) + '万字';
  if (count >= 1000) return (count / 1000).toFixed(1) + 'k字';
  return count + '字';
}

function clamp(n: number, a: number, b: number) { return Math.max(a, Math.min(b, n)); }

// Load a single chapter's content from main process
async function loadChapterContent(chapterIndex: number): Promise<void> {
  if (!novel || loadedChapters.has(chapterIndex) || loadingChapters.has(chapterIndex)) return;
  loadingChapters.add(chapterIndex);

  const ch = novel.chapters[chapterIndex];
  const skipFirst = novel.chapters.length > 1;

  try {
    const lines: string[] = await api.readChapterContent(novel.filePath, ch.startIndex, ch.endIndex, skipFirst);
    const el = document.getElementById('chapter-' + chapterIndex);
    if (!el) return;

    const bodyEl = el.querySelector('.chapter-body');
    if (!bodyEl) return;

    // Build HTML
    if (lines.length > 0) {
      const html = lines.map(l => `<p>${escapeHtml(l)}</p>`).join('');
      bodyEl.innerHTML = html;
    } else {
      bodyEl.innerHTML = '<p style="color:var(--md-on-surface-variant);">（本章无内容）</p>';
    }
    // Remove placeholder min-height now that real content is loaded
    (bodyEl as HTMLElement).style.minHeight = '';

    // Compute word count lazily
    chapterWordCounts[chapterIndex] = countWords(lines);

    loadedChapters.add(chapterIndex);
  } catch (e) {
    console.error('Failed to load chapter', chapterIndex, e);
  } finally {
    loadingChapters.delete(chapterIndex);
  }
}

// Load a batch of chapters
async function loadChaptersBatch(indices: number[]): Promise<void> {
  if (!novel) return;
  const toLoad = indices.filter(i => !loadedChapters.has(i) && !loadingChapters.has(i));
  if (toLoad.length === 0) return;

  toLoad.forEach(i => loadingChapters.add(i));
  const skipFirst = novel.chapters.length > 1;
  const chapterRanges = toLoad.map(i => ({
    startIndex: novel!.chapters[i].startIndex,
    endIndex: novel!.chapters[i].endIndex,
  }));

  try {
    const results: string[][] = await api.readChaptersBatch(novel.filePath, chapterRanges, skipFirst);
    for (let j = 0; j < toLoad.length; j++) {
      const idx = toLoad[j];
      const lines = results[j];
      const el = document.getElementById('chapter-' + idx);
      if (!el) continue;
      const bodyEl = el.querySelector('.chapter-body');
      if (!bodyEl) continue;

      if (lines.length > 0) {
        bodyEl.innerHTML = lines.map(l => `<p>${escapeHtml(l)}</p>`).join('');
      } else {
        bodyEl.innerHTML = '<p style="color:var(--md-on-surface-variant);">（本章无内容）</p>';
      }
      // Remove placeholder min-height now that real content is loaded
      (bodyEl as HTMLElement).style.minHeight = '';
      chapterWordCounts[idx] = countWords(lines);
      loadedChapters.add(idx);
    }
  } catch (e) {
    console.error('Failed to batch load chapters', e);
  } finally {
    toLoad.forEach(i => loadingChapters.delete(i));
  }
}

// IntersectionObserver for lazy loading
let chapterObserver: IntersectionObserver | null = null;

function setupLazyLoading() {
  if (chapterObserver) chapterObserver.disconnect();

  chapterObserver = new IntersectionObserver((entries) => {
    const toLoad: number[] = [];
    for (const entry of entries) {
      if (entry.isIntersecting) {
        const idx = parseInt((entry.target as HTMLElement).dataset.chapterIndex || '-1');
        if (idx >= 0 && !loadedChapters.has(idx) && !loadingChapters.has(idx)) {
          toLoad.push(idx);
          // Also preload neighbors
          if (idx > 0) toLoad.push(idx - 1);
          if (novel && idx < novel.chapters.length - 1) toLoad.push(idx + 1);
        }
      }
    }
    if (toLoad.length > 0) {
      const unique = [...new Set(toLoad)].filter(i => !loadedChapters.has(i) && !loadingChapters.has(i));
      if (unique.length > 0) loadChaptersBatch(unique);
    }
  }, {
    root: readingScroll,
    rootMargin: '800px 0px', // preload 800px ahead
  });

  // Observe all chapter sections
  document.querySelectorAll('.chapter-section').forEach(el => {
    chapterObserver!.observe(el);
  });
}

async function goToChapter(idx: number) {
  if (!novel) return;
  idx = clamp(idx, 0, novel.chapters.length - 1);

  // Load target chapter and neighbors to stabilize layout
  const toLoad: number[] = [];
  for (let i = Math.max(0, idx - 1); i <= Math.min(novel.chapters.length - 1, idx + 2); i++) {
    toLoad.push(i);
  }
  await loadChaptersBatch(toLoad);

  const target = document.getElementById('chapter-' + idx);
  if (target) {
    // Use direct offsetTop instead of scrollIntoView to avoid smooth-scroll drift
    readingScroll.style.scrollBehavior = 'auto';
    readingScroll.scrollTop = target.offsetTop;
    // Re-calibrate after a frame in case layout shifted
    requestAnimationFrame(() => {
      readingScroll.scrollTop = target.offsetTop;
      readingScroll.style.scrollBehavior = '';
    });
    currentChapter = idx;
    novel.lastReadChapter = idx;
    novel.lastReadPosition = readingScroll.scrollTop;
    await api.updateNovel(novel);
    updateNavFabs();
    updateChapterIndicator();
    updateGlobalProgress();
  }
}

function updateNavFabs() {
  const prevBtn = document.getElementById('prevChapterFab') as HTMLButtonElement | null;
  const nextBtn = document.getElementById('nextChapterFab') as HTMLButtonElement | null;
  if (!novel || !prevBtn || !nextBtn) return;
  prevBtn.classList.toggle('disabled', currentChapter <= 0);
  nextBtn.classList.toggle('disabled', currentChapter >= novel.chapters.length - 1);
}

let chapterIndicatorTimer: any = null;
function updateChapterIndicator() {
  const el = document.getElementById('chapterIndicator');
  if (!el || !novel) return;
  const title = novel.chapters[currentChapter]?.title || `第${currentChapter + 1}章`;
  el.textContent = `${currentChapter + 1} / ${novel.chapters.length} · ${title}`;
  el.style.opacity = '1';
  clearTimeout(chapterIndicatorTimer);
  chapterIndicatorTimer = setTimeout(() => { el.style.opacity = '0'; }, 1800);
}

// ===== Global Progress Bar =====
let isProgressDragging = false;

function updateGlobalProgress() {
  const track = document.getElementById('progressTrack');
  const handle = document.getElementById('progressHandle');
  const pctLabel = document.getElementById('progressPct');
  if (!track || !handle || !pctLabel) return;

  const maxScroll = readingScroll.scrollHeight - readingScroll.clientHeight;
  if (maxScroll <= 0) {
    handle.style.top = '0px';
    pctLabel.textContent = '0%';
    return;
  }
  const ratio = readingScroll.scrollTop / maxScroll;
  const trackHeight = track.clientHeight - handle.clientHeight;
  handle.style.top = (ratio * trackHeight) + 'px';
  pctLabel.textContent = Math.round(ratio * 100) + '%';
}

function setupGlobalProgress() {
  const track = document.getElementById('progressTrack');
  const handle = document.getElementById('progressHandle');
  const tooltip = document.getElementById('progressTooltip');
  if (!track || !handle || !tooltip) return;

  function getChapterAtRatio(ratio: number): string {
    if (!novel) return '';
    const targetScroll = ratio * (readingScroll.scrollHeight - readingScroll.clientHeight);
    // Find which chapter element is at this scroll position
    for (let i = novel.chapters.length - 1; i >= 0; i--) {
      const el = document.getElementById('chapter-' + i);
      if (el && el.offsetTop <= targetScroll + 100) {
        return `${i + 1}/${novel.chapters.length} · ${novel.chapters[i].title}`;
      }
    }
    return '';
  }

  function applyDrag(clientY: number) {
    const trackRect = track!.getBoundingClientRect();
    const handleHeight = handle!.clientHeight;
    const usableHeight = trackRect.height - handleHeight;
    const relY = clientY - trackRect.top - handleHeight / 2;
    const ratio = clamp(relY / usableHeight, 0, 1);

    const maxScroll = readingScroll.scrollHeight - readingScroll.clientHeight;
    readingScroll.style.scrollBehavior = 'auto';
    readingScroll.scrollTop = ratio * maxScroll;
    readingScroll.style.scrollBehavior = '';
    updateGlobalProgress();

    // Show tooltip
    const chapterInfo = getChapterAtRatio(ratio);
    if (chapterInfo) {
      tooltip!.textContent = chapterInfo;
      tooltip!.style.opacity = '1';
      tooltip!.style.top = handle!.style.top;
    }
  }

  // Click on track to jump
  track.addEventListener('mousedown', (e: MouseEvent) => {
    if (e.target === handle) return;
    applyDrag(e.clientY);
  });

  // Drag handle
  handle.addEventListener('mousedown', (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    isProgressDragging = true;
    handle.classList.add('dragging');

    const onMove = (ev: MouseEvent) => {
      if (!isProgressDragging) return;
      applyDrag(ev.clientY);
    };

    const onUp = () => {
      isProgressDragging = false;
      handle.classList.remove('dragging');
      tooltip!.style.opacity = '0';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      // Preload chapters around current position
      updateCurrentChapter();
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
}

async function init() {
  const params = new URLSearchParams(window.location.search);
  const novelId = params.get('id');
  if (!novelId) { window.location.href = 'index.html'; return; }

  const data = await api.loadData();
  settings = data.settings || {};
  const novels: Novel[] = data.novels || [];
  novel = novels.find(n => n.id === novelId) || null;

  if (!novel) { alert('小说不存在'); window.location.href = 'index.html'; return; }

  applySettings();
  novelTitleEl.textContent = novel.title;

  readingContent.innerHTML = '<div class="loading-text">正在加载内容...</div>';

  // Re-parse chapters from main process (uses cached file)
  let content: string;
  try {
    content = await api.readNovelFile(novel.filePath);
  } catch (err: any) {
    readingContent.innerHTML = `<div class="loading-text">读取文件出错: ${err.message}</div>`;
    return;
  }

  if (!content || content.length === 0) {
    readingContent.innerHTML = `<div class="loading-text">无法读取文件内容，请检查文件路径：<br>${escapeHtml(novel.filePath)}</div>`;
    return;
  }

  let freshChapters: Chapter[];
  try {
    freshChapters = await api.parseChapters(content);
  } catch {
    freshChapters = [];
  }

  if (freshChapters.length > 0) {
    novel.chapters = freshChapters;
    await api.updateNovel(novel);
  }

  if (!novel.chapters || novel.chapters.length === 0) {
    const lineCount = content.split('\n').length;
    novel.chapters = [{ title: '全文', startIndex: 0, endIndex: lineCount - 1 }];
    await api.updateNovel(novel);
  }

  // Initialize word counts array (will be filled lazily)
  chapterWordCounts = new Array(novel.chapters.length).fill(0);
  tocCount.textContent = novel.chapters.length + ' 章';

  // Render placeholder skeleton for all chapters
  renderPlaceholders();

  // Setup lazy loading observer
  setupLazyLoading();

  // Setup global progress bar
  setupGlobalProgress();

  // Load initial chapters around last read position
  currentChapter = novel.lastReadChapter || 0;
  const initialBatch: number[] = [];
  for (let i = Math.max(0, currentChapter - 1); i <= Math.min(novel.chapters.length - 1, currentChapter + 3); i++) {
    initialBatch.push(i);
  }
  await loadChaptersBatch(initialBatch);

  // Scroll to last read position
  setTimeout(() => {
    if (novel!.lastReadPosition > 0) {
      readingScroll.scrollTop = novel!.lastReadPosition;
    } else {
      const target = document.getElementById('chapter-' + currentChapter);
      if (target) target.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
    updateNavFabs();
    updateChapterIndicator();
    updateGlobalProgress();
  }, 100);

  readingScroll.addEventListener('scroll', onReadingScroll);
}

function renderPlaceholders() {
  if (!novel) return;
  const chapters = novel.chapters;
  const htmlParts: string[] = [];

  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    htmlParts.push(`<div class="chapter-section" id="chapter-${i}" data-chapter-index="${i}">`);
    if (chapters.length > 1) {
      htmlParts.push(`<div class="chapter-heading">${escapeHtml(ch.title)}</div>`);
    }
    // Placeholder body - estimated height to maintain scroll position
    const estimatedLines = Math.max(10, ch.endIndex - ch.startIndex);
    const estimatedHeight = estimatedLines * 1.6; // rough em estimate
    htmlParts.push(`<div class="chapter-body" style="min-height:${estimatedHeight}em;"></div>`);
    htmlParts.push('</div>');
  }

  readingContent.innerHTML = htmlParts.join('');
}

let scrollTimer: any = null;
function onReadingScroll() {
  if (scrollTimer) return;
  scrollTimer = setTimeout(() => {
    scrollTimer = null;
    updateCurrentChapter();
  }, 200);
}

function updateCurrentChapter() {
  if (!novel) return;
  const offsetTop = readingScroll.getBoundingClientRect().top;
  let found = 0;

  for (let i = novel.chapters.length - 1; i >= 0; i--) {
    const el = document.getElementById('chapter-' + i);
    if (el) {
      const rect = el.getBoundingClientRect();
      if (rect.top <= offsetTop + 100) {
        found = i;
        break;
      }
    }
  }

  if (found !== currentChapter) {
    currentChapter = found;
    novel.lastReadChapter = found;
    updateNavFabs();
    updateChapterIndicator();
  }
  novel.lastReadPosition = readingScroll.scrollTop;
  saveNovelDebounced();
  updateGlobalProgress();
}

function renderTOC(filter?: string) {
  if (!novel) return;
  const chapters = novel.chapters;
  tocList.innerHTML = chapters.map((ch, i) => {
    if (filter && !ch.title.toLowerCase().includes(filter)) return '';
    const wc = chapterWordCounts[i] > 0 ? formatWordCount(chapterWordCounts[i]) : '';
    return `<div class="toc-item${i === currentChapter ? ' active' : ''}" data-index="${i}">
      <span class="toc-item-title">${escapeHtml(ch.title)}</span>
      <span class="toc-item-wordcount">${wc}</span>
    </div>`;
  }).join('');

  tocList.querySelectorAll('.toc-item').forEach(item => {
    item.addEventListener('click', () => {
      const idx = parseInt((item as HTMLElement).dataset.index!);
      tocOverlay.style.display = 'none';
      goToChapter(idx);
    });
  });

  setTimeout(() => {
    const active = tocList.querySelector('.toc-item.active');
    if (active) active.scrollIntoView({ block: 'center', behavior: 'auto' });
  }, 50);
}

function renderBookmarks() {
  if (!novel) return;
  bookmarkListEl.innerHTML = novel.bookmarks.length === 0
    ? '<div style="padding:20px;text-align:center;color:var(--md-on-surface-variant);">暂无书签</div>'
    : novel.bookmarks.map((bm, i) => {
      const chTitle = novel!.chapters[bm.chapterIndex]?.title || '未知章节';
      return `
        <div class="bookmark-item" data-index="${i}">
          <div class="bm-info">
            <div class="bm-label">${escapeHtml(bm.label)}</div>
            <div class="bm-chapter">${escapeHtml(chTitle)}</div>
          </div>
          <button class="bm-delete" data-index="${i}" title="删除">
            <span class="material-symbols-outlined" style="font-size:18px;">delete</span>
          </button>
        </div>
      `;
    }).join('');

  bookmarkListEl.querySelectorAll('.bookmark-item').forEach(item => {
    item.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.bm-delete')) return;
      const idx = parseInt((item as HTMLElement).dataset.index!);
      const bm = novel!.bookmarks[idx];
      const target = document.getElementById('chapter-' + bm.chapterIndex);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      bookmarkPanel.style.display = 'none';
    });
  });

  bookmarkListEl.querySelectorAll('.bm-delete').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const idx = parseInt((btn as HTMLElement).dataset.index!);
      novel!.bookmarks.splice(idx, 1);
      await api.updateNovel(novel);
      renderBookmarks();
    });
  });
}

// ===== Draggable FAB group =====
const fabGroup = document.getElementById('fabGroup')!;
let isDragging = false;
let dragStartX = 0, dragStartY = 0;
let fabStartX = 0, fabStartY = 0;
let hasMoved = false;

fabGroup.addEventListener('mousedown', (e: MouseEvent) => {
  isDragging = true;
  hasMoved = false;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  const rect = fabGroup.getBoundingClientRect();
  fabStartX = rect.left;
  fabStartY = rect.top;
  fabGroup.classList.add('dragging');
  e.preventDefault();
});

document.addEventListener('mousemove', (e: MouseEvent) => {
  if (!isDragging) return;
  const dx = e.clientX - dragStartX;
  const dy = e.clientY - dragStartY;
  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) hasMoved = true;
  if (!hasMoved) return;
  const newX = fabStartX + dx;
  const newY = fabStartY + dy;
  const maxX = window.innerWidth - fabGroup.offsetWidth;
  const maxY = window.innerHeight - fabGroup.offsetHeight;
  fabGroup.style.left = Math.max(0, Math.min(maxX, newX)) + 'px';
  fabGroup.style.top = Math.max(0, Math.min(maxY, newY)) + 'px';
  fabGroup.style.right = 'auto';
  fabGroup.style.bottom = 'auto';
});

document.addEventListener('mouseup', () => {
  if (!isDragging) return;
  isDragging = false;
  fabGroup.classList.remove('dragging');
});

// === Navigation buttons ===
document.getElementById('prevChapterFab')!.addEventListener('click', (e) => {
  if (hasMoved) return;
  e.stopPropagation();
  goToChapter(currentChapter - 1);
});
document.getElementById('nextChapterFab')!.addEventListener('click', (e) => {
  if (hasMoved) return;
  e.stopPropagation();
  goToChapter(currentChapter + 1);
});

// === Back button ===
document.getElementById('backBtn')!.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  window.location.href = 'index.html';
});

// === TOC ===
tocFab.addEventListener('click', () => {
  if (hasMoved) return;
  renderTOC();
  tocOverlay.style.display = 'flex';
});

document.getElementById('closeTocPanel')!.addEventListener('click', () => {
  tocOverlay.style.display = 'none';
});
tocOverlay.addEventListener('click', (e) => {
  if (e.target === tocOverlay) tocOverlay.style.display = 'none';
});

// === TOC search ===
tocSearch.addEventListener('input', () => {
  renderTOC(tocSearch.value.trim().toLowerCase());
});

// === Settings FAB ===
settingsFab.addEventListener('click', () => {
  if (hasMoved) return;
  settingsOverlay.style.display = settingsOverlay.style.display === 'none' ? 'flex' : 'none';
});
document.getElementById('closeSettings')!.addEventListener('click', () => {
  settingsOverlay.style.display = 'none';
});

// === Reset colors ===
document.getElementById('resetColors')!.addEventListener('click', async () => {
  settings.fontColor = '';
  settings.bgColor = '';
  applySettings();
  await api.saveSettings(settings);
});

// === Theme chips ===
document.querySelectorAll('.theme-chip').forEach(chip => {
  chip.addEventListener('click', async () => {
    const theme = (chip as HTMLElement).dataset.theme!;
    settings.fontColor = '';
    settings.bgColor = '';
    setTheme(theme);
    applySettings();
    await api.saveSettings(settings);
  });
});

// === Font size ===
document.getElementById('fontSmaller')!.addEventListener('click', async () => {
  settings.fontSize = Math.max(12, (settings.fontSize || 18) - 2);
  applySettings();
  await api.saveSettings(settings);
});
document.getElementById('fontLarger')!.addEventListener('click', async () => {
  settings.fontSize = Math.min(32, (settings.fontSize || 18) + 2);
  applySettings();
  await api.saveSettings(settings);
});

// === Line height ===
lineHeightRange.addEventListener('input', async () => {
  settings.lineHeight = parseFloat(lineHeightRange.value);
  applySettings();
  await api.saveSettings(settings);
});

// === Letter spacing ===
letterSpacingRange.addEventListener('input', async () => {
  settings.letterSpacing = parseFloat(letterSpacingRange.value);
  applySettings();
  await api.saveSettings(settings);
});

// === Font color ===
document.querySelectorAll('.font-color').forEach(dot => {
  dot.addEventListener('click', async () => {
    settings.fontColor = (dot as HTMLElement).dataset.color;
    applySettings();
    await api.saveSettings(settings);
  });
});
document.getElementById('customFontColor')!.addEventListener('input', async (e) => {
  settings.fontColor = (e.target as HTMLInputElement).value;
  applySettings();
  await api.saveSettings(settings);
});

// === Background color ===
document.querySelectorAll('.bg-color').forEach(dot => {
  dot.addEventListener('click', async () => {
    settings.bgColor = (dot as HTMLElement).dataset.color;
    applySettings();
    await api.saveSettings(settings);
  });
});
document.getElementById('customBgColor')!.addEventListener('input', async (e) => {
  settings.bgColor = (e.target as HTMLInputElement).value;
  applySettings();
  await api.saveSettings(settings);
});

// === Bookmarks ===
document.getElementById('bookmarkBtn')!.addEventListener('click', async () => {
  if (!novel) return;
  const label = prompt('书签名称：', novel.chapters[currentChapter]?.title || `第${currentChapter + 1}章`);
  if (!label) return;
  novel.bookmarks.push({ chapterIndex: currentChapter, position: readingScroll.scrollTop, label, createdAt: Date.now() });
  await api.updateNovel(novel);
  alert('书签已添加');
});

document.getElementById('bookmarkListBtn')!.addEventListener('click', () => {
  bookmarkPanel.style.display = bookmarkPanel.style.display === 'none' ? 'flex' : 'none';
  renderBookmarks();
});

document.getElementById('closeBookmarkPanel')!.addEventListener('click', () => {
  bookmarkPanel.style.display = 'none';
});

// === Font family ===
fontFamilySelect.addEventListener('change', async () => {
  settings.fontFamily = fontFamilySelect.value;
  applySettings();
  await api.saveSettings(settings);
});

// === Content Search ===
const searchBar = document.getElementById('searchBar')!;
const contentSearchInput = document.getElementById('contentSearchInput') as HTMLInputElement;
const searchResultCount = document.getElementById('searchResultCount')!;

function clearSearchHighlights() {
  searchMatches = [];
  searchActiveIndex = -1;
  searchResultCount.textContent = '';
  readingContent.querySelectorAll('.search-highlight').forEach(el => {
    const parent = el.parentNode!;
    parent.replaceChild(document.createTextNode(el.textContent || ''), el);
    parent.normalize();
  });
}

function performSearch(query: string) {
  clearSearchHighlights();
  if (!query) return;

  const walker = document.createTreeWalker(readingContent, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Text | null;
  while ((node = walker.nextNode() as Text | null)) {
    textNodes.push(node);
  }

  const lowerQuery = query.toLowerCase();
  for (const textNode of textNodes) {
    const text = textNode.textContent || '';
    const lowerText = text.toLowerCase();
    let idx = lowerText.indexOf(lowerQuery);
    if (idx === -1) continue;

    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    while (idx !== -1) {
      if (idx > lastIdx) frag.appendChild(document.createTextNode(text.slice(lastIdx, idx)));
      const span = document.createElement('span');
      span.className = 'search-highlight';
      span.textContent = text.slice(idx, idx + query.length);
      frag.appendChild(span);
      lastIdx = idx + query.length;
      idx = lowerText.indexOf(lowerQuery, lastIdx);
    }
    if (lastIdx < text.length) frag.appendChild(document.createTextNode(text.slice(lastIdx)));
    textNode.parentNode!.replaceChild(frag, textNode);
  }

  searchMatches = Array.from(readingContent.querySelectorAll('.search-highlight')) as HTMLElement[];
  searchResultCount.textContent = searchMatches.length > 0 ? `1/${searchMatches.length}` : '0';
  if (searchMatches.length > 0) {
    searchActiveIndex = 0;
    searchMatches[0].classList.add('active');
    searchMatches[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function navigateSearch(dir: number) {
  if (searchMatches.length === 0) return;
  searchMatches[searchActiveIndex]?.classList.remove('active');
  searchActiveIndex = (searchActiveIndex + dir + searchMatches.length) % searchMatches.length;
  searchMatches[searchActiveIndex].classList.add('active');
  searchMatches[searchActiveIndex].scrollIntoView({ behavior: 'smooth', block: 'center' });
  searchResultCount.textContent = `${searchActiveIndex + 1}/${searchMatches.length}`;
}

let searchDebounce: any = null;
contentSearchInput.addEventListener('input', () => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => performSearch(contentSearchInput.value.trim()), 300);
});

document.getElementById('searchNext')!.addEventListener('click', () => navigateSearch(1));
document.getElementById('searchPrev')!.addEventListener('click', () => navigateSearch(-1));
document.getElementById('closeSearch')!.addEventListener('click', () => {
  searchBar.style.display = 'none';
  clearSearchHighlights();
  contentSearchInput.value = '';
});
document.getElementById('searchContentBtn')!.addEventListener('click', () => {
  searchBar.style.display = searchBar.style.display === 'none' ? 'block' : 'none';
  if (searchBar.style.display === 'block') contentSearchInput.focus();
});

// === Keyboard shortcuts ===
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    tocOverlay.style.display = 'none';
    settingsOverlay.style.display = 'none';
    bookmarkPanel.style.display = 'none';
    if (searchBar.style.display !== 'none') {
      searchBar.style.display = 'none';
      clearSearchHighlights();
      contentSearchInput.value = '';
    }
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
    e.preventDefault();
    searchBar.style.display = 'block';
    contentSearchInput.focus();
  }
  if (e.key === 'ArrowLeft') goToChapter(currentChapter - 1);
  if (e.key === 'ArrowRight') goToChapter(currentChapter + 1);
});

init();

})();
