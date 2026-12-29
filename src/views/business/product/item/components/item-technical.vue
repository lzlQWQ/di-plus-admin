<template>
  <a-space direction="vertical" style="width: 100%" size="middle">
    <a-card v-if="view('measurements')" size="small" title="尺寸表（厘米）" data-change-field="measurements">
      <template #extra>
        <a-space wrap>
          <RowSettings group="measurements" />
          <template v-if="edit('measurements')">
            <TechnicalPicker :draft="model" measurement @append="items => model.measurements.push(...items)" />
            <a-button data-design-button="新增尺寸" size="small" @click="model.measurements.push({})">新增尺寸</a-button>
          </template>
        </a-space>
      </template>
      <div class="tech-row" v-for="(row, i) in model.measurements" :key="i">
        <ArchiveText kind="part" :context="row" v-model:value="row.position" placeholder="测量部位" :disabled="!edit('measurements')" :maxlength="100" />
        <a-select
          v-model:value="row.sizeCode"
          placeholder="通用款码"
          allow-clear
          :options="model.sizes.filter((s) => s.code).map((s) => ({ value: s.code, label: s.name + ' · ' + s.code }))"
          :disabled="!edit('measurements')"
        />
        <a-input-number :formatter="decimalInput" v-model:value="row.length" :min="0" :precision="4" string-mode placeholder="尺寸" :disabled="!edit('measurements')" />
        <a-input-number :formatter="decimalInput"
          v-model:value="row.tolerance"
          :min="0"
          :precision="4"
          string-mode
          placeholder="允许公差 ±"
          :disabled="!edit('measurements')"
        />
        <a-input v-model:value="row.remark" placeholder="量法说明" :disabled="!edit('measurements')" :maxlength="500" />
        <a-button data-design-button="尺寸表（厘米）·移除" v-if="edit('measurements')" danger type="link" @click="model.measurements.splice(i, 1)">移除</a-button>
      <RowFields group="measurements" :row="row" :editable="edit('measurements')" />
      </div>
      <a-empty v-if="!model.measurements.length" description="暂无尺寸" />
    </a-card>
    <a-card v-if="view('crafts')" size="small" title="工艺说明" data-change-field="crafts">
      <template #extra>
        <a-space wrap>
          <RowSettings group="crafts" />
          <template v-if="edit('crafts')">
            <TechnicalPicker :draft="model" @append="items => model.crafts.push(...items)" />
            <a-button data-design-button="新增说明" size="small" @click="model.crafts.push({})">新增说明</a-button>
          </template>
        </a-space>
      </template>
      <div class="tech-row" v-for="(row, i) in model.crafts" :key="i">
        <ArchiveText kind="part" :context="row" v-model:value="row.position" :maxlength="100" placeholder="部位" :disabled="!edit('crafts')" />
        <a-textarea
          v-model:value="row.instruction"
          placeholder="制作要求与注意事项"
          style="flex: 4"
          :maxlength="2000"
          :disabled="!edit('crafts')"
          auto-size
        />
        <a-button data-design-button="工艺说明·移除" v-if="edit('crafts')" danger type="link" @click="model.crafts.splice(i, 1)">移除</a-button>
      <RowFields group="crafts" :row="row" :editable="edit('crafts')" />
      </div>
      <span v-if="!model.crafts.length">暂无工艺说明</span>
    </a-card>
    <a-card v-if="view('operations')" size="small" title="二次工艺" data-change-field="operations">
      <template #extra><span style="display:inline-flex;margin-inline-end:8px"><RowSettings group="operations" /></span><a-button data-design-button="新增工序" v-if="edit('operations')" size="small" @click="model.operations.push({})">新增工序</a-button></template>
      <div class="tech-row" v-for="(row, i) in model.operations" :key="i">
        <ArchiveText kind="operation" :context="row" v-model:value="row.name" placeholder="工序名称" :maxlength="100" :disabled="!edit('operations')" />
        <ArchiveText kind="part" :context="row" v-model:value="row.position" placeholder="加工部位" :maxlength="100" :disabled="!edit('operations')" />
        <a-input-number :formatter="decimalInput" v-model:value="row.quantity" placeholder="数量" :precision="4" :min="0" string-mode :disabled="!edit('operations')" />
        <a-input v-model:value="row.remark" placeholder="工艺要求" :maxlength="500" :disabled="!edit('operations')" />
        <a-button data-design-button="二次工艺·移除" v-if="edit('operations')" danger type="link" @click="model.operations.splice(i, 1)">移除</a-button>
      <RowFields group="operations" :row="row" :editable="edit('operations')" />
      </div>
      <span v-if="!model.operations.length">暂无二次工艺</span>
    </a-card>
    <a-card v-if="view('attachments')" size="small" title="技术附件" data-change-field="attachments">
      <FileUpload
        :default-file-list="model.attachmentFiles || []"
        :disabled="!edit('attachments')"
        :show-upload-btn="edit('attachments') && user.hasPermission('support:file:upload')"
        :max-upload-size="20"
        :max-size="20"
        multiple
        list-type="text"
        button-text="上传资料"
        @change="change"
        @pending="emit('pending', $event)"
      />
    </a-card>
  </a-space>
</template>
<script setup lang="ts">
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';

  import ArchiveText from '/@/components/business/archive-text.vue';
  import { decimalInput } from '/@/lib/decimal';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import type { Draft } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  const props = defineProps<{ readonly: boolean; fields: string[] }>();
  const emit = defineEmits<{ pending: [boolean] }>();
  import TechnicalPicker from './technical-picker.vue';
  const model = defineModel<Draft>({ required: true });
  const user = useUserStore();
  const view = (k: string) => props.fields.includes(k) && user.canViewField('productItem', k);
  const edit = (k: string) => !props.readonly && user.canEditField('productItem', k);
  function change(files: UploadPreviewFile[]) {
    model.value.attachmentFiles = files;
    model.value.attachments = files.flatMap((f) => (f.id ? [f.id] : []));
  }
</script>
<style scoped>
  .tech-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 8px;
    align-items: center;
  }
  .tech-row > *:not(button) {
    flex: 1;
    min-width: 108px;
  }
</style>
