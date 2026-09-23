import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

type ClassConstructor<T> = new (...args: any[]) => T;

export function validateEnv<T extends object>(
  schema: ClassConstructor<T>,
  env: Record<string, unknown> = process.env,
): T {
  const validated = plainToInstance(schema, env, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validated, { skipMissingProperties: false });

  if (errors.length > 0) {
    const details = errors
      .map((error) => Object.values(error.constraints ?? {}).join(', '))
      .join('\n  - ');

    throw new Error(
      `Invalid environment configuration (${schema.name}):\n  - ${details}`,
    );
  }

  return validated;
}
