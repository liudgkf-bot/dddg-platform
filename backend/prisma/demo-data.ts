// 演示数据（Node 24 直接运行 TS）：为平台展示功能生成一套自洽的业务数据
// 运行：容器内 node demo-data.ts（幂等：已存在演示用户时直接跳过）
// 覆盖：电工资质（含待审核）/ 需求各状态 / 派单 / 工单状态机 / 结算支付 /
//       提现三种状态 / 双向评价（信用分）/ 管理审计日志 / 站内通知（含未读）
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
const daysAgo = (d: number) => hoursAgo(d * 24);
const plusMs = (d: Date, ms: number) => new Date(d.getTime() + ms);

// 演示统一密码（与已有演示账号一致）
const DEMO_PASSWORD = 'Demo@123456';

async function main() {
  // 幂等：演示用户（13900000003）已存在则跳过
  if (await prisma.user.findUnique({ where: { phone: '13900000003' } })) {
    console.log('演示数据已存在，跳过');
    return;
  }

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // 基础演示账号（本地由注册 API 创建过则复用，全新库则自建）
  const demoC = await prisma.user.upsert({
    where: { phone: '13900000001' },
    update: {},
    create: { phone: '13900000001', password: hash, name: '演示需求方', role: 'CUSTOMER' },
  });
  const demoE = await prisma.user.upsert({
    where: { phone: '13900000002' },
    update: {},
    create: { phone: '13900000002', password: hash, name: '演示电工', role: 'ELECTRICIAN' },
  });

  // ===== 用户：4 名电工 + 2 名需求方（演示电工/演示需求方账号已 upsert 复用）=====
  // 顺序创建，避免 SQLite 并发写锁
  const e4 = await prisma.user.create({ data: { phone: '13900000003', password: hash, name: '王建国', role: 'ELECTRICIAN' } });
  const e5 = await prisma.user.create({ data: { phone: '13900000004', password: hash, name: '李永强', role: 'ELECTRICIAN' } });
  const e6 = await prisma.user.create({ data: { phone: '13900000005', password: hash, name: '陈志明', role: 'ELECTRICIAN' } });
  const e9 = await prisma.user.create({ data: { phone: '13900000008', password: hash, name: '孙晓峰', role: 'ELECTRICIAN' } });
  const c7 = await prisma.user.create({ data: { phone: '13900000006', password: hash, name: '刘经理', role: 'CUSTOMER' } });
  const c8 = await prisma.user.create({ data: { phone: '13900000007', password: hash, name: '赵主任', role: 'CUSTOMER' } });

  // ===== 电工资质（演示电工补档案；e9 留 PENDING 供管理端审核演示）=====
  const p3 = await prisma.electricianProfile.create({ data: { userId: demoE.id, certNo: 'D20260801001', certType: 'BOTH', skills: '变压器检修,充电桩安装', lat: 31.2304, lng: 121.4737, creditScore: 100, status: 'APPROVED', verifiedAt: daysAgo(3) } });
  const p4 = await prisma.electricianProfile.create({ data: { userId: e4.id, certNo: 'T20230901123', certType: 'BOTH', skills: '变压器检修,充电桩安装', lat: 31.232, lng: 121.47, creditScore: 100, status: 'APPROVED', verifiedAt: daysAgo(7) } });
  const p5 = await prisma.electricianProfile.create({ data: { userId: e5.id, certNo: 'T20210502088', certType: 'TRANSFORMER', skills: '变压器维护,高压试验', lat: 31.228, lng: 121.48, creditScore: 80, status: 'APPROVED', verifiedAt: daysAgo(6) } });
  const p6 = await prisma.electricianProfile.create({ data: { userId: e6.id, certNo: 'C20240115066', certType: 'CHARGING_PILE', skills: '充电桩调试,故障诊断', lat: 31.24, lng: 121.46, creditScore: 100, status: 'APPROVED', verifiedAt: daysAgo(5) } });
  await prisma.electricianProfile.create({ data: { userId: e9.id, certNo: 'C20250701009', certType: 'CHARGING_PILE', skills: '充电桩安装,运维巡检', creditScore: 100, status: 'PENDING' } });

  // ===== 需求 ×12（覆盖各状态与派单形态）=====
  const mkDemand = (data: any) =>
    prisma.demand.create({ data: { address: '上海市浦东新区张江高科园区 88 号', lat: 31.23 + Math.random() * 0.02, lng: 121.47 + Math.random() * 0.02, ...data } });

  const d1 = await mkDemand({ customerId: demoC.id, deviceType: 'TRANSFORMER', title: '车间变压器漏油检修', description: '车间 800kVA 变压器底部有油渍，近期油位下降明显，需上门检查处理。', budget: 1500, deadline: daysAgo(-2), status: 'OPEN', poolStatus: 'IN_POOL', openPoolAt: hoursAgo(2), createdAt: hoursAgo(3) });
  const d2 = await mkDemand({ customerId: c7.id, deviceType: 'CHARGING_PILE', title: '园区充电桩无法启动（报 E2）', description: '园区东门 3 台快充桩显示 E2 故障码，无法充电，需尽快处理。', budget: 800, deadline: daysAgo(-1), status: 'OPEN', poolStatus: 'DISPATCHING', createdAt: hoursAgo(0.17) });
  const d3 = await mkDemand({ customerId: c8.id, deviceType: 'TRANSFORMER', title: '10kV 变压器预防性试验', description: '写字楼配电房两台干变需做年度预防性试验（绝缘、直流电阻、耐压）。', budget: 3000, deadline: daysAgo(-3), status: 'ACCEPTED', poolStatus: 'IN_POOL', openPoolAt: daysAgo(1), createdAt: daysAgo(1) });
  const d4 = await mkDemand({ customerId: demoC.id, deviceType: 'CHARGING_PILE', title: '快充桩例行巡检（面议）', description: '公司园区 6 台快充桩季度巡检，费用面议。', budget: null, deadline: null, status: 'COMPLETED', poolStatus: 'IN_POOL', openPoolAt: daysAgo(4), createdAt: daysAgo(4) });
  const d5 = await mkDemand({ customerId: c7.id, deviceType: 'TRANSFORMER', title: '配电房温度过高处理', description: '夏季高温，配电房室温超 45℃，怀疑变压器风机故障。', budget: 1200, deadline: daysAgo(-2), status: 'COMPLETED', poolStatus: 'IN_POOL', openPoolAt: daysAgo(3), createdAt: daysAgo(3) });
  const d6 = await mkDemand({ customerId: c8.id, deviceType: 'CHARGING_PILE', title: '小区充电桩频繁跳闸', description: '小区地下车库 4 号桩近期频繁跳闸，已撤销，另寻方案。', budget: 600, deadline: null, status: 'CANCELLED', poolStatus: 'IN_POOL', openPoolAt: daysAgo(5), createdAt: daysAgo(5) });
  const d7 = await mkDemand({ customerId: c7.id, deviceType: 'TRANSFORMER', title: '变压器套管更换（高预算）', description: '园区 2 号变压器高压套管老化需更换，预算充足，要求持证经验丰富。', budget: 5000, deadline: daysAgo(-3), status: 'OPEN', poolStatus: 'IN_POOL', openPoolAt: hoursAgo(1), createdAt: hoursAgo(1) });
  const d8 = await mkDemand({ customerId: demoC.id, deviceType: 'CHARGING_PILE', title: '充电桩显示屏故障', description: '快充桩显示屏花屏，操作界面无法显示。', budget: 400, deadline: null, status: 'OFFLINE', poolStatus: 'IN_POOL', openPoolAt: daysAgo(4), createdAt: daysAgo(4) });
  const d9 = await mkDemand({ customerId: c8.id, deviceType: 'TRANSFORMER', title: '高压柜带电检测', description: '高压配电柜带电检测与红外测温，需持证操作。', budget: 2200, deadline: daysAgo(-2), status: 'OPEN', poolStatus: 'IN_POOL', openPoolAt: hoursAgo(5), createdAt: hoursAgo(6) });
  const d10 = await mkDemand({ customerId: c7.id, deviceType: 'TRANSFORMER', title: '园区变压器年度保养', description: '园区 5 台变压器年度保养（清灰、紧固、检测油样）。', budget: 2000, deadline: daysAgo(-1), status: 'COMPLETED', poolStatus: 'IN_POOL', openPoolAt: daysAgo(2), createdAt: daysAgo(2) });
  const d11 = await mkDemand({ customerId: demoC.id, deviceType: 'CHARGING_PILE', title: '充电桩充电速度明显变慢', description: '多台桩充电功率只有额定一半，怀疑功率模块老化。', budget: 300, deadline: daysAgo(-2), status: 'OPEN', poolStatus: 'IN_POOL', openPoolAt: hoursAgo(8), createdAt: hoursAgo(8) });
  const d12 = await mkDemand({ customerId: c8.id, deviceType: 'TRANSFORMER', title: '低压配电柜异响排查', description: '低压配电柜间歇性异响，夜间明显，需排查接触器与母线。', budget: 900, deadline: daysAgo(-1), status: 'OPEN', poolStatus: 'DISPATCHING', createdAt: hoursAgo(0.08) });

  // ===== 派单记录 =====
  await prisma.dispatch.createMany({ data: [
    { demandId: d2.id, electricianId: demoE.id, status: 'PENDING', dispatchedAt: hoursAgo(0.17), createdAt: hoursAgo(0.17) },
    { demandId: d2.id, electricianId: e6.id, status: 'PENDING', dispatchedAt: hoursAgo(0.17), createdAt: hoursAgo(0.17) },
    { demandId: d3.id, electricianId: e4.id, status: 'ACCEPTED', dispatchedAt: daysAgo(1), respondedAt: hoursAgo(23), createdAt: daysAgo(1) },
    { demandId: d9.id, electricianId: e4.id, status: 'EXPIRED', dispatchedAt: hoursAgo(6), respondedAt: hoursAgo(5.5), createdAt: hoursAgo(6) },
    { demandId: d9.id, electricianId: e5.id, status: 'EXPIRED', dispatchedAt: hoursAgo(6), respondedAt: hoursAgo(5.5), createdAt: hoursAgo(6) },
    { demandId: d12.id, electricianId: e5.id, status: 'PENDING', dispatchedAt: hoursAgo(0.08), createdAt: hoursAgo(0.08) },
  ] });

  // ===== 工单 ×4（覆盖状态机关键节点）=====
  const o3 = await prisma.order.create({ data: { demandId: d3.id, electricianId: e4.id, status: 'ON_SITE', acceptedAt: hoursAgo(23), createdAt: hoursAgo(23) } });
  const o4 = await prisma.order.create({ data: { demandId: d4.id, electricianId: demoE.id, status: 'COMPLETED', acceptedAt: daysAgo(4), completedAt: daysAgo(3), createdAt: daysAgo(4) } });
  const o5 = await prisma.order.create({ data: { demandId: d5.id, electricianId: e5.id, status: 'COMPLETED', acceptedAt: daysAgo(3), completedAt: daysAgo(2), createdAt: daysAgo(3) } });
  const o10 = await prisma.order.create({ data: { demandId: d10.id, electricianId: e5.id, status: 'COMPLETED', acceptedAt: daysAgo(2), completedAt: daysAgo(1), createdAt: daysAgo(2) } });

  // ===== 结算单 ×4（0 元面议单创建即已结算；佣金 10%）=====
  const s4 = await prisma.settlement.create({ data: { orderId: o4.id, amount: 0, commissionRate: 0.1, commission: 0, electricianAmount: 0, status: 'PAID', paidAt: daysAgo(3), paymentMethod: 'MOCK', createdAt: daysAgo(3) } });
  const s5 = await prisma.settlement.create({ data: { orderId: o5.id, amount: 1200, commissionRate: 0.1, commission: 120, electricianAmount: 1080, status: 'PAID', paidAt: daysAgo(2), paymentMethod: 'MOCK', createdAt: daysAgo(2) } });
  const s10 = await prisma.settlement.create({ data: { orderId: o10.id, amount: 2000, commissionRate: 0.1, commission: 200, electricianAmount: 1800, status: 'PAID', paidAt: daysAgo(1), paymentMethod: 'MOCK', createdAt: daysAgo(1) } });

  // ===== 提现 ×3（PAID / REJECTED / REQUESTED；打款后挂载结算单退出可提现池）=====
  // 时间线：S5 到账 → W1 申请 500 并打款（挂载 S5）→ W3 申请 300 被驳回 → S10 到账 → W2 申请 800 待审
  // 当前余额 = 1800(S10) − 800(W2) = 1000
  const w1 = await prisma.withdrawal.create({ data: { electricianId: e5.id, amount: 500, status: 'PAID', processedBy: 1, processedAt: plusMs(daysAgo(2), 7200_000), createdAt: daysAgo(2) } });
  await prisma.settlement.update({ where: { id: s5.id }, data: { withdrawalId: w1.id } });
  const w3 = await prisma.withdrawal.create({ data: { electricianId: e5.id, amount: 300, status: 'REJECTED', note: '请先在个人中心补充银行卡信息', processedBy: 1, processedAt: plusMs(daysAgo(1), 7200_000), createdAt: daysAgo(1) } });
  const w2 = await prisma.withdrawal.create({ data: { electricianId: e5.id, amount: 800, status: 'REQUESTED', createdAt: hoursAgo(1) } });

  // ===== 双向评价 ×6（信用分 = 平均分 × 20：e5 = 4.0 × 20 = 80）=====
  await prisma.review.createMany({ data: [
    { orderId: o4.id, reviewerId: demoC.id, revieweeId: demoE.id, score: 5, comment: '响应快，巡检认真，下次还找您。', createdAt: daysAgo(3) },
    { orderId: o4.id, reviewerId: demoE.id, revieweeId: demoC.id, score: 5, comment: '沟通顺畅，场地安排到位。', createdAt: daysAgo(3) },
    { orderId: o5.id, reviewerId: c7.id, revieweeId: e5.id, score: 4, comment: '处理及时专业，风机已更换。', createdAt: daysAgo(2) },
    { orderId: o5.id, reviewerId: e5.id, revieweeId: c7.id, score: 4, comment: '现场配合到位，结款及时。', createdAt: daysAgo(2) },
    { orderId: o10.id, reviewerId: c7.id, revieweeId: e5.id, score: 4, comment: '保养细致，报告齐全。', createdAt: daysAgo(1) },
    { orderId: o10.id, reviewerId: e5.id, revieweeId: c7.id, score: 5, comment: '结款爽快，长期合作。', createdAt: daysAgo(1) },
  ] });

  // ===== 管理操作审计日志 ×8（只记成功操作）=====
  await prisma.auditLog.createMany({ data: [
    { adminId: 1, action: 'PROFILE_APPROVE', targetType: 'ELECTRICIAN_PROFILE', targetId: p3.id, detail: JSON.stringify({ electricianId: demoE.id }), createdAt: daysAgo(3) },
    { adminId: 1, action: 'PROFILE_APPROVE', targetType: 'ELECTRICIAN_PROFILE', targetId: p4.id, detail: JSON.stringify({ electricianId: e4.id }), createdAt: daysAgo(7) },
    { adminId: 1, action: 'PROFILE_APPROVE', targetType: 'ELECTRICIAN_PROFILE', targetId: p5.id, detail: JSON.stringify({ electricianId: e5.id }), createdAt: daysAgo(6) },
    { adminId: 1, action: 'PROFILE_APPROVE', targetType: 'ELECTRICIAN_PROFILE', targetId: p6.id, detail: JSON.stringify({ electricianId: e6.id }), createdAt: daysAgo(5) },
    { adminId: 1, action: 'DEMAND_OFFLINE', targetType: 'DEMAND', targetId: d8.id, detail: JSON.stringify({ title: d8.title }), createdAt: daysAgo(3) },
    { adminId: 1, action: 'WITHDRAWAL_APPROVE', targetType: 'WITHDRAWAL', targetId: w1.id, detail: JSON.stringify({ electricianId: e5.id, amount: 500 }), createdAt: plusMs(daysAgo(2), 7200_000) },
    { adminId: 1, action: 'WITHDRAWAL_REJECT', targetType: 'WITHDRAWAL', targetId: w3.id, detail: JSON.stringify({ electricianId: e5.id, amount: 300, note: '请先在个人中心补充银行卡信息' }), createdAt: plusMs(daysAgo(1), 7200_000) },
  ] });

  // ===== 站内通知 ×23（含未读，用于未读角标演示）=====
  await prisma.notification.createMany({ data: [
    // 演示电工 demoE
    { userId: demoE.id, type: 'PROFILE_APPROVED', title: '资质审核通过', content: '您的电工资质已通过平台审核，现在可以接单了。', readAt: daysAgo(3), createdAt: daysAgo(3) },
    { userId: demoE.id, type: 'DEMAND_IN_POOL', title: '需求进入抢单池', content: `需求《${d1.title}》已进入抢单池，快去抢单吧。`, createdAt: hoursAgo(2) },
    { userId: demoE.id, type: 'DEMAND_DISPATCHED', title: '新派单提醒', content: `需求《${d2.title}》已派单给您，请及时响应（30 分钟内有效）。`, createdAt: hoursAgo(0.17) },
    { userId: demoE.id, type: 'ORDER_COMPLETED', title: '工单已完成', content: `工单《${d4.title}》已完成验收。`, orderId: o4.id, readAt: daysAgo(3), createdAt: daysAgo(3) },
    { userId: demoE.id, type: 'REVIEW_RECEIVED', title: '收到新评价', content: `您收到了关于工单《${d4.title}》的新评价。`, orderId: o4.id, readAt: daysAgo(3), createdAt: daysAgo(3) },
    // 王建国 e4
    { userId: e4.id, type: 'PROFILE_APPROVED', title: '资质审核通过', content: '您的电工资质已通过平台审核，现在可以接单了。', readAt: daysAgo(7), createdAt: daysAgo(7) },
    { userId: e4.id, type: 'DEMAND_DISPATCHED', title: '新派单提醒', content: `需求《${d3.title}》已派单给您，请及时响应（30 分钟内有效）。`, readAt: daysAgo(1), createdAt: daysAgo(1) },
    { userId: e4.id, type: 'DEMAND_IN_POOL', title: '需求进入抢单池', content: `需求《${d9.title}》已进入抢单池，快去抢单吧。`, createdAt: hoursAgo(5) },
    // 李永强 e5
    { userId: e5.id, type: 'PROFILE_APPROVED', title: '资质审核通过', content: '您的电工资质已通过平台审核，现在可以接单了。', readAt: daysAgo(6), createdAt: daysAgo(6) },
    { userId: e5.id, type: 'DEMAND_IN_POOL', title: '需求进入抢单池', content: `需求《${d9.title}》已进入抢单池，快去抢单吧。`, readAt: hoursAgo(5), createdAt: hoursAgo(5) },
    { userId: e5.id, type: 'ORDER_COMPLETED', title: '工单已完成', content: `工单《${d5.title}》已完成验收，客户支付后 ¥1080.00 将进入您的钱包。`, orderId: o5.id, readAt: daysAgo(2), createdAt: daysAgo(2) },
    { userId: e5.id, type: 'SETTLEMENT_PAID', title: '结算到账', content: `订单《${d5.title}》结算到账 ¥1080.00。`, orderId: o5.id, readAt: daysAgo(2), createdAt: daysAgo(2) },
    { userId: e5.id, type: 'WITHDRAWAL_REQUESTED', title: '提现申请已提交', content: '您的提现申请（¥500.00）已提交，待平台审核。', readAt: daysAgo(2), createdAt: daysAgo(2) },
    { userId: e5.id, type: 'WITHDRAWAL_PAID', title: '提现成功', content: '您的提现申请（¥500.00）已审核通过并打款。', readAt: daysAgo(2), createdAt: daysAgo(2) },
    { userId: e5.id, type: 'WITHDRAWAL_REQUESTED', title: '提现申请已提交', content: '您的提现申请（¥300.00）已提交，待平台审核。', readAt: daysAgo(1), createdAt: daysAgo(1) },
    { userId: e5.id, type: 'WITHDRAWAL_REJECTED', title: '提现申请被驳回', content: '您的提现申请（¥300.00）被驳回：请先在个人中心补充银行卡信息，金额已退回可提现余额。', createdAt: daysAgo(1) },
    { userId: e5.id, type: 'ORDER_COMPLETED', title: '工单已完成', content: `工单《${d10.title}》已完成验收，客户支付后 ¥1800.00 将进入您的钱包。`, orderId: o10.id, readAt: daysAgo(1), createdAt: daysAgo(1) },
    { userId: e5.id, type: 'SETTLEMENT_PAID', title: '结算到账', content: `订单《${d10.title}》结算到账 ¥1800.00。`, orderId: o10.id, readAt: daysAgo(1), createdAt: daysAgo(1) },
    { userId: e5.id, type: 'WITHDRAWAL_REQUESTED', title: '提现申请已提交', content: '您的提现申请（¥800.00）已提交，待平台审核。', createdAt: hoursAgo(1) },
    { userId: e5.id, type: 'REVIEW_RECEIVED', title: '收到新评价', content: `您收到了关于工单《${d10.title}》的新评价。`, orderId: o10.id, createdAt: daysAgo(1) },
    { userId: e5.id, type: 'DEMAND_DISPATCHED', title: '新派单提醒', content: `需求《${d12.title}》已派单给您，请及时响应（30 分钟内有效）。`, createdAt: hoursAgo(0.08) },
    // 陈志明 e6
    { userId: e6.id, type: 'PROFILE_APPROVED', title: '资质审核通过', content: '您的电工资质已通过平台审核，现在可以接单了。', readAt: daysAgo(5), createdAt: daysAgo(5) },
    { userId: e6.id, type: 'DEMAND_DISPATCHED', title: '新派单提醒', content: `需求《${d2.title}》已派单给您，请及时响应（30 分钟内有效）。`, createdAt: hoursAgo(0.17) },
    { userId: e6.id, type: 'DEMAND_IN_POOL', title: '需求进入抢单池', content: `需求《${d9.title}》已进入抢单池，快去抢单吧。`, createdAt: hoursAgo(5) },
    // 演示需求方 demoC
    { userId: demoC.id, type: 'ORDER_COMPLETED', title: '工单已完成', content: `工单《${d4.title}》已完成验收。`, orderId: o4.id, readAt: daysAgo(3), createdAt: daysAgo(3) },
    { userId: demoC.id, type: 'REVIEW_RECEIVED', title: '收到新评价', content: `您收到了关于工单《${d4.title}》的新评价。`, orderId: o4.id, readAt: daysAgo(3), createdAt: daysAgo(3) },
    // 刘经理 c7
    { userId: c7.id, type: 'ORDER_ACCEPTED', title: '接单通知', content: `需求《${d5.title}》已有电工接单，请保持联系。`, orderId: o5.id, readAt: daysAgo(3), createdAt: daysAgo(3) },
    { userId: c7.id, type: 'ORDER_COMPLETED', title: '工单已完成', content: `工单《${d5.title}》已完成验收，请前往钱包支付 ¥1200.00。`, orderId: o5.id, readAt: daysAgo(2), createdAt: daysAgo(2) },
    { userId: c7.id, type: 'SETTLEMENT_PAID', title: '支付成功', content: `订单《${d5.title}》支付成功，金额 ¥1200.00。`, orderId: o5.id, readAt: daysAgo(2), createdAt: daysAgo(2) },
    { userId: c7.id, type: 'ORDER_COMPLETED', title: '工单已完成', content: `工单《${d10.title}》已完成验收，请前往钱包支付 ¥2000.00。`, orderId: o10.id, readAt: daysAgo(1), createdAt: daysAgo(1) },
    { userId: c7.id, type: 'SETTLEMENT_PAID', title: '支付成功', content: `订单《${d10.title}》支付成功，金额 ¥2000.00。`, orderId: o10.id, readAt: daysAgo(1), createdAt: daysAgo(1) },
    { userId: c7.id, type: 'REVIEW_RECEIVED', title: '收到新评价', content: `您收到了关于工单《${d10.title}》的新评价。`, orderId: o10.id, createdAt: daysAgo(1) },
    // 赵主任 c8
    { userId: c8.id, type: 'ORDER_ACCEPTED', title: '接单通知', content: `需求《${d3.title}》已有电工接单，请保持联系。`, orderId: o3.id, readAt: hoursAgo(23), createdAt: hoursAgo(23) },
    { userId: c8.id, type: 'ORDER_STATUS', title: '工单状态更新', content: `工单《${d3.title}》状态更新：电工已到达现场。`, orderId: o3.id, readAt: hoursAgo(20), createdAt: hoursAgo(20) },
    { userId: c8.id, type: 'DEMAND_IN_POOL', title: '需求进入抢单池', content: `需求《${d9.title}》已进入抢单池，快去抢单吧。`, readAt: hoursAgo(5), createdAt: hoursAgo(5) },
  ] });

  console.log('演示数据生成完毕');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
