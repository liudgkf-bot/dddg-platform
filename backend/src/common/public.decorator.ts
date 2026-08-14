import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

// 标记无需登录即可访问的接口（如注册、登录）
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
