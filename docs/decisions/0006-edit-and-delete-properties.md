# 0006: Landlords can edit a property's address and delete an unused property

- **Status:** Accepted
- **Date:** 2026-12-02

## Context
When a landlord types an address OpenStreetMap can't find (a typo, a missing city), the
property is saved with `geocodeStatus: no_match` and never shows on the map. Until now the
only way out was "Try the map lookup again", which looks up the same wrong address. The
landlord couldn't correct it, and couldn't remove a property added by mistake.

## Decision
- **Edit:** `PATCH /properties/{propertyId}` now accepts `address` as well as `label`
  (send the fields to change, at least one). A changed address is looked up on
  OpenStreetMap again, exactly like when the property was added. An address the landlord
  already uses for another property is a `409`, like on create.
- **Delete:** new `DELETE /properties/{propertyId}` (`204`). Allowed only while the
  property has **no tenants linked and no issues at all** (open or closed); otherwise
  `409` with the reason. The landlord removes tenants first; a property with issues keeps
  its history.

## Alternatives considered
- **Delete everything with the property** (issues, timeline, photos). Rejected: the
  timeline is the record of who said and did what, and a click shouldn't erase it.
- **Archive instead of delete.** Useful later for properties that are sold; not needed for
  the problem here (a wrong or mistaken property has no history to keep).
- **A separate `PUT /properties/{id}/address`.** Rejected: one `PATCH` for the property's
  own fields is simpler and matches the rest of the API.

## Consequences
- `PropertyUpdate` no longer requires `label`; sending `{ "label": … }` works as before.
- The web app has Edit and Delete buttons for landlords, on the property list and the
  property page, and the "not on the map" message offers "Edit the address".
