import Avatar from "./Avatar.jsx";
import { t } from "../i18n/index.js";
import { ROLE_LABELS, tradeName } from "../labels.js";

/**
 * Who's on this issue (roadmap phase 5): photo, name and role, plus the contact details
 * the API decided this viewer may see (phone, access notes) while the issue is open.
 */
export default function IssuePeople({ people, viewerId, closed }) {
  if (!people?.length) return null;
  const anyDetails = people.some((p) => p.id !== viewerId && (p.phone || p.accessNotes || p.visitTimes));
  return (
    <section className="panel" aria-labelledby="people-title">
      <h2 id="people-title" className="panel__title">
        {t("issue.peopleTitle")}
      </h2>
      <ul className="people">
        {people.map((p) => (
          <li key={p.id} className="person-row">
            <Avatar name={p.name} photoUrl={p.photoUrl} />
            <div>
              <div>
                <strong>{p.id === viewerId ? t("common.you") : p.name}</strong>{" "}
                <span className="muted small">
                  {[ROLE_LABELS[p.role], tradeName(p.tradeLabel), p.company].filter(Boolean).join(" · ")}
                </span>
              </div>
              {p.id !== viewerId && p.phone && (
                <div className="small">
                  <a href={`tel:${p.phone.replace(/[^0-9+]/g, "")}`}>{p.phone}</a>
                </div>
              )}
              {p.id !== viewerId && p.accessNotes && <p className="small person-row__bio">{t("issue.gettingIn", { notes: p.accessNotes })}</p>}
              {p.id !== viewerId && p.visitTimes && <p className="small muted person-row__bio">{t("issue.bestTimes", { times: p.visitTimes })}</p>}
            </div>
          </li>
        ))}
      </ul>
      {closed ? (
        <p className="muted small">{t("issue.contactsHidden")}</p>
      ) : (
        !anyDetails && <p className="muted small">{t("issue.contactsEmpty")}</p>
      )}
    </section>
  );
}
