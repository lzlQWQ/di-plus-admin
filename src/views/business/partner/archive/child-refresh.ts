import { draftValue } from '/@/components/framework/record-panel/draft-value';
import type { Id } from '/@/types/id';
import { savedRecord } from './saved-record';

interface ArchiveVersion {
  id: Id;
  version: number;
  extensionVersion: number;
}

export function matchesArchive(before: ArchiveVersion, latest: ArchiveVersion) {
  return latest.id === before.id &&
    Number.isSafeInteger(latest.version) && latest.version >= before.version &&
    Number.isSafeInteger(latest.extensionVersion) && latest.extensionVersion >= before.extensionVersion;
}

/** 供方的主档与业务扩展分别校验版本，单独保存动态字段时可保持原版本。 */
export function savedArchive(before: ArchiveVersion | null, latest: ArchiveVersion, id: Id, dynamicOnly: boolean) {
  if (!savedRecord(latest, id) || !Number.isSafeInteger(latest.extensionVersion) || latest.extensionVersion < 0) return false;
  if (!before) return true;
  return matchesArchive(before, latest) &&
    (dynamicOnly || latest.version > before.version || latest.extensionVersion > before.extensionVersion);
}

/** 子表单独保存后，以详情初值为共同基线。只保留本地尚未落库的输入，双方改动同一项时拒绝套用新版本。 */
export function archiveDraftChanges<T extends object>(before: T, local: T, latest: T, linked: (keyof T)[][] = []) {
  const changes: Partial<T> = {};
  for (const key of Object.keys(before) as (keyof T)[]) {
    const value = draftValue(local[key]);
    if (value === draftValue(before[key]) || value === draftValue(latest[key])) continue;
    if (draftValue(before[key]) !== draftValue(latest[key])) return;
    changes[key] = local[key];
  }
  // 不能把用户给旧币种填的汇率套给别人刚选的新币种。其他关联字段同理。
  for (const group of linked) {
    if (group.some((key) => Object.hasOwn(changes, key)) &&
        group.some((key) => draftValue(before[key]) !== draftValue(latest[key]) && draftValue(local[key]) !== draftValue(latest[key]))) return;
  }
  return changes;
}
