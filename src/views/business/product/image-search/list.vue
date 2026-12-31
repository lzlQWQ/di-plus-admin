<template>
  <section class="image-search" @paste="paste">
    <a-alert v-if="!available.length" type="warning" show-icon message="暂无可检索的图库，请检查文件查询权、原档案查询权及图片查看权。" />
    <template v-else>
      <aside>
        <h3>参考图片</h3>
        <button class="drop-zone" type="button" @click="picker?.click()" @dragover.prevent @drop.prevent="drop">
          <img v-if="sample" :src="sample.preview" alt="参考图，点击替换" />
          <template v-else><FileImageOutlined />点击选择、拖放或粘贴图片</template>
        </button>
        <input ref="picker" type="file" hidden accept="image/png,image/jpeg,image/webp" @change="choose" />
        <p>JPG、PNG 或 WebP，最大 10 MB。参考图仅在本机比对。</p>
        <h3>检索范围</h3>
        <a-radio-group v-model:value="source" button-style="solid">
          <a-radio-button v-for="key in available" :key="key" :value="key">{{ libraries[key][0] }}</a-radio-button>
        </a-radio-group>
        <a-checkbox v-model:checked="strict" class="threshold">仅显示高相似图片</a-checkbox>
        <div class="search-actions">
          <a-button v-if="running" @click="resetResults">停止检索</a-button>
          <a-button v-else :disabled="!sample" @click="clear">清空</a-button>
          <a-button type="primary" :disabled="!sample || decoding" :loading="running" @click="search">开始检索</a-button>
        </div>
      </aside>
      <main>
        <h3>相似图片<span v-if="searched">（{{ visible.length }}）</span></h3>
        <p aria-live="polite">
          <template v-if="running || searched">已比对 {{ scanned }} 张，跳过 {{ skipped.length }} 张。</template>
          按相似度排序，最多显示 50 张。{{ strict ? '仅显示相似度约 84.4% 及以上的图片。' : '' }}
        </p>
        <details v-if="searched && skipped.length" class="skipped">
          <summary>查看跳过的 {{ skipped.length }} 张图片及原档案</summary>
          <p>请在原档案中核对图片，补齐或替换后重新检索。</p>
          <ul>
            <li v-for="(row, index) in skippedRows" :key="row.id + '/' + row.fileId + '/' + row.kind" class="missing-line">
              <span class="missing-source">
                <span v-if="row.code && user.canViewField(archive(source), 'code')">{{ row.code }}</span>
                <span v-else>第 {{ skippedStart + index + 1 }} 张</span>
                · {{ row.kind }}
              </span>
              <span>{{ row.reason }}</span>
              <a-button type="link" @click="open(row)">查看原档案</a-button>
            </li>
          </ul>
          <a-pagination v-if="skipped.length > skippedSize" v-model:current="skippedPage" size="small" simple
            :total="skipped.length" :page-size="skippedSize" :show-size-changer="false" />
        </details>
        <a-alert v-if="error" :message="error" show-icon type="error" />
        <a-empty v-else-if="!visible.length && !running" :description="searched ? (results.length ? '没有高相似图片，可取消筛选查看其他结果' : '当前范围内没有可比对的图片') : '选择参考图和图库后开始检索'" />
        <a-spin v-if="running" />
        <div class="matches">
          <article v-for="row in visible" :key="row.id + '/' + row.fileId + '/' + row.kind">
            <ProductPhoto :width="140" :file="{ fileUrl: row.preview, fileType: 'image' }" />
            <div><strong>{{ row.score.toFixed(1) }}%</strong> · {{ row.kind }}</div>
            <div v-if="row.code && user.canViewField(archive(source), 'code')" class="code" :title="row.code">{{ row.code }}</div>
            <div v-if="sourceFields.length" class="match-fields">
              <div v-for="column in sourceFields" :key="column.key">
                <strong>{{ column.title }}</strong> {{ column.companyDisplay(row) }}
              </div>
            </div>
            <a-button type="link" @click="open(row)">查看原档案</a-button>
          </article>
        </div>
      </main>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { itemStageAccess } from '/@/api/business/product/item/item-stage';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { FileImageOutlined } from '@ant-design/icons-vue';
  import { imageSearchApi } from '/@/api/business/product/image-search/image-search-api';
  import { archive, availableLibraries, libraries, readImage, similarity, type Candidate, type Library } from '/@/api/business/product/image-search/image-search-model';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import { modules } from '/@/components/business/design/modules';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import type { Id } from '/@/types/id';

  const router = useRouter();
  const user = useUserStore();
  const available = computed(() => availableLibraries(user));
  const source = ref<Library>(available.value[0] ?? 'style');
  const picker = ref<HTMLInputElement>();
  const sample = shallowRef<Awaited<ReturnType<typeof readImage>>>();
  const results = shallowRef<(Candidate & { score: number; preview: string })[]>([]);
  const running = ref(false);
  const strict = ref(true);
  const visible = computed(() => strict.value ? results.value.filter((row) => row.score >= 100 * (1 - 10 / 64)) : results.value);
  const decoding = ref(false);
  const searched = ref(false);
  const scanned = ref(0);
  const skipped = ref<(Candidate & { reason: '原图已失效' | '无法解码' })[]>([]);
  const skippedPage = ref(1);
  const skippedSize = ref(PAGE_SIZE);
  const skippedStart = computed(() => (skippedPage.value - 1) * skippedSize.value);
  const skippedRows = computed(() => skipped.value.slice(skippedStart.value, skippedStart.value + skippedSize.value));
  const error = ref('');
  let selection = 0;
  let current: AbortController | undefined;

  function resetResults() {
    current?.abort();
    current = undefined;
    results.value = [];
    running.value = searched.value = false;
    scanned.value = 0;
    skipped.value = [];
    skippedPage.value = 1;
    skippedSize.value = PAGE_SIZE;
    error.value = '';
  }
  function clear() {
    selection++;
    decoding.value = false;
    sample.value = undefined;
    resetResults();
  }
  watch(source, resetResults, { flush: 'sync' });
  watch(() => [user.loginStamp, user.permissionVersion, JSON.stringify(itemStageAccess(user)), available.value.join('/')], () => {
    clear();
    if (!available.value.includes(source.value)) source.value = available.value[0] ?? 'style';
  }, { flush: 'sync' });
  onBeforeUnmount(clear);
  onDeactivated(clear);

  async function select(file?: File) {
    if (!file || !available.value.length) return;
    clear();
    const seq = selection;
    decoding.value = true;
    try {
      const image = await readImage(file);
      if (seq === selection) sample.value = image;
    } catch {
      if (seq === selection) error.value = '无法打开图片，请选择 10 MB 以内的 JPG、PNG 或 WebP 文件。';
    } finally {
      if (seq === selection) decoding.value = false;
    }
  }
  function choose() {
    const input = picker.value;
    if (!input) return;
    const file = input.files?.[0];
    input.value = '';
    void select(file);
  }
  function drop(event: DragEvent) {
    void select(event.dataTransfer?.files[0]);
  }
  function paste(event: ClipboardEvent) {
    const file = event.clipboardData?.files[0];
    if (file) {
      event.preventDefault();
      void select(file);
    }
  }
  function open(row: Candidate) {
    if (!available.value.includes(source.value)) return;
    if (!visible.value.some((hit) => hit === row) && !(searched.value && skippedRows.value.some((item) => item === row))) return;
    void router.push({ path: modules[archive(source.value)].path, query: { usageId: row.id } });
  }

  async function search() {
    if (running.value || !sample.value || !available.value.includes(source.value)) return;
    resetResults();
    const target = sample.value.fingerprint;
    const key = source.value;
    const session = captureSession();
    const controller = new AbortController();
    current = controller;
    const active = () => current === controller && isCurrentSession(session) && available.value.includes(key);
    running.value = true;
    let afterId: Id | undefined;
    try {
      do {
        const batch = await imageSearchApi.candidates(key, afterId, session, controller.signal);
        if (!active()) return;
        const seen = new Set<string>();
        const rows = batch.data.rows.filter((row) => {
          const identity = row.id + '/' + row.fileId + '/' + row.kind;
          if (seen.has(identity)) return false;
          seen.add(identity);
          return true;
        });
        // 网络请求限为三路，按返回前的候选顺序逐张解码，避免并行展开多张大图。
        const limit = 3;
        for (let offset = 0; offset < rows.length; offset += limit) {
          const chunk = rows.slice(offset, offset + limit);
          const blobs = await Promise.all(chunk.map((row) => imageSearchApi.content(key, row, session, controller.signal)));
          if (!active()) return;
          for (const [index, row] of chunk.entries()) {
            const blob = blobs[index];
            if (!blob) {
              skipped.value.push({ ...row, reason: '原图已失效' });
              continue;
            }
            let image;
            try {
              image = await readImage(blob);
            } catch {
              if (!active()) return;
              skipped.value.push({ ...row, reason: '无法解码' });
              continue;
            }
            if (!active()) return;
            scanned.value++;
            const match = { ...row, score: similarity(target, image.fingerprint), preview: image.preview };
            results.value = [...results.value, match].sort((left, right) => right.score - left.score).slice(0, 50);
          }
        }
        afterId = batch.data.nextId;
      } while (afterId);
      searched.value = true;
    } catch {
      if (active()) {
        resetResults();
        error.value = '检索中断，已清空结果。请检查网络、图库授权和原档案关联后重试。';
      }
    } finally {
      if (current === controller) {
        if (!active()) clear();
        running.value = false;
        current = undefined;
      }
    }
  }

  // 相似度计算过程中前 50 项不断变化，完成后对最终结果一次批读。不使用图片 fileId。
  const { columns: sourceFields } = useReferenceFields<Candidate>({
    source: () => archive(source.value), label: '原档案', slot: 'image',
    rows: () => visible.value, id: (row) => row.id,
    enabled: () => !running.value && available.value.includes(source.value) && !!visible.value.length,
  });
</script>

<style scoped lang="less">
  .image-search {
    container: image-search / inline-size;
    display: grid;
    grid-template-columns: minmax(0, 260px) minmax(0, 1fr);
    gap: 18px;
    padding: 16px;
    height: 100%;
    overflow: auto;
    align-items: start;
    align-content: start;
    > .ant-alert { grid-column: 1 / -1; }
    > aside, > main { min-width: 0; }
    @container image-search (max-width: 628px) {
      > aside, > main { grid-column: 1 / -1; }
    }
    .search-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    h3 { margin: 0 0 12px; font-size: 16px; }
    p { margin: 8px 0 14px; color: var(--di-secondary); line-height: 1.55; }
    .skipped {
      padding: 8px 12px;
      margin-bottom: 14px;
      border: 1px solid var(--di-line);
      border-radius: 6px;
      background: var(--di-surface);
      summary { color: var(--di-link); cursor: pointer; line-height: 1.6; }
      p { margin-bottom: 6px; }
      ul { padding: 0; margin: 0; list-style: none; }
      .missing-line {
        display: flex;
        align-items: center;
        gap: 2px 12px;
        flex-wrap: wrap;
        border-top: 1px solid var(--di-line);
        padding: 4px 0;
        .missing-source { flex: 1 1 200px; min-width: 0; overflow-wrap: anywhere; }
        button { padding-inline: 0; margin-inline-start: auto; }
      }
      .ant-pagination { margin-top: 8px; }
    }
    .threshold { display: flex; margin-bottom: 16px; }
    .ant-radio-group { display: flex; flex-wrap: wrap; row-gap: 8px; margin-bottom: 20px; }
    .drop-zone {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      place-content: center;
      justify-items: center;
      gap: 8px;
      width: 100%;
      height: 220px;
      color: inherit;
      background: transparent;
      cursor: pointer;
      border: 1px dashed #8899aa90;
      border-radius: 8px;
      .anticon { font-size: 32px; }
      img { width: 100%; max-height: 208px; object-fit: contain; }
    }
    .match-fields {
      max-height: 8em;
      overflow: auto;
      overflow-wrap: anywhere;
      text-align: left;
      font-size: 12px;
      strong { color: var(--di-secondary); font-weight: normal; }
    }
    .matches { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(162px, 100%), 1fr)); gap: 12px; }
    article { text-align: center; padding: 10px; border: 1px solid #8899aa40; border-radius: 8px; min-width: 0; }
    .code { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    @container image-search (max-width: 628px) {
      .drop-zone {
        height: 132px;
        img { max-height: 120px; }
      }
      .ant-radio-group, .threshold { margin-bottom: 12px; }
    }
  }
</style>
