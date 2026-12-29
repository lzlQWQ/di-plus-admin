<template>
  <a-button v-if="allowed" :disabled="disabled" @click="showModal">选择{{ kinds[kind] }}</a-button>
  <RecordPanel :open="open" :title="'选择' + kinds[kind]" :busy="busy" :dialog-width="620" :dirty="false" @close="close">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="名称">
          <a-input v-model:value.trim="query.keyword" :maxlength="64" placeholder="输入名称" allow-clear />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space
            ><a-button type="primary" html-type="submit" :loading="busy">查询</a-button>
            <a-button :disabled="busy" @click="reset">重置</a-button></a-space
          >
        </a-form-item>
      </a-row>
    </a-form>
    <a-list :data-source="rows" :loading="busy" size="small">
      <template #renderItem="{ item }">
        <a-list-item>
          <a-list-item-meta :title="item.name" :description="view('parentId') ? item.parentName : undefined" />
          <a-button type="link" :disabled="busy || disabled" @click="select(item)">选用</a-button>
        </a-list-item>
      </template>
    </a-list>
    <div class="query-table-page">
      <a-pagination
        :current="query.pageNum"
        :page-size="query.pageSize"
        :total="total"
        :show-total="showTableTotal"
        :disabled="busy"
        :show-size-changer="false"
        show-less-items
        @change="page"
      />
    </div>
    <template #footer><a-button :disabled="busy" @click="close">取消</a-button></template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { ref, reactive, computed, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, showTableTotal } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { criterionAccess, kinds } from '/@/constants/business/quality/criterion/criterion-const';
  import { qualityCriterionApi as api } from '/@/api/business/quality/criterion/criterion-api';
  import type { CriterionKind, QualityCriterionVO } from '/@/api/business/quality/criterion/criterion-model';

  const props = defineProps<{ kind: CriterionKind; disabled?: boolean; withLevels?: boolean }>();
  const emit = defineEmits<{ pick: [item: QualityCriterionVO, levels: QualityCriterionVO[]] }>();
  const user = useUserStore();
  const { view } = criterionAccess(user);
  const allowed = computed(
    () => ['name', 'kind', 'disabledFlag', 'parentId'].every(view) && (!props.withLevels || props.kind !== 'ITEM' || view('accepted'))
  );
  const open = ref(false),
    busy = ref(false),
    total = ref(0);
  const rows = ref<QualityCriterionVO[]>([]);
  const query = reactive({ keyword: '', pageNum: 1, pageSize: PAGE_SIZE });
  let sequence = 0;
  function close() {
    ++sequence;
    open.value = false;
    rows.value = [];
    total.value = 0;
    busy.value = false;
    query.keyword = '';
  }
  async function page(pageNum: number) {
    if (!allowed.value || !open.value || busy.value) return;
    const seq = ++sequence,
      session = captureSession();
    busy.value = true;
    rows.value = [];
    query.pageNum = pageNum;
    try {
      const { data } = await api.page({ ...query, kind: props.kind, disabledFlag: false });
      if (seq !== sequence || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
    } catch (error) {
      if (seq === sequence && isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      if (seq === sequence) busy.value = false;
    }
  }
  const search = () => page(1);
  function reset() {
    query.keyword = '';
    void search();
  }
  function showModal() {
    if (!allowed.value || props.disabled) return;
    open.value = true;
    reset();
  }
  async function select(row: QualityCriterionVO) {
    if (props.disabled || busy.value || !allowed.value || row.kind !== props.kind || row.disabledFlag !== false) return;
    const seq = ++sequence,
      session = captureSession();
    busy.value = true;
    try {
      const [current, ...levels] = props.withLevels ? (await api.selection(row)).data : [row];
      if (seq !== sequence || !isCurrentSession(session) || !allowed.value || props.disabled) return;
      if (
        !current?.name ||
        current.id !== row.id ||
        current.version !== row.version ||
        current.disabledFlag !== false ||
        current.kind !== props.kind
      ) {
        message.warning('来源已变化，请重新查询');
        return;
      }
      emit('pick', current, levels);
      close();
    } catch (error) {
      if (seq === sequence && isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      if (seq === sequence) busy.value = false;
    }
  }
  watch(() => [props.kind, user.permissionVersion, user.fieldPermissionMap, allowed.value], close);
  onBeforeUnmount(close);
</script>
