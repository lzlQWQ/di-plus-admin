<template>
  <a-button v-if="permitted" :disabled="disabled || visible || !editableSheet(row)" @click="open">复制版单工时</a-button>
  <RecordPanel
    :open="visible"
    :initial-dock-width="1060"
    :dirty="false"
    title="复制版单工时"
    :busy="saving"
    :before-close="cancelConfirm"
    @close="reset"
  >
    <a-spin :spinning="reading">
      <div v-if="allowed && target" class="ie-copy" :inert="saving || confirming || undefined">
        <RecordSection title="目标版单">
          <template #meta>{{ title(target) }}</template>
          <CopyIeRows v-if="target.actions.length" :rows="target.actions" :disabled="locked" @filtered="targetFiltered = $event" />
          <span v-else>目标尚无工时，只可追加。</span>
        </RecordSection>
        <RecordSection title="选择来源">
          <a-form class="query-form" :model="query" :disabled="locked" @finish="search">
            <a-row class="query-form-row">
              <a-form-item class="query-form-item" label="款号">
                <ItemPicker
                  kind="productionOrder"
                  show-code
                  :show-name="false"
                  :disabled="locked"
                  :label="itemCode"
                  :value="query.itemId"
                  class="picker"
                  @pick="pick"
                />
              </a-form-item>
              <a-form-item class="query-form-item" label="版号">
                <a-input v-model:value.trim="query.patternCode" allow-clear :maxlength="48" />
              </a-form-item>
              <a-form-item v-if="view('name')" class="query-form-item" label="名称">
                <a-input v-model:value.trim="query.keyword" allow-clear :maxlength="80" />
              </a-form-item>
              <a-form-item class="query-form-item">
                <a-space>
                  <a-button type="primary" html-type="submit">查询</a-button>
                  <a-button @click="clearFilters">重置</a-button>
                </a-space>
              </a-form-item>
            </a-row>
          </a-form>
          <a-radio-group v-if="options.length" :value="source?.id" :disabled="locked" class="choices">
            <a-radio v-for="entry in options" :key="entry.id" :value="entry.id" :disabled="entry.id === target.id" @change="loadSource(entry)">
              {{ title(entry) }} {{ entry.id === target.id ? '（当前目标）' : '' }}
              <ReferenceLabel :detail="details(entry.id)" />
            </a-radio>
          </a-radio-group>
          <a-empty v-else-if="!reading" description="未找到可选版单" />
          <div v-if="total" class="query-table-page">
            <a-pagination
              :current="query.pageNum"
              :page-size="query.pageSize"
              :total="total"
              :show-total="showTableTotal"
              :page-size-options="PAGE_SIZE_OPTIONS"
              :disabled="locked"
              show-size-changer
              show-quick-jumper
              show-less-items
              @change="find"
            />
          </div>
        </RecordSection>
        <RecordSection v-if="source" title="勾选工时">
          <template #meta>{{ title(source) }}</template>
          <CopyIeRows :key="source.id" v-model:checked="checked" :rows="source.actions" :disabled="locked" pick />
          <a-radio-group v-model:value="replace" :disabled="locked">
            <a-radio :value="false">追加到末尾</a-radio>
            <a-radio :value="true" :disabled="!!replacementIssue">覆盖全部原动作</a-radio>
          </a-radio-group>
          <p>{{ replacementIssue || '覆盖将移除目标全部原动作。原动作有动态列值时系统会阻止覆盖。' }}</p>
          <p>新行按当前精度计算工时和工价，不复制审批、动态列或纸样。追加保留目标原行及工价。</p>
          <a-alert v-if="plan.issue && checked.length" type="warning" show-icon :message="plan.issue" />
        </RecordSection>
      </div>
    </a-spin>
    <template #footer="{ close }">
      <div v-if="confirming && target && source" role="alert" class="confirm">
        从 {{ title(source) }} 取 {{ checked.length }} 行至 {{ title(target) }}。
        {{ replace ? '将移除目标原有的全部 ' + target.actions.length + ' 行，确认覆盖？' : '保留原有 ' + target.actions.length + ' 行，确认追加？' }}
      </div>
      <a-space wrap>
        <a-button :disabled="saving" @click="close">{{ confirming ? '返回选择' : '取消' }}</a-button>
        <a-button v-if="confirming" :loading="saving" :danger="replace" type="primary" :disabled="!plan.input" @click="submit">
          {{ replace ? '确认覆盖全部原动作' : '确认追加' }}
        </a-button>
        <a-button v-else type="primary" :disabled="locked || !plan.input" @click="confirming = true">
          {{ replace ? '核对覆盖' : '核对追加' }}（{{ checked.length }} 行）
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { copyPatternIe, patternApi } from '/@/api/business/product/pattern/pattern-api';
  import type { PatternQuery, PatternVO } from '/@/api/business/product/pattern/pattern-model';
  import { access, uncertain } from '/@/constants/business/product/pattern/pattern-const';
  import { blockReplace, canCopyIe, copiedBack, editableSheet, iePlan, isSheet, type Sheet } from '/@/constants/business/product/pattern/copy-ie';
  import CopyIeRows from './copy-ie-rows.vue';

  const props = defineProps<{ row?: PatternVO; disabled: boolean }>();
  const emit = defineEmits<{ active: [active: boolean]; reload: [id: Id] }>();
  const user = useUserStore();
  const { view } = access('productPattern', user);
  const api = patternApi('productPattern');
  const permitted = computed(() => canCopyIe(user));
  const session = shallowRef<ReturnType<typeof captureSession>>();
  const visible = ref(false);
  const saving = ref(false);
  const reading = ref(false);
  const confirming = ref(false);
  const locked = computed(() => saving.value || reading.value || confirming.value);
  const allowed = computed(() => permitted.value && !!session.value && isCurrentSession(session.value));
  const target = shallowRef<Sheet>();
  const source = shallowRef<Sheet>();
  const options = shallowRef<PatternVO[]>([]);
  const checked = ref<Id[]>([]);
  const replace = ref(false);
  const targetFiltered = ref(false);
  const replacementIssue = computed(() => targetFiltered.value ? '请先重置目标原动作筛选再覆盖'
    : target.value ? blockReplace(target.value) : '请先重新查询目标版单');
  const query = reactive<PatternQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const itemCode = ref('');
  const plan = computed(() => {
    if (replace.value && replacementIssue.value) return { issue: replacementIssue.value, input: undefined };
    return iePlan(target.value, source.value, checked.value, replace.value);
  });
  const details = useReferenceOptions({
    source: 'productPattern',
    label: '版单',
    rows: () => options.value.map(({ id }) => ({ value: id })),
    enabled: () => visible.value && allowed.value,
  });
  let generation = 0;
  const valid = (ticket: number) => ticket === generation && visible.value && allowed.value && !!session.value && isCurrentSession(session.value);

  function title(row: PatternVO) {
    return [row.itemCode, row.patternCode, row.revision, view('name') && row.name,
      row.approved ? '已审' : '未审', row.ieApproved ? '工时已审' : '工时未审'].filter(Boolean).join(' · ');
  }
  function clearSelection() {
    source.value = undefined;
    checked.value = [];
    replace.value = false;
    confirming.value = false;
  }
  function cancelConfirm() {
    if (!confirming.value) return true;
    confirming.value = false;
    return false;
  }
  function reset() {
    generation++;
    visible.value = false;
    clearSelection();
    reading.value = false;
    saving.value = false;
    target.value = undefined;
    targetFiltered.value = false;
    session.value = undefined;
    options.value = [];
    total.value = 0;
    itemCode.value = '';
    Object.assign(query, { itemId: undefined, patternCode: undefined, keyword: undefined, pageNum: 1 });
    emit('active', false);
  }

  function finishRead(ticket: number) {
    if (ticket !== generation) return;
    if (!valid(ticket)) reset();
    else reading.value = false;
  }
  function failedRead(error: unknown, ticket: number) {
    if (!valid(ticket)) return;
    errorReporter.captureError(error);
    const id = props.row?.id;
    reset();
    if (id) emit('reload', id);
  }
  async function open() {
    const row = props.row;
    if (props.disabled || !row || visible.value || !permitted.value || !editableSheet(row)) return;
    const ticket = ++generation;
    session.value = captureSession();
    visible.value = true;
    reading.value = true;
    emit('active', true);
    try {
      const { data } = await api.detail(row.id);
      if (!valid(ticket)) return;
      if (!isSheet(data) || data.id !== row.id || data.version !== row.version || !editableSheet(data)) {
        message.warning('目标版单、审核状态或查看权限已变化，请刷新后重选');
        reset();
        emit('reload', row.id);
        return;
      }
      target.value = data;
    } catch (error) {
      failedRead(error, ticket);
    } finally {
      finishRead(ticket);
    }
    if (valid(ticket)) await find(1);
  }
  const search = () => find(1);
  function clearFilters() {
    if (locked.value) return;
    Object.assign(query, { itemId: undefined, patternCode: undefined, keyword: undefined });
    itemCode.value = '';
    void search();
  }
  function pick(id: Id, code: string) {
    if (locked.value) return;
    query.itemId = id;
    itemCode.value = code;
    void search();
  }
  async function find(page: number, size = query.pageSize) {
    if (!allowed.value || locked.value || !target.value) return;
    const ticket = ++generation;
    clearSelection();
    options.value = [];
    reading.value = true;
    query.pageNum = size === query.pageSize ? page : 1;
    query.pageSize = size;
    try {
      const { data } = await api.page({ ...query });
      if (!valid(ticket)) return;
      options.value = data.list;
      total.value = Number(data.total);
    } catch (error) {
      failedRead(error, ticket);
    } finally {
      finishRead(ticket);
    }
  }
  async function loadSource(entry: PatternVO) {
    if (!allowed.value || locked.value || !target.value || entry.id === target.value.id || !options.value.includes(entry)) return;
    const ticket = ++generation;
    clearSelection();
    reading.value = true;
    try {
      const { data } = await api.detail(entry.id);
      if (!valid(ticket)) return;
      if (!isSheet(data) || data.id !== entry.id || data.version !== entry.version) {
        message.warning('来源版单已变化或明细不可见，请重新查询');
        return;
      }
      if (!data.actions.length) {
        message.warning('该版单尚无工时，请另选来源');
        return;
      }
      source.value = data;
    } catch (error) {
      failedRead(error, ticket);
    } finally {
      finishRead(ticket);
    }
  }
  async function submit() {
    const from = source.value;
    const old = target.value;
    const request = plan.value.input;
    if (!from || !old || !request || !permitted.value || !allowed.value || !confirming.value || saving.value || reading.value) return;
    const ticket = ++generation;
    saving.value = true;
    let acknowledged = false;
    try {
      const { data } = await copyPatternIe(request);
      if (!valid(ticket)) return;
      if (data !== old.id) throw new Error('工时复制返回的目标与原单不符');
      acknowledged = true;
      const result = await api.detail(old.id);
      if (!valid(ticket)) return;
      if (!copiedBack(old, from, request, result.data)) throw new Error('工时复制后的记录或版本与预期不符');
      message.success('已复制 ' + request.lineIds.length + ' 行工时，目标版单已更新');
    } catch (error) {
      if (!valid(ticket)) return;
      errorReporter.captureError(error);
      if (acknowledged) message.warning('已收到复制成功的响应，但目标回读失败。请核对原单，勿重复复制。');
      else if (uncertain(error)) message.warning('本次结果未明，请先核对目标版单，勿重复提交。');
    } finally {
      if (ticket === generation) {
        const fresh = valid(ticket);
        reset();
        if (fresh) emit('reload', old.id);
      }
    }
  }

  // 授权、会话或父列表目标变化立即丢弃旧详情，在途回包不得恢复原选择。
  watch(allowed, (value) => { if (!value && visible.value) reset(); }, { flush: 'sync' });
  watch(() => [user.permissionVersion, user.fieldPermissionMap, props.row?.id, props.row?.version], () => {
    if (visible.value) reset();
  }, { flush: 'sync' });
  watch(() => PAGE_SIZE_OPTIONS.join(','), () => {
    if (!PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) {
      query.pageSize = PAGE_SIZE;
      if (visible.value && !saving.value) reset();
    }
  });
  onBeforeUnmount(() => { if (visible.value) reset(); });
</script>

<style scoped>
  .ie-copy,
  .choices {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  .choices {
    max-height: min(220px, 28dvh);
    padding: 8px;
    overflow: auto;
    overflow-wrap: anywhere;
  }
  .picker {
    width: min(205px, 100%);
  }
  .confirm {
    margin-bottom: 10px;
    overflow-wrap: anywhere;
    text-align: start;
  }
  .ie-copy p {
    margin: 6px 0;
  }
</style>
