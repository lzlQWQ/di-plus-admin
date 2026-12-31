import type { Id } from '/@/types/id';

export interface ArchivePanel {
  requestClose: (destination?: string | Event) => Promise<boolean>;
  captureScroll?: () => () => Promise<void>;
  resetChanges?: () => void;
}

export function savedKey(id: unknown): id is Id {
  return typeof id === 'string' && id.trim() !== '' && id !== '0';
}

/** 写入后只能接收同一主键的服务端版本。只改扩展字段时主表版本可能不变。 */
export function savedRecord<T extends { id: Id; version: number }>(
  row: T | undefined | null, id: Id, previous?: number, sameVersionAllowed = false
): row is T {
  return !!row && savedKey(id) && row.id === id && Number.isSafeInteger(row.version) && row.version >= 0 &&
    (previous === undefined || row.version > previous || (sameVersionAllowed && row.version === previous));
}
