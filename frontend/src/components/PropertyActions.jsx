import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { propertyName } from "../labels.js";
import { t } from "../i18n/index.js";
import { errorText } from "../i18n/messages.js";

/**
 * Edit and Delete for a landlord's property (decision record 0006). The server only
 * deletes a property with no tenants and no issues; when it refuses, its reason is shown.
 */
export default function PropertyActions({ property, onDeleted, small = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const name = propertyName(property);
  const size = small ? " button--small" : "";

  async function remove() {
    if (!window.confirm(t("map.confirmDelete", { name }))) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteProperty(property.id);
      onDeleted?.(property);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <div className="property-actions">
      <div className="button-row">
        <Link to={`/properties/${property.id}/edit`} className={`button button--ghost${size}`} aria-label={t("map.editNamed", { name })}>
          {t("map.edit")}
        </Link>
        <button type="button" className={`button--danger-ghost${size}`} onClick={remove} disabled={busy} aria-label={t("map.deleteNamed", { name })}>
          {busy ? t("map.deleting") : t("map.delete")}
        </button>
      </div>
      {error && (
        <p className="property-actions__error small" role="alert">
          {error.status === 409 ? t("map.cantDelete", { reason: errorText(error) }) : t("map.couldntDelete", { reason: errorText(error) })}
        </p>
      )}
    </div>
  );
}
