import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateProfileDto } from './update-profile.dto';

function errorsFor(plain: object) {
  const dto = plainToInstance(UpdateProfileDto, plain, {
    enableImplicitConversion: true,
  });
  return Object.fromEntries(
    validateSync(dto).map((error) => [error.property, error.constraints]),
  );
}

describe('UpdateProfileDto', () => {
  it('accepts an empty body', () => {
    expect(errorsFor({})).toEqual({});
  });

  it('trims the name', () => {
    const dto = plainToInstance(UpdateProfileDto, { firstName: '  Ali ' });

    expect(validateSync(dto)).toHaveLength(0);
    expect(dto.firstName).toBe('Ali');
  });

  it.each(['firstName', 'lastName', 'githubUrl', 'expertise'])(
    'rejects null for %s',
    (field) => {
      expect(errorsFor({ [field]: null })).toHaveProperty(field);
    },
  );

  it('rejects a blank name', () => {
    expect(errorsFor({ lastName: '   ' })).toHaveProperty('lastName');
  });

  it('allows clearing bio and yearsExperience with null', () => {
    expect(errorsFor({ bio: null, yearsExperience: null })).toEqual({});
  });

  it('rejects a GitHub URL that is not a profile', () => {
    expect(
      errorsFor({ githubUrl: 'https://github.com/sara/repo' }),
    ).toHaveProperty('githubUrl');
    expect(errorsFor({ githubUrl: 'https://github.com/sara' })).toEqual({});
  });
});
