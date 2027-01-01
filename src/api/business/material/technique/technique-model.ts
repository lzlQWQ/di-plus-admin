import type { Id } from '/@/types/id';
import type { TechniqueKind } from '/@/constants/business/material/technique/technique-const';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type TechniqueKey = { id: Id; version: number };
export type TechniqueParent = TechniqueKey & { kind: TechniqueKind; name: string };
export type TechniqueValues = {
  code?: string;
  name?: string;
  nameEn?: string;
  commonName?: string;
  remark?: string;
  extensions?: Record<string, string[]>;
};
export type TechniqueInput = TechniqueValues & { kind?: TechniqueKind; parentId?: Id; parentVersion?: number };
export type Technique = TechniqueKey &
  TechniqueValues & {
    kind?: TechniqueKind;
    parentId?: Id;
    parentName?: string;
    createByName?: string;
    updateByName?: string;
    createTime?: string;
    updateTime?: string;
  };
export type TechniqueQuery = HeaderQuery & {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  kind?: TechniqueKind;
  parentId?: Id;
  extensionFilter?: string;
};
