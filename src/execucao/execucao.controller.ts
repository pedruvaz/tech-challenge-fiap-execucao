import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ExecucaoStatus, type FilaExecucao } from './execucao.types';
import { FilaExecucaoRepository } from './fila-execucao.repository';

@ApiTags('execucao')
@Controller('execucao')
export class ExecucaoController {
  constructor(private readonly fila: FilaExecucaoRepository) {}

  @Get('fila')
  @ApiOperation({
    summary: 'Lista a fila de execução, opcionalmente filtrando por status',
  })
  @ApiQuery({ name: 'status', enum: ExecucaoStatus, required: false })
  async listarFila(
    @Query('status') status?: ExecucaoStatus,
  ): Promise<FilaExecucao[]> {
    return this.fila.listarPorStatus(status);
  }
}
