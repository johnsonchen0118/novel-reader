import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  loadData: () => ipcRenderer.invoke('load-data'),
  saveSettings: (settings: any) => ipcRenderer.invoke('save-settings', settings),
  getNovels: () => ipcRenderer.invoke('get-novels'),
  addNovel: (novel: any) => ipcRenderer.invoke('add-novel', novel),
  deleteNovel: (id: string) => ipcRenderer.invoke('delete-novel', id),
  updateNovel: (novel: any) => ipcRenderer.invoke('update-novel', novel),
  readNovelFile: (filePath: string) => ipcRenderer.invoke('read-novel-file', filePath),
  parseChapters: (content: string) => ipcRenderer.invoke('parse-chapters', content),
  openFolder: () => ipcRenderer.invoke('open-folder'),
  openFile: () => ipcRenderer.invoke('open-file'),
  selectCover: () => ipcRenderer.invoke('select-cover'),
  readChapterContent: (filePath: string, startIndex: number, endIndex: number, skipFirstLine: boolean) =>
    ipcRenderer.invoke('read-chapter-content', filePath, startIndex, endIndex, skipFirstLine),
  readChaptersBatch: (filePath: string, chapters: { startIndex: number; endIndex: number }[], skipFirstLine: boolean) =>
    ipcRenderer.invoke('read-chapters-batch', filePath, chapters, skipFirstLine),
});
