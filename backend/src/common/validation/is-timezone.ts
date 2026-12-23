import { ValidateBy, ValidationOptions } from 'class-validator';
import { isValidTimezone } from '../utils/period';

/** Accepts IANA time zone names known to the runtime. */
export const IsTimezone = (options?: ValidationOptions): PropertyDecorator =>
  ValidateBy(
    {
      name: 'isTimezone',
      validator: {
        validate: (v) =>
          typeof v === 'string' && v.length <= 64 && isValidTimezone(v),
        defaultMessage: () => '$property must be an IANA time zone',
      },
    },
    options,
  );
