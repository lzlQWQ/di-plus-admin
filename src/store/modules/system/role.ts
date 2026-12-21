/* * 角色 * * @author lzl
 * @date 2026-08-19
 */ import _ from 'lodash';
import { defineStore } from 'pinia';
export const useRoleStore = defineStore({
  id: 'role',
  state: () => ({ checkedData: [], treeMap: new Map() }),
  actions: {
    // 初始化权限树选中数据

    initCheckedData(data) {
      this.checkedData = [...new Set(data)];
    }, // 选中

    addCheckedData(data) {
      if (this.checkedData.some((e) => e === data)) {
        return;
      }
      this.checkedData.push(data);
    }, // 选中本级以及子级

    addCheckedDataAndChildren(data) {
      const findIndex = this.checkedData.findIndex((val) => val === data.id);
      if (data.id && findIndex === -1) {
        this.addCheckedData(data.id);
      }
      if (data.children) {
        data.children.forEach((item) => {
          this.addCheckedDataAndChildren(item);
        });
      }
    }, // 取消选中

    deleteCheckedData(index) {
      this.checkedData.splice(index, 1);
    }, // 取消选中本级以及子级

    deleteCheckedDataAndChildren(data) {
      const findIndex = this.checkedData.findIndex((val) => val === data.id);
      if (findIndex !== -1) {
        this.deleteCheckedData(findIndex);
      }
      if (data.children) {
        data.children.forEach((item) => {
          this.deleteCheckedDataAndChildren(item);
        });
      }
    }, // 初始化权限树对象

    initTreeMap(tree) {
      for (const treeElement of tree) {
        if (!treeElement.id) {
          continue;
        }
        this.treeMap.set(treeElement.id, treeElement);
        if (treeElement.children && !_.isEmpty(treeElement.children)) {
          this.initTreeMap(treeElement.children);
        }
      }
    }, // 选中上一级

    selectUpperLevel(module) {
      // 拿到上级key

      const parentId = module.parentId;
      if (!parentId) {
        return;
      } // 从权限树对象 获取该父级对象

      const parentModule = this.treeMap.get(parentId);
      if (!parentModule) {
        return;
      } // 选中父级

      const parentIndex = this.checkedData.findIndex((e) => parentModule.id === e);
      if (parentModule.id && parentIndex === -1) {
        this.addCheckedData(parentModule.id);
      } // 如果上级还有上级 则进行递归

      if (parentModule.parentId) {
        this.selectUpperLevel(parentModule);
      }
    },
  },
});
