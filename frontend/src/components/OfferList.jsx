import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { CATEGORY_LABELS, ago } from "../labels.js";
import { UrgencyBadge } from "./Badges.jsx";
import { EmptyState, ErrorMessage } from "./Status.jsx";
import { t } from "../i18n/index.js";

/** One job offer for the worker: what the job is, and Accept / Decline. */
function OfferCard({ offer, onAnswered }) {
  const navigate = useNavigate();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const { issue } = offer;

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const accepted = await api.acceptOffer(offer.id);
      navigate(`/issues/${accepted.id}`, { state: { justAccepted: true } });
    } catch (err) {
      setError(err);
      setBusy(false);
      if (err.status === 409) onAnswered();
    }
  }

  async function decline(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.declineOffer(offer.id, reason.trim() || undefined);
      onAnswered();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <li className="panel offer-card">
      <div className="offer-card__head">
        <strong>{issue.title}</strong>
        <span className="badge-row">
          <UrgencyBadge urgency={issue.urgency} />
          <span className="badge">{CATEGORY_LABELS[issue.category]}</span>
        </span>
      </div>
      <p className="muted small">
        {t("offers.from", { name: offer.landlord.name })} · {issue.city ?? t("offers.locationOnAccept")} · {t("offers.offered", { ago: ago(offer.createdAt) })}
        {issue.photoCount > 0 && ` · 📷 ${issue.photoCount}`}
      </p>
      <p className="pre-wrap">{issue.description}</p>
      {offer.message && (
        <p className="offer-card__message">
          <span className="muted small">{t("offers.messageFromLandlord")}</span>
          <br />
          {offer.message}
        </p>
      )}
      <ErrorMessage error={error} title={t("offers.couldntAnswer")} />
      {declining ? (
        <form className="stack" onSubmit={decline}>
          <label className="field">
            <span className="small">{t("offers.reasonLabel")}</span>
            <input value={reason} maxLength={2000} onChange={(e) => setReason(e.target.value)} placeholder={t("offers.reasonPlaceholder")} />
          </label>
          <div className="button-row">
            <button type="submit" disabled={busy}>
              {t("offers.declineOffer")}
            </button>
            <button type="button" className="button--ghost" onClick={() => setDeclining(false)} disabled={busy}>
              {t("offers.cancel")}
            </button>
          </div>
        </form>
      ) : (
        <div className="button-row">
          <button type="button" onClick={accept} disabled={busy}>
            {busy ? t("offers.accepting") : t("offers.accept")}
          </button>
          <button type="button" className="button--ghost" onClick={() => setDeclining(true)} disabled={busy}>
            {t("offers.decline")}
          </button>
        </div>
      )}
    </li>
  );
}

export default function OfferList({ offers, onAnswered }) {
  const pending = offers.filter((o) => o.status === "pending");
  if (!pending.length) return <EmptyState>{t("offers.empty")}</EmptyState>;
  return (
    <ul className="offer-list" aria-label={t("offers.listLabel")}>
      {pending.map((o) => (
        <OfferCard key={o.id} offer={o} onAnswered={onAnswered} />
      ))}
    </ul>
  );
}
