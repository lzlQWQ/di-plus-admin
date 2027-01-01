import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { PersonnelGrade, PersonnelGradeInput, PersonnelGradeKey, PersonnelGradeQuery } from './grade-model';

type Result<T = void> = Promise<ResponseModel<T>>;
export const personnelGradeApi = {
  queryPage: (query: PersonnelGradeQuery) => getRequest('/admin/personnel/grade/page', query) as unknown as Result<PageResultModel<PersonnelGrade>>,
  queryDetail: (id: Id) => getRequest(`/admin/personnel/grade/${id}`) as unknown as Result<PersonnelGrade>,
  querySalary: (id: Id) => getRequest(`/admin/personnel/grade/${id}/salary`) as unknown as Result<{ salary?: string | null }>,
  queryOptions: (keyword?: string) => getRequest('/admin/personnel/grade/options', { keyword }) as unknown as Result<SelectOption[]>,
  availability: (input: PersonnelGradeKey & { enabled: boolean }) =>
    putRequest('/admin/personnel/grade/availability', input) as unknown as Result,
  add: (input: PersonnelGradeInput, config?: Parameters<typeof postRequest>[2]) =>
    postRequest('/admin/personnel/grade', input, config) as unknown as Result<Id>,
  update: (input: PersonnelGradeInput & PersonnelGradeKey, config?: Parameters<typeof putRequest>[2]) =>
    putRequest('/admin/personnel/grade', input, config) as unknown as Result,
  remove: (input: PersonnelGradeKey) => deleteRequest('/admin/personnel/grade', input) as unknown as Result,
  exportExcel: (query: PersonnelGradeQuery) => getDownload('/admin/personnel/grade/exports', query),
};
