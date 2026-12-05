import { ago, formatDate, STATUS_SHORT, tradeName } from "../labels.js";
import { t } from "../i18n/index.js";
import Avatar from "./Avatar.jsx";
import PhotoGallery from "./PhotoGallery.jsx";

function describe(event) {
  const photos = event.photos?.length ?? 0;
  const withPhotos = photos ? t("labels.withPhotos", { count: photos }) : "";
  if (event.type === "reported") return t("timeline.reported", { withPhotos });
  if (event.type === "comment") return event.body ? t("timeline.commented", { withPhotos }) : t("timeline.addedPhotos", { count: photos });
  const worker = event.subject
    ? `${event.subject.name}${event.subject.tradeLabel ? ` (${tradeName(event.subject.tradeLabel)})` : ""}`
    : t("timeline.theWorker");
  if (event.type === "assigned") return t("timeline.assigned", { worker });
  if (event.type === "unassigned") return t("timeline.unassigned", { worker });
  if (event.type === "confirmed") return t(event.actor.role === "landlord" ? "timeline.approved" : "timeline.confirmed");
  if (event.type === "offer_sent") return t("timeline.offerSent", { worker });
  if (event.type === "offer_accepted") return t("timeline.offerAccepted");
  if (event.type === "offer_declined") return t("timeline.offerDeclined");
  if (event.type === "offer_withdrawn") return t("timeline.offerWithdrawn", { worker });
  if (event.type === "account_deactivated") return t(`timeline.deactivated_${event.actor.role}`);
  return t("timeline.statusChanged", { from: STATUS_SHORT[event.fromStatus], to: STATUS_SHORT[event.toStatus] });
}

/**
 * The issue's permanent record: who did what, when. `people` (the issue's landlord,
 * tenant and worker) gives the photos; anyone else, e.g. a worker taken off the job,
 * shows their initials.
 */
export default function Timeline({ events, viewerId, people = [] }) {
  const photos = new Map(people.map((p) => [p.id, p.photoUrl]));
  return (
    <ol className="timeline" aria-label={t("timeline.label")}>
      {events.map((e) => (
        <li key={e.id} className={`timeline__item timeline__item--${e.type}${e.visibility === "internal" ? " timeline__item--private" : ""}`}>
          <div className="timeline__head">
            {e.visibility === "internal" && (
              <span className="badge badge--private" title={t("timeline.privateHint")}>
                {t("timeline.private")}
              </span>
            )}
            <Avatar name={e.actor.name} photoUrl={photos.get(e.actor.id)} />
            <strong>{e.actor.id === viewerId ? t("common.you") : e.actor.name}</strong>
            <span className="muted"> ({t(`timeline.role_${e.actor.role}`)}) {describe(e)}</span>
            <time className="timeline__time muted" dateTime={e.createdAt} title={formatDate(e.createdAt)}>
              {ago(e.createdAt)}
            </time>
          </div>
          {e.body && <p className="timeline__body">{e.body}</p>}
          {/* The report's own photos are shown with the description; later ones here. */}
          {e.type !== "reported" && <PhotoGallery photos={e.photos} />}
        </li>
      ))}
    </ol>
  );
}
