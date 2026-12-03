import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { USERS_READ_ROLES, USERS_WRITE_ROLES } from '../common/roles';
import { CreateUserDto, UpdateUserDto } from './dto/user.dto';
import { UsersService } from './users.service';

type AuthRequest = Request & { user: { id: string } };

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('roles')
  @Roles(...USERS_READ_ROLES)
  listRoles() {
    return this.users.listRoles();
  }

  @Get()
  @Roles(...USERS_READ_ROLES)
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'activeOnly', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  list(
    @Query('q') q?: string,
    @Query('activeOnly') activeOnly?: string,
    @Query('limit') limit?: string,
  ) {
    return this.users.list({
      q,
      activeOnly: activeOnly === 'true' || activeOnly === '1',
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(':id')
  @Roles(...USERS_READ_ROLES)
  get(@Param('id') id: string) {
    return this.users.get(id);
  }

  @Post()
  @Roles(...USERS_WRITE_ROLES)
  @ApiForbiddenResponse({ description: 'Rôle insuffisant' })
  create(@Body() dto: CreateUserDto, @Req() req: AuthRequest) {
    return this.users.create(dto, req.user.id);
  }

  @Patch(':id')
  @Roles(...USERS_WRITE_ROLES)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @Req() req: AuthRequest,
  ) {
    return this.users.update(id, dto, req.user.id);
  }

  @Post(':id/deactivate')
  @Roles(...USERS_WRITE_ROLES)
  deactivate(@Param('id') id: string, @Req() req: AuthRequest) {
    return this.users.deactivate(id, req.user.id);
  }
}
