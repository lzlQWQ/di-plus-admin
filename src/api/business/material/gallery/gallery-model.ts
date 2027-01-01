import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type GalleryKey = { id: Id; version: number };
export type CategoryOption = GalleryKey & { label: string };
export type GalleryText = { code?: string; name?: string; remark?: string };
export type GalleryLink = { parentId?: Id | null; categoryId?: Id; sortOrder?: number };
export type GalleryInput = GalleryText & GalleryLink & {
  picture?: Id | null;
  parentVersion?: number;
  categoryVersion?: number;
  extensions?: Record<string, string[]>;
};
export type GalleryDraft = GalleryText & GalleryLink & { picture?: Id | true | null };
export type Gallery = GalleryText & GalleryLink & GalleryKey & {
  parentLabel?: string;
  categoryLabel?: string;
  status?: 'DRAFT' | 'APPROVED';
  picture?: boolean;
  pictureType?: 'jpg' | 'jpeg' | 'png' | 'xls' | 'xlsx';
  uploader?: string;
  uploadedAt?: string;
  approvedByName?: string;
  approvedTime?: string;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
  extensions?: Record<string, string[]>;
};
export type GalleryQuery = HeaderQuery & {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  categoryId?: Id;
  parentId?: Id;
  rootsOnly?: boolean;
  extensionFilter?: string;
};

export type GalleryWorksheet = {
  title: string;
  columns: string[];
  numbers: number[];
  rows: string[][];
};
export type GalleryPreview = { sheets: GalleryWorksheet[]; truncated: boolean };
