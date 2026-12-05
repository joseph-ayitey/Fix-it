// Deactivating your own account (roadmap phase 6, decision record 0012): instant and final.
//
// - Instant: the account's tokens stop working at once (middleware/auth.js loads only
//   active accounts) and nobody can sign in to it again (no email, no password).
// - Final: personal details are erased in the same transaction (migration 007). The row
//   stays, renamed "Former tenant" (or landlord, worker), so the repair history the other
//   people rely on keeps its author.
// - Nobody is left stranded, so each role has its own rules:
//     tenant    leaves their homes; their issues stay with the landlord, and each active
//               one gets an "account_deactivated" entry on its timeline;
//     worker    pending offers are cancelled, active jobs go back to the landlord to
//               reassign (with a timeline entry), and they leave every landlord's team;
//     landlord  may only go once no property has tenants or unfinished issues
//               (deactivationPlan lists what to resolve first). Their workers are let go,
//               homes with no history are deleted, and the rest can't be joined any more.

import { many, one, query, transaction } from "../db/index.js";
import { conflict } from "../utils/errors.js";
import { FORMER_NAMES } from "../utils/people.js";
import { requirePassword } from "./users.js";

/** What deactivating would do for `user`, and for landlords what's in the way. */
export async function deactivationPlan(user, q) {
  if (user.role === "tenant") {
    const row = await one(
      `SELECT (SELECT count(*) FROM tenancies WHERE tenant_id = $1)::int AS homes,
              (SELECT count(*) FROM issues WHERE reported_by = $1 AND status <> 'closed')::int AS active_issues`,
      [user.id],
      q,
    );
    return { role: "tenant", canDeactivate: true, blockers: [], effects: { homes: row.homes, activeIssues: row.active_issues } };
  }

  if (user.role === "worker") {
    const row = await one(
      `SELECT (SELECT count(*) FROM issues WHERE assigned_worker_id = $1 AND status IN ('open', 'in_progress'))::int AS active_jobs,
              (SELECT count(*) FROM job_offers WHERE worker_id = $1 AND status = 'pending')::int AS pending_offers,
              (SELECT count(*) FROM landlord_workers WHERE worker_id = $1)::int AS landlords`,
      [user.id],
      q,
    );
    return {
      role: "worker",
      canDeactivate: true,
      blockers: [],
      effects: { activeJobs: row.active_jobs, pendingOffers: row.pending_offers, landlords: row.landlords },
    };
  }

  // Landlord: every property that still has tenants or unfinished issues is in the way.
  const blockers = await many(
    `SELECT p.id, p.label, p.address_input,
            (SELECT count(*) FROM tenancies t WHERE t.property_id = p.id)::int AS tenants,
            (SELECT count(*) FROM issues i WHERE i.property_id = p.id AND i.status <> 'closed')::int AS open_issues
     FROM properties p
     WHERE p.landlord_id = $1
       AND (EXISTS (SELECT 1 FROM tenancies t WHERE t.property_id = p.id)
            OR EXISTS (SELECT 1 FROM issues i WHERE i.property_id = p.id AND i.status <> 'closed'))
     ORDER BY p.id`,
    [user.id],
    q,
  );
  const row = await one(
    `SELECT (SELECT count(*) FROM properties WHERE landlord_id = $1)::int AS properties,
            (SELECT count(*) FROM landlord_workers WHERE landlord_id = $1)::int AS workers`,
    [user.id],
    q,
  );
  return {
    role: "landlord",
    canDeactivate: blockers.length === 0,
    blockers: blockers.map((b) => ({ propertyId: b.id, label: b.label, address: b.address_input, tenants: b.tenants, openIssues: b.open_issues })),
    effects: { properties: row.properties, workers: row.workers },
  };
}

/** Puts an "account_deactivated" entry on each of these issues' timelines, by `user`. */
async function noteOnTimelines(client, issueIds, user) {
  for (const id of issueIds) {
    await query(
      `INSERT INTO issue_events (issue_id, actor_id, type, subject_id) VALUES ($1, $2, 'account_deactivated', $2)`,
      [id, user.id],
      client,
    );
    await query(`UPDATE issues SET updated_at = now() WHERE id = $1`, [id], client);
  }
}

/**
 * Deactivate `user`'s account, after checking their password. Throws 400 for a wrong
 * password and 409 for a landlord who still has homes to sort out.
 */
export async function deactivateAccount(user, { currentPassword }) {
  await requirePassword(user.id, currentPassword);

  await transaction(async (client) => {
    // Lock the account, so two tabs pressing the button at once can't both run this.
    const me = await one(`SELECT id FROM users WHERE id = $1 AND deactivated_at IS NULL FOR UPDATE`, [user.id], client);
    if (!me) throw conflict("this account has already been deactivated");

    if (user.role === "landlord") {
      // Lock the properties too, so no tenant joins while we check.
      await query(`SELECT id FROM properties WHERE landlord_id = $1 FOR UPDATE`, [user.id], client);
      const plan = await deactivationPlan(user, client);
      // The page shows the list (GET /auth/me/deactivation); here a short reason is enough.
      if (!plan.canDeactivate) throw conflict("you still have homes with tenants or unfinished issues. Sort those out first");
      await query(`DELETE FROM landlord_workers WHERE landlord_id = $1`, [user.id], client);
      await query(`UPDATE job_offers SET status = 'cancelled', responded_at = now() WHERE landlord_id = $1 AND status = 'pending'`, [user.id], client);
      // Homes nobody ever reported anything in have no history to keep.
      await query(`DELETE FROM properties p WHERE p.landlord_id = $1 AND NOT EXISTS (SELECT 1 FROM issues i WHERE i.property_id = p.id)`, [user.id], client);
    }

    if (user.role === "tenant") {
      const active = await many(`SELECT id FROM issues WHERE reported_by = $1 AND status <> 'closed' ORDER BY id`, [user.id], client);
      await noteOnTimelines(client, active.map((r) => r.id), user);
      await query(`DELETE FROM tenancies WHERE tenant_id = $1`, [user.id], client);
    }

    if (user.role === "worker") {
      const active = await many(
        `UPDATE issues SET assigned_worker_id = NULL, assigned_at = NULL, updated_at = now()
         WHERE assigned_worker_id = $1 AND status IN ('open', 'in_progress')
         RETURNING id`,
        [user.id],
        client,
      );
      await noteOnTimelines(client, active.map((r) => r.id).sort((a, b) => a - b), user);
      await query(`UPDATE job_offers SET status = 'cancelled', responded_at = now() WHERE worker_id = $1 AND status = 'pending'`, [user.id], client);
      await query(`DELETE FROM landlord_workers WHERE worker_id = $1`, [user.id], client);
    }

    // Erase everything personal. The trade stays: it's what the history says they did.
    await query(`DELETE FROM user_photos WHERE user_id = $1`, [user.id], client);
    await query(
      `UPDATE users SET name = $2, email = NULL, password_hash = NULL, phone = NULL, area = NULL, bio = NULL,
         available = false, company = NULL, access_notes = NULL, visit_times = NULL, language = 'en',
         deactivated_at = now()
       WHERE id = $1`,
      [user.id, FORMER_NAMES[user.role]],
      client,
    );
  });
}
