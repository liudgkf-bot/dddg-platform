#!/usr/bin/env node
// ============================================================
// 阶段四：并发压测基准（手动工具，不纳入 smoke）
// ============================================================
// 前置条件（务必在一次性测试环境运行——脚本会注册用户、创建需求，污染数据）：
//   1. 后端已启动且完成 migrate deploy + seed（默认 http://localhost:3000/api/v1）
//   2. 启动时抬高全局限流，避免压测被 429 误伤：
//      $env:THROTTLE_LIMIT = "10000"; npm run start:prod
// 用法：
//   node scripts/load-test.mjs --url http://localhost:3000/api/v1 --concurrency 10 --duration 20
// 输出：按端点统计 requests / ok / fail / RPS / p50 / p95 / p99 + 失败按 HTTP 状态分类。
//
// 注：SQLite 无行级并发写，写路径（POST /demands 触发派单）会如实出现 SQLITE_BUSY（500），
//     这是单机 SQLite 的预期上限，读路径（大厅/匹配/看板）为准。升级 Postgres 后重测写路径。

const BASE = 'http://localhost:3000/api/v1';
const ADMIN_PHONE = '13800000000';
const ADMIN_PASSWORD = 'Admin@123456';

// ---------- 参数解析 ----------
function parseArgs() {
  const opts = { url: BASE, concurrency: 10, duration: 20 };
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    const val = args[i + 1];
    if (key === '--url' && val) { opts.url = val.replace(/\/+$/, ''); i++; }
    else if (key === '--concurrency' && val && Number(val) > 0) { opts.concurrency = Number(val); i++; }
    else if (key === '--duration' && val && Number(val) > 0) { opts.duration = Number(val); i++; }
  }
  return opts;
}

const randomPhone = () =>
  '1' + (3 + Math.floor(Math.random() * 7)) + String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
const randInt = (n) => Math.floor(Math.random() * n);

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(opts.url + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`${method} ${path} -> ${res.status}: ${JSON.stringify(data)}`);
  }
  return data;
}

// ---------- 环境准备：管理员登录 + 注册需求方/电工 + 资质审核 + 基线需求 ----------
async function setup() {
  const { accessToken: adminToken } = await api('/auth/login', {
    method: 'POST',
    body: { phone: ADMIN_PHONE, password: ADMIN_PASSWORD },
  });
  console.log('[setup] 管理员登录成功');

  const customer = { phone: randomPhone(), password: 'Load123456', name: '压测需求方', role: 'CUSTOMER' };
  await api('/auth/register', { method: 'POST', body: customer });
  const { accessToken: customerToken } = await api('/auth/login', {
    method: 'POST',
    body: { phone: customer.phone, password: customer.password },
  });

  const electrician = { phone: randomPhone(), password: 'Load123456', name: '压测电工', role: 'ELECTRICIAN' };
  await api('/auth/register', { method: 'POST', body: electrician });
  const { accessToken: electricianToken, user: elecUser } = await api('/auth/login', {
    method: 'POST',
    body: { phone: electrician.phone, password: electrician.password },
  });
  await api('/users/me/electrician-profile', {
    method: 'PUT',
    token: electricianToken,
    body: {
      certNo: `LOAD-${Date.now()}`,
      certType: 'BOTH',
      skills: '变压器维修,充电桩安装',
      lat: 31.23,
      lng: 121.47,
    },
  });
  const { list: pending } = await api('/admin/electricians/pending', { token: adminToken });
  const profile = pending.find((p) => p.userId === elecUser.id);
  if (!profile) throw new Error('资质审核：未找到待审核档案');
  await api(`/admin/electricians/${profile.id}/approve`, { method: 'POST', token: adminToken });
  console.log('[setup] 需求方/电工注册完成，资质审核通过');

  const demand = await api('/demands', {
    method: 'POST',
    token: customerToken,
    body: {
      deviceType: 'TRANSFORMER',
      title: '压测基线需求',
      description: 'load-test 基线数据',
      address: '上海市浦东新区测试路 1 号',
      lat: 31.23 + randInt(100) / 1000,
      lng: 121.47 + randInt(100) / 1000,
      budget: 500,
    },
  });
  console.log(`[setup] 基线需求 #${demand.id} 已发布（派单中）`);
  return { adminToken, customerToken, demandId: demand.id };
}

// ---------- 压测执行 ----------
const ENDPOINTS = [
  { name: 'GET  /demands            ', method: 'GET', path: '/demands', token: 'customer' },
  { name: 'GET  /demands/:id/match  ', method: 'GET', path: null, token: 'customer' }, // path 动态填充
  { name: 'POST /demands (写路径)   ', method: 'POST', path: '/demands', token: 'customer', body: null },
  { name: 'GET  /admin/stats        ', method: 'GET', path: '/admin/stats', token: 'admin' },
];

class EndpointMetrics {
  constructor(name) {
    this.name = name;
    this.ok = 0;
    this.fail = 0;
    this.latencies = [];
    this.statuses = new Map();
  }
  record(ok, latencyMs, status) {
    if (ok) this.ok++; else { this.fail++; this.statuses.set(status, (this.statuses.get(status) ?? 0) + 1); }
    this.latencies.push(latencyMs);
  }
}

function quantile(sorted, q) {
  if (sorted.length === 0) return null;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

async function main() {
  const { adminToken, customerToken, demandId } = await setup();

  const tokens = { customer: customerToken, admin: adminToken };
  const demandBody = {
    deviceType: 'TRANSFORMER',
    title: '压测需求',
    description: 'load-test 并发写入',
    address: '上海市浦东新区测试路 2 号',
    lat: 31.23 + randInt(100) / 1000,
    lng: 121.47 + randInt(100) / 1000,
    budget: 300,
  };
  const metrics = new Map(ENDPOINTS.map((ep) => [ep.name, new EndpointMetrics(ep.name)]));

  console.log(`[run] concurrency=${opts.concurrency} duration=${opts.duration}s url=${opts.url}`);
  const startAt = Date.now();
  const endAt = startAt + opts.duration * 1000;

  async function worker(workerId) {
    let i = 0;
    while (Date.now() < endAt) {
      const ep = ENDPOINTS[i % ENDPOINTS.length];
      i++;
      const path = ep.path ?? `/demands/${demandId}/match`;
      const t0 = performance.now();
      let status = 0;
      try {
        const res = await fetch(opts.url + path, {
          method: ep.method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokens[ep.token]}`,
          },
          body: ep.method === 'POST' ? JSON.stringify(demandBody) : undefined,
          signal: AbortSignal.timeout(10000),
        });
        status = res.status;
        await res.text(); // 消费响应体释放连接
        metrics.get(ep.name).record(res.ok, performance.now() - t0, status);
      } catch {
        metrics.get(ep.name).record(false, performance.now() - t0, status || 'NET');
      }
    }
  }

  await Promise.all(Array.from({ length: opts.concurrency }, (_, k) => worker(k + 1)));

  // ---------- 报告 ----------
  const elapsedMs = Date.now() - startAt;
  console.log('\n================ 压测报告 ================');
  console.log(`实际耗时: ${(elapsedMs / 1000).toFixed(1)}s`);
  let totalOk = 0, totalFail = 0;
  for (const [name, m] of metrics) {
    const sorted = [...m.latencies].sort((a, b) => a - b);
    const p50 = quantile(sorted, 0.5);
    const p95 = quantile(sorted, 0.95);
    const p99 = quantile(sorted, 0.99);
    const total = m.ok + m.fail;
    const rps = ((total * 1000) / elapsedMs).toFixed(1);
    console.log(`\n${name}`);
    console.log(`  requests: ${total}   ok: ${m.ok}   fail: ${m.fail}   RPS: ${rps}`);
    console.log(`  延迟(ms): p50=${p50?.toFixed(1) ?? '-'}  p95=${p95?.toFixed(1) ?? '-'}  p99=${p99?.toFixed(1) ?? '-'}`);
    if (m.fail > 0) {
      const breakdown = [...m.statuses.entries()].map(([s, c]) => `${s}x${c}`).join(', ');
      console.log(`  失败分类: ${breakdown}`);
    }
    totalOk += m.ok; totalFail += m.fail;
  }
  const total = totalOk + totalFail;
  const rps = ((total * 1000) / elapsedMs).toFixed(1);
  console.log(`\n----------------------------------------`);
  console.log(`合计: ${total} 请求, ok=${totalOk}, fail=${totalFail}, 总 RPS=${rps}`);
  console.log('注: 写路径 500 多为 SQLITE_BUSY（SQLite 并发写预期上限），读路径数据为准。');
}

const opts = parseArgs();
main().catch((e) => {
  console.error(`[error] ${e.message}`);
  process.exit(2);
});
