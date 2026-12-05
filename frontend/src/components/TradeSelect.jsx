import { TRADES } from "../labels.js";
import { t } from "../i18n/index.js";

/** The trade picker: on the profile page, and as the directory's filter ("All trades"). */
export default function TradeSelect({ id, value, onChange, allowAll = false, required = false }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} required={required}>
      <option value="">{t(allowAll ? "trades.allTrades" : "trades.choose")}</option>
      {Object.entries(TRADES).map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  );
}
