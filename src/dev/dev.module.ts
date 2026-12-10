import { Module } from '@nestjs/common';
import { ExecucaoModule } from '../execucao/execucao.module';
import { DevController } from './dev.controller';

@Module({ imports: [ExecucaoModule], controllers: [DevController] })
export class DevModule {}
