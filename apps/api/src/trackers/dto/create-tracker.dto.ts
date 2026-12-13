import { IsUrl, IsNumber, Matches, Max, IsPositive } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTrackerDto {
  @IsUrl(
    {
      protocols: ['https'],
      require_protocol: true,
    },
    { message: 'Must be a valid URL' },
  )
  @Matches(/^https:\/\/(www\.)?(x-kom\.pl|morele\.net)\/.+/, {
    message: 'Only prodcut URls x-xkom or morele.net are supported',
  })
  url!: string;

  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Target price must be a valid number' },
  )
  @IsPositive({ message: 'Target price must be greater than 0 PLN' })
  @Max(1_000_000, { message: 'Target price cannot exceed 1,000,000 PLN' })
  targetPrice!: number;
}
