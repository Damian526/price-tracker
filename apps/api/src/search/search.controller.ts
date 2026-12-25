import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { SearchService } from './search.service';
import { CreateSearchDto } from './dto/create-search.dto';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { Public } from 'src/auth/decorators/public.decorator';

@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Post()
  @Public()
  async search(@Body() dto: CreateSearchDto) {
    return this.searchService.initiateSearch(dto.query);
  }

  @Get(':id')
  @Public()
  async getSession(@Param('id', ParseObjectIdPipe) id: string) {
    const session = await this.searchService.getSearchSession(id);
    if (!session) throw new NotFoundException('Search session not found');
    return session;
  }
}
