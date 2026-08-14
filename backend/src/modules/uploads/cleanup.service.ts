import { Injectable } from '@nestjs/common';
import { readdirSync, statSync, unlinkSync } from 'fs';
import { basename, join } from 'path';
import { PrismaService } from '../../common/prisma.service';
import { UPLOAD_DIR } from './uploads.controller';

// 孤儿文件清理（阶段四）：管理员手动触发（POST /admin/uploads/cleanup）。
//   引用集 = 全部需求照片（photos 逗号分隔）+ 全部电工资质照片（certPhoto）的文件名。
//   未引用且 mtime 超过 24h 宽限的文件才删除——防并发上传「先落盘后入库」的竞态误删。
//   不做 cron：误删风险操作留给管理员决策。
export interface CleanupResult {
  scanned: number;
  referenced: number;
  orphans: number;
  deleted: number;
  freedBytes: number;
  skippedFresh: number;
}

@Injectable()
export class CleanupService {
  constructor(private readonly prisma: PrismaService) {}

  async cleanup(): Promise<CleanupResult> {
    // 收集引用集（含历史需求，已删除需求残留的引用保留是安全的）
    const [demands, profiles] = await Promise.all([
      this.prisma.demand.findMany({ select: { photos: true } }),
      this.prisma.electricianProfile.findMany({ select: { certPhoto: true } }),
    ]);
    const referenced = new Set<string>();
    for (const d of demands) {
      if (!d.photos) continue;
      for (const url of d.photos.split(',')) {
        const name = basename(url.trim());
        if (name) referenced.add(name);
      }
    }
    for (const p of profiles) {
      if (p.certPhoto) referenced.add(basename(p.certPhoto));
    }

    const files = readdirSync(UPLOAD_DIR);
    const cutoff = Date.now() - 24 * 3600 * 1000;
    let orphans = 0;
    let deleted = 0;
    let freedBytes = 0;
    let skippedFresh = 0;
    for (const name of files) {
      const full = join(UPLOAD_DIR, name);
      if (!statSync(full).isFile()) continue;
      if (referenced.has(name)) continue;
      orphans++;
      if (statSync(full).mtimeMs >= cutoff) {
        skippedFresh++;
        continue;
      }
      freedBytes += statSync(full).size;
      unlinkSync(full);
      deleted++;
    }
    return {
      scanned: files.length,
      referenced: referenced.size,
      orphans,
      deleted,
      freedBytes,
      skippedFresh,
    };
  }
}
