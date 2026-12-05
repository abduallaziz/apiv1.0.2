import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateCategoryDto } from './create-category.dto';
import { UpdateCategoryDto } from './update-category.dto';

const check = (cls: new () => object, plain: object) =>
  validate(plainToInstance(cls, plain));

describe('CreateCategoryDto', () => {
  it('accepts a category with a name only (type is optional)', async () => {
    expect(await check(CreateCategoryDto, { name: 'Washing' })).toHaveLength(0);
  });

  it('still accepts the legacy types', async () => {
    for (const type of ['product', 'service', 'expense']) {
      expect(await check(CreateCategoryDto, { name: 'x', type })).toHaveLength(
        0,
      );
    }
  });

  it('rejects an unknown type value', async () => {
    const errors = await check(CreateCategoryDto, { name: 'x', type: 'other' });
    expect(errors.map((e) => e.property)).toContain('type');
  });

  it('rejects an empty or missing name', async () => {
    expect(await check(CreateCategoryDto, { name: '' })).not.toHaveLength(0);
    expect(await check(CreateCategoryDto, {})).not.toHaveLength(0);
  });
});

describe('UpdateCategoryDto', () => {
  it('accepts a rename only', async () => {
    expect(await check(UpdateCategoryDto, { name: 'New' })).toHaveLength(0);
  });
});
