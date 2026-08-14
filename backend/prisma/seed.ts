// 种子数据：创建管理员账号（Node 24 直接运行 TS）
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const adminPhone = '13800000000';
  const exists = await prisma.user.findUnique({
    where: { phone: adminPhone },
  });
  if (!exists) {
    await prisma.user.create({
      data: {
        phone: adminPhone,
        password: await bcrypt.hash('Admin@123456', 10),
        name: '平台管理员',
        role: 'ADMIN',
      },
    });
    console.log('管理员已创建: 13800000000 / Admin@123456');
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
