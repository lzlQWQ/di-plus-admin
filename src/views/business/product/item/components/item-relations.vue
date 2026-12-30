<template>
  <a-card v-if="view('brands')" data-change-field="brands" title="品牌" size="small" :bordered="false">
    <template #extra><span style="display:inline-flex;margin-inline-end:8px"><RowSettings group="brands" /></span>
      <a-space wrap>
        <a-button data-design-button="添加品牌"
          v-if="canSelectBrand"
          type="primary"
          @click="draft.brands.push({ primaryFlag: !draft.brands.length })"
          >添加品牌</a-button
        >
        <a-button data-design-button="品牌·移除所选" v-if="edit('brands')" danger :disabled="!checked.some(Boolean)" @click="remove">移除所选</a-button>
      </a-space>
    </template>
    <p v-if="!readonly && !edit('brands')" class="denied">【无修改权限】</p>
    <a-empty v-if="!draft.brands.length" description="暂无关联品牌" />
    <a-row v-for="(row, i) in draft.brands" :key="row.id || i" :gutter="[12, 8]" align="middle" class="line">
      <a-col :xs="24" :sm="12">
        <CommonSelect
          v-if="!row.id && canSelectBrand"
          v-model:value="row.brandId"
          type="productBrand"
          :exclude-values="draft.brands.flatMap((b) => (b !== row && b.brandId ? [b.brandId] : []))"
        />
        <span v-else>{{ canViewBrands && user.canViewField('productBrand', 'name') ? row.brandName || '—' : '—' }}</span>
      </a-col>
      <a-col>
        <a-radio :checked="row.primaryFlag" :disabled="!edit('brands')" @change="primary(draft.brands, i)">主品牌</a-radio>
        <a-checkbox v-if="edit('brands')" v-model:checked="checked[i]" :disabled="!!row.id && draft.skus?.some((s) => s.itemBrandId === row.id)" />
      </a-col>
      <a-col v-if="showBrandValues(row) && brandColumns.length" :span="24" class="reference-values">
        <span v-for="column in brandColumns" :key="column.dataIndex"><span>{{ column.title }}</span>{{ column.companyDisplay(row) }}</span>
      </a-col>
      <RowFields group="brands" :row="row" :editable="edit('brands')" />
    </a-row>
  </a-card>
  <a-card v-if="canViewCustomers" data-change-field="customers" title="客户" size="small" :bordered="false">
    <template #extra><span style="display:inline-flex;margin-inline-end:8px"><RowSettings group="customers" /></span>
      <a-space wrap>
        <a-button data-design-button="添加客户"
          v-if="canSelectCustomer"
          type="primary"
          @click="addCustomer"
          >添加客户</a-button
        >
        <a-button data-design-button="客户·移除所选" v-if="canEditCustomers" danger :disabled="!checkedCustomers.some(Boolean)" @click="removeCustomers">移除所选</a-button>
      </a-space>
    </template>
    <p v-if="!readonly && !canEditCustomers" class="denied">【无修改权限】</p>
    <a-empty v-if="!draft.customers.length" description="暂无关联客户" />
    <a-row v-for="(row, i) in draft.customers" :key="row.id || 'new-customer-' + i" :gutter="[12, 8]" align="middle" class="line">
      <a-col v-if="showCustomerIdentity" :xs="24" :sm="7">
        <CommonSelect
          v-if="!row.id && canSelectCustomer"
          v-model:value="row.customerId"
          type="customer"
          placeholder="选择客户"
          :exclude-values="draft.customers.flatMap((c) => (c !== row && c.customerId ? [c.customerId] : []))"
        />
        <span v-else>{{ customerLabel(row) }}</span>
        <div v-if="!readonly && canEditCustomers && !row.id && !editCustomerField('customerId')" class="denied">【无修改权限】</div>
      </a-col>
      <a-col v-if="viewCustomerField('customerItemCode')" :xs="24" :sm="6">
        <a-input
          v-model:value="row.customerItemCode"
          :disabled="!canEditCustomers || !editCustomerField('customerItemCode')"
          :maxlength="64"
          placeholder="客户款号（选填）"
        />
        <div v-if="!readonly && canEditCustomers && !editCustomerField('customerItemCode')" class="denied">【无修改权限】</div>
      </a-col>
      <a-col v-if="viewCustomerField('customerItemName')" :xs="24" :sm="6">
        <a-input
          v-model:value="row.customerItemName"
          :disabled="!canEditCustomers || !editCustomerField('customerItemName')"
          :maxlength="160"
          placeholder="客户款名（选填）"
        />
        <div v-if="!readonly && canEditCustomers && !editCustomerField('customerItemName')" class="denied">【无修改权限】</div>
      </a-col>
      <a-col :xs="24" :sm="5">
        <a-space>
          <a-radio
            v-if="viewCustomerField('primaryFlag')"
            :checked="!!row.primaryFlag"
            :disabled="!canEditCustomers || !editCustomerField('primaryFlag')"
            @change="setPrimaryCustomer(i)"
            >主客户</a-radio
          >
          <a-checkbox v-if="canEditCustomers" v-model:checked="checkedCustomers[i]" />
        </a-space>
        <div v-if="!readonly && canEditCustomers && viewCustomerField('primaryFlag') && !editCustomerField('primaryFlag')" class="denied">
          【无修改权限】
        </div>
      </a-col>
      <a-col v-if="showCustomerValues(row) && customerColumns.length" :span="24" class="reference-values">
        <span v-for="column in customerColumns" :key="column.dataIndex"><span>{{ column.title }}</span>{{ column.companyDisplay(row) }}</span>
      </a-col>
      <RowFields group="customers" :row="row" :editable="canEditCustomers" />
    </a-row>
  </a-card>
</template>
<script setup lang="ts">
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';

  import { computed, ref } from 'vue';
  import type { Draft, ItemBrand, ItemCustomer } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  const props = withDefaults(defineProps<{ readonly: boolean; active?: boolean }>(), { active: true });
  const draft = defineModel<Draft>({ required: true });
  const user = useUserStore();
  const view = (field: string) => user.canViewField('productItem', field);
  const edit = (field: string) => !props.readonly && user.canEditField('productItem', field);
  const hasCustomerQuery = computed(() => user.hasPermission('customer:archive:query'));
  const canViewCustomers = computed(() => view('customers') && hasCustomerQuery.value);
  const canEditCustomers = computed(() => edit('customers') && hasCustomerQuery.value);
  const viewCustomerField = (field: string) => user.canViewField('productItemCustomer', field);
  const editCustomerField = (field: string) => !props.readonly && user.canEditField('productItemCustomer', field);
  const canViewCustomerCode = computed(() => user.canViewField('customer', 'code'));
  const canViewCustomerName = computed(() => user.canViewField('customer', 'name'));
  const showCustomerIdentity = computed(
    () => viewCustomerField('customerId') || canViewCustomerCode.value || canViewCustomerName.value
  );
  const canViewBrands = computed(() => view('brands') && user.hasPermission('product:brand:query'));
  const canSelectBrand = computed(() => canViewBrands.value && edit('brands'));
  const canViewCustomerId = computed(() => canViewCustomers.value && viewCustomerField('customerId'));
  const canSelectCustomer = computed(() => canViewCustomerId.value && canEditCustomers.value && editCustomerField('customerId'));
  // 新行选择框已展示所选档案。纯文本行按来源档案主键批读，关联行 id 不能用作来源。
  const showBrandValues = (row: ItemBrand) => props.active && canViewBrands.value && !!row.brandId && (!!row.id || !canSelectBrand.value);
  const showCustomerValues = (row: ItemCustomer) => props.active && canViewCustomerId.value && !!row.customerId && (!!row.id || !canSelectCustomer.value);
  const { columns: brandColumns } = useReferenceFields<ItemBrand>({
    source: 'productBrand', label: '品牌', slot: 'brand', view: 'detail',
    rows: () => draft.value.brands.filter(showBrandValues),
    id: (row) => row.brandId,
    enabled: () => props.active && canViewBrands.value && draft.value.brands.some(showBrandValues),
  });
  const { columns: customerColumns } = useReferenceFields<ItemCustomer>({
    source: 'customer', label: '客户', slot: 'customer', view: 'detail',
    rows: () => draft.value.customers.filter(showCustomerValues),
    id: (row) => row.customerId,
    enabled: () => props.active && canViewCustomerId.value && draft.value.customers.some(showCustomerValues),
  });
  function primary(rows: Draft['brands'], index: number) {
    rows.forEach((row, i) => {
      row.primaryFlag = i === index;
    });
  }
  const checked = ref<boolean[]>([]);
  function remove() {
    draft.value.brands = draft.value.brands.filter(
      (row, i) => !checked.value[i] || (row.id && draft.value.skus?.some((s) => s.itemBrandId === row.id))
    );
    checked.value = [];
    if (!draft.value.brands.some((row) => row.primaryFlag)) primary(draft.value.brands, 0);
  }
  const checkedCustomers = ref<boolean[]>([]);
  function customerLabel(row: ItemCustomer) {
    const parts = [
      canViewCustomerCode.value ? row.customerCode : undefined,
      canViewCustomerName.value ? row.customerName : undefined,
    ].filter(Boolean);
    return parts.join(' · ') || '—';
  }
  function setPrimaryCustomer(index: number) {
    if (!canEditCustomers.value || !editCustomerField('primaryFlag')) return;
    draft.value.customers.forEach((row, i) => {
      row.primaryFlag = i === index;
    });
  }
  function addCustomer() {
    if (!canSelectCustomer.value) return;
    const primaryFlag = !draft.value.customers.length && editCustomerField('primaryFlag');
    draft.value.customers.push({ primaryFlag });
  }
  function removeCustomers() {
    draft.value.customers = draft.value.customers.filter((_, i) => !checkedCustomers.value[i]);
    checkedCustomers.value = [];
    if (draft.value.customers.length && !draft.value.customers.some((row) => row.primaryFlag) && editCustomerField('primaryFlag')) {
      setPrimaryCustomer(0);
    }
  }
</script>
<style scoped>
  .line + .line {
    margin-top: 10px;
  }
  .reference-values {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
    overflow-wrap: anywhere;
    font-size: 13px;
  }
  .reference-values > span > span {
    margin-inline-end: 6px;
    opacity: 0.72;
  }
</style>
