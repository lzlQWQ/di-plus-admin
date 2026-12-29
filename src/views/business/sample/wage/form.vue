<template>
  <a-modal v-model:open="open" title="批量转样衣工资" width="min(820px, 96vw)" :closable="!busy" :mask-closable="false" :keyboard="!busy">
    <a-form layout="vertical" :disabled="busy">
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
          />
        </a-space>
      </a-form-item>
      <p>整单引入该生产记录的所有计件行，每单可填不同工价。按员工合并生成工资草稿，已计薪来源不能重复使用。</p>
      <a-list :data-source="rows" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }">
        <template #renderItem="{ item }"
          ><a-list-item
            ><a-space wrap>
              <strong>{{ item.label }}</strong
              ><span>单价（元）</span><a-input-number v-model:value="item.price" :string-mode="true" :controls="false" />
              <a-button type="link" danger @click="remove(item.id)">移除</a-button>
            </a-space></a-list-item
          ></template
        >
      </a-list>
    </a-form>
    <template #footer
      ><div style="text-align: left">
        <a-space>
          <a-button :disabled="busy" @click="open = false">取消</a-button>
          <a-button type="primary" :disabled="!rows.length" :loading="busy" @click="save">生成工资草稿</a-button>
        </a-space>
      </div></template
    >
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { sampleApi } from '/@/api/business/sample/sample-api';
  import { wageApi, type Production } from '/@/api/business/sample/wage/wage-api';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const open = ref(false),
    busy = ref(false),
    date = ref<string>();
  const kind = ref<Production['kind']>('progress');
  const rows = ref<(Production & { label: string })[]>([]);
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
  function remove(id: string) {
    rows.value = rows.value.filter((r) => r.id !== id);
  }
  function showModal() {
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
    const source = options.value.find((o) => o.value === id);
    if (!source || rows.value.some((r) => r.id === id)) return;
    if (rows.value.length >= 50) {
      message.warning('每批最多 50 张生产记录');
      return;
    }
    rows.value.push({ id, version: source.version, kind: kind.value, label: source.label, price: '' });
  }
  async function save() {
    if (!open.value || busy.value || !rows.value.length) return;
    busy.value = true;
    try {
      if (!date.value || rows.value.some((r) => !r.price)) {
        message.warning('请选择日期并逐单核准工价');
        return;
      }
      const { data } = await wageApi.batch(
        date.value,
        rows.value.map(({ id, version, kind, price }) => ({ id, version, kind, price }))
      );
      message.success('已生成 ' + data.length + ' 张工资草稿');
      open.value = false;
      emit('reloadList');
    } finally {
      busy.value = false;
    }
  }
  defineExpose({ showModal });
</script>
