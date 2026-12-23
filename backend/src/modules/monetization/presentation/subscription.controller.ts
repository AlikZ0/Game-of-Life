import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Request } from 'express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { RedeemReceiptDto } from '../application/dto/redeem-receipt.dto';
import { SubscriptionService } from '../application/subscription.service';

@ApiTags('subscription')
@ApiBearerAuth()
@Controller('subscription')
export class SubscriptionController {
  constructor(private readonly subscription: SubscriptionService) {}

  @Get()
  @ApiOperation({ summary: 'Current subscription status' })
  async status(@CurrentUser('userId') userId: string) {
    return this.subscription.getStatus(userId);
  }

  @Post('checkout')
  @ApiOperation({ summary: 'Start a Stripe Checkout session for Premium' })
  async checkout(
    @CurrentUser('userId') userId: string,
    @CurrentUser('email') email: string,
  ) {
    return this.subscription.createCheckoutSession(userId, email);
  }

  @Post('cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stop renewal; Premium lasts to the period end' })
  async cancel(@CurrentUser('userId') userId: string) {
    return this.subscription.cancel(userId);
  }

  @Post('iap')
  @ApiOperation({
    summary: 'Redeem an Apple/Google in-app-purchase receipt for Premium',
  })
  async redeem(
    @CurrentUser('userId') userId: string,
    @Body() dto: RedeemReceiptDto,
  ) {
    return this.subscription.redeemReceipt(userId, dto.provider, dto.receipt);
  }

  // Stripe calls from a few addresses in bursts; the signature is the gate.
  @Public()
  @SkipThrottle()
  @Post('webhook')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stripe billing webhook (signature required)' })
  async webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    return this.subscription.handleWebhook(req.rawBody, signature);
  }
}
