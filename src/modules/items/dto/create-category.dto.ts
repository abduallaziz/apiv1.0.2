import { IsString, IsNotEmpty, IsEnum, IsOptional } from 'class-validator';

export enum CategoryType {
  PRODUCT = 'product',
  SERVICE = 'service',
  EXPENSE = 'expense',
}

export class CreateCategoryDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  // A category is a neutral grouping and is not tied to an item type. The column
  // (categories.type) is nullable with no CHECK constraint, so a category created
  // without a type is stored with NULL. Rows that already carry a type keep it.
  @IsOptional()
  @IsEnum(CategoryType)
  type?: CategoryType;
}
