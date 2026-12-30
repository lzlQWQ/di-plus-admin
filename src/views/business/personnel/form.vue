<template>
  <RecordPanel
    ref="panel"
    :open="opened"
    :title="(old.id || blocked ? '' : '新建') + page.title"
    :dialog-width="900"
    :draft="draft"
    :change-labels="labels"
    :dirty="dirty"
    :busy="busy"
    :tracking-ready="!loading"
    :navigation="!blocked && old.id ? navigation : undefined"
    :save-changes="readOnly ? undefined : save"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <a-alert v-else-if="batchResult" type="success" show-icon :message="batchResult" />
      <template v-if="opened && !loading && !blocked">
        <a-form ref="form" :model="draft" layout="vertical" :disabled="readOnly || saving">
          <a-card size="small" :bordered="false" :title="page.title">
            <a-row :gutter="16">
              <a-col
                v-for="f in displayed"
                :key="f.key"
                :xs="24"
                :sm="f.key === 'skills' ? 24 : 12"
                :lg="f.key === 'remark' || f.key === 'skills' ? 24 : f.key === 'workDate' && !old.id ? 16 : 8"
              >
                <a-form-item
                  :name="f.key"
                  :label="f.label"
                  :data-change-field="f.key"
                  :rules="canWrite(f) && (f.required || (old.id && f.key === 'code')) ? [{ required: true, message: '请填写' + f.label }] : []"
                >
                  <template v-if="!canWrite(f)">
                    {{ show(f) }}
                    <ReferenceValues v-if="f.key === 'teamId'" source="personnelTeam" label="班组" :id="teamValue"
                      :enabled="opened && canQuery() && view('teamId')" />
                  </template>
                  <div v-else-if="f.key === 'workDate' && !old.id" class="capacity-dates">
                    <a-date-picker
                      :value="textValue('workDate')"
                      value-format="YYYY-MM-DD"
                      placeholder="开始日期"
                      @update:value="assign('workDate', $event)"
                    />
                    <span>至</span>
                    <a-form-item-rest>
                      <a-date-picker
                        :value="textValue('endDate')"
                        value-format="YYYY-MM-DD"
                        placeholder="留空只登记一天"
                        data-change-field="endDate"
                        @update:value="setEndDate"
                      />
                    </a-form-item-rest>
                  </div>
                  <template v-else-if="f.key === 'grade'">
                    <a-input
                      :value="textValue('grade')"
                      :maxlength="f.max"
                      placeholder="填写等级"
                      allow-clear
                      @update:value="assign('grade', $event)"
                    >
                      <template v-if="gradeOptions.length" #addonAfter>
                        <a-form-item-rest>
                          <DictSelect
                            :dict-code="GRADE_DIRECTORY"
                            :options="gradeOptions"
                            :disabled="saving"
                            mode=""
                            width="115px"
                            placeholder="等级目录"
                            @change="chooseGrade"
                          />
                        </a-form-item-rest>
                      </template>
                    </a-input>
                  </template>
                  <div v-else-if="f.key === 'skills'" class="skill-input">
                    <a-form-item-rest v-if="skills.length">
                      <a-tree-select
                        :value="undefined"
                        :tree-data="skills"
                        v-bind="treeScrollProps(skills)"
                        :disabled="saving"
                        show-search
                        tree-node-filter-prop="value"
                        tree-default-expand-all
                        placeholder="从技能树追加"
                        @change="chooseSkill"
                      />
                    </a-form-item-rest>
                    <a-input
                      :value="textValue('skills')"
                      :maxlength="f.max"
                      :placeholder="f.placeholder"
                      allow-clear
                      @update:value="assign('skills', $event)"
                    />
                  </div>
                  <CommonSelect
                    v-else-if="f.key === 'teamId'"
                    type="personnelTeam"
                    :value="teamValue"
                    :historical-labels="teamLabels"
                    :disabled="saving"
                    @update:value="setTeam"
                  />
                  <a-date-picker
                    v-else-if="f.kind === 'LocalDate'"
                    :value="textValue(f.key)"
                    value-format="YYYY-MM-DD"
                    style="width: 100%"
                    @update:value="assign(f.key, $event)"
                  />
                  <a-checkbox v-else-if="f.kind === 'Boolean'" :checked="draft[f.key] === true" @update:checked="assign(f.key, $event)"
                    >是</a-checkbox
                  >
                  <DecimalNumber
                    v-else-if="f.kind === 'BigDecimal'"
                    :value="textValue(f.key)"
                    :min="0"
                    :max="24"
                    :precision="2"
                    :placeholder="f.placeholder"
                    style="width: 100%"
                    @update:value="assign(f.key, $event)"
                  />
                  <a-input-number
                    v-else-if="f.kind === 'Integer'"
                    :value="integerValue(f.key)"
                    :min="0"
                    :max="f.max"
                    :precision="0"
                    :placeholder="f.placeholder"
                    style="width: 100%"
                    @update:value="assign(f.key, $event)"
                  />
                  <a-input
                    v-else
                    :value="textValue(f.key)"
                    :maxlength="f.max"
                    :placeholder="f.placeholder"
                    allow-clear
                    @update:value="assign(f.key, $event)"
                  />
                  <div v-if="kind === 'capacity' && f.key === 'hours' && old.id && old.inheritHours != null" class="hour-source">
                    <span>{{ followsTeam ? '继承班组' : '手工固定' }}</span>
                    <a-button
                      v-if="canWrite(f) && (hourChange || followsTeam || user.canViewField('personnelTeam', 'hours'))"
                      type="link"
                      size="small"
                      :disabled="busy"
                      @click="changeSource"
                    >
                      {{ hourChange ? '撤销调整' : followsTeam ? '固定当前值' : '恢复继承' }}
                    </a-button>
                  </div>
                </a-form-item>
              </a-col>
            </a-row>
            <template v-if="kind === 'employee' && ratingsVisible">
              <a-typography-text type="secondary">三项评分各为 0 至 100 分。全部填写后按总分排名。</a-typography-text>
              <figure v-if="scores.length" class="employee-radar">
                <svg viewBox="-122 -122 244 244" role="img" aria-label="员工能力雷达图，编号对应右侧评分">
                  <polygon v-for="level in [25, 50, 75, 100]" :key="level" :points="points(level)" fill="none" stroke="currentColor" opacity="0.2" />
                  <g v-for="(axis, index) in axes" :key="index">
                    <line x1="0" y1="0" :x2="axis.x" :y2="axis.y" stroke="currentColor" opacity="0.25" />
                    <text :x="axis.x * 1.11" :y="axis.y * 1.11" fill="currentColor" text-anchor="middle" dominant-baseline="middle">
                      {{ index + 1 }}
                    </text>
                  </g>
                  <polygon :points="points()" fill="currentColor" fill-opacity="0.17" stroke="currentColor" stroke-width="2" />
                </svg>
                <figcaption>
                  <strong>能力雷达图</strong>
                  <ol>
                    <li v-for="(item, index) in scores" :key="index">{{ item.label }} {{ item.score }} 分</li>
                  </ol>
                  <a-typography-text v-if="scores.length > 3" type="secondary">扩展评分只作对照，不计入综合分。</a-typography-text>
                </figcaption>
              </figure>
            </template>
            <template v-if="kind === 'capacity' && showHours">
              <a-alert v-if="totals?.exceedsDay" type="warning" show-icon message="每人工时与每人加时合计不能超过 24 小时" />
              <template v-else-if="totals">
                <dl class="daily-hours" aria-live="polite">
                  <div v-for="metric in capacityMetrics" :key="metric.key">
                    <dt>{{ metric.label }}</dt>
                    <dd>{{ totals[metric.key] }}</dd>
                  </div>
                </dl>
                <a-typography-text type="secondary">
                  {{ totals.preview ? '按单日试算。' : '' }}正班和加班均按基础人数与增员人数之和计算。
                </a-typography-text>
              </template>
              <a-typography-text v-else-if="!old.id || (old.personHours != null && !readOnly)" type="secondary">
                基础人数或每人工时留空时，保存后按班组标准计算人时。
              </a-typography-text>
            </template>
            <template v-if="kind === 'capacity' && !old.id && draft.endDate && canSetDates">
              <a-form-item label="登记星期" name="weekdays" data-change-field="weekdays">
                <a-checkbox-group :value="weekdays" :options="WEEKDAYS" @change="setWeekdays" />
              </a-form-item>
              <a-alert
                show-icon
                :type="periodError ? 'warning' : 'info'"
                :message="periodError || '将登记 ' + days + ' 天。各日共用本次填写的资料和动态字段。任一天重复则整批不保存。'"
              />
            </template>
          </a-card>
        </a-form>
        <InlineFields :disabled="readOnly || saving" :unsaved="dirty" />
        <a-card v-if="history.length" size="small" :bordered="false" title="近期变更">
          <a-timeline>
            <a-timeline-item v-for="(entry, index) in history" :key="index">{{ entry }}</a-timeline-item>
          </a-timeline>
        </a-card>
        <a-card v-if="audit.length" size="small" :bordered="false" title="操作记录">
          <a-descriptions size="small" :column="2">
            <a-descriptions-item v-for="entry in audit" :key="entry.label" :label="entry.label">{{ entry.value }}</a-descriptions-item>
          </a-descriptions>
        </a-card>
      </template>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="busy" @click="closePanel()">{{ readOnly || (old.id && !dirty) ? '关闭' : '取消' }}</a-button>
        <a-button v-if="blocked && pendingRead && canQuery()" :loading="saving" @click="retryRead">重试读取</a-button>
        <a-button
          v-if="!readOnly"
          type="primary"
          :loading="saving"
          :disabled="loading || !!periodError || totals?.exceedsDay || (!!old.id && !dirty)"
          @click="save"
        >
          {{ !periodError && days > 1 ? '保存 ' + days + ' 天' : '保存' }}
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { employeeApi } from '/@/api/business/personnel/employee/employee-api';
  import { teamApi } from '/@/api/business/personnel/team/team-api';
  import { capacityApi } from '/@/api/business/personnel/capacity/capacity-api';
  import type { Cell, Payload, PersonnelRow } from '/@/api/business/personnel/personnel-model';
  import {
    appendSkill,
    capacityDays,
    capacityHours,
    capacityMetrics,
    GRADE_DIRECTORY,
    matchingDays,
    MAX_CAPACITY_DAYS,
    pages,
    payload,
    radarScores,
    SKILL_DIRECTORY,
    skillTree,
    visible,
    WEEKDAYS,
    type Field,
    type Kind,
  } from '/@/constants/business/personnel/personnel-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import { useDictStore } from '/@/store/modules/system/dict';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';

  const props = defineProps<{ kind: Kind; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const page = pages[props.kind];
  const api = { employee: employeeApi, team: teamApi, capacity: capacityApi }[props.kind];
  const extra = useInlineFields(page.resource);
  const user = useUserStore();
  const session = captureSession();
  const labels = {
    ...Object.fromEntries(page.fields.map((f) => [f.key, f.label])),
    endDate: '截止日期',
    weekdays: '登记星期',
    inheritHours: '工时继承',
  };
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const form = shallowRef<FormInstance>();
  const draft = ref<Payload>({});
  const old = ref<Payload>({});
  const teamName = ref<string>();
  const opened = ref(false);
  const saving = ref(false);
  const loading = ref(false);
  const blocked = ref('');
  type SavedDetail = { id: Id; version: number; token: number; count: number; restore?: () => Promise<void> };
  const pendingRead = shallowRef<SavedDetail>();
  const batchResult = ref('');
  const canQuery = () => user.hasPermission(page.permission + ':query');
  const busy = computed(() => saving.value || loading.value);
  const audit = ref<{ label: string; value: string }[]>([]);
  const history = ref<string[]>([]);
  let seq = 0;
  const view = (key: string) =>
    user.canViewField(page.resource, key) &&
    (key !== 'teamId' || (user.hasPermission('personnel:team:query') && user.canViewField('personnelTeam', 'name')));
  const displayed = computed(() => page.fields.filter((f) => f.key !== 'personHours' && (!f.calculated || !!old.value.id) && visible(f, view)));
  const showHours = computed(() => page.fields.some((f) => f.key === 'personHours' && visible(f, view)));
  const totals = computed(() => (showHours.value ? capacityHours(draft.value, view, old.value) : undefined));
  const readOnly = computed(() => !!blocked.value || !canQuery() || !user.hasPermission(page.permission + (old.value.id ? ':update' : ':add')));
  const canWrite = (f: Field) =>
    !readOnly.value &&
    !f.calculated &&
    !(f.fixed && old.value.id) &&
    view(f.key) &&
    user.canEditField(page.resource + (old.value.id ? '' : 'Create'), f.key);
  const hourChange = computed(() => draft.value.inheritHours !== old.value.inheritHours || draft.value.hours !== old.value.hours);
  const followsTeam = computed(() =>
    draft.value.hours === old.value.hours ? draft.value.inheritHours === true : draft.value.hours == null || draft.value.hours === ''
  );
  function changeSource() {
    if (readOnly.value || busy.value || props.kind !== 'capacity' || !old.value.id || !user.canEditField(page.resource, 'hours') || !view('hours')) return;
    if (hourChange.value) {
      draft.value.hours = old.value.hours;
      draft.value.inheritHours = old.value.inheritHours;
    } else if (followsTeam.value) draft.value.inheritHours = false;
    else if (user.canViewField('personnelTeam', 'hours')) draft.value.hours = null;
  }
  const dirty = computed(
    () =>
      !loading.value &&
      !blocked.value &&
      (hourChange.value || !!draft.value.endDate || extra.dirty.value || page.fields.some((f) => draft.value[f.key] !== old.value[f.key]))
  );
  const canSetDates = computed(() => displayed.value.some((field) => field.key === 'workDate' && canWrite(field)));
  const dateSpan = computed(() => (props.kind === 'capacity' && !old.value.id ? capacityDays(textValue('workDate'), textValue('endDate')) : 0));
  const weekdays = computed(() => (Array.isArray(draft.value.weekdays) ? draft.value.weekdays : WEEKDAYS.map((day) => day.value)));
  const days = computed(() => matchingDays(textValue('workDate'), dateSpan.value, weekdays.value));
  function setEndDate(value: string | null | undefined) {
    assign('endDate', value);
    if (!value) delete draft.value.weekdays;
  }
  function setWeekdays(value: number[]) {
    assign('weekdays', value);
  }
  const periodError = computed(() => {
    if (!draft.value.endDate) return '';
    if (!draft.value.workDate) return '请选择开始日期';
    if (dateSpan.value < 1) return '截止日期不能早于开始日期';
    if (dateSpan.value > MAX_CAPACITY_DAYS) return '起止日期跨度最多 ' + MAX_CAPACITY_DAYS + ' 天';
    return days.value ? '' : '请至少选择一个在日期范围内的星期';
  });
  const dict = useDictStore();
  const directory = (code: string) =>
    dict.getDictData(code).filter((entry) => !entry.disabledFlag && !entry.dictDisabledFlag && entry.dataLabel.trim());
  const gradeOptions = computed(() => directory(GRADE_DIRECTORY).filter((entry) => entry.dataLabel.length <= 32));
  const skills = computed(() => skillTree(directory(SKILL_DIRECTORY).map((entry) => entry.dataLabel)));
  function chooseGrade(key?: string) {
    const option = gradeOptions.value.find((entry) => entry.dataValue === key);
    if (option) assign('grade', option.dataLabel);
  }
  function chooseSkill(path: string) {
    const next = appendSkill(textValue('skills'), path);
    if (next.length > 256) return message.warning('技能合计最多 256 个字，请先精简已有内容');
    assign('skills', next);
  }
  const ratingsVisible = computed(() => ['qualityScore', 'speedScore', 'skillScore', 'totalScore'].every(view));
  const scores = computed(() => radarScores(draft.value, view, extra.visible.value, extra.design.values.value));
  const axes = computed(() =>
    scores.value.map((_entry, index) => {
      const angle = (2 * Math.PI * index) / scores.value.length;
      return { x: 100 * Math.sin(angle), y: -100 * Math.cos(angle) };
    })
  );
  function points(level?: number) {
    return axes.value
      .map((axis, index) => {
        const ratio = (level ?? scores.value[index].score) / 100;
        return [axis.x * ratio, axis.y * ratio].join(',');
      })
      .join(' ');
  }
  function assign(key: string, value: Cell) {
    draft.value[key] = value;
  }
  const teamValue = computed(() => textValue('teamId'));
  const teamLabels = computed(() => (typeof old.value.teamId === 'string' && teamName.value ? { [old.value.teamId]: teamName.value } : undefined));
  function textValue(key: string) {
    const raw = draft.value[key];
    return typeof raw === 'string' ? raw : undefined;
  }
  function integerValue(key: string) {
    const raw = draft.value[key];
    return typeof raw === 'number' ? raw : undefined;
  }
  function setTeam(value: unknown) {
    if (typeof value === 'string' || value == null) assign('teamId', value);
  }
  function show(field: Field) {
    if (field.key === 'teamId') return teamName.value || '—';
    if (field.kind === 'BigDecimal') return displayDecimal(draft.value[field.key]);
    if (field.key === 'totalScore') {
      if (!scores.value.length) return '—';
      return scores.value.slice(0, 3).reduce((sum, item) => sum + item.score, 0);
    }
    const value = draft.value[field.key];
    if (typeof value === 'boolean') return value ? '是' : '否';
    return value ?? '—';
  }
  function close() {
    seq++;
    opened.value = saving.value = loading.value = false;
    pendingRead.value = undefined;
    blocked.value = batchResult.value = '';
    draft.value = {};
    old.value = {};
    teamName.value = undefined;
    history.value = [];
    audit.value = [];
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, canQuery], close, { flush: 'sync' });
  function beforeLeave() {
    return !opened.value || panel.value?.requestClose() || false;
  }
  function initialize(row: PersonnelRow) {
    const values: Payload = { id: row.id, version: row.version };
    if (props.kind === 'capacity' && view('hours')) values.inheritHours = row.inheritHours;
    for (const f of page.fields) {
      const value = row[f.key];
      if (typeof value !== 'object' || value === null) values[f.key as string] = value;
    }
    old.value = values;
    draft.value = { ...values };
    teamName.value = row.teamName;
    history.value = user.hasPermission('support:dataChangeLog:query') && view('history') ? row.history ?? [] : [];
    audit.value = [];
    for (const [key, label] of [
      ['createByName', '创建人'],
      ['createTime', '创建时间'],
      ['updateByName', '更新人'],
      ['updateTime', '更新时间'],
    ] as const) {
      const value = row[key];
      if (value) audit.value.push({ label, value });
    }
  }
  async function showModal(id?: Id) {
    if (busy.value || !canQuery() || !isCurrentSession(session) || !(await beforeLeave())) return;
    close();
    blocked.value = '';
    if (!id) {
      const missing = page.fields.filter((f) => f.required && !canWrite(f));
      if (missing.length) return message.warning('缺少新增填写权限，' + missing.map((f) => f.label).join('、'));
    }
    const token = ++seq;
    loading.value = true;
    opened.value = true;
    try {
      let detail: PersonnelRow | undefined;
      if (id) {
        const { data } = await api.queryDetail(id);
        if (token !== seq || !isCurrentSession(session)) return;
        if (!data || data.id !== id || !Number.isSafeInteger(data.version)) return close();
        initialize(data);
        detail = data;
      }
      await extra.load(id, old.value.version, false, detail, !readOnly.value);
      if (token !== seq || !isCurrentSession(session)) return;
      await nextTick();
      panel.value?.resetChanges();
    } catch (error) {
      if (token !== seq || !isCurrentSession(session)) return;
      close();
      errorReporter.captureError(error);
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  function unavailable(receipt?: SavedDetail) {
    pendingRead.value = receipt;
    blocked.value = receipt
      ? '已保存，未能读取最新资料。可重试读取或关闭后刷新列表核对。'
      : '已保存，未能核对记录编号，请刷新列表核对';
    message.warning(blocked.value);
    return false;
  }
  // 多日登记只回读首日。重试不重新提交日期、人数或工时。
  async function readSaved(receipt: SavedDetail) {
    const { token, id, version, count, restore } = receipt;
    const active = () => token === seq && opened.value && canQuery() && isCurrentSession(session);
    if (!active()) return false;
    try {
      const { data: row } = await api.queryDetail(id);
      if (!active()) return false;
      if (!row || row.id !== id || !Number.isSafeInteger(row.version) || row.version < version) return unavailable(receipt);
      await extra.load(id, row.version, false, row, user.hasPermission(page.permission + ':update'), true);
      if (!active()) return false;
      if (!extra.ready.value || extra.problem.value) return unavailable(receipt);
      initialize(row);
      pendingRead.value = undefined;
      blocked.value = '';
      batchResult.value = count > 1 ? '已登记 ' + count + ' 天。当前显示首日，后续修改仅作用于当天。' : '';
      await nextTick();
      if (!active()) return false;
      form.value?.clearValidate?.();
      panel.value?.resetChanges();
      message.success(count > 1 ? '已登记 ' + count + ' 天' : '已保存');
      await restore?.();
      return true;
    } catch {
      return active() && unavailable(receipt);
    }
  }
  async function retryRead() {
    const receipt = pendingRead.value;
    if (!receipt || !blocked.value || busy.value || receipt.token !== seq) return;
    saving.value = true;
    try {
      await readSaved(receipt);
    } finally {
      if (receipt.token === seq) saving.value = false;
    }
  }
  async function save() {
    if (!opened.value || busy.value || readOnly.value || periodError.value || totals.value?.exceedsDay || !isCurrentSession(session)) return false;
    saving.value = true;
    const token = seq;
    const active = () => token === seq && opened.value && canQuery() && isCurrentSession(session);
    let saved = false;
    try {
      if (!extra.validate()) return;
      const valid = await form.value?.validateFields().then(
        () => true,
        () => false
      );
      if (!valid || !active() || readOnly.value) return false;
      const changes = payload(props.kind, draft.value, old.value, canWrite);
      // 固定原值也是用户明确编辑，服务端只接收工时本身，不接受来源标记。
      if (
        props.kind === 'capacity' &&
        old.value.inheritHours &&
        draft.value.inheritHours === false &&
        draft.value.hours === old.value.hours &&
        page.fields.some((f) => f.key === 'hours' && canWrite(f))
      )
        changes.hours = draft.value.hours;
      if (old.value.id && Object.keys(changes).length === 2 && !extra.dirty.value) return false;
      const data = extra.attach(changes);
      const restore = panel.value?.captureScroll?.();
      const count = days.value;
      let id = old.value.id;
      if (id) await api.update(data);
      else id = (await api.create(data))?.data;
      if (!active()) return false;
      saved = true;
      if (typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id) || (id.length === 19 && id > '9223372036854775807')) {
        emit('reloadList');
        return unavailable();
      }
      emit('reloadList', id);
      return await readSaved({ id, token, version: old.value.version ?? 0, count, restore });
    } catch (error) {
      if (!active()) return false;
      if (saved) return unavailable();
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) blocked.value = '请求结果未知，请关闭窗口并刷新列表核对后再操作';
      if (code === 30038 || code === 30005) blocked.value = '资料或权限已变化，请关闭窗口后刷新';
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === seq) saving.value = false;
    }
  }
  defineExpose({ showModal, beforeLeave, busy, opened });
  onBeforeUnmount(() => {
    seq++;
  });
</script>
<style scoped lang="less">
  .hour-source {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
    font-size: 12px;
    color: var(--ant-color-text-secondary);
  }
  .daily-hours {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 145px), 1fr));
    gap: 8px 16px;
    margin: 0 0 8px;
    font-variant-numeric: tabular-nums;
    div {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 4px 8px;
      padding: 8px 12px;
      background: var(--di-canvas);
      border-radius: 6px;
    }
    dt {
      color: var(--di-secondary);
      font-weight: normal;
    }
    dd {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }
  }
  .capacity-dates,
  .skill-input,
  .employee-radar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .capacity-dates :deep(.ant-picker),
  .skill-input :deep(.ant-select) {
    flex: 1 1 145px;
    min-width: 0;
  }
  .skill-input :deep(.ant-input-affix-wrapper) {
    flex: 3 1 240px;
  }
  .employee-radar {
    gap: 24px;
    margin: 12px 0 0;
    svg {
      width: min(100%, 210px);
      color: var(--di-primary, #5e43ca);
      font-size: 14px;
    }
    figcaption {
      flex: 1 1 180px;
      overflow-wrap: anywhere;
    }
    ol {
      padding-left: 22px;
      margin: 6px 0;
    }
  }
</style>
