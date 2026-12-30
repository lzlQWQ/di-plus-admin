<template>
  <a-button v-if="visible" :loading="busy" :disabled="disabled || !!error" :title="error || '按最新保存内容生成预览'" @click="showModal()">
    <template #icon><PrinterOutlined /></template>{{ label || '打印预览' }}
  </a-button>
  <RecordPanel v-if="preview && visible" :open="true" :dirty="false" :title="preview.title + ' · 打印预览'" @close="close" @cancel="close">
    <div class="paper-toolbar">
      <a-space wrap>
        <a-checkbox v-model:checked="showDetails" :disabled="!hasDetails">包含明细</a-checkbox>
        <a-checkbox v-model:checked="landscape">横向排版</a-checkbox>
      </a-space>
      <a-pagination v-if="preview.documents.length > 1" v-model:current="position" :page-size="1" :total="preview.documents.length" simple />
    </div>
    <article v-if="current" class="paper" :class="{ landscape }">
      <header>
        <h2>{{ preview.title }}</h2>
        <span>第 {{ position }} / {{ preview.documents.length }} 张</span>
      </header>
      <dl>
        <div v-for="(cell, index) in current.fields" :key="index">
          <dt>{{ cell.label }}</dt><dd>{{ cell.value }}</dd>
        </div>
      </dl>
      <template v-if="showDetails">
        <section v-for="(section, index) in current.sections" :key="index">
          <h3>{{ section.title }}</h3>
          <div class="paper-lines">
            <div role="table" :aria-label="section.title">
              <div role="row"><span v-for="(name, column) in section.columns" :key="column" role="columnheader">{{ name }}</span></div>
              <div v-for="(row, line) in section.rows" :key="line" role="row">
                <span v-for="(value, column) in row" :key="column" role="cell">{{ value }}</span>
              </div>
            </div>
          </div>
        </section>
      </template>
      <p v-else-if="!current.fields.length">此记录仅有明细，请勾选包含明细。</p>
    </article>
    <template #footer>
      <a-space wrap>
        <a-button @click="close">关闭</a-button>
        <a-button :loading="busy" @click="showModal(openedIds)">重新预览</a-button>
        <span class="note">仅模拟排版，不会发送到打印机</span>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue';
  import { PrinterOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { modules, type Module } from '/@/components/business/design/modules';
  import { published } from '/@/components/business/design/published';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { captureSession, getSessionGeneration, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { printApi } from '/@/api/business/print/print-api';
  import { canPreview, selectionError, type PrintPreviewVO } from '/@/api/business/print/print-model';

  const props = defineProps<{
    module: Module;
    ids: readonly Id[];
    disabled?: boolean;
    label?: string;
    subset?: (data: PrintPreviewVO) => Promise<PrintPreviewVO | undefined>;
  }>();
  const user = useUserStore();
  const visible = computed(() => canPreview(props.module, user));
  const error = computed(() => selectionError(props.ids));
  const preview = shallowRef<PrintPreviewVO>();
  const openedIds = shallowRef<readonly Id[]>([]);
  const position = ref(1);
  const current = computed(() => preview.value?.documents[position.value - 1]);
  const hasDetails = computed(() => preview.value?.documents.some(document => document.sections.length > 0));
  const landscape = ref(false);
  const showDetails = ref(true);
  const busy = ref(false);
  let sequence = 0;

  function close() {
    ++sequence;
    busy.value = false;
    preview.value = undefined;
    openedIds.value = [];
  }

  async function showModal(ids: readonly Id[] = props.ids) {
    if (!visible.value || props.disabled || busy.value) return;
    const reason = selectionError(ids);
    if (reason) return message.warning(reason);
    const session = captureSession();
    const token = ++sequence;
    const selected = [...ids];
    busy.value = true;
    preview.value = undefined;
    try {
      const { data } = await printApi.preview(props.module, selected);
      if (token !== sequence || !isCurrentSession(session) || !visible.value) return;
      if (!data || data.documents.length !== selected.length) return message.error('预览数据不完整，请刷新后重试');
      // 专项版式只从已授权的预览中裁剪，等待版本复核期间仍要防止串单。
      const result = props.subset ? await props.subset(data) : data;
      if (token !== sequence || !isCurrentSession(session) || !visible.value || props.disabled) return;
      if (!result || result.documents.length !== selected.length) return message.warning('当前页内容已变化或无可预览数据，请刷新核对');
      openedIds.value = selected;
      position.value = 1;
      showDetails.value = true;
      preview.value = result;
    } catch {
      if (token === sequence && isCurrentSession(session)) message.error('预览失败，请核对来源、仓库及字段权限后重试');
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  watch([visible, () => props.module, () => user.permissionVersion, () => user.fieldPermissions, getSessionGeneration], close);
  // 只改公司布局也可能撤下票面列。同步作废本来源的旧响应，重开再按新布局取值。
  watch(() => visible.value && published.value[modules[props.module].source], close, { flush: 'sync' });
  onBeforeUnmount(close);
  onDeactivated(close);
  defineExpose({ showModal, close });
</script>
<style scoped lang="less">
  .paper-toolbar, .paper header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; }
  .paper-toolbar { margin-bottom:16px; }
  .paper { box-sizing:border-box; max-width:794px; margin:auto; padding:clamp(12px,3vw,36px); background:#fff; color:#202125;
    border:1px solid #d5d6de; line-height:1.55; overflow-wrap:anywhere; container-type:inline-size; }
  .paper.landscape { max-width:1123px; }
  h2, h3 { color:inherit; margin:0; font-weight:600; }
  h2 { font-size:21px; }
  h3 { font-size:15px; margin:20px 0 8px; }
  header { padding-bottom:12px; border-bottom:2px solid; }
  dl { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); margin:0; }
  .landscape dl { grid-template-columns:repeat(3,minmax(0,1fr)); }
  dl > div { padding:10px 8px 10px 0; border-bottom:1px solid #ddd; }
  dt, header span { color:#595c65; font-size:12px; }
  dd { margin:2px 0 0; white-space:pre-wrap; }
  .paper-lines { overflow:auto; }
  [role='table'] { display:table; border-collapse:collapse; width:100%; font-size:13px; }
  [role='row'] { display:table-row; }
  [role='columnheader'], [role='cell'] { display:table-cell; min-width:72px; border:1px solid #aaa; text-align:left; padding:6px 8px; white-space:pre-wrap; }
  [role='columnheader'] { background:#f5f5f7; font-weight:600; }
  .note { color:var(--di-secondary); }
  @container (max-width: 440px) { .paper dl, .landscape dl { grid-template-columns:minmax(0,1fr); } }
</style>
