import { Autocomplete, TextField } from '@mui/material';

export type SelectIdsProps = {
  label: string;
  options: string[];
  labelFor(id: string): string;
  search(text: string): void;
  values: string[];
  labels: Record<string, string>;
  onChange(values: string[]): void;
};

export function SelectIds({
  label,
  options,
  labelFor,
  search,
  values,
  labels,
  onChange,
}: SelectIdsProps) {
  return (
    <Autocomplete
      multiple
      disableCloseOnSelect
      size="small"
      options={[...options, ...values.filter(id => !options.includes(id))]}
      getOptionLabel={id => labels[id] ?? labelFor(id)}
      filterOptions={available => available}
      onInputChange={(_event, text, reason) => {
        if (reason === 'input') {
          search(text);
        }
      }}
      value={values}
      onChange={(_event, picked) => onChange(picked)}
      renderInput={params => (
        <TextField
          {...params}
          label={label}
        />
      )}
      fullWidth
    />
  );
}
