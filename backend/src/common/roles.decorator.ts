import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

// 标注接口允许访问的角色，如 @Roles('ELECTRICIAN') / @Roles('ADMIN')
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
