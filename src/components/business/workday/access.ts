import type { useUserStore } from '/@/store/modules/system/user';
export function access(user: ReturnType<typeof useUserStore>) {
  const can = (name: string) => user.permissionsReady && user.hasPermission('basic:workday:' + name);
  const view = (name: string) => can('query') && user.canViewField('workday', name);
  const edit = (name: string) => view(name) && can('update') && user.canEditField('workday', name);
  const estimate = () => view('day') && view('kind');
  const generate = () => estimate() && can('generate') && ['day', 'kind'].every((key) => user.canEditField('workdayCreate', key));
  return { can, view, edit, estimate, generate };
}
