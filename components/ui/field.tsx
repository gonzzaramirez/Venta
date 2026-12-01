type FieldProps = {
  label: string;
  name: string;
  type?: string;
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
};

export function Field({ label, name, type = 'text', placeholder, defaultValue, required }: FieldProps) {
  return (
    <label className="flex flex-col gap-2 text-sm text-neutral-700">
      <span className="font-medium text-neutral-900">{label}</span>
      <input
        name={name}
        type={type}
        placeholder={placeholder}
        defaultValue={defaultValue}
        required={required}
        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-neutral-900 outline-none transition-colors placeholder:text-neutral-400 focus:border-neutral-900"
      />
    </label>
  );
}
