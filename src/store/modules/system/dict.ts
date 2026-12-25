interface DictEntry {
  id: string;
  dictCode: string;
  dictName: string;
  dictDisabledFlag: boolean;
  dataLabel: string;
  dataValue: string;
  disabledFlag: boolean;
  dataStyle?: string;
}

import { defineStore } from 'pinia';
import { DICT_SPLIT } from '/@/constants/support/dict-const';
import _ from 'lodash';
import { dictApi } from '/@/api/support/dict-api';
import { errorReporter } from '/@/lib/error-reporter';

export const useDictStore = defineStore({
  id: 'dict',
  state: () => ({
    // 字典code集合

    dictList: [] as { dictCode: string; dictName: string; disabledFlag: boolean }[],
    // 字典集合

    dictMap: new Map<string, DictEntry[]>(),
  }),

  actions: {
    getDictList() {
      return this.dictList;
    },
    // 获取字典数据

    getDictData(dictCode: string | undefined) {
      if (!dictCode) {
        return [];
      }
const dictDataList = this.dictMap.get(dictCode);
      return dictDataList ? dictDataList : [];
    },

    // 获取字典的值名称

    getDataList(dictCode: string | undefined, dataValue: string | number | null | undefined) {
      if (_.isNil(dataValue) || _.isNaN(dataValue)) {
        return '';
      }
const dict = this.getDictData(dictCode);
      if (dict.length === 0) {
        return '';
      }

      // 是数字的话，需要特殊处理

      if (_.isNumber(dataValue)) {
        const target = _.find(dict, { dataValue: String(dataValue) });
        return target ? target.dataLabel : '';
      }
      const valueArray = dataValue.split(DICT_SPLIT);
const result = [];
      for (const item of valueArray) {
        const target = _.find(dict, { dataValue: item });
        if (target) {
          result.push(target);
        }
      }
      return result;
    },

    // 获取字典的值名称

    getDataLabels(dictCode: string | undefined, dataValue: string | number | null | undefined) {
      if (_.isNil(dataValue) || _.isNaN(dataValue)) {
        return '';
      }
const dict = this.getDictData(dictCode);
      if (dict.length === 0) {
        return '';
      }

      // 是数字的话，需要特殊处理

      if (_.isNumber(dataValue)) {
        const target = _.find(dict, { dataValue: String(dataValue) });
        return target ? target.dataLabel : '';
      }
      const valueArray = dataValue.split(DICT_SPLIT);
const result = [];
      for (const item of valueArray) {
        const target = _.find(dict, { dataValue: item });
        if (target) {
          result.push(target.dataLabel);
        }
      }
      return result.join(DICT_SPLIT);
    },
    // 刷新字典

    async refreshData() {
      try {
        const dictRes = await dictApi.queryDataList();
        this.initData(dictRes.data);
      } catch (e) {
        errorReporter.captureError(e);
      }
    },
    // 初始化字典

    initData(dictDataList: DictEntry[]) {
      this.dictMap.clear();
      this.dictList = [];

      for (const data of dictDataList) {
        if (!_.some(this.dictList, { dictCode: data.dictCode })) {
          this.dictList.push({ dictCode: data.dictCode, dictName: data.dictName, disabledFlag: data.dictDisabledFlag });
        }
let dataArray = this.dictMap.get(data.dictCode);
        if (!dataArray) {
          dataArray = [];
          this.dictMap.set(data.dictCode, dataArray);
        }
        dataArray.push(data);
      }

      console.log(this.dictList, 2);
    },
  },
});
