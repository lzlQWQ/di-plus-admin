<!--
  * 复制款工艺路线弹窗（选源款号 + 追加/覆盖，覆盖二次确认不泄露无查看权原值）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <a-modal
    :open="open"
    title="复制工艺路线"
    :width="640"
    :mask-closable="false"
    :confirm-loading="submitting"
    @cancel="handleCancel"
  >
    <a-form layout="vertical" @submit.prevent>
      <a-row v-if="canViewItemCode || canViewItemName" :gutter="12">
        <a-col v-if="canViewItemCode" :span="canViewItemName ? 10 : 18">
          <a-form-item label="源款号编码">
            <a-input
              v-model:value.trim="sourceCode"
              placeholder="输入源款号编码"
              allow-clear
              :disabled="submitting"
              @change="scheduleLoadSourceItems"
              @press-enter="loadSourceItems"
            />
          </a-form-item>
        </a-col>
        <a-col v-if="canViewItemName" :span="canViewItemCode ? 10 : 18">
          <a-form-item label="源款号名称">
            <a-input
              v-model:value.trim="sourceName"
              placeholder="输入源款号名称"
              allow-clear
              :disabled="submitting"
              @change="scheduleLoadSourceItems"
              @press-enter="loadSourceItems"
            />
          </a-form-item>
        </a-col>
        <a-col :span="4" class="copy-search-action">
          <a-form-item label=" ">
            <a-button :loading="loadingSources" :disabled="submitting" @click="loadSourceItems">查询</a-button>
          </a-form-item>
        </a-col>
      </a-row>

      <a-form-item label="选择源款号" required>
        <a-select
          v-model:value="sourceItemId"
          show-search
          option-filter-prop="label"
          :loading="loadingSources"
          :disabled="submitting"
          placeholder="请选择包含工艺路线的源款号"
          :options="sourceOptions"
          style="width: 100%"
        >
          <template #option="{ value, label }">{{ label }}<ReferenceLabel :detail="sourceFields(value)" /></template>
        </a-select>
        <ReferenceValues v-if="sourceItemId" source="productItem" label="源款号" :id="sourceItemId" :enabled="readSource" inline />
        <ReferenceValues v-if="sourceItemId" source="productItemRoute" label="源工艺路线" :id="sourceItemId" :enabled="readSource" inline />
      </a-form-item>

      <a-form-item label="复制方式" required>
        <a-radio-group v-model:value="coverFlag" :disabled="submitting">
          <a-radio :value="false">追加（保留目标款现有路线，同键冲突则拒绝）</a-radio>
          <a-radio :value="true">覆盖（清空目标款现有路线后写入）</a-radio>
        </a-radio-group>
      </a-form-item>

      <a-alert
        type="info"
        show-icon
        message="仅复制您同时具备源字段查看权与目标字段修改权的业务字段及文件关联；成衣颜色按源款色编码自动匹配目标款色，不匹配项将置空。"
      />
    </a-form>

    <template #footer>
      <div class="copy-modal-footer">
        <a-space>
          <a-button :disabled="submitting" @click="handleCancel">取消</a-button>
          <a-button type="primary" :loading="submitting" :disabled="!sourceItemId" @click="handleConfirm">
            确定复制
          </a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { computed, onBeforeUnmount, ref } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { itemRouteApi } from '/@/api/business/product/item-route/item-route-api';
  import type { ProductItemRouteItemSummaryVO } from '/@/api/business/product/item-route/item-route-model';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const emit = defineEmits<{ copied: [id: Id] }>();
  const userStore = useUserStore();

  const open = ref(false);
  const submitting = ref(false);
  const loadingSources = ref(false);
  const sourceCode = ref('');
  const sourceName = ref('');
  const sourceItemId = ref<Id | undefined>();
  const coverFlag = ref(false);
  const targetItemId = ref<Id>('');
  const targetHeaderVersion = ref(0);
  const hasExistingRoutes = ref(false);
  const sourceItems = ref<ProductItemRouteItemSummaryVO[]>([]);

  let searchSeq = 0;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;

  const canViewItemCode = computed(() => userStore.canViewField('productItem', 'code'));
  const canViewItemName = computed(() => userStore.canViewField('productItem', 'name'));

  const sourceOptions = computed(() =>
    sourceItems.value
      .filter((item) => item.id !== targetItemId.value)
      .map((item) => {
        const parts: string[] = [];
        if (canViewItemCode.value && item.code) parts.push(item.code);
        if (canViewItemName.value && item.name) parts.push(item.name);
        const label = parts.length ? parts.join(' · ') : `款号(${item.id})`;
        const countSuffix = item.routeCount !== undefined && item.routeCount !== null ? `（${item.routeCount} 条路线）` : '';
        return { value: item.id, label: label + countSuffix };
      })
  );

  async function loadSourceItems() {
    const seq = ++searchSeq;
    const session = captureSession();
    loadingSources.value = true;
    try {
      const res = await itemRouteApi.queryItemPage({
        pageNum: 1,
        pageSize: PAGE_SIZE,
        code: canViewItemCode.value && sourceCode.value ? sourceCode.value : undefined,
        name: canViewItemName.value && sourceName.value ? sourceName.value : undefined,
      });
      if (seq !== searchSeq || !isCurrentSession(session)) return;
      sourceItems.value = (res.data?.list || []).filter((item) => item.id !== targetItemId.value);
    } catch (error) {
      if (seq === searchSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === searchSeq) loadingSources.value = false;
    }
  }

  function scheduleLoadSourceItems() {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      void loadSourceItems();
    }, 250);
  }

  function openModal(itemId: Id, headerVersion: number, existingRoutes: boolean) {
    if (submitting.value) return;
    targetItemId.value = itemId;
    targetHeaderVersion.value = headerVersion;
    hasExistingRoutes.value = existingRoutes;
    sourceItemId.value = undefined;
    coverFlag.value = false;
    sourceCode.value = '';
    sourceName.value = '';
    open.value = true;
    void loadSourceItems();
  }

  function handleCancel() {
    if (submitting.value) return;
    if (searchTimer) clearTimeout(searchTimer);
    open.value = false;
  }

  onBeforeUnmount(() => {
    open.value = false;
    ++searchSeq;
    if (searchTimer) clearTimeout(searchTimer);
  });

  function confirmOverwrite(): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (value: boolean) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      Modal.confirm({
        title: '确认覆盖目标款工艺路线？',
        content:
          '当前目标款号已存在工艺路线，选择“覆盖”将软删除目标款现有全部工艺路线后再复制源款路线（服务端将独立校验被清空非空字段的修改权限）。确定继续吗？',
        okText: '确认覆盖',
        cancelText: '取消',
        okType: 'danger',
        centered: true,
        maskClosable: false,
        onOk: () => done(true),
        onCancel: () => done(false),
        afterClose: () => done(false),
      });
    });
  }

  async function handleConfirm() {
    if (submitting.value) return;
    if (!sourceItemId.value) {
      message.warning('请先选择源款号');
      return;
    }
    const session = captureSession();
    const input = {
      sourceItemId: sourceItemId.value,
      targetItemId: targetItemId.value,
      targetHeaderVersion: targetHeaderVersion.value,
      coverFlag: coverFlag.value,
    };
    const current = () => open.value && isCurrentSession(session) && targetItemId.value === input.targetItemId;
    submitting.value = true;
    try {
      if (input.coverFlag && hasExistingRoutes.value && !(await confirmOverwrite())) return;
      if (!current() || !userStore.hasPermission('product:route:copy')) return;
      await itemRouteApi.copy(input);
      if (!current()) return;
      message.success('工艺路线已复制');
      open.value = false;
      emit('copied', input.targetItemId);
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      submitting.value = false;
    }
  }

  defineExpose({ openModal });

  const readSource = computed(() => open.value && !loadingSources.value && (canViewItemCode.value || canViewItemName.value) &&
    userStore.hasPermission('product:route:copy') && userStore.hasPermission('product:route:query') && userStore.hasPermission('product:item:query'));
  const sourceFields = useReferenceOptions({
    source: 'productItem', label: '源款号', rows: () => sourceOptions.value, enabled: () => readSource.value,
  });
</script>

<style scoped lang="less">
  .copy-modal-footer {
    display: flex;
    justify-content: flex-start;
  }
  .copy-search-action {
    display: flex;
    align-items: flex-end;
  }
</style>
