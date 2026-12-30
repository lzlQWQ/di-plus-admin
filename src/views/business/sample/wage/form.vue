<template>
  <a-modal v-model:open="open" title="批量转样衣工资" width="min(820px, 96vw)" :closable="!busy" :mask-closable="false" :keyboard="!busy">
    <a-alert v-if="completed" :type="unconfirmed ? 'warning' : 'success'" :message="completed" show-icon />
    <a-form layout="vertical" :disabled="locked">
      <a-form-item label="工资日期" required><a-date-picker v-model:value="date" value-format="YYYY-MM-DD" /></a-form-item>
      <a-form-item label="已审核的生产记录" required>
        <a-space wrap>
          <a-select v-model:value="kind" :options="available" style="width: 170px" @change="() => search()" />
          <a-select
            show-search
            :filter-option="false"
            :value="undefined"
            :options="options"
            placeholder="搜索生产记录单号"
            style="width: 295px; max-width: 100%"
            @focus="search()"
            @search="search"
            @select="pick"
          >
            <template #option="{ label, value }">
              {{ label }}
              <small v-if="choiceNote(value)" style="display: block; white-space: normal">{{ choiceNote(value) }}</small>
            </template>
          </a-select>
        </a-space>
      </a-form-item>
      <p>整单引入该生产记录的所有计件行，每单可填不同工价。按员工合并生成工资草稿，已计薪来源不能重复使用。</p>
      <p v-if="canPrice">公司开启版单取价后，样板进度可按同款版单计件。每个进度节点须与一个工艺节点同名，按组内动作工价之和计价。</p>
      <a-list :data-source="rows" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }">
        <template #renderItem="{ item }"
          ><a-list-item
            ><a-space wrap>
              <strong>{{ item.label }}</strong>
              <small v-if="item.kind === 'progress' ? progressNote(item.id) : capacityNote(item.id)">
                {{ item.kind === 'progress' ? progressNote(item.id) : capacityNote(item.id) }}
              </small>
              <template v-if="item.patternId">
                <span>{{ item.patternLabel }} · 按节点取价</span>
                <small v-if="selectedPattern(item.patternId)">{{ selectedPattern(item.patternId) }}</small>
                <a-button v-if="!completed" type="link" :disabled="busy" @click="clearPattern(item)">改为手填</a-button>
              </template>
              <template v-else>
                <span>单价（元）</span>
                <DecimalNumber v-model:value="item.price" :disabled="locked" :min="0" :precision="8" :controls="false" />
              </template>
              <a-button v-if="!completed && canPrice && item.kind === 'progress'" :disabled="busy" @click="openPatterns(item)">选择版单</a-button>
              <a-button v-if="!completed" :disabled="busy" type="link" danger @click="remove(item.id)">移除</a-button>
            </a-space></a-list-item
          ></template
        >
      </a-list>
    </a-form>
    <template #footer
      ><div style="text-align: left">
        <a-space>
          <a-button :disabled="busy" @click="open = false">{{ completed ? '关闭' : '取消' }}</a-button>
          <a-button v-if="!completed" type="primary" :disabled="!rows.length" :loading="busy" @click="save">生成工资草稿</a-button>
        </a-space>
      </div></template
    >
  </a-modal>
  <a-modal :open="!!choosing" title="选择同款已审核版单" :mask-closable="false"
    :body-style="{ display: 'flex', flexDirection: 'column', gap: '8px' }" @cancel="cancelChoice">
    <ReferenceValues v-if="styleId" source="productItem" label="款号" :id="styleId" :enabled="open && canPrice && !!choosing" />
    <a-input-search v-model:value.trim="patternCode" style="flex: none" placeholder="按版号搜索" :maxlength="48" @search="findPatterns(1)" />
    <a-list :loading="loading" :data-source="patterns" style="min-height: 72px; overflow: auto; overflow-wrap: anywhere">
      <template #renderItem="{ item }">
        <a-list-item>
          <span>
            {{ item.itemCode }} · {{ patternLabel(item) }}
            <small v-if="patternNote(item.id)" style="display: block">{{ patternNote(item.id) }}</small>
          </span>
          <a-button :disabled="loading || !item.ieApproved" @click="setPattern(item)">{{ item.ieApproved ? '选用' : '工时未审' }}</a-button>
        </a-list-item>
      </template>
    </a-list>
    <template #footer>
      <a-pagination simple :disabled="loading" :current="page" :total="total" :page-size="PAGE_SIZE" @change="findPatterns" />
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useOptionNotes } from '/@/components/business/workforce/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { sampleApi } from '/@/api/business/sample/sample-api';
  import { wageApi, wageSource, type Production } from '/@/api/business/sample/wage/wage-api';
  import { patternApi } from '/@/api/business/product/pattern/pattern-api';
  import type { PatternVO } from '/@/api/business/product/pattern/pattern-model';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const open = ref(false),
    busy = ref(false),
    date = ref<string>();
  const completed = ref('');
  const unconfirmed = ref(false);
  const locked = computed(() => busy.value || !!completed.value);
  const kind = ref<Production['kind']>('progress');
  type Entry = Production & { label: string; patternLabel?: string };
  const rows = ref<Entry[]>([]);
  const canPrice = computed(
    () =>
      user.hasPermission('sample:wage:pattern') &&
      user.hasPermission('product:pattern:query') &&
      user.hasPermission('product:item:query') &&
      user.hasPermission('sample:order:query') &&
      user.hasPermission('support:dict:query') &&
      user.canViewField('sampleProgress', 'nodeId') &&
      user.canViewField('sampleOrder', 'number') &&
      user.canViewField('sampleOrder', 'status') &&
      user.canViewField('sampleOrder', 'styleId') &&
      user.canViewField('productItem', 'name') &&
      user.canViewField('productItem', 'code') &&
      ['approved', 'ieApproved', 'itemId', 'actions', 'seconds', 'frequency', 'rate', 'rateUnit', 'node', 'price', 'patternCode', 'revision'].every(
        (key) => user.canViewField('productPattern', key)
      )
  );
  const choosing = ref<Entry>(),
    styleId = ref<Id>(),
    patternCode = ref('');
  const patterns = ref<PatternVO[]>([]),
    loading = ref(false),
    page = ref(1),
    total = ref(0);
  let pickSeq = 0;
  const patternLabel = (row: PatternVO) => '版号 ' + row.patternCode + ' · 版次 ' + row.revision;
  function cancelChoice() {
    ++pickSeq;
    choosing.value = undefined;
    patterns.value = [];
    styleId.value = undefined;
    loading.value = false;
    total.value = 0;
  }
  function clearPattern(item: Entry) {
    if (locked.value) return;
    item.patternId = undefined;
    item.patternVersion = undefined;
    item.patternLabel = undefined;
  }
  function setPattern(row: PatternVO) {
    const item = choosing.value;
    if (locked.value || !item || !canPrice.value || loading.value || !row.approved || !row.ieApproved || row.itemId !== styleId.value) return;
    item.patternId = row.id;
    item.patternVersion = row.version;
    item.patternLabel = patternLabel(row);
    item.price = undefined;
    cancelChoice();
  }
  async function openPatterns(item: Entry) {
    if (locked.value) return;
    if (busy.value || !canPrice.value || item.kind !== 'progress') return;
    cancelChoice();
    choosing.value = item;
    patternCode.value = '';
    loading.value = true;
    const token = ++pickSeq,
      session = captureSession();
    try {
      const { data: source } = await sampleApi('progress').detail(item.id);
      if (token !== pickSeq || !isCurrentSession(session)) return;
      if (source.status !== 'APPROVED' || source.version !== item.version || typeof source.sourceId !== 'string') {
        message.warning('请重新选择已审核且可查看来源的生产进度');
        cancelChoice();
        return;
      }
      const { data: order } = await sampleApi('order').detail(source.sourceId);
      if (token !== pickSeq || !isCurrentSession(session)) return;
      if (order.status !== 'APPROVED' || typeof order.styleId !== 'string') {
        message.warning('请检查样品订单审核状态和款号权限');
        cancelChoice();
        return;
      }
      styleId.value = order.styleId;
      await findPatterns(1);
    } catch (error) {
      if (token === pickSeq && isCurrentSession(session)) {
        errorReporter.captureError(error);
        cancelChoice();
      }
    }
  }
  async function findPatterns(current: number) {
    if (!styleId.value || !canPrice.value) return;
    const token = ++pickSeq,
      session = captureSession();
    patterns.value = [];
    loading.value = true;
    try {
      const { data } = await patternApi('productPattern').page({
        itemId: styleId.value,
        approved: true,
        patternCode: patternCode.value,
        pageNum: current,
        pageSize: PAGE_SIZE,
      });
      if (token !== pickSeq || !isCurrentSession(session)) return;
      patterns.value = data.list;
      page.value = current;
      total.value = Number(data.total);
    } catch (error) {
      if (token === pickSeq && isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      if (token === pickSeq) loading.value = false;
    }
  }
  watch(
    () => [user.permissionVersion, user.loginStamp],
    () => {
      ++seq;
      cancelChoice();
      rows.value = [];
      options.value = [];
      open.value = false;
    }
  );
  const options = ref<{ value: string; version: number; label: string }[]>([]);
  const available = computed(() =>
    [
      { value: 'progress' as const, label: '样板生产进度' },
      { value: 'capacity' as const, label: '样衣产能登记' },
    ].filter(
      (o) =>
        user.hasPermission('sample:' + o.value + ':query') &&
        ['number', 'status', 'lines', 'sourceId', 'employeeId', 'quantity'].every((k) =>
          user.canViewField(o.value === 'progress' ? 'sampleProgress' : 'sampleCapacity', k)
        )
    )
  );
  let seq = 0;
  onBeforeUnmount(() => { ++seq; ++pickSeq; });
  function remove(id: string) {
    if (locked.value) return;
    rows.value = rows.value.filter((r) => r.id !== id);
  }
  function showModal() {
    if (busy.value || open.value) return;
    completed.value = '';
    unconfirmed.value = false;
    // 同一会话内关闭后立即重开时，上一轮生产记录查询也必须失效。
    ++seq;
    cancelChoice();
    if (!available.value.length) {
      message.warning('请核对生产记录和员工的查看权限');
      return;
    }
    date.value = undefined;
    rows.value = [];
    options.value = [];
    kind.value = available.value[0].value;
    open.value = true;
  }
  async function search(keyword?: string) {
    if (locked.value || !open.value) return;
    const token = ++seq,
      session = captureSession();
    options.value = [];
    const { data } = await sampleApi(kind.value).page({ pageNum: 1, pageSize: PAGE_SIZE, status: 'APPROVED', keyword });
    if (token !== seq || !isCurrentSession(session) || !open.value) return;
    options.value = data.list.flatMap((r) =>
      r.id && typeof r.number === 'string' && r.version != null && !rows.value.some((v) => v.id === r.id)
        ? [{ value: r.id, label: r.number, version: r.version }]
        : []
    );
  }
  function pick(id: string) {
    if (locked.value || !open.value) return;
    const source = options.value.find((o) => o.value === id);
    if (!source || rows.value.some((r) => r.id === id)) return;
    if (rows.value.length >= 50) {
      message.warning('每批最多 50 张生产记录');
      return;
    }
    rows.value.push({ id, version: source.version, kind: kind.value, label: source.label, price: '' });
  }
  async function save() {
    if (!open.value || locked.value || !rows.value.length || choosing.value || rows.value.some((row) => !available.value.some((o) => o.value === row.kind))) return;
    const token = ++seq;
    const session = captureSession();
    busy.value = true;
    try {
      if (!date.value || rows.value.some((r) => (r.patternId ? !canPrice.value || r.kind !== 'progress' || r.patternVersion == null : !r.price))) {
        message.warning('请选择日期并逐单核准工价');
        return;
      }
      const { data } = await wageApi.batch(date.value, rows.value.map(wageSource));
      if (!open.value || token !== seq || !isCurrentSession(session)) return;
      unconfirmed.value = !Array.isArray(data) || !data.length || data.some((id) => typeof id !== 'string' || !id);
      completed.value = unconfirmed.value ? '已保存，请到工资列表核对生成结果' : '已生成 ' + data.length + ' 张工资草稿，请到工资列表核对';
      if (unconfirmed.value) message.warning(completed.value);
      else message.success(completed.value);
      emit('reloadList');
    } catch (error) {
      if (!open.value || token !== seq || !isCurrentSession(session)) return;
      errorReporter.captureError(error);
      const e = error as { data?: { code?: number }; response?: { status?: number } };
      if (e.data?.code === 30004 || e.data?.code === 30038 || (e.data?.code == null && e.response?.status !== 403)) {
        unconfirmed.value = true;
        completed.value = '工资草稿生成结果未明，请刷新核对后再操作';
        message.warning(completed.value);
        emit('reloadList');
      }
    } finally {
      busy.value = false;
    }
  }
  defineExpose({ showModal });

  const canReadSource = (source: Production['kind']) => open.value && available.value.some((entry) => entry.value === source);
  const choiceNote = useOptionNotes(() => options.value, () => canReadSource(kind.value) && !!options.value.length && !locked.value, [
    { source: () => kind.value === 'progress' ? 'sampleProgress' : 'sampleCapacity', label: '来源', slot: 'production', id: (row) => row.value },
  ]);
  function rowNotes(source: Production['kind']) {
    return useOptionNotes(
      () => rows.value.filter((entry) => entry.kind === source),
      () => canReadSource(source) && rows.value.some((row) => row.kind === source),
      [{ source: source === 'progress' ? 'sampleProgress' : 'sampleCapacity', slot: source, label: '来源', id: (row) => row.id }]
    );
  }
  const progressNote = rowNotes('progress');
  const capacityNote = rowNotes('capacity');
  const patternNote = useOptionNotes(
    () => patterns.value.filter((item) => item.itemId === styleId.value),
    () => open.value && canPrice.value && !!choosing.value && !!styleId.value && !loading.value,
    [{ source: 'productPattern', slot: 'pattern', label: '版单', id: (row) => row.id }]
  );
  const selectedPattern = useOptionNotes(
    () => rows.value.filter((row) => row.kind === 'progress' && !!row.patternId),
    () => canPrice.value && canReadSource('progress') && rows.value.some((row) => !!row.patternId),
    [{ source: 'productPattern', slot: 'pattern', label: '版单', id: (row) => row.patternId }]
  );
</script>
