import { getRequest, postRequest, putRequest, deleteRequest, getDownload } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PersonnelQuery, PersonnelRow, Payload, EmployeeSkills, SkillWrite, SkillRemoval, EmployeeGrades, GradeChange } from '/@/api/business/personnel/personnel-model';
import type { SelectOption } from '/@/types/select-option';

/** 业务员工 */
export const employeeApi = {
  queryPage: (params: PersonnelQuery) =>
    getRequest('/admin/business/personnel/employees/page', params) as unknown as Promise<ResponseModel<PageResultModel<PersonnelRow>>>,
  queryDetail: (id: Id) => getRequest('/admin/business/personnel/employees/' + id) as unknown as Promise<ResponseModel<PersonnelRow>>,
  create: (body: Payload) => postRequest('/admin/business/personnel/employees', body) as unknown as Promise<ResponseModel<Id>>,
  update: (body: Payload) => putRequest('/admin/business/personnel/employees', body) as unknown as Promise<ResponseModel<void>>,
  options: (keyword?: string) =>
    getRequest('/admin/business/personnel/employees/options', { keyword }) as unknown as Promise<ResponseModel<SelectOption[]>>,
  skills: (id: Id) =>
    getRequest(`/admin/business/personnel/employees/${id}/operation-skills`) as unknown as Promise<ResponseModel<EmployeeSkills>>,
  skillOptions: (id: Id, keyword?: string) =>
    getRequest(`/admin/business/personnel/employees/${id}/operation-skills/options`, { keyword }) as unknown as Promise<ResponseModel<SelectOption[]>>,
  addSkills: (body: SkillWrite) =>
    postRequest('/admin/business/personnel/employees/operation-skills', body) as unknown as Promise<ResponseModel<void>>,
  updateSkills: (body: SkillWrite) =>
    putRequest('/admin/business/personnel/employees/operation-skills', body) as unknown as Promise<ResponseModel<void>>,
  removeSkill: (body: SkillRemoval) =>
    deleteRequest('/admin/business/personnel/employees/operation-skills', body) as unknown as Promise<ResponseModel<void>>,
  exportSkills: (id: Id) => getDownload(`/admin/business/personnel/employees/${id}/operation-skills/export`),
  grades: (id: Id) =>
    getRequest(`/admin/business/personnel/employees/${id}/grades`) as unknown as Promise<ResponseModel<EmployeeGrades>>,
  assignGrade: (body: GradeChange) =>
    postRequest('/admin/business/personnel/employees/grades', body) as unknown as Promise<ResponseModel<void>>,
  releaseGrade: (body: GradeChange) =>
    deleteRequest('/admin/business/personnel/employees/grades', body) as unknown as Promise<ResponseModel<void>>,
  exportGrades: (id: Id) => getDownload(`/admin/business/personnel/employees/${id}/grades/export`),
};
