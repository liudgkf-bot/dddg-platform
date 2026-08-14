import { createParamDecorator, ExecutionContext } from '@nestjs/common';

// 从请求中取当前登录用户信息：@CurrentUser('sub') 取 userId
export const CurrentUser = createParamDecorator(
  (data: string | undefined, ctx: ExecutionContext) => {
    const user = ctx.switchToHttp().getRequest().user;
    return data ? user?.[data] : user;
  },
);
