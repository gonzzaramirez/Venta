import { HaloField, HaloFieldContent, HaloFieldLabel } from '@/components/ui/halo-field';
import { HaloInput } from '@/components/ui/halo-input';

type TextFieldProps = {
  label: string;
  name: string;
  type?: string;
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
};

/** Server-safe composition of Cult UI Halo Field + Halo Input for form actions. */
export function TextField({
  label,
  name,
  type = 'text',
  placeholder,
  defaultValue,
  required,
}: TextFieldProps) {
  return (
    <HaloField>
      <HaloFieldLabel htmlFor={name}>{label}</HaloFieldLabel>
      <HaloFieldContent>
        <HaloInput
          id={name}
          name={name}
          type={type}
          placeholder={placeholder}
          defaultValue={defaultValue}
          required={required}
        />
      </HaloFieldContent>
    </HaloField>
  );
}
