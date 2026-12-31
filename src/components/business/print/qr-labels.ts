// 隔离打印页面，不复制管理后台的壳、遮罩、样式或隐藏明细。标签作为整体分页，最后一张不强制换页。
export function printQrLabels(labels: ReadonlyArray<Readonly<Record<string, string>>>, preview: HTMLElement, options: { title: string; frame: string; missing: string }) {
  const codes = preview.querySelectorAll('svg');
  if (!labels.length || codes.length !== labels.length) throw new Error(options.missing);
  const frame = document.createElement('iframe');
  frame.title = options.frame;
  frame.style.cssText = 'position:fixed;left:-200vw;top:0;width:1px;height:1px;border:0';
  document.body.append(frame);
  const remove = () => frame.remove();
  try {
    const page = frame.contentDocument;
    const target = frame.contentWindow;
    if (!page || !target) throw new Error('打印窗口不可用');
    page.title = options.title;
    const style = page.createElement('style');
    style.textContent =
      '@page {margin: 5mm} body {margin:0; color:black; font:11pt/1.4 sans-serif} article {display:inline-flex; vertical-align:top; align-items:center; box-sizing:border-box; width:95mm; max-width:100%; padding:3mm; border:0.2mm dashed #999; break-inside:avoid} svg {width:26mm; height:26mm; flex:none; margin-right:4mm} div {overflow-wrap:anywhere; min-width:0} strong {font-size:13pt}';
    page.head.append(style);
    labels.forEach((label, index) => {
      const article = page.createElement('article');
      const content = page.createElement('div');
      for (const [key, value] of Object.entries(label)) {
        if (!value) continue;
        const el = page.createElement(key === 'code' ? 'strong' : 'div');
        el.textContent = value;
        content.append(el);
      }
      article.append(page.importNode(codes[index], true), content);
      page.body.append(article);
    });
    target.addEventListener('afterprint', remove, { once: true });
    target.print();
    if (frame.isConnected) window.setTimeout(remove, 60000);
  } catch (error) {
    remove();
    throw error;
  }
}
