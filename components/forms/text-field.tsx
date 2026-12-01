import { Field, FieldContent, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

type TextFieldProps = {
  label: string;
  name: string;
  type?: string;
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
};

/** Label + input pair built from the shadcn Field primitives. */
export function TextField({
  label,
  name,
  type = 'text',
  placeholder,
  defaultValue,
  required,
}: TextFieldProps) {
  return (
    <Field>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <FieldContent>
        <Input
          id={name}
          name={name}
          type={type}
          placeholder={placeholder}
          defaultValue={defaultValue}
          required={required}
        />
      </FieldContent>
    </Field>
  );
}
