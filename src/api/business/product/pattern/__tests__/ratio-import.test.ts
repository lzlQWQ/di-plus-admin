import axios, { type AxiosRequestConfig } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { patternRatios } from '/@/api/business/product/pattern/pattern-api';

const http = vi.hoisted(() => ({ postRequest: vi.fn(), getDownload: vi.fn(), putRequest: vi.fn(), getRequest: vi.fn() }));
vi.mock('/@/lib/axios', () => http);

describe('版单尺码比导入', () => {
  it('模板、上传、错行修正沿用打开时的两项版本，零版本不遗漏，也不发送额外字段', async () => {
    const id = '9007199254741003';
    const base = '/admin/product/pattern/' + id + '/size-ratios';
    const opened = { version: 0, itemVersion: 13, itemCode: '不应传给查询参数' };
    const file = new File(['示例'], '尺码比.xlsx');
    const rows = [{ rowNumber: 7, data: { itemCode: '001', patternCode: '01', revision: '02', sizeCode: 'M', coefficient: '0.25', total: '4' } }];
    await patternRatios.template(id, opened);
    await patternRatios.upload(id, opened, file);
    await patternRatios.correct(id, opened, rows);
    opened.itemVersion++;
    expect(http.getDownload).toHaveBeenCalledWith(base + '/import-template', { version: 0, itemVersion: 13 });
    expect(http.postRequest).toHaveBeenCalledTimes(2);
    const [upload, correct] = http.postRequest.mock.calls;
    const uri = (url: string, config: AxiosRequestConfig) => axios.getUri({ ...config, url, method: 'post' });
    expect(uri(upload[0], upload[2])).toBe(base + '/imports/excel?version=0&itemVersion=13');
    expect(uri(correct[0], correct[2])).toBe(base + '/imports?version=0&itemVersion=13');
    expect(upload[1]).toBeInstanceOf(FormData);
    expect(Array.from(upload[1].keys())).toEqual(['file']);
    expect(upload[1].get('file')).toBe(file);
    expect(correct[1]).toEqual({ rows });
  });
});
