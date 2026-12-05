# 0012: Deactivating an account, instantly and for good

- **Status:** Accepted
- **Date:** 05/12/2026

## Context
Roadmap phase 6: anyone (tenant, landlord or worker) can deactivate their account. It was
agreed that deactivation is **instant and final**: no grace period, no "undo". But an
account is woven into other people's records: a tenant's report is the landlord's
maintenance history, a worker's notes are part of the job, a landlord owns the homes.
Deleting rows would break those records, and keeping everything would keep personal
data nobody needs any more.

## Decision
- **Keep the row, erase the person.** In one transaction (`models/deactivation.js`):
  name becomes `Former tenant` / `Former landlord` / `Former worker`; email, password
  hash, phone, area, bio, company, access notes and visit times become NULL; the profile
  photo is deleted; `deactivated_at` is set. Migration 007 lets email and password be
  NULL only together with `deactivated_at` (a CHECK constraint), so a half-erased
  account can't exist. The trade stays: it's what the history says the worker did.
- **Instant sign-out everywhere** comes for free: every request already loads the user
  from the database (`middleware/auth.js`), and `findUserById` now skips deactivated
  accounts, so every token stops working at once. With no email and no password, nobody
  can sign in again. The email is free for a new account straight away (the unique index
  ignores NULLs).
- **Confirmed with the password**, like changing the email or the password (phase 5).
- **Rules per role, so nobody is left stranded:**
  - **Tenants** leave their homes (tenancies deleted). Their issues stay with the
    landlord, and each unfinished one gets an `account_deactivated` timeline entry.
    Nobody is left to confirm a fix, so the landlord may close a fixed issue alone, at
    once, instead of after the usual 7 days of silence; a landlord's approval closes it.
  - **Workers:** active jobs go back to the landlord (unassigned, with a timeline
    entry), pending offers are cancelled, and they leave every team and the directory.
    Fixed and closed jobs keep "Former worker" as who did them.
  - **Landlords** can't deactivate while any property has tenants or unfinished issues;
    `GET /auth/me/deactivation` lists those homes so the page can link to each. Once
    clear, their workers are let go, homes where nothing was ever reported are deleted,
    and the others stay (for the history) but can't be joined any more.
- **The page explains first.** `GET /auth/me/deactivation` returns what would happen as
  counts (homes, issues, jobs, offers, teams), and the profile page turns them into
  plain sentences before the password is even asked for.
- **"Former tenant" is reserved:** nobody may sign up with or change to one of the
  three names. That keeps them unambiguous, so the web app can translate them
  (`translateFormerNames` in `api.js`: "Ex inquilino/a", "Ex-locataire"…).
- **The goodbye message** is kept in `sessionStorage` for one page view
  (`DeactivatedNotice`), because signing out and leaving the profile page happen at the
  same moment and the router may handle either first.

## Alternatives considered
- **Delete the user and everything they touched:** simplest, but the landlord would
  lose the maintenance history of their homes, and the other people on each issue
  would see entries vanish.
- **Soft delete with a 30-day grace period:** kinder to mistakes, but not what was
  agreed (instant and final), and it would keep personal data around for a month.
- **A separate "deleted users" table:** every query that joins users would need to
  look in two places.
- **Let landlords leave with homes still occupied:** the tenants would keep reporting
  into a void. Asking them to sort it out first is one more step, but nobody is
  stranded.

## Consequences
- Things a person wrote (issue descriptions, comments, notes) and photos added to
  issues stay, because they are the repair record. Someone who wrote personal details
  into a comment keeps them there. If that matters, an "erase my comments too" option
  could be added later.
- Event and job history keep pointing at the anonymous row for good. Reports and
  statistics still count it.
- Migration 007 runs automatically on the next start, including on Neon after the next
  deploy. It only adds a column and relaxes two NOT NULLs, so existing data is untouched.
- A confirmation email once the account is gone waits for email support (phase 1).
