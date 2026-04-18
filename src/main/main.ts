import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { Novel, AppData, AppSettings, Chapter, DEFAULT_SETTINGS } from '../shared/types';

let mainWindow: BrowserWindow | null = null;
const dataFilePath = path.join(app.getPath('userData'), 'novel-data.json');

// ========== Cache for file lines to avoid re-reading ==========
const fileCache = new Map<string, { lines: string[]; mtime: number }>();
const FILE_CACHE_MAX = 3;

function getCachedLines(filePath: string): string[] {
  let stat: fs.Stats;
  try { stat = fs.statSync(filePath); } catch { return []; }
  const mtime = stat.mtimeMs;
  const cached = fileCache.get(filePath);
  if (cached && cached.mtime === mtime) return cached.lines;
  // Evict oldest if cache full
  if (fileCache.size >= FILE_CACHE_MAX) {
    const firstKey = fileCache.keys().next().value;
    if (firstKey) fileCache.delete(firstKey);
  }
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');
  fileCache.set(filePath, { lines, mtime });
  return lines;
}

function loadAppData(): AppData {
  try {
    if (fs.existsSync(dataFilePath)) {
      const raw = fs.readFileSync(dataFilePath, 'utf-8');
      const data: AppData = JSON.parse(raw);
      // Migrate legacy nightMode → theme
      if (data.settings && (data.settings as any).nightMode && !data.settings.theme) {
        data.settings.theme = 'dark';
        delete (data.settings as any).nightMode;
        saveAppData(data);
      }
      // Ensure defaults for new fields
      data.settings = { ...DEFAULT_SETTINGS, ...data.settings };
      return data;
    }
  } catch (e) {
    console.error('Failed to load data:', e);
  }
  return { novels: [], settings: { ...DEFAULT_SETTINGS } };
}

function saveAppData(data: AppData): void {
  fs.writeFileSync(dataFilePath, JSON.stringify(data, null, 2), 'utf-8');
}

// Ad/spam line detection
function isAdLine(line: string): boolean {
  const adPatterns = [
    /小说网/i,
    /AIYUXS/i,
    /YUNGUIG/i,
    /\.COM/i,
    /\.CN/i,
    /\.NET/i,
    /www\./i,
    /http/i,
    /发邮件/,
    /无法访问/,
    /请搜索/,
    /请收藏/,
    /书友群/,
    /加入书签/,
    /手机阅读/,
    /更新最快/,
    /最新章节/,
    /欢迎.*访问/,
    /欢迎.*阅读/,
    /欢迎.*棒场/,
    /在线阅读.*全文/,
    /作者.*[：:].*小说/,
    /作者.*说[：:]/,
    /作者.*讲[：:]/,
    /作者.*P\.?S/i,
    /作者有话/,
    /作者大声说/,
    /作者告诉/,
    /十万本小说/,
    /给你下载/,
    /免费.*阅读.*网站/,
    /精品小说.*连载/,
    /书荒请去/,
    /在浏览器.*输入/,
    /最好看的小说/,
    /最新最全的小说/,
    /附[：:].*每天更新/,
    /更多好看的文章/,
    /dizhi@/i,
    /addr@/i,
    /@AIYUXS/i,
  ];
  return adPatterns.some(p => p.test(line));
}

function parseChapters(content: string): Chapter[] {
  const lines = content.split('\n');
  // Flexible chapter pattern: optional leading symbols, then chapter keyword
  // Supports: ☆、第001章, 第一章, 第1章, Chapter 1, 卷一, 序章, 番外, etc.
  const chapterPattern = /^[☆★●◆■□▪▫※#\s、·\-—]*(?:第[一二三四五六七八九十百千万零\d]+[章节回卷]|Chapter\s+\d+|CHAPTER\s+\d+|卷[一二三四五六七八九十百千万零\d]+|序章|序言|引子|楔子|前言|尾声|终章|番外|后记|作品相关)/i;
  const chapters: Chapter[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const match = line.match(chapterPattern);
    if (match) {
      // Extract clean title: matched prefix + up to ~40 more chars of actual title text
      // Stop at quotes or long body text
      const afterMatch = line.slice(match[0].length);
      // Get title part: take chars until we hit a quote, or limit to reasonable length
      const titleRest = afterMatch.match(/^[^"""''「」【】（(]{0,40}/);
      let title = (match[0] + (titleRest ? titleRest[0] : '')).trim();
      // Remove trailing punctuation that looks like content start
      title = title.replace(/[，。！？、；：]+$/, '').trim();
      if (!title) title = match[0];

      if (chapters.length > 0) {
        chapters[chapters.length - 1].endIndex = i - 1;
      }
      chapters.push({ title, startIndex: i, endIndex: lines.length - 1 });
    }
  }

  if (chapters.length === 0) {
    chapters.push({ title: '全文', startIndex: 0, endIndex: lines.length - 1 });
  } else {
    chapters[chapters.length - 1].endIndex = lines.length - 1;
  }

  return chapters;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    titleBarStyle: 'hiddenInset',
    show: false,
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ========== IPC Handlers ==========

ipcMain.handle('load-data', (): AppData => {
  return loadAppData();
});

ipcMain.handle('save-settings', (_e, settings: AppSettings) => {
  const data = loadAppData();
  data.settings = settings;
  saveAppData(data);
});

ipcMain.handle('get-novels', (): Novel[] => {
  return loadAppData().novels;
});

ipcMain.handle('add-novel', (_e, novel: Novel) => {
  const data = loadAppData();
  data.novels.push(novel);
  saveAppData(data);
});

ipcMain.handle('delete-novel', (_e, novelId: string) => {
  const data = loadAppData();
  data.novels = data.novels.filter(n => n.id !== novelId);
  saveAppData(data);
});

ipcMain.handle('update-novel', (_e, novel: Novel) => {
  const data = loadAppData();
  const idx = data.novels.findIndex(n => n.id === novel.id);
  if (idx >= 0) data.novels[idx] = novel;
  saveAppData(data);
});

ipcMain.handle('read-novel-file', (_e, filePath: string): string => {
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return '';
  }
});

ipcMain.handle('parse-chapters', (_e, content: string): Chapter[] => {
  return parseChapters(content);
});

ipcMain.handle('open-folder', async (): Promise<Novel[]> => {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory'],
    title: '选择小说文件夹',
  });

  if (result.canceled || result.filePaths.length === 0) return [];

  const folderPath = result.filePaths[0];
  const files = fs.readdirSync(folderPath).filter(f => f.endsWith('.txt'));
  const novels: Novel[] = [];

  for (const file of files) {
    const filePath = path.join(folderPath, file);
    const title = path.basename(file, '.txt');
    const content = fs.readFileSync(filePath, 'utf-8');
    const chapters = parseChapters(content);

    novels.push({
      id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
      title,
      coverPath: '',
      filePath,
      chapters,
      bookmarks: [],
      lastReadChapter: 0,
      lastReadPosition: 0,
      addedAt: Date.now(),
    });
  }

  // Save imported novels
  const data = loadAppData();
  data.novels.push(...novels);
  data.settings.lastOpenedFolder = folderPath;
  saveAppData(data);

  return novels;
});

ipcMain.handle('open-file', async (): Promise<Novel | null> => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: 'Text Files', extensions: ['txt'] }],
    title: '选择小说文件',
  });

  if (result.canceled || result.filePaths.length === 0) return null;

  const filePath = result.filePaths[0];
  const title = path.basename(filePath, '.txt');
  const content = fs.readFileSync(filePath, 'utf-8');
  const chapters = parseChapters(content);

  const novel: Novel = {
    id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
    title,
    coverPath: '',
    filePath,
    chapters,
    bookmarks: [],
    lastReadChapter: 0,
    lastReadPosition: 0,
    addedAt: Date.now(),
  };

  const data = loadAppData();
  data.novels.push(novel);
  saveAppData(data);

  return novel;
});

ipcMain.handle('select-cover', async (): Promise<string> => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }],
    title: '选择封面图片',
  });
  if (result.canceled || result.filePaths.length === 0) return '';
  return result.filePaths[0];
});

// Optimized: read chapter content by line range using cache
ipcMain.handle('read-chapter-content', (_e, filePath: string, startIndex: number, endIndex: number, skipFirstLine: boolean): string[] => {
  const allLines = getCachedLines(filePath);
  if (allLines.length === 0) return [];
  const contentStart = skipFirstLine ? startIndex + 1 : startIndex;
  const chapterLines = allLines.slice(contentStart, endIndex + 1);
  // Filter: trim, remove empty, remove ads
  return chapterLines
    .map(l => l.trim())
    .filter(l => l.length > 0)
    .filter(l => !isAdLine(l));
});

// Batch: read multiple chapters at once
ipcMain.handle('read-chapters-batch', (_e, filePath: string, chapters: { startIndex: number; endIndex: number }[], skipFirstLine: boolean): string[][] => {
  const allLines = getCachedLines(filePath);
  if (allLines.length === 0) return chapters.map(() => []);
  return chapters.map(ch => {
    const contentStart = skipFirstLine ? ch.startIndex + 1 : ch.startIndex;
    return allLines.slice(contentStart, ch.endIndex + 1)
      .map(l => l.trim())
      .filter(l => l.length > 0)
      .filter(l => !isAdLine(l));
  });
});
