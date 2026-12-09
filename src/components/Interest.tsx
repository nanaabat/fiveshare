"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const STORE = "fiveshare-marks";

function readMarks(): Record<string, { saved?: boolean; going?: boolean }> {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "{}") as Record<string, { saved?: boolean; going?: boolean }>;
  } catch {
    return {};
  }
}

export function Interest({
  eventId,
  saved,
  going,
  signedIn,
  next,
}: {
  eventId: number;
  saved?: boolean;
  going?: boolean;
  signedIn: boolean;
  next: string;
}) {
  const [prompt, setPrompt] = useState<null | "save" | "rsvp">(null);
  const localSite = process.env.NEXT_PUBLIC_STATIC === "1";
  const [marks, setMarks] = useState<{ saved?: boolean; going?: boolean }>({ saved, going });
  useEffect(() => {
    if (!localSite) return;
    setMarks(readMarks()[String(eventId)] ?? {});
  }, [eventId, localSite]);
  const login = `/login?next=${encodeURIComponent(next)}`;
  if (localSite) {
    const toggle = (field: "saved" | "going") => {
      const all = readMarks();
      const nextMarks = { ...all[String(eventId)], [field]: !all[String(eventId)]?.[field] };
      all[String(eventId)] = nextMarks;
      localStorage.setItem(STORE, JSON.stringify(all));
      setMarks(nextMarks);
    };
    return (
      <div className="interest">
        <button type="button" className="button ghost" onClick={() => toggle("saved")}>
          {marks.saved ? "Saved" : "Save"}
        </button>
        <button type="button" className="button primary" onClick={() => toggle("going")}>
          {marks.going ? "Going" : "RSVP"}
        </button>
        <p className="quiet">Saved on this browser. It does not register you with the school.</p>
      </div>
    );
  }
  const signup = `/signup?next=${encodeURIComponent(next)}`;

  if (!signedIn) {
    return (
      <div className="interest">
        <button type="button" className="button ghost" onClick={() => setPrompt("save")}>
          Save
        </button>
        <button type="button" className="button primary" onClick={() => setPrompt("rsvp")}>
          RSVP
        </button>
        {prompt ? (
          <div className="prompt" role="dialog" aria-modal="true" aria-labelledby="prompt-title">
            <p id="prompt-title">{prompt === "save" ? "Sign in to save this event." : "Sign in to RSVP."}</p>
            <p>An RSVP on Fiveshare is a reminder on your account. It does not register you with the school.</p>
            <div className="prompt-actions">
              <Link className="button primary" href={login}>
                Sign in
              </Link>
              <Link className="button ghost" href={signup}>
                Create an account
              </Link>
              <button type="button" className="button text" onClick={() => setPrompt(null)}>
                Not now
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  const button = (intent: string, label: string, primary = false) => (
    <form method="post" action={`/api/events/${eventId}/interest`}>
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="intent" value={intent} />
      <button className={primary ? "button primary" : "button ghost"} type="submit">
        {label}
      </button>
    </form>
  );

  return (
    <div className="interest">
      {button(saved ? "unsave" : "save", saved ? "Saved" : "Save")}
      {button(going ? "unrsvp" : "rsvp", going ? "Going" : "RSVP", true)}
    </div>
  );
}
