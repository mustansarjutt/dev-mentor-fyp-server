import { IsInt, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { validateEnv } from './validate-env.util';

class TestEnv {
  @IsString()
  @IsNotEmpty()
  REQUIRED_VALUE: string;

  @IsOptional()
  @IsInt()
  OPTIONAL_NUMBER: number = 42;
}

describe('validateEnv', () => {
  it('returns a typed instance with coerced values', () => {
    const env = validateEnv(TestEnv, {
      REQUIRED_VALUE: 'hello',
      OPTIONAL_NUMBER: '7',
    });

    expect(env).toBeInstanceOf(TestEnv);
    expect(env.REQUIRED_VALUE).toBe('hello');
    expect(env.OPTIONAL_NUMBER).toBe(7);
  });

  it('applies class defaults for missing optional values', () => {
    const env = validateEnv(TestEnv, { REQUIRED_VALUE: 'hello' });

    expect(env.OPTIONAL_NUMBER).toBe(42);
  });

  it('throws a descriptive error when validation fails', () => {
    expect(() => validateEnv(TestEnv, { OPTIONAL_NUMBER: 'abc' })).toThrow(
      /Invalid environment configuration \(TestEnv\)[\s\S]*REQUIRED_VALUE[\s\S]*OPTIONAL_NUMBER/,
    );
  });
});
