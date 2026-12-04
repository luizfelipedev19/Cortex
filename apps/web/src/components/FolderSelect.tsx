import { listFolders } from '../api/folders';
import { useLoad } from '../hooks/useLoad';
import { folderOptions } from '../lib/docsTree';

interface Props {
  id: string;
  label: string;
  value: string | null;
  onChange: (id: string | null) => void;
  rootLabel?: string;
}

export function FolderSelect({ id, label, value, onChange, rootLabel = 'Sem pasta' }: Props) {
  const { data } = useLoad((s) => listFolders(s), []);
  const options = folderOptions(data ?? []);
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{rootLabel}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </>
  );
}
