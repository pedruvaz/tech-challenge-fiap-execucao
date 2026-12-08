import { Module } from '@nestjs/common';
import { DiagnosticoModule } from './diagnostico/diagnostico.module';
import { ExecucaoModule } from './execucao/execucao.module';
import { HealthModule } from './health/health.module';
import { HelloModule } from './hello/hello.module';
import { LoggerModule } from './libs/logger/logger.module';
import { MessagingModule } from './messaging/messaging.module';

@Module({
  imports: [
    LoggerModule,
    MessagingModule.forRoot(),
    HealthModule,
    HelloModule,
    DiagnosticoModule,
    ExecucaoModule,
  ],
})
export class AppModule {}
