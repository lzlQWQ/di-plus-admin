<template>
  <a-drawer
    :open="open"
    :title="current ? 'Webhook 详情' : '新建 Webhook'"
    :width="'min(1120px,100vw)'"
    :mask-closable="false"
    :closable="!busy"
    :keyboard="!busy"
    @close="close"
    destroy-on-close
  >
    <a-spin :spinning="busy">
      <a-form v-if="options" layout="vertical" class="hook-form">
        <div class="metadata">
          <a-form-item label="业务模块"
            ><a-select show-search option-filter-prop="label" :options="available" :disabled="!!current || !!fixed" :value="resource" @change="switchResource"
          /></a-form-item>
          <a-form-item v-if="see('category')" label="分类" required>
            <a-auto-complete
              v-model:value="category"
              :disabled="!can('category')"
              :options="categories"
              placeholder="选择或输入新分类"
              :filter-option="match"
            />
          </a-form-item>
          <a-form-item v-if="see('name')" label="配置名称" required
            ><a-input v-model:value="name" :disabled="!can('name')" placeholder="例如 同步款号到商品中心" :maxlength="64"
          /></a-form-item>
        </div>
        <a-tabs v-model:active-key="tab">
          <a-tab-pane key="request" tab="请求设置">
            <a-form-item v-if="see('address')" label="接收地址" required>
              <a-input
                v-model:value="address"
                addon-before="POST"
                autocomplete="off"
                :disabled="!can('address')"
                :placeholder="current ? (current.origin || '已保存') + ' · 留空保留原地址' : 'https://api.example.com/webhooks/products'"
              />
            </a-form-item>
            <div class="sub">
              <strong>请求头</strong
              ><a-button v-if="can('headers')" :disabled="headers.length >= 20" @click="headers.push({ key: '', value: '' })">添加请求头</a-button>
            </div>
            <div class="fixed"><code>Content-Type</code> application/json</div>
            <div class="fixed"><code>X-Request-Id</code> 每次自动生成唯一 UUID</div>
            <div v-for="(header, i) in headers" :key="i" class="header">
              <a-input v-model:value="header.key" :disabled="!can('headers')" placeholder="如 Authorization" aria-label="请求头名称" />
              <a-input-password
                v-model:value="header.value"
                :disabled="!can('headers')"
                autocomplete="new-password"
                aria-label="请求头值"
                :placeholder="current?.headers?.includes(header.key) ? '留空保留原值' : '输入值，可插入 ' + token"
              />
              <a-button v-if="can('headers')" danger type="text" @click="headers.splice(i, 1)">移除</a-button>
            </div>
            <p>密钥只写。更换接收地址后请重新输入全部请求头值。请求头支持 {{ token }}，与正文中的请求 ID 一致。</p>
            <a-button v-if="see('mapping')" @click="tab = 'mapping'">配置 JSON 正文 →</a-button>
          </a-tab-pane>
          <a-tab-pane v-if="see('mapping')" key="mapping" tab="JSON 正文">
            <div class="composer">
              <section>
                <div class="sub">
                  <strong>输出字段</strong
                  ><a-space v-if="can('mapping')" wrap>
                    <a-button size="small" @click="applyTemplate()">主表样例</a-button>
                    <a-button size="small" v-for="s in samples" :key="s.path" @click="applyTemplate(s.path)">{{ s.label }}样例</a-button>
                  </a-space>
                </div>
                <p>左侧填接收方的键名，右侧选本表字段。用「数组」展开所选主记录、款码等明细。多条主记录没有外层数组时会自动包装成数组。</p>
                <MappingTree v-if="can('mapping')" :nodes="mapping" :sources="options.sources" prefix="" :depth="0" />
                <DocCode v-else :value="mapping" />
              </section>
              <aside>
                <div class="sub">
                  <strong>实时示例</strong
                  ><a-radio-group size="small" v-model:value="batch"
                    ><a-radio-button :value="false">单条</a-radio-button><a-radio-button :value="true">多条</a-radio-button></a-radio-group
                  >
                </div>
                <p>演示数据，不读取实际档案。显示值优先取字典标签或关联名称，没有显示名时保留原值。Base64 仅示意。</p>
                <DocCode :value="preview" />
              </aside>
            </div>
          </a-tab-pane>
        </a-tabs>
      </a-form>
    </a-spin>
    <template #footer
      ><a-space wrap
        ><a-button :disabled="busy" @click="close">取消</a-button>
        <a-button v-if="hasWritableField" type="primary" :loading="busy" :disabled="!!current && unchanged" @click="save">{{ fixed ? '保存并选用' : '保存' }}</a-button>
        <span v-if="fixed">保存配置后，仍需发布页面使新绑定生效。</span></a-space
      ></template
    >
  </a-drawer>
</template>
<script setup lang="ts">
  import { modules, type Module } from '/@/components/business/design/modules';
  import { computed, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import DocCode from '/@/views/system/openapi/components/doc-code.vue';
  import MappingTree from './mapping-tree.vue';
  import { archives, hooksApi, example, template, type Hook, type Options, type Mapping } from './hooks';
  const emit = defineEmits<{ saved: [id: string] }>();
  const token = '{{requestId}}';
  const user = useUserStore();
  const available = computed(() => archives.filter((a) => user.hasPermission(modules[a.value as Module].permission + ':query')));
  watch(
    () => [user.permissionsReady, user.permissionVersion, user.fieldPermissionMap],
    () => {
      clear();
      busy.value = false;
    }
  );
  const open = ref(false),
    busy = ref(false),
    fixed = ref(''),
    resource = ref(''),
    tab = ref('request');
  const name = ref(''),
    category = ref(''),
    address = ref('');
  const current = ref<Hook>(),
    options = ref<Options>();
  const headers = ref<{ key: string; value: string }[]>([]),
    mapping = ref<Mapping[]>([]);
  const writable = computed(() => user.hasPermission('system:webhook:' + (current.value ? 'update' : 'add')));
  const see = (k: string) => !!options.value?.view.includes(k);
  const can = (k: string) => writable.value && see(k) && !!options.value?.[current.value ? 'edit' : 'add'].includes(k);
  const hasWritableField = computed(() => ['name', 'category', 'address', 'headers', 'mapping'].some(can));
  const categories = computed(() => [...new Set(options.value?.items.flatMap((i) => (i.category ? [i.category] : [])))].map((value) => ({ value })));
  const match = (text: string, option: { value: string }) => option.value.toLowerCase().includes(text.toLowerCase());
  const batch = ref(false);
  const preview = computed(() => {
    const fields = options.value?.sources ?? [];
    const first = example(mapping.value, fields, 0, batch.value);
    return !batch.value || mapping.value.some((n) => n.kind === 'ARRAY' && n.path === 'records')
      ? first
      : [first, example(mapping.value, fields, 1, true)];
  });
  const samples = computed(
    () => options.value?.sources.filter((s) => s.path !== 'records' && !s.path.includes('.') && s.type === 'ARRAY') ?? []
  );
  const snapshot = () => JSON.stringify([name.value, category.value, address.value, headers.value, mapping.value, resource.value]);
  const baseline = ref('');
  const unchanged = computed(() => baseline.value === snapshot());
  let seq = 0;
  function clear() {
    ++seq;
    open.value = false;
    address.value = '';
    headers.value = [];
    mapping.value = [];
    options.value = undefined;
    current.value = undefined;
    baseline.value = '';
  }
  function close() {
    if (!busy.value) {
      if (!unchanged.value) Modal.confirm({ title: '放弃未保存的配置？', onOk: clear });
      else clear();
    }
  }
  function applyTemplate(section?: string) {
    Modal.confirm({
      title: '用样例替换当前映射？',
      onOk: () => {
        mapping.value = template(options.value?.sources ?? [], section);
      },
    });
  }
  async function switchResource(value: string) {
    Modal.confirm({ title: '切换模块将重置当前配置，继续吗？', onOk: () => show(undefined, undefined, value) });
  }
  async function show(item?: Hook, scope?: string, first?: string) {
    clear();
    const request = ++seq,
      session = captureSession();
    fixed.value = scope ?? '';
    resource.value = scope ?? item?.resource ?? first ?? available.value[0]?.value ?? '';
    if (!resource.value) return message.warning('请先取得业务模块查询权限');
    current.value = item;
    tab.value = 'request';
    open.value = true;
    busy.value = true;
    try {
      const [opts, detail] = await Promise.all([hooksApi.list(resource.value), item ? hooksApi.detail(item.id) : undefined]);
      if (request !== seq || !isCurrentSession(session)) return;
      options.value = opts;
      current.value = detail;
      category.value = detail?.category ?? '';
      name.value = detail?.name ?? '';
      headers.value = detail?.headers?.map((key) => ({ key, value: '' })) ?? [];
      mapping.value = detail?.mapping ?? template(opts.sources);
      baseline.value = snapshot();
    } catch {
      if (request === seq) clear();
    } finally {
      if (request === seq || !open.value) busy.value = false;
    }
  }
  async function save() {
    if (busy.value || !hasWritableField.value || (current.value && unchanged.value)) return;
    if (!current.value && !['name', 'category', 'address', 'mapping'].every(can)) return message.warning('缺少必需字段的查看或新增权限');
    if ((can('name') && !name.value.trim()) || (can('category') && !category.value.trim()) || (!current.value && !address.value.trim())) {
      tab.value = 'request';
      return message.warning('请填写名称、分类和接收地址');
    }
    const hasRecords = mapping.value.some((n) => n.kind === 'ARRAY' && n.path === 'records');
    if (
      can('mapping') &&
      hasRecords &&
      mapping.value.some((n) => ['RAW', 'DISPLAY', 'URL', 'BASE64', 'OBJECT'].includes(n.kind) || (n.kind === 'ARRAY' && n.path !== 'records'))
    ) {
      tab.value = 'mapping';
      return message.warning('使用所选主记录数组时，请把业务字段放进数组内');
    }
    const session = captureSession();
    busy.value = true;
    try {
      const data: Record<string, unknown> = { resource: resource.value, version: current.value?.version ?? 0 };
      for (const [key, value] of Object.entries({
        name: name.value,
        category: category.value,
        address: address.value,
        headers: headers.value,
        mapping: mapping.value,
      }))
        if (can(key)) data[key] = value;
      const id = await hooksApi.save(current.value?.id, data);
      if (!isCurrentSession(session)) return;
      clear();
      emit('saved', id);
      message.success('Webhook 配置已保存');
    } catch {
      if (isCurrentSession(session)) message.warning('配置未保存，请核对输入与授权');
    } finally {
      busy.value = false;
    }
  }
  defineExpose({ show, open });
</script>
<style scoped>
  .hook-form {
    container-type: inline-size;
  }
  .metadata,
  .composer,
  .header,
  .fixed {
    display: grid;
    gap: 12px;
    align-items: start;
    grid-template-columns: 1fr 1fr 1.4fr;
  }
  .composer {
    grid-template-columns: minmax(0, 1.75fr) minmax(290px, 1fr);
    gap: 22px;
  }
  .header {
    grid-template-columns: 1fr 2fr auto;
    margin-top: 10px;
  }
  .fixed {
    grid-template-columns: 160px auto;
    padding: 10px 0;
    border-bottom: 1px solid var(--di-border);
  }
  .sub {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
  aside {
    min-width: 0;
    position: sticky;
    top: 0;
  }
  p {
    color: var(--di-subtle);
    line-height: 1.65;
    margin: 10px 0 16px;
  }
  @container (max-width:840px) {
    .composer {
      grid-template-columns: 1fr;
    }
    aside {
      position: static;
    }
  }
  @container (max-width:540px) {
    .metadata,
    .header {
      grid-template-columns: 1fr;
    }
  }
</style>
