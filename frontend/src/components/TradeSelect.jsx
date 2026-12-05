import { TRADES } from "../labels.js";

/** The trade picker: on the profile page, and as the directory's filter ("All trades"). */
export default function TradeSelect({ id, value, onChange, allowAll = false, required = false }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} required={required}>
      <option value="">{allowAll ? "All trades" : "Choose…"}</option>
      {Object.entries(TRADES).map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  );
}
