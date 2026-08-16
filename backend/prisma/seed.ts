// 种子数据：创建管理员账号（Node 24 直接运行 TS）
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const adminPhone = '13800000000';
  // 用 || 而非 ??：Docker compose 会显式传入空字符串（.env 留空），空字符串同样应回退默认值
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@123456';
  const exists = await prisma.user.findUnique({
    where: { phone: adminPhone },
  });
  if (!exists) {
    await prisma.user.create({
      data: {
        phone: adminPhone,
        password: await bcrypt.hash(adminPassword, 10),
        name: '平台管理员',
        role: 'ADMIN',
      },
    });
    console.log(
      '管理员已创建: 13800000000 / ' +
        (process.env.SEED_ADMIN_PASSWORD ? '（SEED_ADMIN_PASSWORD 指定）' : 'Admin@123456'),
    );
  } else if (process.env.SEED_ADMIN_PASSWORD) {
    // 显式设置 SEED_ADMIN_PASSWORD 时重置已存在管理员的密码（容器部署的改密入口）
    await prisma.user.update({
      where: { phone: adminPhone },
      data: { password: await bcrypt.hash(adminPassword, 10) },
    });
    console.log('管理员已存在，已按 SEED_ADMIN_PASSWORD 重置密码');
  } else {
    console.log('管理员已存在，跳过');
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
