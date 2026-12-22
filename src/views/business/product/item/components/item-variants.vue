<template>
  <a-card v-if="view('colors')" title="款色" :bordered="false" size="small">
    <template #extra>
      <a-space v-if="edit('colors')" wrap>
        <template v-if="user.hasPermission('product:color:query')">
          <CommonSelect v-model:value="colorIds" type="productColor" multiple width="220px" placeholder="已审核的启用颜色" />
          <a-button :loading="pending" :disabled="!colorIds.length" @click="addColors">带入颜色</a-button>
        </template>
        <a-button type="primary" @click="draft.colors.push({ code: '', name: '', sortOrder: draft.colors.length + 1 })">添加款色</a-button>
      </a-space>
    </template>
    <p v-if="!readonly && !edit('colors')" class="denied">【无修改权限】</p>
    <div v-if="draft.colors.length" class="scroll">
      <table class="variant">
        <thead>
          <tr>
            <th>色号 *</th>
            <th>色名 *</th>
            <th>排序</th>
            <th v-if="view('disabledFlag', 'productItemColor')">状态</th>
            <th>色图</th>
            <th>成衣图</th>
            <th>附加信息</th>
            <th v-if="edit('colors')">操作</th>
          </tr>
        </thead>
        <tbody v-for="(row, i) in draft.colors" :key="row.id || row.colorId || i" v-bind="colorRow(row, i)">
          <tr>
            <td><a-input v-model:value="row.code" placeholder="色号" :disabled="!edit('colors') || linked(row.id, 'color')" :maxlength="64" /></td>
            <td><a-input v-model:value="row.name" placeholder="色名" :disabled="!edit('colors')" :maxlength="160" /></td>
            <td><a-input-number v-model:value="row.sortOrder" :disabled="!edit('colors')" :min="0" :precision="0" /></td>
            <td v-if="view('disabledFlag', 'productItemColor')">
              <BooleanSelect
                v-model:value="row.disabledFlag"
                true-label="停用"
                false-label="启用"
                placeholder="默认启用"
                :disabled="!status('colors', 'productItemColor')"
              />
              <div v-if="!readonly && !status('colors', 'productItemColor')" class="denied">【无修改权限】</div>
            </td>
            <td v-for="key in imageKeys" :key="key">
              <FileUpload
                v-if="edit('colors')"
                :default-file-list="row[key] ? [row[key]!] : []"
                :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
                list-type="text"
                button-text="上传"
                accept=".jpg,.jpeg,.png,.webp"
                :max-upload-size="1"
                :max-size="10"
                @change="setPhoto(row, key, $event)"
              />
              <FilePreview v-else-if="row[key]" :file-list="[row[key]!]" :width="40" />
            </td>
            <td>
              <a @click="expanded = expanded === row ? undefined : row">{{ expanded === row ? '收起' : '译名与配色' }}</a>
            </td>
            <td v-if="edit('colors')">
              <a-button type="link" danger :disabled="linked(row.id, 'color')" @click="draft.colors.splice(i, 1)">移除</a-button>
            </td>
          </tr>
          <tr v-if="expanded === row">
            <td colspan="8">
              <a-row :gutter="12">
                <a-col v-for="(label, key) in colorFields" :key="key" :span="6">
                  <a-form-item :label="label"><a-input v-model:value="row[key]" :disabled="!edit('colors')" /></a-form-item>
                </a-col>
              </a-row>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <a-empty v-else description="暂无款色" />
  </a-card>
  <a-card v-if="view('sizes')" title="款码" :bordered="false" size="small">
    <template #extra>
      <a-space v-if="edit('sizes')" wrap>
        <a-button
          v-if="user.hasPermission('product:sizeGroup:query') && view('sizeGroupId')"
          :disabled="!draft.sizeGroupId"
          :loading="pending"
          @click="addSizes"
          >带入组内尺码</a-button
        >
        <a-button type="primary" @click="draft.sizes.push({ code: '', name: '', sortOrder: draft.sizes.length + 1 })">添加款码</a-button>
      </a-space>
    </template>
    <p v-if="!readonly && !edit('sizes')" class="denied">【无修改权限】</p>
    <div v-if="draft.sizes.length" class="scroll">
      <table class="variant">
        <thead>
          <tr>
            <th>尺码编码 *</th>
            <th>尺码名称 *</th>
            <th>号型</th>
            <th>杯型</th>
            <th v-if="view('outPrice', 'productItemSize')">出货价（元）</th>
            <th>单重（克）</th>
            <th>箱重（克）</th>
            <th>每箱件数</th>
            <th>排序</th>
            <th v-if="view('disabledFlag', 'productItemSize')">状态</th>
            <th v-if="edit('sizes')">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in draft.sizes" :key="row.id || row.sizeId || i" v-bind="sizeRow(row, i)">
            <td><a-input v-model:value="row.code" placeholder="尺码编码" :disabled="!edit('sizes') || linked(row.id, 'size')" /></td>
            <td><a-input v-model:value="row.name" placeholder="尺码名称" :disabled="!edit('sizes')" /></td>
            <td><a-input v-model:value="row.sizeSpec" :disabled="!edit('sizes')" /></td>
            <td><a-input v-model:value="row.cupModel" :disabled="!edit('sizes')" /></td>
            <td v-if="view('outPrice', 'productItemSize')">
              <a-input-number
                v-model:value="row.outPrice"
                string-mode
                :min="0"
                :precision="4"
                :disabled="!edit('sizes') || !edit('outPrice', 'productItemSize')"
              />
              <div v-if="!readonly && !edit('outPrice', 'productItemSize')" class="denied">【无修改权限】</div>
            </td>
            <td v-for="key in weightKeys" :key="key">
              <a-input-number v-model:value="row[key]" :disabled="!edit('sizes')" :min="0" string-mode :precision="4" />
            </td>
            <td><a-input-number v-model:value="row.piecesPerCarton" :disabled="!edit('sizes')" :min="1" :precision="0" /></td>
            <td><a-input-number v-model:value="row.sortOrder" :disabled="!edit('sizes')" :min="0" :precision="0" /></td>
            <td v-if="view('disabledFlag', 'productItemSize')">
              <BooleanSelect
                v-model:value="row.disabledFlag"
                true-label="停用"
                false-label="启用"
                placeholder="默认启用"
                :disabled="!status('sizes', 'productItemSize')"
              />
              <div v-if="!readonly && !status('sizes', 'productItemSize')" class="denied">【无修改权限】</div>
            </td>
            <td v-if="edit('sizes')">
              <a-button type="link" danger :disabled="linked(row.id, 'size')" @click="draft.sizes.splice(i, 1)">移除</a-button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <a-empty v-else description="暂无款码" />
  </a-card>
</template>
<script setup lang="ts">
  import { useProductRow } from '/@/components/business/product/table-row';
  import { ref } from 'vue';
  import { message, theme } from 'ant-design-vue';
  import type { Draft, ItemColor } from '/@/api/business/product/item/item-model';
  import { productColorApi } from '/@/api/business/product/color/color-api';
  import { productSizeApi } from '/@/api/business/product/size-group/size-group-api';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ readonly: boolean }>();
  const draft = defineModel<Draft>({ required: true });
  const { token } = theme.useToken();
  const colorRow = useProductRow(() => draft.value.colors.slice());
  const sizeRow = useProductRow(() => draft.value.sizes.slice());
  const user = useUserStore();
  const view = (key: string, resource = 'productItem') => user.canViewField(resource, key);
  const edit = (key: string, resource = 'productItem') => !props.readonly && user.canEditField(resource, key);
  const status = (key: string, resource: string) => edit(key) && edit('disabledFlag', resource) && user.hasPermission('product:item:status');
  const linked = (id: string | undefined, type: 'color' | 'size') =>
    !!id && draft.value.skus?.some((s) => (type === 'color' ? s.itemColorId : s.itemSizeId) === id);
  const colorFields = {
    nameEn: '英文名',
    nameTw: '繁体中文名',
    nameVi: '越南语名',
    nameJa: '日文名',
    customerColorCode: '客户色号',
    customerColorName: '客户色名',
    liningColorCode: '内胆色号',
    liningColorName: '内胆色名',
  } as const;
  const colorIds = ref<string[]>([]);
  const expanded = ref<ItemColor>();
  const pending = ref(false);
  const imageKeys = ['imageFile', 'garmentFile'] as const;
  const weightKeys = ['pieceWeight', 'cartonWeight'] as const;

  function setPhoto(row: ItemColor, key: (typeof imageKeys)[number], files: UploadPreviewFile[]) {
    if (!edit('colors')) return;
    row[key] = files[0];
    row[key === 'imageFile' ? 'imageFileId' : 'garmentFileId'] = files[0]?.id;
  }
  async function addColors() {
    if (!edit('colors') || pending.value || !user.hasPermission('product:color:query')) return;
    const session = captureSession();
    const target = draft.value;
    const ids = new Set(colorIds.value);
    pending.value = true;
    try {
      const { data } = await productColorApi.queryList({ approvedFlag: true, disabledFlag: false });
      if (!isCurrentSession(session) || target !== draft.value) return;
      const selected = data.filter((c) => ids.has(c.id));
      if (selected.length !== ids.size || selected.some((c) => !c.code || !c.name)) return message.warning('所选颜色不可用或无权查看色号、色名');
      if (selected.some((c) => target.colors.some((r) => r.colorId === c.id || r.code.trim() === c.code)))
        return message.warning('存在相同色号，未覆盖已有款色');
      for (const c of selected) {
        target.colors.push({
          colorId: c.id,
          code: c.code!,
          name: c.name!,
          sortOrder: target.colors.length + 1,
          nameEn: c.nameEn ?? undefined,
          nameTw: c.nameTw ?? undefined,
          nameVi: c.nameVi ?? undefined,
          nameJa: c.nameJa ?? undefined,
          customerColorCode: c.customerColorCode ?? undefined,
          customerColorName: c.customerColorName ?? undefined,
          imageFileId: c.imageFileId ?? undefined,
          imageFile: c.imageFile ?? undefined,
        });
      }
      colorIds.value = [];
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      pending.value = false;
    }
  }
  async function addSizes() {
    const target = draft.value;
    const groupId = target.sizeGroupId;
    if (!groupId || !view('sizeGroupId') || !edit('sizes') || pending.value || !user.hasPermission('product:sizeGroup:query')) return;
    const session = captureSession();
    pending.value = true;
    try {
      const { data } = await productSizeApi.queryList({ groupId, disabledFlag: false });
      if (!isCurrentSession(session) || target !== draft.value || groupId !== target.sizeGroupId) return;
      const added = data.filter((s) => !target.sizes.some((row) => row.sizeId === s.id));
      if (!added.length) return message.info('该组没有可新增的启用尺码');
      if (added.some((s) => !s.code || !s.name)) return message.warning('请先取得尺码编码和名称的查看权限');
      if (added.some((s) => target.sizes.some((row) => row.code.trim() === s.code))) return message.warning('已有同编码款码，请核对后再带入');
      for (const s of added)
        target.sizes.push({
          sizeId: s.id,
          code: s.code!,
          name: s.name!,
          sizeSpec: s.sizeSpec ?? undefined,
          cupModel: s.cupModel ?? undefined,
          sortOrder: s.sortOrder ?? target.sizes.length + 1,
        });
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      pending.value = false;
    }
  }
</script>
<style scoped>
  .scroll {
    overflow-x: auto;
  }
  .variant {
    width: 100%;
    border-collapse: collapse;
  }
  .variant th,
  .variant td {
    padding: 8px;
    min-width: 108px;
    text-align: left;
    border-bottom: 1px solid v-bind('token.colorBorderSecondary');
    white-space: nowrap;
  }
  .variant th {
    background: v-bind('token.colorFillAlter');
    font-weight: 500;
  }
  .variant :deep(.ant-input-number) {
    width: 100%;
  }
  .variant td:first-child,
  .variant td:nth-child(2) {
    min-width: 142px;
  }
</style>
