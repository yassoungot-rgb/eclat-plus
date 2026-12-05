import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CATALOG_READ_ROLES, CATALOG_WRITE_ROLES } from '../common/roles';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

type AuthRequest = Request & { user: { id: string } };

@ApiTags('categories')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @Roles(...CATALOG_READ_ROLES)
  list() {
    return this.categories.list();
  }

  @Get(':id')
  @Roles(...CATALOG_READ_ROLES)
  get(@Param('id') id: string) {
    return this.categories.get(id);
  }

  @Post()
  @Roles(...CATALOG_WRITE_ROLES)
  @ApiForbiddenResponse({ description: 'Rôle insuffisant' })
  create(@Body() dto: CreateCategoryDto, @Req() req: AuthRequest) {
    return this.categories.create(dto, req.user.id);
  }

  @Patch(':id')
  @Roles(...CATALOG_WRITE_ROLES)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
    @Req() req: AuthRequest,
  ) {
    return this.categories.update(id, dto, req.user.id);
  }

  @Delete(':id')
  @Roles(...CATALOG_WRITE_ROLES)
  remove(@Param('id') id: string, @Req() req: AuthRequest) {
    return this.categories.remove(id, req.user.id);
  }
}
