import { Module } from '@nestjs/common';
import { CharacterModule } from '../character/character.module';
import { StreaksModule } from '../streaks/streaks.module';
import { EconomyService } from './application/economy.service';
import { EconomyController } from './presentation/economy.controller';

@Module({
  imports: [CharacterModule, StreaksModule],
  controllers: [EconomyController],
  providers: [EconomyService],
  exports: [EconomyService],
})
export class EconomyModule {}
