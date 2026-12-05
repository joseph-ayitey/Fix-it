import { useRef, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import Avatar from "../components/Avatar.jsx";
import { ErrorMessage, Field } from "../components/Status.jsx";
import TradeSelect from "../components/TradeSelect.jsx";

// Your profile (roadmap phase 5): photo, the details everyone has, the ones for your
// role, and how you sign in. Who sees what is decided by the API; the hints here say it.

/** busy / error / saved for one form. run(fn) does the rest. */
function useSave() {
  const [state, setState] = useState({ busy: false, error: null, saved: false });
  const run = async (fn) => {
    setState({ busy: true, error: null, saved: false });
    try {
      await fn();
      setState({ busy: false, error: null, saved: true });
      return true;
    } catch (err) {
      setState({ busy: false, error: err, saved: false });
      return false;
    }
  };
  return [state, run];
}

function Saved({ show, children = "Saved." }) {
  return show ? (
    <p className="small profile__saved" role="status">
      {children}
    </p>
  ) : null;
}

function PhotoPanel({ user }) {
  const { replaceUser } = useAuth();
  const [state, run] = useSave();
  const input = useRef(null);

  async function onChoose(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // choosing the same file again still triggers a change
    if (file) await run(async () => replaceUser((await api.setProfilePhoto(file)).user));
  }

  return (
    <section className="panel profile__photo" aria-labelledby="photo-title">
      <Avatar name={user.name} photoUrl={user.photoUrl} size="large" />
      <div className="stack">
        <h2 id="photo-title" className="panel__title">
          Profile photo
        </h2>
        <p className="muted small">Shown next to your name in the app. A square crop of your photo is used.</p>
        <div className="profile__photo-actions">
          <input ref={input} id="profile-photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="visually-hidden" onChange={onChoose} />
          <button type="button" className="button--small" disabled={state.busy} onClick={() => input.current?.click()}>
            {state.busy ? "Uploading…" : user.photoUrl ? "Change photo" : "Add a photo"}
          </button>
          {user.photoUrl && (
            <button
              type="button"
              className="button--ghost button--small"
              disabled={state.busy}
              onClick={() => run(async () => replaceUser((await api.removeProfilePhoto()).user))}
            >
              Remove photo
            </button>
          )}
        </div>
        <ErrorMessage error={state.error} title="Couldn't save your photo" />
      </div>
    </section>
  );
}

/** The fields each role has, in the API's names, with what the form starts with. */
function initialForm(user) {
  return {
    name: user.name ?? "",
    phone: user.phone ?? "",
    ...(user.role === "worker" ? { trade: user.trade ?? "", area: user.area ?? "", bio: user.bio ?? "", available: user.available ?? true } : {}),
    ...(user.role === "landlord" ? { company: user.company ?? "" } : {}),
    ...(user.role === "tenant" ? { accessNotes: user.accessNotes ?? "", visitTimes: user.visitTimes ?? "" } : {}),
  };
}

function DetailsForm({ user }) {
  const { updateProfile } = useAuth();
  const [form, setForm] = useState(() => initialForm(user));
  const [state, run] = useSave();
  const errors = state.error?.fieldErrors ?? {};
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  function onSubmit(e) {
    e.preventDefault();
    // Empty optional fields are sent as null (cleared); name and trade are required.
    const changes = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v === "" && !["name", "trade"].includes(k) ? null : v]));
    run(() => updateProfile(changes));
  }

  return (
    <form className="stack" onSubmit={onSubmit} aria-label="Your details">
      <section className="panel stack">
        <h2 className="panel__title">About you</h2>
        <Field label="Full name" id="profile-name" error={errors.name}>
          <input id="profile-name" required maxLength={200} autoComplete="name" value={form.name} onChange={set("name")} />
        </Field>
        <Field
          label="Phone (optional)"
          id="profile-phone"
          hint={
            user.role === "landlord"
              ? "Shown to your tenants and workers while you share an open repair."
              : "Shown only to your landlord while you share an open repair."
          }
          error={errors.phone}
        >
          <input id="profile-phone" type="tel" maxLength={40} autoComplete="tel" value={form.phone} onChange={set("phone")} />
        </Field>
      </section>

      {user.role === "worker" && (
        <section className="panel stack">
          <h2 className="panel__title">Your work</h2>
          <p className="muted small">Landlords find you by trade and area in their directory, and see your bio and availability there.</p>
          <Field label="Trade" id="profile-trade" error={errors.trade}>
            <TradeSelect id="profile-trade" value={form.trade} onChange={(trade) => setForm({ ...form, trade })} required />
          </Field>
          <Field label="Where you work (optional)" id="profile-area" hint="e.g. Barcelona, L'Hospitalet" error={errors.area}>
            <input id="profile-area" maxLength={200} value={form.area} onChange={set("area")} />
          </Field>
          <Field label="About your work (optional)" id="profile-bio" hint="Experience, specialities, languages you speak." error={errors.bio}>
            <textarea id="profile-bio" rows={3} maxLength={1000} value={form.bio} onChange={set("bio")} />
          </Field>
          <fieldset>
            <legend>Availability</legend>
            <label className="radio">
              <input type="radio" name="available" checked={form.available} onChange={() => setForm({ ...form, available: true })} /> Taking new jobs
            </label>
            <label className="radio">
              <input type="radio" name="available" checked={!form.available} onChange={() => setForm({ ...form, available: false })} /> Fully booked
              <span className="muted small"> (you're listed after workers who are free)</span>
            </label>
          </fieldset>
        </section>
      )}

      {user.role === "landlord" && (
        <section className="panel stack">
          <h2 className="panel__title">Your business</h2>
          <Field label="Company name (optional)" id="profile-company" hint="Shown to your tenants and workers next to your name." error={errors.company}>
            <input id="profile-company" maxLength={200} autoComplete="organization" value={form.company} onChange={set("company")} />
          </Field>
        </section>
      )}

      {user.role === "tenant" && (
        <section className="panel stack">
          <h2 className="panel__title">Access to your home</h2>
          <p className="muted small">Only your landlord and the worker on an open repair see this.</p>
          <Field label="Notes for workers (optional)" id="profile-access" hint={`e.g. "Ring bell 2, there's a friendly dog."`} error={errors.accessNotes}>
            <textarea id="profile-access" rows={3} maxLength={1000} value={form.accessNotes} onChange={set("accessNotes")} />
          </Field>
          <Field label="Best times to visit (optional)" id="profile-times" hint="e.g. Weekdays after 17:00" error={errors.visitTimes}>
            <input id="profile-times" maxLength={200} value={form.visitTimes} onChange={set("visitTimes")} />
          </Field>
        </section>
      )}

      <ErrorMessage error={state.error} title="Couldn't save your details" />
      <Saved show={state.saved}>Your details are saved.</Saved>
      <div className="form__actions">
        <button type="submit" disabled={state.busy}>
          {state.busy ? "Saving…" : "Save details"}
        </button>
      </div>
    </form>
  );
}

function EmailForm({ user }) {
  const { replaceUser } = useAuth();
  const [form, setForm] = useState({ email: "", currentPassword: "" });
  const [state, run] = useSave();
  const errors = state.error?.fieldErrors ?? {};

  async function onSubmit(e) {
    e.preventDefault();
    const ok = await run(async () => replaceUser((await api.changeEmail(form.email, form.currentPassword)).user));
    if (ok) setForm({ email: "", currentPassword: "" });
  }

  return (
    <form className="stack" onSubmit={onSubmit} aria-label="Change email">
      <h3 className="profile__subtitle">Email</h3>
      <p className="small">
        You sign in with <strong>{user.email}</strong>.
      </p>
      <Field label="New email" id="profile-email" error={errors.email}>
        <input id="profile-email" type="email" required maxLength={320} autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      </Field>
      <Field label="Your current password" id="profile-email-password" error={errors.currentPassword}>
        <input
          id="profile-email-password"
          type="password"
          required
          autoComplete="current-password"
          value={form.currentPassword}
          onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
        />
      </Field>
      <ErrorMessage error={state.error && !Object.keys(errors).length ? state.error : null} title="Couldn't change your email" />
      <Saved show={state.saved}>Your email is changed. Use it next time you sign in.</Saved>
      <div className="form__actions">
        <button type="submit" disabled={state.busy}>
          {state.busy ? "Saving…" : "Change email"}
        </button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const empty = { currentPassword: "", newPassword: "", repeat: "" };
  const [form, setForm] = useState(empty);
  const [state, run] = useSave();
  const errors = state.error?.fieldErrors ?? {};
  const mismatch = form.repeat !== "" && form.repeat !== form.newPassword;
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    if (mismatch) return;
    if (await run(() => api.changePassword(form.currentPassword, form.newPassword))) setForm(empty);
  }

  return (
    <form className="stack" onSubmit={onSubmit} aria-label="Change password">
      <h3 className="profile__subtitle">Password</h3>
      <Field label="Current password" id="profile-current" error={errors.currentPassword}>
        <input id="profile-current" type="password" required autoComplete="current-password" value={form.currentPassword} onChange={set("currentPassword")} />
      </Field>
      <Field label="New password" id="profile-new" hint="At least 8 characters." error={errors.newPassword}>
        <input id="profile-new" type="password" required minLength={8} maxLength={200} autoComplete="new-password" value={form.newPassword} onChange={set("newPassword")} />
      </Field>
      <Field label="New password again" id="profile-repeat" error={mismatch ? "doesn't match the new password" : undefined}>
        <input id="profile-repeat" type="password" required autoComplete="new-password" value={form.repeat} onChange={set("repeat")} />
      </Field>
      <ErrorMessage error={state.error && !Object.keys(errors).length ? state.error : null} title="Couldn't change your password" />
      <Saved show={state.saved}>Your password is changed.</Saved>
      <div className="form__actions">
        <button type="submit" disabled={state.busy || mismatch}>
          {state.busy ? "Saving…" : "Change password"}
        </button>
      </div>
    </form>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  return (
    <div className="profile">
      <div className="page-header">
        <h1>Your profile</h1>
        <p className="muted">
          Signed in as <span className="badge">{user.role}</span>. Everything except your name is optional.
        </p>
      </div>
      <PhotoPanel user={user} />
      {/* key: start the form again from the saved values when the account changes */}
      <DetailsForm key={user.id} user={user} />
      <section className="panel stack" aria-labelledby="signin-title">
        <h2 id="signin-title" className="panel__title">
          Sign-in
        </h2>
        <div className="profile__signin">
          <EmailForm user={user} />
          <PasswordForm />
        </div>
      </section>
    </div>
  );
}
