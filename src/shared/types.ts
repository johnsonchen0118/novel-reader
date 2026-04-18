export interface Chapter {
  title: string;
  startIndex: number;
  endIndex: number;
}

export interface Bookmark {
  chapterIndex: number;
  position: number;
  label: string;
  createdAt: number;
}

export interface Novel {
  id: string;
  title: string;
  coverPath: string;
  filePath: string;
  chapters: Chapter[];
  bookmarks: Bookmark[];
  lastReadChapter: number;
  lastReadPosition: number;
  addedAt: number;
}

export interface AppSettings {
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  theme: string;
  fontFamily: string;
  bgColor: string;
  fontColor: string;
  lastOpenedFolder: string;
  /** @deprecated kept for migration only */
  nightMode?: boolean;
}

export interface AppData {
  novels: Novel[];
  settings: AppSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
  fontSize: 18,
  lineHeight: 2,
  letterSpacing: 0.5,
  theme: 'light',
  fontFamily: '',
  bgColor: '',
  fontColor: '',
  lastOpenedFolder: '',
};
