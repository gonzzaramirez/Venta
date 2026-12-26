import { Field, FieldContent, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';

type TextFieldProps = {
  label: string;
  name: string;
  type?: string;
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
  money?: boolean;
};

/** Label + input pair built from the shadcn Field primitives. */
export function TextField({
  label,
  name,
  type = 'text',
  placeholder,
  defaultValue,
  required,
  money = false,
}: TextFieldProps) {
  return (
    <Field>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <FieldContent>
        {money ? (
          <MoneyInput
            id={name}
            name={name}
            placeholder={placeholder}
            defaultValue={defaultValue}
            required={required}
          />
        ) : (
          <Input
            id={name}
            name={name}
            type={type}
            placeholder={placeholder}
            defaultValue={defaultValue}
            required={required}
          />
        )}
      </FieldContent>
    </Field>
  );
}
