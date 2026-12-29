<template>
  <section class="routes" :class="{ fill }">
    <div class="filters">
      <a-input v-model:value="keyword" allow-clear placeholder="接口名称 / 路径 / 权限码" style="width: min(100%, 320px)" />
      <a-radio-group v-model:value="verb" class="methods" aria-label="HTTP 方法">
        <a-radio-button value="">全部方法</a-radio-button>
        <a-radio-button v-for="method in methods" :key="method" :value="method">{{ method }}</a-radio-button>
      </a-radio-group>
      <span>{{ groups.length }} 个模块 · {{ total }} 项接口</span>
      <span v-if="modelValue">已选 {{ modelValue.length }} 项</span>
    </div>
    <a-alert v-if="failed" type="error" message="接口加载失败"
      ><template #action><a-button @click="loadGroups">重试</a-button></template></a-alert
    >
    <a-spin v-else :spinning="busy">
      <div class="browser">
        <nav aria-label="接口模块">
          <div v-if="categories.size" class="nav-actions">
            <strong>业务分类</strong>
            <button type="button" @click="toggleAll">{{ allOpen ? '全部收起' : '全部展开' }}</button>
          </div>
          <section v-for="[category, items] in categories" :key="category">
            <button class="category" type="button" :aria-expanded="expanded.has(category)" @click="toggle(category)">
              <RightOutlined class="caret" /><span>{{ category }}</span
              ><small>{{ items.length }}</small>
            </button>
            <div v-if="expanded.has(category)">
              <button
                class="module"
                v-for="item in items"
                :key="item.name"
                :aria-pressed="group === item.name"
                type="button"
                @click="select(item.name)"
              >
                <span>{{ item.name.split('·').at(-1) }}</span
                ><small>{{ item.count }}</small>
              </button>
            </div>
          </section>
        </nav>
        <main ref="main" :class="{ reading: current && doc }">
          <EndpointDetail v-if="current && doc" :key="current.key" :endpoint="current" :doc="doc" @back="back" />
          <template v-else-if="!group">
            <a-empty v-if="!busy && !groups.length" description="没有匹配的接口" />
            <div v-else-if="groups.length" class="intro">
              <strong>{{ modelValue ? '按模块配置授权' : '选择业务分类查看接口' }}</strong>
              <p>可直接搜索接口、权限码或路径。点击模块后只加载该模块的接口。</p>
              <div class="shortcuts">
                <button v-for="[category, items] in categories" :key="category" type="button" @click="select(items[0].name)">
                  {{ category }} <small>{{ items.length }} 个模块</small>
                </button>
              </div>
            </div>
          </template>
          <template v-else>
            <div class="filters head">
              <strong>{{ group }} · {{ visible.length }}</strong>
              <a-checkbox v-if="modelValue" v-model:checked="only">本模块仅已选</a-checkbox>
              <a-checkbox
                v-if="modelValue && !disabled"
                :disabled="!visible.length || busy"
                :checked="all"
                :indeterminate="partial"
                @change="choose(visible, !all)"
                >全选当前结果</a-checkbox
              >
            </div>
            <a-empty v-if="!visible.length && !busy" description="当前模块没有匹配接口" />
            <div v-for="row in visible" :key="row.key" class="entry" :class="{ selected: chosen.has(row.key) }">
              <a-checkbox
                v-if="modelValue"
                :aria-label="row.title"
                :checked="chosen.has(row.key)"
                :disabled="disabled || busy"
                @change="choose([row], !chosen.has(row.key))"
              />
              <a-tag :color="row.key.startsWith('GET ') ? 'blue' : row.key.startsWith('DELETE ') ? 'red' : 'gold'">{{ row.key.split(' ')[0] }}</a-tag>
              <button type="button" class="desc" @click="openDoc(row)">
                <strong>{{ row.title }}</strong>
                <code>{{ row.key.split(' ')[1] }}</code>
                <small>{{ row.permissions.join(row.any ? ' 或 ' : ' + ') }}</small>
              </button>
              <CopyIcon :value="endpointAddress(apiBase, origin, row.key.split(' ')[1])" label="复制地址" />
              <a-button type="link" size="small" @click="openDoc(row)">文档</a-button>
              <a-button v-if="routeFields && chosen.has(row.key)" size="small" :disabled="busy" @click="emit('fields', row.key)">
                字段{{ counts.has(row.key) ? ' · ' + counts.get(row.key) : '' }}
              </a-button>
            </div>
          </template>
        </main>
      </div>
    </a-spin>
  </section>
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef, watch, onBeforeUnmount, onMounted } from 'vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { platform, applyVisible, type Endpoint, type EndpointGroup, type EndpointDoc, type RouteFields } from '/@/api/system/open-api';
  import { RightOutlined } from '@ant-design/icons-vue';
  import CopyIcon from '/@/components/framework/copy-icon/index.vue';
  import { endpointAddress } from './doc-code';
  import EndpointDetail from './endpoint-detail.vue';
  const apiBase = import.meta.env.VITE_APP_API_URL;
  const origin = window.location.origin;
  const props = defineProps<{ fill?: boolean; modelValue?: string[]; disabled?: boolean; routeFields?: RouteFields[] }>();
  const emit = defineEmits<{ (e: 'update:modelValue', value: string[]): void; (e: 'fields', route: string): void }>();
  const counts = computed(() => {
    const result = new Map<string, number>();
    for (const { route } of props.routeFields || []) result.set(route, (result.get(route) || 0) + 1);
    return result;
  });
  const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
  const keyword = ref(''),
    verb = ref(''),
    group = ref(''),
    only = ref(false),
    busy = ref(false),
    failed = ref(false);
  const groups = shallowRef<EndpointGroup[]>([]),
    rows = shallowRef<Endpoint[]>([]);
  const doc = shallowRef<EndpointDoc>(),
    current = shallowRef<Endpoint>(),
    main = ref<HTMLElement>();
  const categories = computed(() => {
    const buckets = new Map<string, EndpointGroup[]>();
    for (const item of groups.value) {
      if (!buckets.has(item.category)) buckets.set(item.category, []);
      buckets.get(item.category)!.push(item);
    }
    return buckets;
  });
  const expanded = ref(new Set<string>());
  const allOpen = computed(() => [...categories.value.keys()].every((name) => expanded.value.has(name)));
  function toggle(name: string) {
    if (expanded.value.has(name)) expanded.value.delete(name);
    else expanded.value.add(name);
  }
  function toggleAll() {
    expanded.value = allOpen.value ? new Set() : new Set(categories.value.keys());
  }
  const total = computed(() => groups.value.reduce((sum, g) => sum + Number(g.count), 0));
  const chosen = computed(() => new Set(props.modelValue));
  const visible = computed(() => rows.value.filter((row) => !only.value || chosen.value.has(row.key)));
  const count = computed(() => visible.value.filter((row) => chosen.value.has(row.key)).length);
  const all = computed(() => !!visible.value.length && count.value === visible.value.length);
  const partial = computed(() => count.value > 0 && !all.value);
  function choose(items: Endpoint[], enabled: boolean) {
    if (!props.disabled && props.modelValue && !busy.value) emit('update:modelValue', applyVisible(props.modelValue, items, enabled));
  }
  const session = captureSession();
  let epoch = 0,
    timer: ReturnType<typeof setTimeout> | undefined;
  const filter = () => ({ keyword: keyword.value.trim(), verb: verb.value });
  async function fetchLatest<T>(load: () => Promise<{ data: T }>, accept: (value: T) => void) {
    const id = ++epoch;
    failed.value = false;
    busy.value = true;
    try {
      const res = await load();
      if (id === epoch && isCurrentSession(session)) accept(res.data);
    } catch {
      if (id === epoch) failed.value = true;
    } finally {
      if (id === epoch) busy.value = false;
    }
  }
  function back() {
    current.value = undefined;
    doc.value = undefined;
    main.value?.scrollTo(0, 0);
  }
  function select(name: string) {
    back();
    const category = groups.value.find((g) => g.name === name)?.category;
    if (category) expanded.value.add(category);
    group.value = name;
    rows.value = [];
    only.value = false;
    return fetchLatest(
      () => platform.routes(name, filter()),
      (value) => (rows.value = value)
    );
  }
  function openDoc(row: Endpoint) {
    return fetchLatest(
      () => platform.document(row.key),
      (value) => {
        current.value = row;
        doc.value = value;
        main.value?.scrollTo(0, 0);
      }
    );
  }
  function loadGroups() {
    return fetchLatest(
      () => platform.catalog(filter()),
      (value) => {
        groups.value = value;
        expanded.value = keyword.value.trim() || verb.value ? new Set(categories.value.keys()) : new Set();
        if (value.length === 1) void select(value[0].name);
      }
    );
  }
  watch([keyword, verb], () => {
    ++epoch;
    back();
    group.value = '';
    groups.value = [];
    rows.value = [];
    busy.value = true;
    clearTimeout(timer);
    timer = setTimeout(loadGroups, 260);
  });
  onMounted(loadGroups);
  onBeforeUnmount(() => {
    ++epoch;
    clearTimeout(timer);
  });
</script>
<style scoped lang="less">
  .routes {
    container-type: inline-size;
    min-width: 0;
  }
  .routes.fill {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    > .filters {
      flex: none;
    }
    :deep(.ant-spin-nested-loading) {
      flex: 1;
      min-height: 380px;
    }
    :deep(.ant-spin-container) {
      height: 100%;
    }
    .browser {
      height: 100%;
      grid-template-rows: minmax(0, 1fr);
    }
    nav,
    main {
      height: 100%;
      min-height: 0;
    }
  }
  .browser {
    display: grid;
    grid-template-columns: minmax(164px, 21%) minmax(0, 1fr);
    border: 1px solid var(--di-line);
    border-radius: 8px;
    overflow: hidden;
  }
  nav,
  main {
    min-width: 0;
    overflow: auto;
    height: clamp(325px, calc(100dvh - 345px), 850px);
  }
  nav {
    border-right: 1px solid var(--di-line);
    background: var(--di-muted);
    padding: 8px;
  }
  .nav-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: var(--di-muted);
    padding: 4px 7px 8px;
    position: sticky;
    top: -8px;
    z-index: 1;
  }
  .nav-actions button {
    width: auto;
    font-size: 12px;
    color: var(--di-link);
    padding: 4px;
  }
  .category {
    font-weight: 600;
    padding: 10px 8px;
  }
  .category span:not(.caret) {
    flex: 1;
  }
  .caret {
    font-size: 11px;
    color: var(--di-secondary);
    transition: transform 0.15s;
  }
  .category[aria-expanded='true'] .caret {
    transform: rotate(90deg);
  }
  .module {
    padding-inline-start: 25px;
  }
  .methods {
    display: flex;
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .methods :deep(.ant-radio-button-wrapper) {
    padding-inline: 11px;
  }
  main.reading {
    min-height: 410px;
  }
  nav:has(+ main.reading) {
    min-height: 410px;
  }

  button {
    font: inherit;
    cursor: pointer;
    text-align: left;
    color: inherit;
    background: none;
    border: 0;
    overflow-wrap: anywhere;
  }
  nav button,
  .shortcuts button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    width: 100%;
    border-radius: 6px;
    padding: 7px 9px;
  }
  nav button[aria-pressed='true'],
  nav button:hover,
  .selected,
  .entry:hover,
  .shortcuts button:hover {
    background: var(--di-selected);
    color: var(--di-link);
  }
  .filters,
  .entry {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 10px 12px;
    border-bottom: 1px solid var(--di-line);
  }
  .filters {
    flex-wrap: wrap;
  }
  .routes > .filters {
    padding: 0 0 12px;
    border: 0;
  }
  .head {
    position: sticky;
    top: 0;
    background: var(--di-surface);
    z-index: 2;
  }
  .desc {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 4px;
    padding: 0;
  }
  .desc:hover strong {
    color: var(--di-link);
  }
  code,
  small,
  .intro p {
    color: var(--di-secondary);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .intro {
    padding: 24px;
  }
  .shortcuts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(185px, 100%), 1fr));
    gap: 10px;
  }
  .shortcuts button {
    border: 1px solid var(--di-line);
    padding: 12px;
  }
  @container (max-width:600px) {
    .routes.fill .browser {
      grid-template-rows: 140px minmax(460px, 1fr);
      overflow: auto;
    }
    .browser {
      grid-template-columns: 1fr;
    }
    nav:has(+ main.reading) {
      min-height: 0;
    }
    main.reading {
      min-height: 465px;
    }
    nav {
      height: 145px;
      border-bottom: 1px solid var(--di-line);
    }
    .entry {
      gap: 4px;
      padding: 10px 6px;
      flex-wrap: wrap;
    }
    .entry .ant-tag {
      margin-right: 0;
    }
    .desc {
      flex-basis: 65%;
    }
    .intro {
      padding: 14px;
    }
  }
  .routes {
    :deep(.ant-checkbox-indeterminate .ant-checkbox-inner::after) {
      width: 10px;
      height: 2px;
      border: 0;
      border-radius: 1px;
      background: var(--di-link);
    }
  }
</style>
