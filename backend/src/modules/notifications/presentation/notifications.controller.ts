import { Body, Controller, Delete, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { NotificationsService } from '../application/notifications.service';
import {
  RegisterTokenDto,
  RemoveTokenDto,
} from '../application/dto/notification.dto';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post('token')
  @ApiOperation({
    summary: 'Register a device FCM token for push notifications',
  })
  async registerToken(
    @CurrentUser('userId') userId: string,
    @Body() dto: RegisterTokenDto,
  ) {
    return this.notifications.registerToken(userId, dto.fcmToken, dto.platform);
  }

  @Delete('token')
  @HttpCode(204)
  @ApiOperation({ summary: 'Stop push notifications on a device' })
  async removeToken(
    @CurrentUser('userId') userId: string,
    @Body() dto: RemoveTokenDto,
  ): Promise<void> {
    await this.notifications.removeToken(userId, dto.fcmToken);
  }
}
