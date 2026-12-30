<template>
  <RecordPanel
    :open="true"
    :title="manage ? '临时面料档案' : review ? '核对待开发面料' : '选择待开发面料'"
    :dialog-width="1120"
    :dirty="false"
    :busy="creating"
    @close="close"
  >
    <a-form v-if="!review" class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="临时面料" class="query-form-item">
          <a-input v-model:value="keyword" allow-clear placeholder="临时码或品名" :maxlength="160" :disabled="busy" />
        </a-form-item>
        <a-form-item v-if="manage" class="query-form-item">
          <a-checkbox :checked="!!query.includeTransferred" :disabled="busy" @change="includeTransferred">包含已转单</a-checkbox>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading" :disabled="creating">查询</a-button>
            <a-button :disabled="busy" @click="reset">重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-alert v-if="problem" class="browser-warning" show-icon type="warning" :message="problem" />
    <MaterialLines
      ref="table"
      :key="review ? 'basket' : 'candidate'"
      :mode="review ? 'basket' : 'candidate'"
      :rows="review ? selected : rows"
      :categories="categories ?? localCategories"
      :query="review ? undefined : query"
      :total="total"
      :disabled="busy"
      :loading="loading"
      :checked="checked"
      :excluded="excluded"
      :at-limit="selected.length >= available"
      :selectable="!manage"
      :manage="manage"
      @temporary="openTemporary"
      @check="check"
      @query="load(1)"
      @page="changePage"
      @hidden="hidden = $event"
    >
      <template #tools>
        <a-button v-if="!review && canCreateTemporary()" :disabled="busy" @click="openTemporary()">新增临时面料</a-button>
        <a-button v-if="!manage" :disabled="busy || (!review && !selected.length)" @click="switchView">
          {{ review ? '返回待开发' : '查看已选（' + selected.length + '）' }}
        </a-button>
        <a-button v-if="selected.length" :disabled="busy" @click="check([])">清空已选</a-button>
        <span class="browser-hint" role="status">
          {{
            manage
              ? '双击编辑，已转单的临时面料只读。'
              : review
              ? '取消勾选可移除，保存开发单后才占用临时面料。'
              : '跨页保留选择，还可选 ' + (available - selected.length) + ' 行。'
          }}
        </span>
      </template>
    </MaterialLines>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="creating" @click="close">{{ manage ? '关闭' : '取消' }}</a-button>
        <a-button v-if="!manage" type="primary" :disabled="busy || !selected.length || (review && hidden)" @click="confirm">
          {{ review ? '带入开发单' : '核对已选' }}（{{ selected.length }}）
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
  <TemporaryForm v-if="creating" :id="currentId" @observed="observed" @saved="created" @close="finishTemporary" />
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import MaterialLines from '/@/views/business/material/development/components/material-lines.vue';
  import TemporaryForm from '/@/views/business/material/development/components/temporary-form.vue';
  import { developmentAccess, maxLines, temporaryLine } from '/@/constants/business/material/development/development-const';
  import { developmentApi } from '/@/api/business/material/development/development-api';
  import { materialCategoryApi } from '/@/api/business/material/category/category-api';
  import type { DevelopmentLine, TemporaryQuery } from '/@/api/business/material/development/development-model';
  import type { Id } from '/@/types/id';

  const props = defineProps<{
    existing?: DevelopmentLine[];
    categories?: ReadonlyMap<Id, string>;
    apply?: (additions: DevelopmentLine[]) => string | undefined;
    manage?: boolean;
  }>();
  const emit = defineEmits<{ close: [] }>();
  const user = useUserStore();
  const { canCreateTemporary, canChooseTemporary, canManageTemporary, categoryView } = developmentAccess(user);
  const table = shallowRef<InstanceType<typeof MaterialLines>>();
  const localCategories = shallowRef(new Map<Id, string>());
  const currentId = ref<Id>();
  const query = reactive<TemporaryQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const keyword = ref(''),
    total = ref(0),
    problem = ref('');
  const creating = ref(false),
    review = ref(false),
    loading = ref(false),
    hidden = ref(false);
  const busy = computed(() => loading.value || creating.value);
  const rows = shallowRef<DevelopmentLine[]>([]);
  const selected = shallowRef<DevelopmentLine[]>([]);
  const checked = computed(() => selected.value.map((row) => row.temporaryId));
  const excluded = computed(() => new Set(props.existing?.map((row) => row.temporaryId)));
  const available = computed(() => Math.max(0, maxLines - (props.existing?.length ?? 0)));
  const session = captureSession();
  let active = true,
    epoch = 0,
    refresh = false;
  const valid = (seq = epoch) => active && seq === epoch && isCurrentSession(session) && (props.manage ? canManageTemporary() : canChooseTemporary());
  function close() {
    if (creating.value) return;
    ++epoch;
    active = false;
    emit('close');
  }
  function check(keys: Id[]) {
    if (!valid() || busy.value || props.manage) return;
    if (keys.length > available.value) {
      problem.value = '每单最多 ' + maxLines + ' 行，本次还可选 ' + (available.value - selected.value.length) + ' 行。';
      return;
    }
    const candidates = new Map([...selected.value, ...(review.value ? [] : rows.value)].map((row) => [row.temporaryId, row]));
    const next: DevelopmentLine[] = [];
    for (const id of new Set(keys)) {
      const item = candidates.get(id);
      if (!item || excluded.value.has(id) || item.temporaryVersion == null) {
        problem.value = '临时面料已变化，请重新查询。';
        return;
      }
      next.push(item);
    }
    problem.value = '';
    selected.value = next;
    if (review.value && !next.length) switchView();
  }
  function switchView() {
    if (props.manage || !valid() || busy.value || (!review.value && !selected.value.length)) return;
    review.value = !review.value;
    hidden.value = false;
    problem.value = '';
    if (!review.value && refresh) void load(1);
  }
  function confirm() {
    if (props.manage || !props.apply || !valid() || busy.value || !selected.value.length || (review.value && hidden.value)) return;
    if (!review.value) return switchView();
    const issue = props.apply(selected.value);
    if (issue) problem.value = issue;
    else close();
  }
  function changePage(page: number, size: number) {
    if (busy.value) return;
    void load(size === query.pageSize ? page : 1, size);
  }
  let savedId: Id | undefined;
  const changed = new Set<Id>();
  function openTemporary(id?: Id) {
    if (!valid() || busy.value || review.value || (id ? !rows.value.some((row) => row.temporaryId === id) : !canCreateTemporary())) return;
    currentId.value = id;
    creating.value = true;
  }
  function created(id?: Id) {
    if (!valid() || !creating.value) return;
    if (id) changed.add(id);
    savedId = id;
    refresh = true;
  }
  function observed(id: Id, version: number, editable?: boolean) {
    if (!valid() || !creating.value || id !== currentId.value) return;
    const previous = rows.value.find((row) => row.temporaryId === id);
    if (!previous || previous.temporaryVersion !== version || (canManageTemporary() && previous.temporaryEditable !== editable)) {
      changed.add(id);
      refresh = true;
    }
  }
  async function finishTemporary() {
    const refreshId = savedId ?? currentId.value;
    creating.value = false;
    currentId.value = savedId = undefined;
    if (!valid()) return;
    const outdated = selected.value.some((row) => changed.has(row.temporaryId));
    if (outdated) selected.value = selected.value.filter((row) => !changed.has(row.temporaryId));
    changed.clear();
    if (!refresh) return;
    const action = load(query.pageNum),
      seq = epoch;
    await action;
    await nextTick();
    if (!valid(seq) || creating.value) return;
    if (refreshId && rows.value.some((row) => row.temporaryId === refreshId)) table.value?.locate(refreshId);
    if (outdated && !problem.value) problem.value = '已修改的临时面料已取消勾选，请核对最新资料后重新选入。';
  }
  function includeTransferred(event: { target: { checked: boolean } }) {
    if (!valid() || !props.manage || busy.value) return;
    query.includeTransferred = event.target.checked;
    search();
  }
  function reset() {
    if (busy.value) return;
    keyword.value = '';
    delete query.includeTransferred;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    search();
  }
  function search() {
    if (busy.value || review.value) return;
    query.keyword = keyword.value.trim();
    void load(1);
  }
  async function load(pageNum: number, pageSize = query.pageSize) {
    if (!valid() || review.value || creating.value) return;
    const seq = ++epoch;
    refresh = false;
    loading.value = true;
    problem.value = '';
    rows.value = [];
    Object.assign(query, { pageNum, pageSize });
    try {
      const { data } = await developmentApi.temporaryPage({ ...query });
      if (!valid(seq)) return;
      rows.value = data.list.map(temporaryLine);
      total.value = Number(data.total);
      const versions = new Map(rows.value.map((row) => [row.temporaryId, row.temporaryVersion]));
      if (selected.value.some((row) => versions.has(row.temporaryId) && versions.get(row.temporaryId) !== row.temporaryVersion)) {
        selected.value = selected.value.filter((row) => !versions.has(row.temporaryId) || versions.get(row.temporaryId) === row.temporaryVersion);
        problem.value = '部分已选面料版本已变化，已取消相应勾选，请重新核对。';
      }
    } catch (error) {
      if (valid(seq)) {
        total.value = 0;
        problem.value = '加载待开发面料失败，请重新查询。';
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === epoch) loading.value = false;
    }
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) return;
      query.pageSize = PAGE_SIZE;
      refresh = true;
      if (!review.value && !creating.value) void load(1);
    }
  );
  onMounted(async () => {
    search();
    if (props.categories || !valid() || !categoryView()) return;
    try {
      const { data } = await materialCategoryApi.queryList();
      if (valid() && categoryView())
        localCategories.value = new Map(
          data.map((row) => [
            row.id,
            [user.canViewField('materialCategory', 'code') && row.code, user.canViewField('materialCategory', 'name') && row.name]
              .filter(Boolean)
              .join(' · '),
          ])
        );
    } catch (error) {
      if (valid()) errorReporter.captureError(error);
    }
  });
  onBeforeUnmount(() => {
    active = false;
    ++epoch;
  });
</script>
<style scoped>
  .browser-hint {
    color: var(--di-secondary);
  }
  .browser-warning {
    margin-bottom: 8px;
  }
</style>
