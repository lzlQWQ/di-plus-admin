<template>
  <RecordPanel :open="true" title="同步至正式面料" :busy="busy" :dirty="false" @close="cancel">
    <a-form layout="vertical" :disabled="busy">
      <a-form-item label="来源开发单">
        <span v-if="permitted('transfer', source)">{{ source.ownerLabel }}</span>
      </a-form-item>
      <a-form-item label="正式面料" required>
        <CommonSelect type="materialProcess" :params="{ processField: 'ownerId', processSource: 'FABRIC' }"
          :value="selected?.value" :historical-label="selected?.label" :disabled="busy" remote-search
          placeholder="按编号或名称选择正式面料" width="100%" @option-change="choose" />
      </a-form-item>
      <a-alert v-if="problem" type="warning" :message="problem" show-icon />
      <a-alert v-else-if="request" :type="existing ? 'warning' : 'info'" show-icon
        :message="existing ? '将替换目标草稿中的工序、用料和工艺，保留原备注与头表扩展。' : '将按开发工序新建正式工序草稿。'" />
      <a-checkbox v-if="request && existing" v-model:checked="confirmed" class="confirm" :disabled="busy">
        已核对目标{{ existing.number ? '「' + existing.number + '」' : '草稿' }}，同意替换明细
      </a-checkbox>
    </a-form>
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="cancel">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="!ready" @click="save">确认同步</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import type { MaterialProcess, ProcessOption } from '/@/api/business/material/process/process-model';
  import { materialProcessApi as api } from '/@/api/business/material/process/process-api';
  import { access, transferInput, validOption } from './rules';

  const props = defineProps<{ source: MaterialProcess }>();
  const emit = defineEmits<{ close: []; saved: [] }>();
  const { add, permitted } = access(useUserStore());
  const session = captureSession();
  const selected = shallowRef<ProcessOption>(), existing = shallowRef<MaterialProcess>();
  const confirmed = ref(false), problem = ref(''), checking = ref(false), saving = ref(false);
  const busy = computed(() => checking.value || saving.value);
  const request = computed(() => selected.value && transferInput(props.source, selected.value, existing.value));
  const ready = computed(() => !busy.value && !problem.value && !!request.value && permitted('transfer', props.source) &&
    (existing.value ? confirmed.value && permitted('update', existing.value) : add('FABRIC')));
  let sequence = 0;
  const current = (token: number) => sequence === token && isCurrentSession(session) && permitted('transfer', props.source);
  async function choose(id?: Id) {
    if (busy.value || !permitted('transfer', props.source)) return;
    const token = ++sequence;
    selected.value = undefined;
    existing.value = undefined;
    confirmed.value = false;
    problem.value = '';
    if (!id) return;
    checking.value = true;
    try {
      // 两个来源都按精确主键复核；分页结果不能作为已审核目标的替换授权。
      const fabric = (await api.owner('FABRIC', id)).data;
      if (!current(token)) return;
      if (!validOption(fabric, id)) throw new Error('正式面料状态或范围已变化');
      const result = (await api.queryPage({ ownerKind: 'FABRIC', ownerId: id, pageNum: 1, pageSize: PAGE_SIZE })).data;
      if (!current(token)) return;
      if (Number(result.total) !== result.list.length || result.list.length > 1) throw new Error('目标工序结果不唯一');
      const target = result.list[0];
      selected.value = fabric;
      existing.value = target;
      if (target?.status === 'APPROVED') problem.value = '正式面料的工序已审核，不能替换。';
      else if (!request.value || (target ? !permitted('update', target) : !add('FABRIC'))) problem.value = '请核对目标版本和建档或修改权限。';
    } catch (error) {
      if (current(token)) {
        problem.value = '未能核实目标工序，请重新选择。';
        errorReporter.captureError(error);
      }
    } finally {
      if (token === sequence) checking.value = false;
    }
  }
  async function save() {
    if (!ready.value || !request.value) return;
    const token = sequence;
    saving.value = true;
    try {
      await api.transfer(request.value);
      if (!current(token)) return;
      message.success('已同步至正式面料的工序草稿');
      emit('close');
      emit('saved');
    } catch (error) {
      if (current(token)) {
        problem.value = readSaveFailure(error).code ? '未能同步，请重新核对目标。' : '同步结果未知，请先到正式面料核实，避免重复提交。';
        confirmed.value = false;
        errorReporter.captureError(error);
      }
    } finally {
      if (token === sequence) saving.value = false;
    }
  }
  function cancel() {
    if (!busy.value) emit('close');
  }
  onBeforeUnmount(() => sequence++);
</script>
<style scoped>
  .confirm { margin-top: 16px; }
</style>
