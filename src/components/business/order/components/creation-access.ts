interface EntryRights {
  production: boolean;
  requisition: boolean;
  canAdd: boolean;
  archive: boolean;
  party: boolean;
  canListItem: boolean;
  createField: (key: string) => boolean;
  stage: boolean;
  pairs: boolean;
}

/** 手工生产订单必须能选主款和配码。复制和导入仍独立校验原单、模板及写入权限。 */
export function orderCreationAccess(rights: EntryRights) {
  if (!rights.canAdd) return { importable: false, copyable: false, manual: false, hint: '' };
  const { production, requisition, createField } = rights;
  const missing: string[] = [];
  const archive = production ? '款号' : '物料';
  const party = production ? '客户' : '供应商';
  if (!rights.archive) missing.push(archive + '档案的查询及编码、名称查看权');
  if (!requisition && !rights.party) missing.push(party + '的查询和引用权限');
  const fields = [
    requisition ? ['requestType', '申购类型'] : ['partyId', party],
    ['orderDate', '开单日期'], ['deliveryDate', '交货日期'], ['lines', '明细'],
    ['itemId', archive], ['quantity', '数量'],
  ];
  const unwritable = fields.filter(([key]) => !createField(key)).map(([, name]) => name);
  const importable = !missing.length && !unwritable.length;
  const copyable = importable && rights.canListItem;
  if (rights.archive && !rights.canListItem) missing.push('明细中' + archive + '的编号或名称查看权');
  if (production) {
    if (rights.archive && !rights.stage) missing.push('至少一个款类的查询权');
    if (!rights.pairs) missing.push('款色、款码、规格及启停状态查看权');
    if (!createField('color')) unwritable.push('颜色');
    if (!createField('sizeName')) unwritable.push('尺码');
  }
  if (unwritable.length) missing.push(unwritable.join('、') + '的查看和新增填写权');
  return {
    importable, copyable, manual: !missing.length,
    hint: missing.length ? '新单暂不可用，需补齐' + missing.join('，以及') + '。' : '',
  };
}
