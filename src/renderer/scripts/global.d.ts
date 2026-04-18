interface ElectronAPI {
  loadData: () => Promise<any>;
  saveSettings: (settings: any) => Promise<void>;
  getNovels: () => Promise<any[]>;
  addNovel: (novel: any) => Promise<void>;
  deleteNovel: (id: string) => Promise<void>;
  updateNovel: (novel: any) => Promise<void>;
  readNovelFile: (filePath: string) => Promise<string>;
  parseChapters: (content: string) => Promise<any[]>;
  openFolder: () => Promise<any[]>;
  openFile: () => Promise<any | null>;
  selectCover: () => Promise<string>;
  readChapterContent: (filePath: string, startIndex: number, endIndex: number, skipFirstLine: boolean) => Promise<string[]>;
  readChaptersBatch: (filePath: string, chapters: { startIndex: number; endIndex: number }[], skipFirstLine: boolean) => Promise<string[][]>;
}

declare const api: ElectronAPI;
