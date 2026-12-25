<template>
  <RecordPanel
    :dialog-width="withSizes ? 1560 : 900"
    :class="{ 'size-group-workspace': withSizes }"
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :save-changes="readOnly || blocked ? undefined : save"
    :title="panelTitle"
    :navigation="(loading || original.id) && !continued ? navigation : undefined"
    :dirty="dirty"
    :busy="saving || childBusy"
    @close="close"
  >
    <template #sections>
      <ArchiveTabBar v-if="withSizes && !split" v-model="section" :tabs="['基本信息', '组内尺码']" />
    </template>
    <div ref="workspace" :class="{ 'group-split': split, 'group-panes': withSizes && !split }">
      <RecordSection v-show="!withSizes || split || section === '基本信息'" title="基本信息">
        <a-spin :spinning="loading">
          <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
          <a-form v-if="open && !loading && !readOnly" ref="formRef" :model="draft" layout="vertical" :disabled="saving || childBusy">
            <a-row :gutter="16">
              <a-col v-if="view('code')" :xs="24" :md="split ? 24 : 12">
                <a-form-item
                  label="尺码组编码"
                  name="code"
                  :rules="original.id && writable('code') ? [{ required: true, whitespace: true, message: '请填写尺码组编码' }] : []"
                >
                  <a-input
                    v-model:value="draft.code"
                    :placeholder="original.id ? undefined : '留空自动生成，也可输入旧编码'"
                    :disabled="!writable('code')"
                    :maxlength="64"
                    allow-clear
                  />
                </a-form-item>
              </a-col>
              <a-col v-if="view('name')" :xs="24" :md="split ? 24 : 12">
                <a-form-item
                  label="尺码组名称"
                  name="name"
                  :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写尺码组名称' }] : []"
                >
                  <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear />
                </a-form-item>
              </a-col>
              <a-col v-if="view('groupType')" :xs="24" :md="split ? 24 : 12">
                <a-form-item name="groupType" label="尺码组类型" data-change-field="groupType">
                  <a-select
                    v-model:value="draft.groupType"
                    :disabled="!writable('groupType') || saving"
                    :options="catalogOptions.groupType"
                    allow-clear
                    placeholder="请选择"
                  />
                </a-form-item>
              </a-col>
              <a-col v-if="view('sortOrder')" :xs="24" :md="split ? 24 : 12">
                <a-form-item
                  label="排序号"
                  name="sortOrder"
                  :rules="original.id && writable('sortOrder') ? [{ required: true, message: '请填写排序号' }] : []"
                >
                  <a-input-number
                    v-model:value="draft.sortOrder"
                    :disabled="!writable('sortOrder')"
                    :min="0"
                    :max="2147483647"
                    :precision="0"
                    placeholder="默认为 0"
                    style="width: 100%"
                  />
                </a-form-item>
              </a-col>
            </a-row>
          </a-form>
      <InlineFields :unsaved="dirty" v-if="open && !loading" :disabled="saving || readOnly" />
          <template v-if="open && !loading && original.id">
            <ArchiveSummary v-if="details.length" :single-column="split" :fields="details" />
            <a-empty v-else-if="readOnly" description="暂无可查看字段" />
          </template>
        </a-spin>
      </RecordSection>
      <RecordSection
        v-if="canShowSizes"
        v-show="!withSizes || split || section === '组内尺码'"
        :child="!withSizes"
        class="group-sizes"
        title="组内尺码"
        :hint="original.id ? '尺码单独保存' : '保存尺码组后即可维护尺码'"
      >
        <template v-if="original.id" #meta>
          <a-button class="size-filter-toggle" type="link" size="small" :aria-expanded="showFilters" @click="showFilters = !showFilters">
            {{ showFilters ? '收起筛选' : hasFilters ? '筛选中' : '筛选' }}
          </a-button>
        </template>
        <SizeList
          v-if="original.id"
          :class="{ 'filters-open': showFilters }"
          @filter-active="hasFilters = $event"
          :inert="saving || undefined"
          :key="original.id"
          ref="sizes"
          :group-id="original.id"
        />
      </RecordSection>
    </div>
    <template #footer="{ close: closePanel }">
      <a-space wrap style="margin-right: auto">
        <a-button :disabled="saving || childBusy" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button
          v-if="!readOnly"
          v-privilege="original.id ? 'product:sizeGroup:update' : 'product:sizeGroup:add'"
          :type="canContinue ? 'default' : 'primary'"
          :loading="saving"
          :disabled="loading || !!blocked || childBusy"
          data-design-button="保存" @click="save"
          >保存</a-button
        >
        <a-button v-if="canContinue" type="primary" :loading="saving" @click="saveAndContinue">保存并维护尺码</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import SizeList from './components/size/list.vue';
  import { computed, nextTick, ref, watch } from 'vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { catalogOptions, useCatalogEditor } from '/@/components/business/product/catalog';
  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const {
    panel,
    requestClose,
    changeLabels,
    trackedDraft,
    blocked,
    formRef,
    open,
    saving,
    loading,
    panelTitle,
    dirty,
    readOnly,
    details,
    draft,
    original,
    writable,
    view,
    save: submit,
    showModal,
    close,
  } = useCatalogEditor(
    'productSizeGroup',
    [
      { key: 'code', title: '尺码组编码' },
      { key: 'name', title: '尺码组名称', required: true },
      { key: 'groupType', title: '尺码组类型' },
      { key: 'sortOrder', title: '排序号' },
    ],
    (id) => emit('reloadList', id)
  );
  const user = useUserStore();
  const canShowSizes = computed(
    () => open.value && !loading.value && user.hasPermission('product:sizeGroup:query') && user.canViewField('productSize', 'groupId')
  );
  const withSizes = computed(() => canShowSizes.value && !!original.value.id);
  const workspace = ref<HTMLElement>();
  const wide = ref(false);
  const split = computed(() => withSizes.value && wide.value);
  const section = ref('基本信息');
  const showFilters = ref(false);
  const hasFilters = ref(false);
  watch(
    workspace,
    (el, _, cleanup) => {
      if (!el) return;
      const measure = () => {
        wide.value = el.clientWidth >= 1040;
      };
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      measure();
      cleanup(() => observer.disconnect());
    },
    { flush: 'post' }
  );
  watch(
    () => original.value.id,
    () => {
      section.value = '基本信息';
      showFilters.value = false;
      hasFilters.value = false;
    }
  );
  async function save() {
    const id = await submit();
    if (open.value && formRef.value?.$el?.querySelector('.ant-form-item-has-error')) {
      section.value = '基本信息';
      await nextTick();
      formRef.value?.$el?.querySelector('.ant-form-item-has-error input')?.focus();
    }
    return id;
  }
  const continued = ref<Id>();
  const canContinue = computed(
    () =>
      !original.value.id &&
      !loading.value &&
      !readOnly.value &&
      !blocked.value &&
      user.canViewField('productSize', 'groupId') &&
      user.hasPermission('product:sizeGroup:add')
  );
  async function saveAndContinue() {
    if (!canContinue.value || saving.value) return;
    const id = await save();
    if (!id || open.value) return;
    continued.value = id;
    await showModal({ id });
    if (original.value.id === id) section.value = '组内尺码';
  }
  const sizes = ref<InstanceType<typeof SizeList>>();
  const childBusy = computed(() => !!(sizes.value?.locked || sizes.value?.editing));
  defineExpose({
    showModal: (...args: Parameters<typeof showModal>) => {
      continued.value = undefined;
      return showModal(...args);
    },
    open,
    dirty,
    saving: computed(() => saving.value || childBusy.value),
    requestClose,
  });
</script>

<style lang="less">
  .record-panel.size-group-workspace.centered {
    height: 94dvh;
  }
  .size-group-workspace {
    .group-split {
      display: grid;
      grid-template-columns: clamp(312px, 25%, 362px) minmax(0, 1fr);
      height: 100%;
      gap: var(--record-section-gap);
      > .record-section:first-child {
        min-height: 0;
        overflow-y: auto;
        padding-inline-end: var(--record-section-gap);
        border-inline-end: 1px solid var(--record-border);
        .ant-spin-nested-loading,
        .ant-spin-container {
          height: auto;
        }
        .ant-form-item {
          margin-bottom: 12px;
        }
        .ant-descriptions-item-label,
        .ant-descriptions-item-content {
          padding: 7px 10px;
        }
      }
    }
    .group-panes > .record-section:first-child > .record-section-heading,
    .group-panes > .group-sizes > .record-section-heading > strong {
      display: none;
    }
    .size-filter-toggle {
      display: none;
    }
    @container (max-width: 560px) {
      .size-filter-toggle {
        display: inline-flex;
        align-items: center;
      }
      .group-sizes .product-catalog:not(.filters-open) > .query-form {
        display: none;
      }
      .group-sizes .table-btn-block {
        justify-content: flex-start;
        .table-operate-block {
          display: contents;
        }
      }
    }
    .group-sizes {
      min-height: 0;
      .query-form {
        padding: 0;
      }
      .product-catalog > .ant-card {
        box-shadow: none;
        > .ant-card-body {
          padding: 0;
        }
      }
    }
  }
</style>
