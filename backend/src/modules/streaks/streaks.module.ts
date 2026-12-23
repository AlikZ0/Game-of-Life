import { Module } from '@nestjs/common';
import { CharacterModule } from '../character/character.module';
import { MonetizationModule } from '../monetization/monetization.module';
import { StreaksService } from './application/streaks.service';
import { StreaksController } from './presentation/streaks.controller';

@Module({
  imports: [CharacterModule, MonetizationModule],
  controllers: [StreaksController],
  providers: [StreaksService],
  exports: [StreaksService],
})
export class StreaksModule {}
