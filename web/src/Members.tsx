// The council's admin page (#116): members with their actions, the invite
// form and pending invites. Plain forms the server answers
// (src/council/members.ts); nothing hydrates. A new link is shown once, in
// the answer to the form that made it.
import type { Members, Role } from "./page";
import { MEMBERS, REVIEW } from "./page";
import { Crumbs } from "./Reading";
import { formatDate } from "./Review";

const Csrf = ({ token }: { token: string }) => <input type="hidden" name="_csrf" value={token} />;

const ROLE: Record<Role, string> = { member: "Member", admin: "Admin" };

/** One action on a member: a form with a single button. */
function Action({
  csrf,
  action,
  change,
  label,
  who,
  danger,
  confirm,
}: {
  csrf: string;
  action: string;
  change?: string;
  label: string;
  /** Whom it acts on, for screen readers: every row has the same buttons. */
  who: string;
  danger?: boolean;
  confirm?: string;
}) {
  return (
    <form method="post" action={action} data-submit-guard="" data-confirm={confirm}>
      <Csrf token={csrf} />
      {change ? <input type="hidden" name="change" value={change} /> : null}
      <button type="submit" className={danger ? "text-button danger" : "text-button"}>
        {label}
        <span className="visually-hidden">: {who}</span>
      </button>
    </form>
  );
}

function NewLink({ link }: { link: NonNullable<Members["link"]> }) {
  const [title, hint] =
    link.kind === "invite"
      ? [
          `Invite link for a new ${link.role}${link.note ? `: ${link.note}` : ""}`,
          "Send this link yourself. It works once, for 7 days, and is shown only now.",
        ]
      : [
          `Password reset link for ${link.name}`,
          "Send this link yourself. It works once, for 3 days, and is shown only now.",
        ];
  return (
    <div className="panel new-link">
      <label htmlFor="new-link">{title}</label>
      <p className="hint" id="new-link-hint">
        {hint}
      </p>
      <input
        id="new-link"
        type="text"
        readOnly
        value={link.href}
        aria-describedby="new-link-hint"
        spellCheck={false}
      />
    </div>
  );
}

export function MembersPage({ members: m }: { members: Members }) {
  const active = m.members.filter((x) => x.active).length;
  return (
    <div className="reading members">
      <Crumbs root={{ href: REVIEW, label: "Review" }} />
      <h1>Members</h1>
      <p className="lede">
        {active} active {active === 1 ? "member" : "members"}. A verse is accepted when every active
        member approves the same version.
      </p>
      {m.error ? (
        <p className="error" role="alert">
          {m.error}
        </p>
      ) : null}
      {m.link ? <NewLink link={m.link} /> : null}

      <div className="table-scroll" role="region" aria-label="Council members" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Role</th>
              <th scope="col">Status</th>
              <th scope="col">Last active</th>
              <th scope="col" className="num">
                Waiting on them
              </th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {m.members.map((x) => {
              const at = `${MEMBERS}${x.id}`;
              return (
                <tr key={x.id} className={x.active ? undefined : "inactive"}>
                  <th scope="row" data-label="Name">
                    {x.name}
                  </th>
                  <td data-label="Role">{ROLE[x.role]}</td>
                  <td data-label="Status">{x.active ? "Active" : "Deactivated"}</td>
                  <td data-label="Last active">{x.lastSeen ? formatDate(x.lastSeen) : "Never"}</td>
                  <td className="num" data-label="Waiting">
                    {x.waiting === null
                      ? "Not counted"
                      : `${x.waiting} ${x.waiting === 1 ? "verse" : "verses"}`}
                  </td>
                  <td data-label="Actions">
                    <div className="acts">
                      {x.active ? (
                        <>
                          <Action
                            csrf={m.csrf}
                            action={`${at}/reset`}
                            label="Create reset link"
                            who={x.name}
                          />
                          <Action
                            csrf={m.csrf}
                            action={at}
                            change={x.role === "admin" ? "make-member" : "make-admin"}
                            label={x.role === "admin" ? "Make member" : "Make admin"}
                            who={x.name}
                            danger={x.role === "admin"}
                            confirm={
                              x.role === "admin"
                                ? `Remove admin privileges from ${x.name}?`
                                : undefined
                            }
                          />
                          <Action
                            csrf={m.csrf}
                            action={at}
                            change="deactivate"
                            label="Deactivate"
                            who={x.name}
                            danger
                            confirm={`Deactivate ${x.name}? Signs them out immediately and lowers the active member count. Any verse waiting only on ${x.name} will be permanently accepted — reactivating them later will not undo acceptances.`}
                          />
                        </>
                      ) : (
                        <Action
                          csrf={m.csrf}
                          action={at}
                          change="reactivate"
                          label="Reactivate"
                          who={x.name}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="members-more">
        <form
          method="post"
          action={`${MEMBERS}invite`}
          className="account-form panel"
          data-submit-guard=""
        >
          <h2>Invite someone</h2>
          <Csrf token={m.csrf} />
          <div className="field">
            <label htmlFor="note">Note for yourself</label>
            <p className="hint" id="note-hint">
              Who the link is for. Only admins see it.
            </p>
            <input id="note" name="note" type="text" maxLength={200} aria-describedby="note-hint" />
          </div>
          <fieldset className="field roles">
            <legend>Role</legend>
            <label>
              <input type="radio" name="role" value="member" defaultChecked /> Member
            </label>
            <label>
              <input type="radio" name="role" value="admin" /> Admin
            </label>
          </fieldset>
          <button type="submit" className="button primary">
            Create invite link
          </button>
        </form>

        <section aria-labelledby="pending">
          <h2 id="pending">Pending invites</h2>
          {m.invites.length === 0 ? (
            <p className="hint">None. An invite leaves this list once it is used or expires.</p>
          ) : (
            <ul className="pending">
              {m.invites.map((i) => (
                <li key={i.id}>
                  <span>
                    {i.note || "No note"}
                    <small>
                      {ROLE[i.role]} · expires {formatDate(i.expires)}
                      {i.invitedBy ? ` · from ${i.invitedBy}` : ""}
                    </small>
                  </span>
                  <Action
                    csrf={m.csrf}
                    action={`${MEMBERS}invites/${i.id}/revoke`}
                    label="Revoke"
                    who={i.note || "the invite with no note"}
                    danger
                    confirm={`Revoke the invite for ${i.note || "this unnamed invite"}? The link will stop working immediately and cannot be restored.`}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
