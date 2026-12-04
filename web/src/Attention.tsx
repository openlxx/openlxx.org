// Needs attention (#121): what waits on the signed-in member, in four
// groups, each item a link to its verse. Rendered by the server
// (src/council/attention.ts); the header links here with the count.
import type { ReactNode } from "react";
import type { Attention, AttentionItem } from "./page";
import { REVIEW } from "./page";
import { Crumbs } from "./Reading";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

type Of<K> = Extract<AttentionItem, { kind: K }>;

function Group<K extends AttentionItem["kind"]>({
  id,
  title,
  items,
  line,
}: {
  id: string;
  title: string;
  items: Of<K>[];
  line: (item: Of<K>) => { what: ReactNode; note: string };
}) {
  if (!items.length) return null;
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>
        {title} <span className="count">{items.length}</span>
      </h2>
      <ul className="attention-list">
        {items.map((item) => {
          const { what, note } = line(item);
          return (
            <li key={item.kind + item.href}>
              <a href={item.href}>
                {item.verse} · {what}
              </a>
              <span className="hint">{note}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function AttentionPage({ attention: { members, items } }: { attention: Attention }) {
  const of = <K extends AttentionItem["kind"]>(kind: K) =>
    items.filter((i): i is Of<K> => i.kind === kind);
  return (
    <div className="reading attention">
      <Crumbs root={{ href: REVIEW, label: "Review" }} />
      <h1>Needs attention</h1>
      {items.length === 0 ? (
        <div className="panel" role="status">
          <p>
            <b>Nothing needs you right now.</b>
          </p>
          <p className="hint">
            New replies in your threads, new versions of verses you approved, versions waiting for
            your approval and versions waiting for an alignment will show here.
          </p>
        </div>
      ) : (
        <>
          <Group
            id="align"
            title="Waiting for an alignment"
            items={of("align")}
            line={(a) => ({
              what: `align v${a.number}`,
              note: `Every word needs aligning before v${a.number} can be approved · v${a.number} by ${a.who}`,
            })}
          />
          <Group
            id="threads"
            title="New replies in your threads"
            items={of("thread")}
            line={(t) => ({
              what: t.quote ? (
                <q lang={t.layer === "greek" ? "grc" : undefined}>{t.quote}</q>
              ) : (
                "whole verse"
              ),
              note: `${t.who} replied · ${day(t.at)}`,
            })}
          />
          <Group
            id="superseded"
            title="Your approval is on an earlier version"
            items={of("superseded")}
            line={(s) => ({
              what: `you approved v${s.approved}`,
              note: `v${s.number} by ${s.who} · ${day(s.at)}`,
            })}
          />
          <Group
            id="waiting"
            title="Waiting for your approval"
            items={of("waiting")}
            line={(w) => ({
              what: `v${w.number}`,
              note: `${w.approvals} of ${members} approved${w.approvals === members - 1 ? " · you are the last one" : ""}`,
            })}
          />
        </>
      )}
    </div>
  );
}
