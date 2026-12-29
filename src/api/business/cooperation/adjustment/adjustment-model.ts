import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { Id } from '/@/types/id';

export type AdjustmentKind = 'process' | 'material';
type AdjustmentRow = { id?: Id; rowExtensions?: Record<string, string[]> };
export type Craft = AdjustmentRow & { name?: string; price?: string | null };
export type Fee = AdjustmentRow & { name?: string; amount?: string | null; note?: string };
export type Installment = AdjustmentRow & {
  date?: string;
  amount?: string | null;
  note?: string;
  currencyId?: Id;
  currencyName?: string;
  rate?: string;
  foreignAmount?: string;
};
export type AdjustmentLine = {
  lineId: Id;
  quantity?: string;
  price?: string;
  crafts?: Craft[];
};
export type Application = {
  id: Id;
  version: number;
  reason: string;
  contractText?: string;
  extraFee?: string;
  contractFiles?: Id[];
  fees?: Fee[];
  installments?: Omit<Installment, 'rate' | 'foreignAmount' | 'currencyName'>[];
  lines: AdjustmentLine[];
};
export type AdjustmentHistory = {
  id: Id;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  canApprove?: boolean;
  reason?: string;
  createTime?: string;
  updateTime?: string;
  contractText?: string;
  extraFee?: string;
  oldExtraFee?: string;
  contractFiles?: UploadPreviewFile[];
  fees?: Fee[];
  totalAmount?: string;
  oldTotalAmount?: string;
  installments?: Installment[];
  lines: (AdjustmentLine & { oldQuantity?: string; oldPrice?: string })[];
};
export type Adjustments = {
  version: number;
  contractTemplate?: string;
  limits: { lineId: Id; minimum?: string }[];
  history: AdjustmentHistory[];
};
