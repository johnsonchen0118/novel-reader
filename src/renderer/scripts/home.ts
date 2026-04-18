(function() {

interface NovelData {
  id: string;
  title: string;
  coverPath: string;
  filePath: string;
  chapters: any[];
  bookmarks: any[];
  lastReadChapter: number;
  lastReadPosition: number;
  addedAt: number;
}

let novels: NovelData[] = [];
let settings: any = {};
let selectedCoverPath = '';
let selectedFilePath = '';
let selectionMode = false;
let selectedIds = new Set<string>();

const novelGrid = document.getElementById('novelGrid')!;
const emptyState = document.getElementById('emptyState')!;
const searchInput = document.getElementById('searchInput') as HTMLInputElement;
const addModal = document.getElementById('addModal')!;

function setTheme(theme: string) {
  document.documentElement.setAttribute('data-theme', theme);
  settings.theme = theme;
  // Update active dots
  document.querySelectorAll('.theme-dot').forEach(dot => {
    dot.classList.toggle('active', (dot as HTMLElement).dataset.theme === theme);
  });
}

async function init() {
  const data = await api.loadData();
  novels = data.novels || [];
  settings = data.settings || {};

  // Apply theme
  setTheme(settings.theme || 'light');

  // Apply saved card size
  if (settings.cardWidth) {
    applyCardSize(settings.cardWidth);
    (document.getElementById('cardSizeSlider') as HTMLInputElement).value = settings.cardWidth.toString();
  }

  renderNovels(novels);
}

function escapeHtml(str: string): string {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function cleanTitle(raw: string): string {
  let t = raw;
  // Remove URLs
  t = t.replace(/https?:\/\/\S+/gi, '');
  t = t.replace(/www\.\S+/gi, '');
  t = t.replace(/\S+\.(com|cn|net|org|cc|me|info|xyz)\S*/gi, '');
  // Remove special characters but keep CJK, letters, digits, common punctuation
  t = t.replace(/[☆★●◆■□▪▫※#@~`|\\{}<>^$&]/g, '');
  // Remove brackets and their content if it looks like ad/site info
  t = t.replace(/[【\[（(][^】\]）)]*?(网|www|com|cn|net)[^】\]）)]*?[】\]）)]/gi, '');
  // Clean up extra spaces/underscores
  t = t.replace(/[_]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return t || raw;
}

function filterNovels(): NovelData[] {
  const query = searchInput.value.trim().toLowerCase();
  if (!query) return novels;
  return novels.filter(n => n.title.toLowerCase().includes(query));
}

function renderNovels(list: NovelData[]) {
  if (list.length === 0) {
    novelGrid.style.display = 'none';
    emptyState.style.display = 'block';
    return;
  }
  novelGrid.style.display = 'grid';
  emptyState.style.display = 'none';

  novelGrid.innerHTML = list.map(novel => {
    const displayTitle = cleanTitle(novel.title);
    const coverHtml = novel.coverPath
      ? `<img src="file://${novel.coverPath}" alt="${displayTitle}" />`
      : `<span class="cover-text">${escapeHtml(displayTitle.slice(0, 4))}</span>`;
    const chapCount = novel.chapters ? novel.chapters.length : 0;
    const isSelected = selectedIds.has(novel.id);
    return `
      <div class="novel-card${isSelected ? ' selected' : ''}" data-id="${novel.id}">
        <div class="select-overlay">
          <span class="material-symbols-outlined">check_circle</span>
        </div>
        <div class="cover">${coverHtml}</div>
        <div class="info">
          <h3>${escapeHtml(displayTitle)}</h3>
          <p>${chapCount} 章</p>
        </div>
      </div>
    `;
  }).join('');

  document.querySelectorAll('.novel-card').forEach(card => {
    card.addEventListener('click', (e) => {
      const id = (card as HTMLElement).dataset.id!;
      if (selectionMode) {
        if (selectedIds.has(id)) {
          selectedIds.delete(id);
          card.classList.remove('selected');
        } else {
          selectedIds.add(id);
          card.classList.add('selected');
        }
        updateDeleteSelectedCount();
        return;
      }
      window.location.href = `reader.html?id=${id}`;
    });
  });
}

searchInput.addEventListener('input', () => {
  renderNovels(filterNovels());
});

// Card size slider
const cardSizeSlider = document.getElementById('cardSizeSlider') as HTMLInputElement;
function applyCardSize(size: number) {
  novelGrid.style.gridTemplateColumns = `repeat(auto-fill, minmax(${size}px, 1fr))`;
}
cardSizeSlider.addEventListener('input', () => {
  const size = parseInt(cardSizeSlider.value);
  applyCardSize(size);
  settings.cardWidth = size;
  api.saveSettings(settings);
});

// Theme selector
document.querySelectorAll('.theme-dot').forEach(dot => {
  dot.addEventListener('click', async () => {
    const theme = (dot as HTMLElement).dataset.theme!;
    setTheme(theme);
    await api.saveSettings(settings);
  });
});

document.getElementById('openFolderBtn')!.addEventListener('click', async () => {
  const imported = await api.openFolder();
  const newNovels = imported.filter((n: NovelData) => !novels.some(existing => existing.filePath === n.filePath));
  if (imported.length > newNovels.length) {
    const skipped = imported.length - newNovels.length;
    alert(`已跳过 ${skipped} 本重复的小说`);
  }
  if (newNovels.length > 0) {
    novels.push(...newNovels);
    renderNovels(filterNovels());
  }
});

document.getElementById('openFileBtn')!.addEventListener('click', async () => {
  const novel = await api.openFile();
  if (novel) {
    if (novels.some(n => n.filePath === novel.filePath)) {
      alert(`「${novel.title}」已在书架中`);
      await api.deleteNovel(novel.id);
      return;
    }
    novels.push(novel);
    renderNovels(filterNovels());
  }
});

document.getElementById('addNovelBtn')!.addEventListener('click', () => {
  addModal.style.display = 'flex';
  selectedCoverPath = '';
  selectedFilePath = '';
  (document.getElementById('novelTitle') as HTMLInputElement).value = '';
  document.getElementById('coverPath')!.textContent = '未选择';
  document.getElementById('filePath')!.textContent = '未选择';
});

document.getElementById('closeModal')!.addEventListener('click', () => {
  addModal.style.display = 'none';
});

document.getElementById('cancelAdd')!.addEventListener('click', () => {
  addModal.style.display = 'none';
});

document.getElementById('selectCoverBtn')!.addEventListener('click', async () => {
  const coverPath = await api.selectCover();
  if (coverPath) {
    selectedCoverPath = coverPath;
    document.getElementById('coverPath')!.textContent = coverPath.split('/').pop() || coverPath;
  }
});

document.getElementById('selectFileBtn')!.addEventListener('click', async () => {
  const novel = await api.openFile();
  if (novel) {
    selectedFilePath = novel.filePath;
    document.getElementById('filePath')!.textContent = novel.filePath.split('/').pop() || novel.filePath;
    novels = novels.filter(n => n.id !== novel.id);
    await api.deleteNovel(novel.id);
    const titleInput = document.getElementById('novelTitle') as HTMLInputElement;
    if (!titleInput.value) {
      titleInput.value = novel.title;
    }
  }
});

document.getElementById('confirmAdd')!.addEventListener('click', async () => {
  const title = (document.getElementById('novelTitle') as HTMLInputElement).value.trim();
  if (!title) { alert('请输入小说标题'); return; }
  if (!selectedFilePath) { alert('请选择小说文件'); return; }
  if (novels.some(n => n.filePath === selectedFilePath)) { alert('该小说已在书架中'); return; }

  const content = await api.readNovelFile(selectedFilePath);
  const chapters = await api.parseChapters(content);

  const novel: NovelData = {
    id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
    title,
    coverPath: selectedCoverPath,
    filePath: selectedFilePath,
    chapters,
    bookmarks: [],
    lastReadChapter: 0,
    lastReadPosition: 0,
    addedAt: Date.now(),
  };

  await api.addNovel(novel);
  novels.push(novel);
  renderNovels(filterNovels());
  addModal.style.display = 'none';
});

addModal.addEventListener('click', (e) => {
  if (e.target === addModal) addModal.style.display = 'none';
});

// ===== Selection / Management Mode =====
const manageBtn = document.getElementById('manageBtn')!;
const selectAllBtn = document.getElementById('selectAllBtn')!;
const deleteSelectedBtn = document.getElementById('deleteSelectedBtn')!;
const cancelManageBtn = document.getElementById('cancelManageBtn')!;

function enterSelectionMode() {
  selectionMode = true;
  selectedIds.clear();
  document.body.classList.add('selection-mode');
  manageBtn.style.display = 'none';
  selectAllBtn.style.display = '';
  deleteSelectedBtn.style.display = '';
  cancelManageBtn.style.display = '';
  updateDeleteSelectedCount();
  renderNovels(filterNovels());
}

function exitSelectionMode() {
  selectionMode = false;
  selectedIds.clear();
  document.body.classList.remove('selection-mode');
  manageBtn.style.display = '';
  selectAllBtn.style.display = 'none';
  deleteSelectedBtn.style.display = 'none';
  cancelManageBtn.style.display = 'none';
  renderNovels(filterNovels());
}

function updateDeleteSelectedCount() {
  const count = selectedIds.size;
  deleteSelectedBtn.innerHTML = `<span class="material-symbols-outlined">delete_sweep</span> 删除选中${count > 0 ? ' (' + count + ')' : ''}`;
}

manageBtn.addEventListener('click', () => enterSelectionMode());
cancelManageBtn.addEventListener('click', () => exitSelectionMode());

selectAllBtn.addEventListener('click', () => {
  const current = filterNovels();
  if (selectedIds.size === current.length) {
    selectedIds.clear();
  } else {
    current.forEach(n => selectedIds.add(n.id));
  }
  updateDeleteSelectedCount();
  renderNovels(current);
});

deleteSelectedBtn.addEventListener('click', async () => {
  if (selectedIds.size === 0) { alert('请先选择要删除的小说'); return; }
  if (!confirm(`确定删除选中的 ${selectedIds.size} 本小说吗？`)) return;
  for (const id of selectedIds) {
    await api.deleteNovel(id);
  }
  novels = novels.filter(n => !selectedIds.has(n.id));
  exitSelectionMode();
});

init();

})();
