import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useApi, usePagedApi } from "../useApi.js";
import PropertyMap from "../components/PropertyMap.jsx";
import PropertyActions from "../components/PropertyActions.jsx";
import { EmptyState, ErrorMessage, ErrorSummary, Field, LoadMore, Skeleton, useFocusFirstInvalid } from "../components/Status.jsx";
import { propertyName } from "../labels.js";
import { t } from "../i18n/index.js";
import { errorText } from "../i18n/messages.js";

const PAGE_SIZE = 20;

export default function PropertiesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isLandlord = user.role === "landlord";
  const [deleted, setDeleted] = useState(location.state?.deleted ?? null);
  const list = usePagedApi((cursor, signal, size) => api.listProperties({ limit: size ?? PAGE_SIZE, cursor }, { signal }), [], { live: true });

  const header = (
    <div className="page-header page-header--row">
      <h1>{t({ landlord: "properties.title", tenant: "properties.yourHomes", worker: "properties.jobLocations" }[user.role])}</h1>
      {user.role !== "worker" && (
        <Link to={isLandlord ? "/properties/new" : "/join"} className="button">
          {t(isLandlord ? "properties.addProperty" : "properties.joinAnother")}
        </Link>
      )}
    </div>
  );

  if (list.error) {
    return (
      <>
        {header}
        <ErrorMessage error={list.error} title={t("properties.couldntLoad")} onRetry={list.reload} />
      </>
    );
  }
  if (!list.items) {
    return (
      <>
        {header}
        <Skeleton variant="block" height={300} label={t("properties.loading")} />
        <Skeleton variant="cards" count={3} label="" />
      </>
    );
  }

  const data = list.items;
  const mapped = data.filter((p) => p.latitude !== null);

  function onDeleted(property) {
    setDeleted(propertyName(property));
    list.reload();
  }

  return (
    <>
      {header}
      {deleted && (
        <div className="banner banner--success" role="status">
          {t("properties.deleted", { name: deleted })}
        </div>
      )}
      {data.length === 0 ? (
        user.role === "worker" ? (
          <EmptyState title={t("properties.noJobLocationsTitle")}>{t("properties.noJobLocationsText")}</EmptyState>
        ) : isLandlord ? (
          <EmptyState
            title={t("properties.noPropertiesTitle")}
            action={
              <Link to="/properties/new" className="button">
                {t("properties.addFirst")}
              </Link>
            }
          >
            {t("properties.noPropertiesText")}
          </EmptyState>
        ) : (
          <EmptyState
            title={t("properties.notLinkedTitle")}
            action={
              <Link to="/join" className="button">
                {t("properties.enterJoinCode")}
              </Link>
            }
          >
            {t("properties.notLinkedText")}
          </EmptyState>
        )
      ) : (
        <>
          {mapped.length > 0 && <PropertyMap properties={mapped} onSelect={(id) => navigate(`/properties/${id}`)} />}
          <ul className="card-grid">
            {data.map((p) => (
              <li key={p.id} className="card">
                <Link to={`/properties/${p.id}`} className="card__link">
                  <h2 className="card__title">{propertyName(p)}</h2>
                  <p className="card__address">{p.addressInput}</p>
                  <p className="card__meta">
                    {t("properties.openIssues", { count: p.openIssueCount })}
                    {p.urgentIssueCount > 0 && <strong className="text-danger"> · {t("properties.urgentCount", { count: p.urgentIssueCount })}</strong>}
                    {isLandlord && ` · ${t("properties.tenantCount", { count: p.tenantCount })}`}
                    {p.latitude === null && <strong className="text-danger"> · {t("properties.notOnMap")}</strong>}
                  </p>
                </Link>
                {isLandlord && (
                  <div className="card__actions">
                    <PropertyActions property={p} onDeleted={onDeleted} small />
                  </div>
                )}
              </li>
            ))}
          </ul>
          <LoadMore list={list} label={t("properties.loadMore")} noun={t("properties.noun")} />
        </>
      )}
    </>
  );
}

const FIELD_ORDER = ["address", "label"];
const propertyFields = () => ({ address: t("properties.address"), label: t("properties.nickname") });

/** The address + nickname form, shared by "Add a property" and "Edit property". */
function PropertyForm({ initial, submitLabel, busyLabel, failTitle, onSave, cancelTo }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const fieldErrors = error?.fieldErrors ?? {};
  useFocusFirstInvalid(error, FIELD_ORDER);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // No checks here: the API validates against the contract and says what's wrong.
      await onSave({ address: form.address.trim(), label: form.label.trim() || null });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className="form stack" onSubmit={onSubmit} noValidate>
      <Field label={t("properties.address")} id="address" hint={t("properties.addressHint")} error={fieldErrors.address}>
        <input
          id="address"
          aria-required="true"
          maxLength={500}
          placeholder="Carrer de Mallorca 401, Barcelona, Spain"
          value={form.address}
          onChange={(e) => setForm({ ...form, address: e.target.value })}
          disabled={busy}
        />
      </Field>
      <Field label={t("properties.nicknameOptional")} id="label" error={fieldErrors.label}>
        <input
          id="label"
          maxLength={200}
          placeholder={t("properties.nicknamePlaceholder")}
          value={form.label}
          onChange={(e) => setForm({ ...form, label: e.target.value })}
          disabled={busy}
        />
      </Field>
      <ErrorSummary error={error} labels={propertyFields()} failTitle={failTitle} />
      <div className="form__actions button-row">
        <button type="submit" disabled={busy}>
          {busy ? busyLabel : submitLabel}
        </button>
        {cancelTo && (
          <Link to={cancelTo} className="button button--ghost">
            {t("properties.cancel")}
          </Link>
        )}
      </div>
    </form>
  );
}

export function AddPropertyPage() {
  const navigate = useNavigate();
  return (
    <>
      <div className="page-header">
        <h1>{t("properties.addTitle")}</h1>
        <p className="muted">
          {t("properties.addIntro")}
        </p>
      </div>
      <PropertyForm
        initial={{ address: "", label: "" }}
        submitLabel={t("properties.addProperty")}
        busyLabel={t("properties.lookingUp")}
        failTitle={t("properties.couldntAdd")}
        onSave={async (fields) => {
          const property = await api.addProperty(fields);
          navigate(`/properties/${property.id}`, { state: { justAdded: true } });
        }}
      />
    </>
  );
}

export function EditPropertyPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const property = useApi((signal) => api.getProperty(id, { signal }), [id]);

  if (property.error) {
    const missing = [400, 404].includes(property.error.status);
    return (
      <>
        <ErrorMessage error={property.error} title={t(missing ? "properties.notFound" : "properties.couldntLoadOne")} onRetry={missing ? undefined : property.reload} />
        <Link to="/properties">{t("properties.backToAll")}</Link>
      </>
    );
  }
  if (!property.data) return <Skeleton variant="block" height={200} label={t("properties.loadingOne")} />;
  const p = property.data;

  return (
    <>
      <p>
        <Link to={`/properties/${p.id}`}>← {propertyName(p)}</Link>
      </p>
      <div className="page-header">
        <h1>{t("properties.editTitle")}</h1>
        <p className="muted">
          {p.latitude === null
            ? t("properties.editNotOnMap")
            : t("properties.editIntro")}
        </p>
      </div>
      <PropertyForm
        initial={{ address: p.addressInput, label: p.label ?? "" }}
        submitLabel={t("properties.saveChanges")}
        busyLabel={t("properties.saving")}
        failTitle={t("properties.couldntSave")}
        cancelTo={`/properties/${p.id}`}
        onSave={async (fields) => {
          const changes = { label: fields.label };
          if (fields.address !== p.addressInput) changes.address = fields.address;
          const updated = await api.updateProperty(p.id, changes);
          navigate(`/properties/${p.id}`, { state: { justEdited: true, addressChanged: "address" in changes, onMap: updated.latitude !== null } });
        }}
      />
    </>
  );
}

export function JoinPropertyPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const property = await api.joinProperty(code);
      navigate(`/properties/${property.id}`, { state: { justJoined: true } });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <div className="auth-card">
      <h1>{t("properties.joinTitle")}</h1>
      <p className="muted">{t("properties.joinIntro")}</p>
      <form className="stack" onSubmit={onSubmit}>
        <Field label={t("properties.joinCode")} id="code" error={error?.fieldErrors.code}>
          <input
            id="code"
            className="code-input"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            placeholder="ABCD-2345"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </Field>
        {error && (
          <div className="banner banner--error" role="alert">
            {errorText(error)}
          </div>
        )}
        <button type="submit" disabled={busy || !code.trim()}>
          {t(busy ? "properties.linking" : "properties.linkHome")}
        </button>
      </form>
    </div>
  );
}
