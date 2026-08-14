import { IsIn } from 'class-validator';

export class UpdateStatusDto {
  @IsIn(
    ['ON_SITE', 'REPAIRING', 'AWAITING_ACCEPTANCE', 'COMPLETED', 'CANCELLED'],
    { message: '非法的状态值' },
  )
  status: string;
}
