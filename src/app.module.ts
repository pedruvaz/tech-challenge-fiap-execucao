import { Module } from '@nestjs/common';
import { DevModule } from './dev/dev.module';
import { DiagnosticoModule } from './diagnostico/diagnostico.module';
import { ExecucaoModule } from './execucao/execucao.module';
import { HealthModule } from './health/health.module';
import { LoggerModule } from './libs/logger/logger.module';
import { MessagingModule } from './messaging/messaging.module';

const devModules = process.env.NODE_ENV !== 'production' ? [DevModule] : [];

@Module({
  imports: [
    LoggerModule,
    MessagingModule.forRoot(),
    HealthModule,
    DiagnosticoModule,
    ExecucaoModule,
    ...devModules,
  ],
})
export class AppModule {}
