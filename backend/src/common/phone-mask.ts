// 手机号脱敏（阶段四隐私合规）：13912345678 → 139****5678
// 跨用户场景（大厅/详情/匹配候选）返回脱敏号；本人、已建立业务关系的工单双方、管理员保留完整号
export function phoneMask(phone?: string | null): string | undefined {
  if (!phone) return phone ?? undefined;
  if (phone.includes('*')) return phone; // 幂等：已脱敏的不再处理
  if (phone.length < 7) return phone;
  return phone.slice(0, 3) + '****' + phone.slice(7);
}
