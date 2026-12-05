import { createHash } from 'crypto';
import { Body, Controller, Get, Headers, HttpCode, NotFoundException, Param, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { TrackingService } from './tracking.service';
import { PushSubscriptionDto } from './dto/queue-v2.dto';

// Public (no auth) and read-only, reached from the QR code on the receipt. Unknown, expired and revoked
// links all answer the same 404. The page polls every few seconds, so the answer carries an ETag.
@Controller('public/track')
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Get(':token')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async read(
    @Param('token') token: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const view = await this.tracking.read(token);
    if (!view) throw new NotFoundException('Not found');
    const etag = `"${createHash('sha1').update(JSON.stringify(view)).digest('hex')}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-store');
    if (ifNoneMatch === etag) {
      res.status(304);
      return;
    }
    return view;
  }

  @Post(':token/push-subscription')
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async subscribe(@Param('token') token: string, @Body() dto: PushSubscriptionDto) {
    if (!(await this.tracking.addPush(token, dto))) throw new NotFoundException('Not found');
  }
}
