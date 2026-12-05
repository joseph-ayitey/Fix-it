import Avatar from "./Avatar.jsx";

const ROLE_LABEL = { landlord: "Landlord", tenant: "Tenant", worker: "Worker" };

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
        People on this issue
      </h2>
      <ul className="people">
        {people.map((p) => (
          <li key={p.id} className="person-row">
            <Avatar name={p.name} photoUrl={p.photoUrl} />
            <div>
              <div>
                <strong>{p.id === viewerId ? "You" : p.name}</strong>{" "}
                <span className="muted small">
                  {[ROLE_LABEL[p.role], p.tradeLabel, p.company].filter(Boolean).join(" · ")}
                </span>
              </div>
              {p.id !== viewerId && p.phone && (
                <div className="small">
                  <a href={`tel:${p.phone.replace(/[^0-9+]/g, "")}`}>{p.phone}</a>
                </div>
              )}
              {p.id !== viewerId && p.accessNotes && <p className="small person-row__bio">Getting in: {p.accessNotes}</p>}
              {p.id !== viewerId && p.visitTimes && <p className="small muted person-row__bio">Best times: {p.visitTimes}</p>}
            </div>
          </li>
        ))}
      </ul>
      {closed ? (
        <p className="muted small">Contact details are hidden now that this issue is closed.</p>
      ) : (
        !anyDetails && <p className="muted small">Phone numbers and access notes appear here when people add them to their profile.</p>
      )}
    </section>
  );
}
