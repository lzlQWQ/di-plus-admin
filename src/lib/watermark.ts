/* * 水印 * * @author lzl
 * @date 2026-08-19
 */ import dayjs from 'dayjs';
/** *  水印DOM id */ const WATER_MARK_DOM_ID = 'adminWaterMark';
let adminWaterMarkIntervalId: ReturnType<typeof setInterval> | null = null;
let onWindowResize: (() => void) | undefined;
/** * * 因为modal的z-index为1000，所以为了modal的黑色背景隐藏掉，z-index为 999 * * @param id * @param str * @returns */ function setWatermark(
  id: string,
  str: string
) {
  const container = document.getElementById(id);
  if (!container) return;
  //删掉之前的水印

  if (document.getElementById(WATER_MARK_DOM_ID) !== null) {
    document.getElementById(WATER_MARK_DOM_ID)?.remove();
  }
  str = str + ' ' + dayjs().format('YYYY-MM-DD HH:mm'); //创建一个画布

  const can = document.createElement('canvas'); //设置画布的长宽

  can.width = 400;
  can.height = 200;
  const cans = can.getContext('2d');
  if (!cans) return; //旋转角度

  cans.rotate((-15 * Math.PI) / 150);
  cans.font = '16px Microsoft JhengHei'; //设置填充绘画的颜色、渐变或者模式

  cans.fillStyle = 'rgba(190, 190, 190, 0.30)'; //设置文本内容的当前对齐方式

  cans.textAlign = 'left'; //设置在绘制文本时使用的当前文本基线

  cans.textBaseline = 'middle'; //在画布上绘制填色的文本（输出的文本，开始绘制文本的X坐标位置，开始绘制文本的Y坐标位置）

  cans.fillText(str, can.width / 8, can.height / 2);
const div = document.createElement('div');
  div.id = WATER_MARK_DOM_ID;
  div.style.pointerEvents = 'none';
  div.style.top = '0px';
  div.style.left = '0px';
  div.style.position = 'absolute';
  div.style.zIndex = '99';
  div.style.width = '100%';
  div.style.height = '100%';
  div.style.background = 'url(' + can.toDataURL('image/png') + ') left top repeat';
  container.appendChild(div);
}
const watermark = {
  show: function () {
    const node = document.getElementById(WATER_MARK_DOM_ID);
    if (node) node.style.display = 'block';
  },
  hide: function () {
    const node = document.getElementById(WATER_MARK_DOM_ID);
    if (node) node.style.display = 'none';
  }, // 该方法只允许调用一次

  set: function (id: string, str: string) {
    // 如果存在水印，则不允许再调用了

    if (document.getElementById(WATER_MARK_DOM_ID) !== null) {
      return;
    }
    watermark.clear();
    setWatermark(id, str); //每隔1分钟检查一次水印

    adminWaterMarkIntervalId = setInterval(() => {
      setWatermark(id, str);
    }, 60000);
    onWindowResize = () => setWatermark(id, str);
    window.addEventListener('resize', onWindowResize);
  }, // 清空水印

  clear: function () {
    const watermarkDom = document.getElementById(WATER_MARK_DOM_ID);
    if (watermarkDom) {
      watermarkDom.remove();
    }
    if (onWindowResize) window.removeEventListener('resize', onWindowResize);
    onWindowResize = undefined;
    if (adminWaterMarkIntervalId) {
      clearInterval(adminWaterMarkIntervalId);
      adminWaterMarkIntervalId = null;
    }
  },
};
export default watermark;
