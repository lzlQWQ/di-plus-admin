<!--  * 主应用页面  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-config-provider
    :locale="antdLocale"
    :theme="{
      algorithm: themeAlgorithm,
      token: {
        colorPrimary: themeColors[colorIndex].primaryColor,
        colorLink: themeColors[colorIndex].primaryColor,
        colorLinkActive: themeColors[colorIndex].activeColor,
        colorLinkHover: themeColors[colorIndex].hoverColor,
        colorIcon: themeColors[colorIndex].primaryColor,
        borderRadius: borderRadius,
      },
      components: {
        Button: {
          colorLink: themeColors[colorIndex].primaryColor,
          colorLinkActive: themeColors[colorIndex].activeColor,
          colorLinkHover: themeColors[colorIndex].hoverColor,
        },
        Icon: { colorIcon: themeColors[colorIndex].primaryColor },
      },
    }"
    :transformCellText="transformCellText"
  >
    <!---全局loading--->
    <a-spin :spinning="spinning" tip="稍等片刻，我在拼命加载中..." size="large">
      <!--- 路由 -->
      <a-result v-if="userStore.permissionRefreshing" status="info" title="正在同步最新权限" sub-title="连接恢复后将自动继续" />
      <RouterView v-else :key="sessionGeneration" />
    </a-spin>
    <a-modal
      :open="sessionCleanupState.open"
      :title="cleanupModalTitle"
      :mask-closable="false"
      width="560px"
      @cancel="closeSessionCleanupDialog"
    >
      <a-alert
        class="cleanup-alert"
        type="warning"
        show-icon
        :message="cleanupAlertMessage"
        :description="cleanupAlertDescription"
      />
      <a-alert
        v-if="sessionCleanupState.passwordUnavailable"
        class="cleanup-alert"
        type="info"
        show-icon
        message="密码无法从清理结果取回"
        description="本次创建账号或重置密码已生效，请勿重复提交原操作；完成下线清理后仍需交付密码的，请由有权人员另行重置。"
      />
      <a-alert
        v-if="sessionCleanupState.sessionExpired"
        class="cleanup-alert"
        type="error"
        show-icon
        message="当前登录会话已失效"
        description="原保存结果已提交生效。请重新登录后核对数据，并由有强制下线权限的管理员处理剩余账号。"
      />
      <a-alert
        v-else-if="!canRetrySessionCleanup && sessionCleanupState.failedUserIds.length > 0"
        class="cleanup-alert"
        type="info"
        show-icon
        message="无强制下线权限"
        description="当前账号缺少强制下线权限，请将下列失败账号 ID 交给有权限的管理员处理。"
      />
      <div v-if="sessionCleanupState.failedUserIds.length > 0" class="cleanup-list">
        <div v-for="userId in sessionCleanupState.failedUserIds" :key="userId" class="cleanup-item">
          <div class="cleanup-item-id">
            <span>账号 ID：{{ userId }}</span>
            <CopyIcon :value="userId" />
          </div>
          <a-button
            v-if="canRetrySessionCleanup"
            type="link"
            size="small"
            :loading="Boolean(retryingIds[userId])"
            :disabled="Boolean(retryingIds[userId])"
            @click="retrySessionCleanup(userId)"
          >
            重试下线
          </a-button>
        </div>
        <div v-if="canRetrySessionCleanup" class="cleanup-tip">
          提示：单次重试只重做注销和缓存清理，不重复提交原写入，可能使期间新登录的终端下线。
        </div>
      </div>
      <div v-else class="cleanup-done">所列账号的下线与缓存清理已全部完成。</div>
      <template #footer>
        <div class="cleanup-footer">
          <a-space>
            <a-button type="primary" @click="closeSessionCleanupDialog">我知道了</a-button>
          </a-space>
        </div>
      </template>
    </a-modal>
  </a-config-provider>
</template>
<script setup lang="ts">
  import dayjs from 'dayjs';
  import { computed, h, reactive } from 'vue';
  import { messages } from '/@/i18n';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { useSpinStore } from '/@/store/modules/system/spin';
  import { useUserStore } from '/@/store/modules/system/user';
  import { message, Popover, theme } from 'ant-design-vue';
  import { themeColors } from '/@/theme/color';
  import CopyIcon from '/@/components/framework/copy-icon/index.vue';
  import { userApi } from '/@/api/system/user-api';
  import type { Id } from '/@/types/id';
  import { errorReporter } from '/@/lib/error-reporter';
  import {
    captureSession,
    closeSessionCleanupDialog,
    isCurrentSession,
    isStaleSessionError,
    removeCleanupFailedUserId,
    sessionCleanupState,
  } from '/@/lib/session-response';

  const userStore = useUserStore();
  const sessionGeneration = computed(() => userStore.sessionGeneration);
  const retryingIds = reactive<Record<Id, boolean>>({});
  const canRetrySessionCleanup = computed(
    () => !sessionCleanupState.sessionExpired && Boolean(userStore.getToken) && userStore.hasPermission('system:user:disabled')
  );
  const cleanupModalTitle = computed(() =>
    sessionCleanupState.mode === 'retry' ? '账号下线与缓存清理重试结果' : '操作已保存，部分账号清理未完成'
  );
  const cleanupAlertMessage = computed(
    () => sessionCleanupState.summary || (sessionCleanupState.mode === 'retry' ? '单次重试清理仍未完成' : '修改已保存，但部分账号下线或缓存清理未完成')
  );
  const cleanupAlertDescription = computed(() =>
    sessionCleanupState.mode === 'retry'
      ? '本次仅更新下线与缓存清理清单，未重复提交原修改。以下账号的旧登录可能仍有效。'
      : '新配置或数据已保存生效，但以下账号的下线或缓存清理未完成，其旧登录可能仍有效，请勿重复提交原操作。'
  );

  async function retrySessionCleanup(id: Id): Promise<void> {
    if (sessionCleanupState.sessionExpired || !userStore.getToken) {
      message.warning('当前登录已失效，请重新登录后核对');
      return;
    }
    if (!userStore.hasPermission('system:user:disabled')) {
      message.warning('无强制下线权限，请交给有权限的管理员处理');
      return;
    }
    if (retryingIds[id]) {
      return;
    }
    const snapshot = captureSession();
    retryingIds[id] = true;
    try {
      await userApi.revokeSessions(id);
      if (!isCurrentSession(snapshot)) {
        return;
      }
      removeCleanupFailedUserId(id);
      message.success(`账号 ${id} 下线与缓存清理已完成`);
    } catch (error) {
      if (!isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      delete retryingIds[id];
    }
  }

  defineExpose({ retrySessionCleanup });
  const antdLocale = computed(() => messages[useAppConfigStore().language].antdLocale);
const dayjsLocale = computed(() => messages[useAppConfigStore().language].dayjsLocale);
  dayjs.locale(dayjsLocale); // 全局loading
  let spinStore = useSpinStore();
const spinning = computed(() => spinStore.loading); // 主题颜色
  const colorIndex = computed(() => {
    return useAppConfigStore().colorIndex;
  }); // 主题
  const themeAlgorithm = computed(() => {
    let themeArray = [];
    themeArray.push(useAppConfigStore().darkModeFlag ? theme.darkAlgorithm : theme.defaultAlgorithm);
    if (useAppConfigStore().compactFlag) {
      themeArray.push(theme.compactAlgorithm);
    }
    return themeArray;
  }); // 圆角
  const borderRadius = computed(() => {
    return useAppConfigStore().borderRadius;
  });
function transformCellText({ text, column, record, index }) {
    if (column && column.textEllipsisFlag === true) {
      return h(
        Popover,
        { placement: 'bottom' },
        {
          default: () =>
            h('div', { style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, id: `${column.dataIndex}${index}` }, text),
          content: () =>
            h('div', { style: { display: 'flex' } }, [
              h('div', text),
              h(CopyIcon, { value: document.getElementById(`${column.dataIndex}${index}`).innerText }),
            ]),
        }
      );
    } else {
      return text;
    }
  }
const { useToken } = theme;
  const { token } = useToken();
</script>
<style lang="less">
  @color-bg-container: v-bind('token.colorBgContainer');
  :deep(.ant-table-column-sorters) {
    align-items: flex-start !important;
  }
  .query-form {
    background-color: @color-bg-container;
    padding: 5px 10px;
    margin-bottom: 10px;
  }
  .detail-header {
    background-color: @color-bg-container;
    padding: 10px;
  }
  .cleanup-alert {
    margin-bottom: 12px;
  }
  .cleanup-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .cleanup-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    border: 1px solid #f0f0f0;
    border-radius: 6px;
  }
  .cleanup-item-id {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .cleanup-tip {
    color: rgba(0, 0, 0, 0.45);
    font-size: 12px;
    margin-top: 4px;
  }
  .cleanup-done {
    color: #52c41a;
    padding: 8px 0;
  }
  .cleanup-footer {
    text-align: left;
  }
</style>
