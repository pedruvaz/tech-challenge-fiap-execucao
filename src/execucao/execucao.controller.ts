import { Controller, Get, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { FilaExecucaoRepository } from './fila-execucao.repository';
import { ExecucaoStatus, FilaExecucao } from './execucao.types';

@ApiTags('execucao')
@Controller('execucao')
export class ExecucaoController {
  constructor(private readonly fila: FilaExecucaoRepository) {}

  @Get('fila')
  @ApiQuery({ name: 'status', enum: ExecucaoStatus, required: false })
  listar(@Query('status') status?: ExecucaoStatus): Promise<FilaExecucao[]> {
    return this.fila.listarPorStatus(status);
  }
}
