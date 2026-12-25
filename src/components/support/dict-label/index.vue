<template>
  <span v-if="props.useId">{{ dataList }}</span>
  <template v-else-if="props.showStyle && Array.isArray(dataList)">
    <template v-for="(item, index) in dataList" :key="item.id">
      <span v-if="item.color" :style="{ color: token[item.color as keyof typeof token] as string }"> {{ item.dataLabel }} </span>
      <span v-else>{{ item.dataLabel }}</span>
      {{ index < dataList.length - 1 ? ',' : '' }}
    </template>
  </template>
  <!--����ʾ���Ե���ɫ��ʾ-->
  <template v-else>
    <span>{{ dataList }}</span>
  </template>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { theme } from 'ant-design-vue';
  import { DICT_DATA_STYLE_ENUM } from '/@/constants/support/dict-const';

  const props = defineProps({
    dictCode: String,
    useId: Boolean,
    dataValue: [String, Number],
    showStyle: { type: Boolean, default: false },
  });
  const dataList = computed(() => {
    if (props.useId) {
      const item = useDictStore()
        .getDictData(props.dictCode)
        .find((entry: { id: string }) => entry.id === props.dataValue);
      return item?.dataLabel ?? (props.dataValue ? '已失效' : '—');
    }
    if (!props.showStyle) {
      return useDictStore().getDataLabels(props.dictCode, props.dataValue);
    }
    let dictDataList = useDictStore().getDataList(props.dictCode, props.dataValue);
    if (typeof dictDataList === 'string') return dictDataList;
    const dataList: (typeof dictDataList[number] & { color?: string })[] = [];
    for (const item of dictDataList) {
      if (item.dataStyle) {
        dataList.push(
          Object.assign({}, item, { color: DICT_DATA_STYLE_ENUM[item.dataStyle.toUpperCase() as keyof typeof DICT_DATA_STYLE_ENUM]?.color })
        );
      } else {
        dataList.push(Object.assign({}, item));
      }
    }
    return dataList;
  });
  const { useToken } = theme;
  const { token } = useToken();
</script>
