// An issue's history: who did what, and when.
export default {
  reported: "reported the issue{withPhotos}",
  commented: "commented{withPhotos}",
  addedPhotos: { one: "added {count} photo", other: "added {count} photos" },
  theWorker: "the worker",
  assigned: "assigned {worker} to this issue",
  unassigned: "took {worker} off this issue",
  approved: "approved the work",
  confirmed: "confirmed it's fixed",
  offerSent: "offered the job to {worker}",
  offerAccepted: "accepted the job",
  offerDeclined: "declined the job",
  offerWithdrawn: "withdrew the offer to {worker}",
  statusChanged: "changed status: {from} → {to}",
  label: "Issue history",
  privateHint: "Only the landlord and the worker can see this",
  private: "🔒 Private",
  role_landlord: "landlord",
  role_tenant: "tenant",
  role_worker: "worker",

  // Deactivating an account (roadmap phase 6).
  deactivated_tenant: "deactivated their account. The issue stays with the landlord.",
  deactivated_worker: "deactivated their account, so the job is back with the landlord to reassign.",
  deactivated_landlord: "deactivated their account.",
};
