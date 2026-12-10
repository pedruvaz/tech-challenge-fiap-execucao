import { Body, Controller, Get, HttpCode, Param, Patch, Query } from '@nestjs/common';
import { ApiBody, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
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

  @Patch(':osId/:execucaoId/status')
  @HttpCode(204)
  @ApiParam({ name: 'osId', description: 'ID da ordem de serviço' })
  @ApiParam({ name: 'execucaoId', description: 'ID da execução' })
  @ApiBody({ schema: { properties: { status: { enum: Object.values(ExecucaoStatus) } }, required: ['status'] } })
  async atualizarStatus(
    @Param('osId') osId: string,
    @Param('execucaoId') execucaoId: string,
    @Body('status') status: ExecucaoStatus,
  ): Promise<void> {
    return this.fila.atualizarStatus(osId, execucaoId, status);
  }
}
