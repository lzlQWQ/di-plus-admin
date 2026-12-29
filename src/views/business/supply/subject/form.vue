<template>
  <a-button v-if="allowed" :disabled="disabled || busy" @click="open">科目层级</a-button>
  <RecordPanel ref="panel" :open="visible" :busy="busy" :dirty="dirty" title="已审核科目层级" @close="close">
    <a-space wrap>
      <a-input v-model:value="search" placeholder="查找科目名称或编号" allow-clear />
      <a-button v-if="canPrint" :disabled="busy || dirty" @click="print">打印完整科目树</a-button>
    </a-space>
    <RecordTable
      :table-id="TABLE_ID_CONST.BUSINESS.ACCOUNTING_SUBJECT_TREE"
      :data-source="shown"
      row-key="id"
      :columns="columns"
      :pagination="false"
      :scroll="{ x: 'max-content' }"
      size="small"
      bordered
    >
      <template #bodyCell="{ column, record }">
        <span v-if="column.dataIndex === 'name'" :style="{ paddingLeft: record.depth * 18 + 'px' }"
          >{{ record.depth ? '└ ' : '' }}{{ record.name }}</span
        >
        <template v-if="column.dataIndex === 'parent'">{{ names.get(record.parentId) || '顶级科目' }}</template>
        <a-button v-if="column.dataIndex === 'operation'" size="small" :disabled="busy || dirty" @click="edit(record)">调整上级</a-button>
      </template>
    </RecordTable>
    <a-form v-if="current" layout="vertical">
      <a-form-item :label="'为 ' + current.name + ' 选择上级科目'">
        <a-tree-select
          v-model:value="parentId"
          :tree-data="choices"
          v-bind="treeScrollProps(choices, 'simple')"
          tree-data-simple-mode
          allow-clear
          tree-node-filter-prop="title"
          show-search
          placeholder="顶级科目"
          :disabled="busy"
        />
      </a-form-item>
    </a-form>
    <template #footer
      ><a-space
        ><a-button :disabled="busy" @click="panel?.requestClose()">取消</a-button
        ><a-button v-if="canMove && current" :disabled="!dirty" type="primary" :loading="busy" @click="save">保存上级</a-button></a-space
      ></template
    >
  </RecordPanel>
</template>
<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { ref, computed, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { accountingApi as api } from '/@/api/business/finance/accounting/accounting-api';
  import { subjectTree, type Subject } from '/@/api/business/finance/accounting/accounting-model';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  defineProps<{ disabled?: boolean }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore(),
    panel = ref<InstanceType<typeof RecordPanel>>();
  const can = (op: string) => user.hasPermission('supply:subject:' + op);
  const allowed = computed(() => can('query') && ['number', 'name', 'status', 'parentId'].every((key) => user.canViewField('supplySubject', key)));
  const canMove = computed(() => allowed.value && can('update') && can('hierarchy') && user.canEditField('supplySubject', 'parentId'));
  const canPrint = computed(() => allowed.value && can('print'));
  const visible = ref(false),
    busy = ref(false),
    search = ref(''),
    rows = ref<Subject[]>([]),
    current = ref<Subject>(),
    parentId = ref<Id>();
  const dirty = computed(() => !!current.value && (current.value.parentId ?? undefined) !== (parentId.value ?? undefined));
  const names = computed(() => new Map(rows.value.map((r) => [r.id, r.name])));
  const shown = computed(() => subjectTree(rows.value).filter((r) => r.name.includes(search.value) || r.number.includes(search.value)));
  const choices = computed(() =>
    rows.value.map((r) => ({
      id: r.id,
      pId: r.parentId ?? null,
      value: r.id,
      title: r.number + ' · ' + r.name,
      disabled: r.id === current.value?.id,
    }))
  );
  const columns = computed(() =>
    [['number', '科目编号'], ['name', '科目名称'], ['parent', '上级科目'], ...(canMove.value ? [['operation', '操作']] : [])].map(
      ([dataIndex, title]) => ({ title, dataIndex, width: dataIndex === 'name' ? 300 : 190 })
    )
  );
  let session = captureSession();
  function edit(row: Subject) {
    current.value = row;
    parentId.value = row.parentId;
  }
  function close() {
    visible.value = false;
    current.value = undefined;
    search.value = '';
    rows.value = [];
  }
  async function open() {
    if (!allowed.value || busy.value) return;
    busy.value = true;
    session = captureSession();
    try {
      const { data } = await api.subjects();
      if (!isCurrentSession(session) || !allowed.value) return;
      rows.value = data;
      visible.value = true;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      busy.value = false;
    }
  }
  async function save() {
    if (!current.value || busy.value || !canMove.value || !isCurrentSession(session)) return;
    busy.value = true;
    try {
      await api.move(current.value, parentId.value);
      if (!isCurrentSession(session)) return;
      message.success('已保存科目层级');
      close();
      emit('reloadList');
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      busy.value = false;
    }
  }
  async function print() {
    if (!canPrint.value || busy.value || !isCurrentSession(session)) return;
    busy.value = true;
    try {
      const { data } = await api.subjects(true);
      if (!isCurrentSession(session) || !canPrint.value) return;
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
      document.body.append(frame);
      try {
        const doc = frame.contentDocument!;
        const title = doc.createElement('h2');
        title.textContent = '凭证科目层级';
        doc.body.append(title);
        for (const row of subjectTree(data)) {
          const line = doc.createElement('p');
          line.style.paddingLeft = row.depth * 20 + 'px';
          line.textContent = row.number + '　' + row.name;
          doc.body.append(line);
        }
        frame.contentWindow!.print();
      } finally {
        frame.remove();
      }
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      busy.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionVersion], close);
</script>
