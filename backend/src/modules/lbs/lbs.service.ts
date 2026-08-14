import { Injectable, ServiceUnavailableException } from '@nestjs/common';

export interface GeocodeResult {
  lat: number;
  lng: number;
  formattedAddress: string;
}

// 高德地理编码：地址文本 → 经纬度（1 次调用/需求发布）
// AMAP_KEY 未配置时优雅降级：前端提示改用浏览器定位
@Injectable()
export class LbsService {
  async geocode(address: string): Promise<GeocodeResult> {
    const key = process.env.AMAP_KEY;
    if (!key) {
      throw new ServiceUnavailableException('未配置 AMAP_KEY，请使用浏览器定位');
    }
    const url = new URL('https://restapi.amap.com/v3/geocode/geo');
    url.searchParams.set('address', address);
    url.searchParams.set('key', key);
    let res: Response;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    } catch {
      throw new ServiceUnavailableException('地理编码服务请求失败，请使用浏览器定位');
    }
    if (!res.ok) {
      throw new ServiceUnavailableException('地理编码服务异常，请使用浏览器定位');
    }
    const data = (await res.json()) as {
      status: string;
      geocodes?: { location: string; formatted_address: string }[];
    };
    if (data.status !== '1' || !data.geocodes?.length) {
      throw new ServiceUnavailableException('未解析到该地址的坐标，请使用浏览器定位');
    }
    // 高德返回 "lng,lat"
    const [lng, lat] = data.geocodes[0].location.split(',').map(Number);
    return { lat, lng, formattedAddress: data.geocodes[0].formatted_address };
  }
}
