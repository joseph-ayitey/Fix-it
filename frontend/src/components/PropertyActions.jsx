import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { propertyName } from "../labels.js";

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
    if (!window.confirm(`Delete "${name}"? This can't be undone.`)) return;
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
        <Link to={`/properties/${property.id}/edit`} className={`button button--ghost${size}`} aria-label={`Edit ${name}`}>
          Edit
        </Link>
        <button type="button" className={`button--danger-ghost${size}`} onClick={remove} disabled={busy} aria-label={`Delete ${name}`}>
          {busy ? "Deleting…" : "Delete"}
        </button>
      </div>
      {error && (
        <p className="property-actions__error small" role="alert">
          {error.status === 409 ? `Can't delete: ${error.message}.` : `Couldn't delete: ${error.message}`}
        </p>
      )}
    </div>
  );
}
