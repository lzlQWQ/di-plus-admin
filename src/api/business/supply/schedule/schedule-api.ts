import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { CapacityPeriod, CapacitySource, CapacityApply } from '/@/api/business/personnel/personnel-model';
import type { CrossPlan, MacroPeriod, MacroQuery, Move, Placement, Workload } from '/@/api/business/supply/schedule/schedule-model';
import type { CapacityChange, CapacityDay, CapacityRange, DayPlan, ScheduleKey, ScheduleQuery, ScheduleSplit } from './schedule-model';

const base = '/admin/production/schedule';
type TeamLine = Pick<CapacityRange, 'factoryId' | 'lineId'>;
export interface ScheduleTeamDay {
  source: CapacitySource;
  target: CapacityDay;
  linked: boolean;
}
export type TeamRefresh = TeamLine &
  Omit<CapacityApply, 'days'> & {
    minutesPerPiece: string;
    days: (Pick<CapacityDay, 'id' | 'version'> & { source: Pick<CapacitySource, 'id' | 'version'> })[];
  };
const response = <T>(request: unknown) => request as Promise<ResponseModel<T>>;
export const scheduleApi = {
  previewTeam: (params: CapacityPeriod & TeamLine) => response<ScheduleTeamDay[]>(getRequest(`${base}/workloads/personnel`, params)),
  refreshTeam: (body: TeamRefresh) => response<number>(putRequest(`${base}/workloads/personnel`, body)),
  previewCross: (body: CrossPlan) => response<Placement[]>(postRequest(`${base}/cross/previews`, body)),
  splitCross: (body: CrossPlan & { days: Placement[] }, config?: Parameters<typeof postRequest>[2]) =>
    response<Id[]>(postRequest(`${base}/cross/splits`, body, config)),
  move: (body: Move) => response<Id>(putRequest(`${base}/moves`, body)),
  releaseGroup: (rows: ScheduleKey[]) => response<number>(putRequest(`${base}/groups/releases`, { rows })),
  reverseGroup: (rows: ScheduleKey[]) => response<number>(putRequest(`${base}/groups/reversals`, { rows })),
  workloads: (body: Pick<CapacityRange, 'factoryId' | 'lineId'> & { days: Workload[] }) => response<number>(putRequest(`${base}/workloads`, body)),
  history: (query: Pick<Move, 'factoryId' | 'lineId' | 'bizDate'>) =>
    response<{ time: string; action: string }[]>(getRequest(`${base}/capacities/history`, query)),
  capacities: (query: CapacityRange) => response<CapacityDay[]>(getRequest(`${base}/capacities`, query)),
  macroPlans: (query: MacroQuery) => response<MacroPeriod[]>(getRequest(`${base}/macro-plans`, query)),
  saveCapacity: (body: Pick<CapacityRange, 'factoryId' | 'lineId'> & { days: CapacityChange[] }) =>
    response<number>(putRequest(`${base}/capacities`, body)),
  preview: (body: ScheduleSplit) => response<DayPlan[]>(postRequest(`${base}/preview`, body)),
  split: (body: ScheduleSplit & { days: DayPlan[] }, config?: Parameters<typeof postRequest>[2]) =>
    response<Id[]>(postRequest(`${base}/splits`, body, config)),
  shift: (body: ScheduleKey & { bizDate: string }) => response<string>(putRequest(`${base}/shifts`, body)),
  lock: (body: ScheduleKey) => response<Id>(putRequest(`${base}/locks`, body)),
  unlock: (body: ScheduleKey) => response<Id>(putRequest(`${base}/unlocks`, body)),
  exportExcel: (params: ScheduleQuery) => getDownload(`${base}/exports`, params),
};
