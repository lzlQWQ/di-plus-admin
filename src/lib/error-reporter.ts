/** 客户端异常只记录诊断分类，不输出请求、令牌或表单数据。 */
export const errorReporter = {
  captureError: (error: unknown) => {
    const failure = error as { response?: { status?: number }; status?: number; data?: { code?: number }; code?: string; name?: string };
    console.error('请求或页面操作失败', { name: failure?.name, code: failure?.data?.code || failure?.code, status: failure?.response?.status || failure?.status });
  },
};
