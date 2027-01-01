export interface ContentItem {
  type: 'text' | 'subtext' | 'warning' | 'keyvalue' | 'heading' | 'table';
  text: string;
  key?: string;
  /** type이 'table'일 때의 표. 첫 줄이 머리글이다. */
  rows?: string[][];
  indent: number;
}

export interface ContentSection {
  title: string;
  items: ContentItem[];
  table: string[][] | null;
  feeTable?: FeeInfo[];
  infoCards?: InfoCard[];
}

export interface FeeInfo {
  type: string;
  unit?: string;
  weekday?: string;
  weekend?: string;
}

export interface InfoCard {
  label: string;
  items: string[];
}
