"use client";

import { CodeEntry } from "./CodeEntry";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GUEST_NAME_MAX, PHILOSOPHY_MAX, customOutfit, useGuestPlayer } from "../guestPlayer";
import { supabase } from "@/lib/supabase";
import { isLook, lookFromCharacter } from "../characters/look";
import { OutfitColours } from "./OutfitColours";
import styles from "./GuestPlayer.module.css";
import { APPLICATIONS_FREE } from "@/lib/apply";
import {
  PLAYABLE,
  hasGenders,
  genderOf,
  styleOf,
  withGender,
  type Gender,
} from "../characters/roster";
import { directorySessionVersion, useDirectory } from "../people/directory";
import { CITY_MARK, DISTRICTS, defaultDistrict, districtOfLocation, placeKind, placeLabel, placeName, type PlaceKind } from "../districts/registry";
import {
  ANSWER_MAX,
  STEP_TITLE,
  sendEmailCode,
  stepsFor,
  submitProfile,
  useOnboarding,
  validateKey,
  type Draft,
  type PrivateNote,
  type StepKey,
  spotIn,
} from "../onboarding";
import {
  CODE_ERRORS,
  CODE_PREFIX,
  GATE_MOCK,
  guestOnly,
  isMember,
  MOCK_CODES,
  useAccess,
  type Path,
} from "../access";
import { requestLook } from "../player/input";
import { useGame } from "../store";
import { isTouch } from "../device";
import { STATUS_MAX, SUGGESTIONS } from "../status";

/** Joining: the optional goal, typed or picked from the seven suggestions. Goes live with the profile. */
function GoalStep({ d, patch }: { d: Draft; patch: (p: Partial<Draft>) => void }) {
  return (
    <div className="cr-fields">
      <p className="cr-copy st-lede">It shows above your head in the city, so the right people walk over.</p>
      <Field
        label="YOUR GOAL"
        hint="optional"
        value={d.goalText}
        onChange={(goalText) => patch({ goalText })}
        placeholder="Looking for a co-founder, a job, early users…"
        max={STATUS_MAX}
      />
      <div className="st-sugs cr-goal-sugs">
        {SUGGESTIONS.map((s) => (
          <button
            key={s.text}
            className={`st-sug${d.goalText.trim() === s.text ? " st-sug--on" : ""}`}
            onClick={() => patch({ goalText: s.text })}
          >
            <span className="st-sug-e">{s.emoji}</span> {s.text}
          </button>
        ))}
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  value,
  onChange,
  placeholder,
  max,
  autoFocus,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  max: number;
  autoFocus?: boolean;
}) {
  return (
    <label className="cr-field">
      <span className="cr-label">
        {label} {hint && <em>{hint}</em>}
      </span>
      <input
        value={value}
        maxLength={max}
        placeholder={placeholder}
        autoFocus={autoFocus}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

/** A longer answer: cream slab like the other fields, body type so a paragraph stays readable. */
function Answer({
  label,
  value,
  onChange,
  placeholder,
  max,
  rows = 4,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  max: number;
  rows?: number;
}) {
  const left = max - value.length;
  return (
    <label className="cr-field">
      <span className="cr-label">
        {label} <em className={left < 40 ? "cr-count cr-count--low" : "cr-count"}>{left}</em>
      </span>
      <textarea
        className="cr-answer"
        value={value}
        maxLength={max}
        rows={rows}
        placeholder={placeholder}
        enterKeyHint="next"
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

/** The application's one question, WHY HERE? (CLAUDE.md 5E). The step title asks it; pay path only. */
function QuestionStep({ d, patch }: { d: Draft; patch: (p: Partial<Draft>) => void }) {
  return (
    <div className="cr-fields">
      <Answer
        label="YOUR ANSWER"
        value={d.appWhy}
        onChange={(appWhy) => patch({ appWhy })}
        placeholder="I’ve been designing in Singapore for six years and…"
        max={ANSWER_MAX}
      />
      <span className="cr-q-private">ONLY THE REVIEWERS SEE THIS · NEVER SHOWN IN THE CITY</span>
    </div>
  );
}

function LookStep({
  d,
  patch,
}: {
  d: Pick<Draft, "character" | "gender">;
  patch: (p: Partial<Pick<Draft, "character" | "gender">>) => void;
}) {
  const style = styleOf(d.character);
  const both = hasGenders(style);
  const setGender = (g: Gender) =>
    patch({ gender: g, character: withGender(d.character, g) });
  return (
    <>
      <div className="cr-gender">
        {(["m", "f"] as const).map((g) => (
          <button
            key={g}
            className={`chip slant${both && d.gender === g ? " chip--on" : ""}`}
            onClick={() => setGender(g)}
            disabled={!both}
            aria-pressed={both && d.gender === g}
          >
            <span className="unslant chip-name">
              {g === "m" ? "MALE" : "FEMALE"}
            </span>
          </button>
        ))}
        {!both && (
          <span className="cr-gender-note">
            This look is the same for everyone
          </span>
        )}
      </div>
      <div className="cr-chips">
        {PLAYABLE.map((c) => (
          <button
            key={c.id}
            className={`chip slant${c.id === style ? " chip--on" : ""}`}
            onClick={() => patch({ character: withGender(c.id, d.gender) })}
            aria-label={c.name}
            aria-pressed={c.id === style}
          >
            <span className="chip-swatch" style={{ background: c.accent }} />
            <span className="unslant chip-name">
              {c.name.replace("THE ", "")}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

function GoLiveStep({ d, note }: { d: Draft; note?: PrivateNote }) {
  const userId = useDirectory((s) => s.userId);
  const email = useDirectory((s) => s.email);
  const me = useDirectory((s) => s.me);
  const mail = useOnboarding((s) => s.mail);
  const saving = useOnboarding((s) => s.saving);
  const [addr, setAddr] = useState("");
  const enter = useGame((s) => s.endCreate);
  const showToast = useGame((s) => s.showToast);

  const goLive = async () => {
    const r = await submitProfile(undefined, note);
    if (!r.ok) return;
    enter();
    showToast(
      me?.status === "approved"
        ? "PROFILE UPDATED"
        : "YOU’RE VISIBLE · LIVE FOR EVERYONE ONCE APPROVED",
      "good",
    );
  };

  return (
    <div className="cr-live">
      <div className="cr-summary">
        <span className="cr-summary-k">NEIGHBOURHOOD</span>
        <span className="cr-summary-v">{placeLabel(d.location)}</span>
      </div>

      {userId ? (
        <>
          <p className="cr-copy">
            Signed in as <b>{email}</b>.{" "}
            {me?.status === "approved"
              ? "Your changes go live right away."
              : "You’ll see yourself straight away; everyone else sees you once your profile is approved."}
          </p>
          <button
            autoFocus
            className="btn-primary slant cr-golive"
            onClick={goLive}
            disabled={saving}
          >
            <span className="unslant">
              {saving ? "SAVING…" : me ? "SAVE CHANGES ▸" : "GO LIVE ▸"}
            </span>
          </button>
        </>
      ) : mail === "sent" ? (
        <CodeEntry email={addr} onResend={() => sendEmailCode(addr)} />
      ) : (
        <>
          <p className="cr-copy">
            Save your profile: we email you a sign-in code. No passwords.
          </p>
          <div className="cr-email">
            <input
              type="email"
              value={addr}
              placeholder="you@studio.com"
              autoFocus
              onChange={(e) => setAddr(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && sendEmailCode(addr)}
              aria-label="Email"
            />
            <button
              className="btn-primary slant"
              onClick={() => sendEmailCode(addr)}
              disabled={mail === "sending"}
            >
              <span className="unslant">
                {mail === "sending" ? "SENDING…" : "SEND MY CODE ▸"}
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** The application summary shared by the last step of both paths. */
function Summary({ d }: { d: Draft }) {
  return (
    <div className="cr-summary">
      <span className="cr-summary-k">NEIGHBOURHOOD</span>
      <span className="cr-summary-v">{placeLabel(d.location)}</span>
      {d.email && (
        <>
          <span className="cr-summary-k">EMAIL</span>
          <span className="cr-summary-v cr-summary-v--plain">{d.email}</span>
        </>
      )}
    </div>
  );
}

const OPTIONS: { path: Path; n: string; title: string; badge: string; blurb: string; open: boolean }[] = [
  { path: "invite", n: "01", title: "I HAVE AN INVITE CODE", badge: "INSTANT", blurb: "A member vouched for you. You go live as soon as you’re done — no review.", open: true },
  {
    path: "pay",
    n: "02",
    title: "APPLY TO JOIN",
    badge: APPLICATIONS_FREE ? "FREE · REVIEWED" : "REVIEWED",
    blurb: APPLICATIONS_FREE
      ? "Build your profile, tell us why you belong here, and a reviewer decides. Free for now."
      : "Build your profile, pay the application fee, and we review it. Not approved? Full refund.",
    open: true,
  },
];

/** Step 0 — the gate. Nothing to fill in until you know you can get in. */
function GateScreen({ sel, setSel }: { sel: number; setSel: (n: number) => void }) {
  const choose = useAccess((s) => s.choose);
  const signedIn = useDirectory((s) => !!s.userId);
  return (
    <>
      <h2 className="cr-title">HOW ARE YOU GETTING IN?</h2>
      <p className="cr-copy gate-lede">
        Anyone can walk the city. To be <b>seen</b>, a member vouches for you — or you apply.
      </p>
      <div className="gate-opts">
        {OPTIONS.map((o, i) => (
          <button
            key={o.path}
            className={`gate-opt slant${sel === i && o.open ? " gate-opt--on" : ""}${o.open ? "" : " gate-opt--off"}`}
            disabled={!o.open}
            onMouseEnter={() => o.open && setSel(i)}
            onFocus={() => o.open && setSel(i)}
            onClick={() => o.open && choose(o.path)}
          >
            <span className="unslant gate-opt-body">
              <span className="gate-opt-n">{o.n}</span>
              <span className="gate-opt-main">
                <span className="gate-opt-title">
                  {o.title} <span className={`gate-badge gate-badge--${o.open ? o.path : "soon"}`}>{o.badge}</span>
                </span>
                <span className="gate-opt-blurb">{o.blurb}</span>
              </span>
              <span className="gate-opt-go">▸</span>
            </span>
          </button>
        ))}
      </div>
      {!signedIn && (
        <p className="cr-copy gate-aside gate-signin">
          Already in the city, or already applied?{" "}
          <button className="gate-switch" onClick={() => useAccess.getState().setStage("signin")}>
            SIGN IN ▸
          </button>
        </p>
      )}
    </>
  );
}

const SIGNIN_ERRORS: Partial<Record<string, string>> = {
  bad: "That email doesn’t look right.",
  unknown: "No account with that email yet. Use an invite code or apply to join.",
  error: "Couldn’t send the code right now. Check your connection and try again.",
};

/** Returning members and applicants: email in, code out, code in. Never creates an account. */
function SigninScreen({ email, setEmail }: { email: string; setEmail: (e: string) => void }) {
  const state = useAccess((s) => s.signin);
  const choose = useAccess((s) => s.choose);
  const err = SIGNIN_ERRORS[state];
  return (
    <>
      <h2 className="cr-title">{state === "sent" ? "CHECK YOUR EMAIL" : "SIGN IN TO THE CITY"}</h2>
      {state !== "sent" && (
        <p className="cr-copy gate-lede">Already joined or applied? We’ll email you a sign-in code. Approved members appear on the map.</p>
      )}
      {state === "sent" ? (
        <CodeEntry email={email} onResend={() => useAccess.getState().signIn(email)} />
      ) : (
        <div className="cr-fields">
          <label className="cr-field">
            <span className="cr-label">EMAIL</span>
            <input
              type="email"
              inputMode="email"
              value={email}
              disabled={state === "sending"}
              placeholder="you@studio.com"
              autoComplete="email"
              spellCheck={false}
              onChange={(e) => {
                setEmail(e.target.value);
                if (state !== "idle" && state !== "sending") useAccess.setState({ signin: "idle" });
              }}
            />
          </label>
        </div>
      )}
      {err && <div className="cr-error gate-err" role="alert">{err}</div>}
      {GATE_MOCK && <p className="gate-preview">PREVIEW · nothing is sent</p>}
      <div className="cr-nav">
        {state === "sent" ? (
          <button className="pp-btn slant cr-next" onClick={() => useAccess.setState({ signin: "idle" })}>
            <span className="unslant">USE ANOTHER EMAIL</span>
          </button>
        ) : (
          <button
            className="btn-primary slant cr-next"
            disabled={state === "sending"}
            onClick={() => useAccess.getState().signIn(email)}
          >
            <span className="unslant">{state === "sending" ? "SENDING…" : "SEND MY CODE ▸"}</span>
          </button>
        )}
      </div>
      <p className="cr-copy gate-signin">
        <b>New here?</b> Join instantly with an invite or apply for review.
      </p>
      <div className={styles.joinOptions}>
        <button className="pp-btn slant cr-back" disabled={state === "sending"} onClick={() => choose("invite")}>
          <span className="unslant">USE INVITE CODE</span>
        </button>
        <button className="pp-btn slant cr-back" disabled={state === "sending"} onClick={() => choose("pay")}>
          <span className="unslant">APPLY TO JOIN</span>
        </button>
      </div>
    </>
  );
}

/** Invite path: enter + validate the code. */
function CodeScreen() {
  const code = useAccess((s) => s.code);
  const state = useAccess((s) => s.codeState);
  const inviter = useAccess((s) => s.inviter);
  const setCode = useAccess((s) => s.setCode);
  const check = useAccess((s) => s.checkCode);
  const choose = useAccess((s) => s.choose);
  const err = CODE_ERRORS[state];
  return (
    <>
      <h2 className="cr-title">ENTER YOUR CODE</h2>
      <p className="cr-copy gate-lede">Codes come from members. Each one works once.</p>
      <div className={`gate-code${state === "ok" ? " gate-code--ok" : err ? " gate-code--bad" : ""}`}>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onFocus={(e) => e.target.select()} // retyping a code replaces it
          onKeyDown={(e) => {
            if (e.key === "Backspace" && code === CODE_PREFIX) e.preventDefault();
          }}
          spellCheck={false}
          autoCapitalize="characters"
          autoComplete="off"
          aria-label="Invite code"
        />
        <button className="btn-primary slant gate-check" onClick={() => check()} disabled={state === "checking"}>
          <span className="unslant">{state === "checking" ? "CHECKING…" : "CHECK ▸"}</span>
        </button>
      </div>

      {state === "ok" && inviter && (
        <div className="cr-sent gate-ok">
          <b>✓ INVITED BY {inviter.name.toUpperCase()}</b>
          <p>{inviter.role} vouched for you. Finish your profile and you go live straight away.</p>
        </div>
      )}
      {err && (
        <div className="cr-error gate-err">
          {err}
          <button className="gate-switch" onClick={() => choose("pay")}>
            APPLY INSTEAD ▸
          </button>
        </div>
      )}
      {GATE_MOCK && (
        <p className="gate-preview">
          PREVIEW CODES · {Object.keys(MOCK_CODES).join(" · ")}
        </p>
      )}
    </>
  );
}

/** Pay path, last step: save the application, then the Dodo checkout (5E-B). */
function PayStep({ d }: { d: Draft }) {
  const signedIn = useDirectory((s) => !!s.userId);
  const fee = useAccess((s) => s.fee);
  const payError = useAccess((s) => s.payError);
  return (
    <div className="cr-live">
      <Summary d={d} />
      <div className="gate-pay slant">
        <span className="unslant gate-pay-body">
          <span className="gate-pay-k">APPLICATION FEE</span>
          <span className="gate-pay-v">{APPLICATIONS_FREE ? "FREE" : fee}</span>
          <span className="gate-pay-note">
            {APPLICATIONS_FREE
              ? "FREE FOR NOW · NOTHING TO PAY"
              : GATE_MOCK
                ? "PREVIEW · nothing is charged"
                : "ONE-TIME · FULL REFUND IF NOT APPROVED · SECURE CHECKOUT BY DODO PAYMENTS"}
          </span>
        </span>
      </div>
      {payError && <div className="cr-error">{payError}</div>}
      <ol className="gate-next">
        {!GATE_MOCK && !signedIn && !APPLICATIONS_FREE && (
          <li>
            <b>CONFIRM YOUR EMAIL</b> — we send {d.email || "you"} a code.{" "}
            Type it in and you go straight to payment.
          </li>
        )}
        {!APPLICATIONS_FREE && <li><b>PAY {fee}</b> on the secure checkout, then you’re back in the city.</li>}
        <li><b>WE REVIEW</b> your profile and your answer{APPLICATIONS_FREE ? " within 72 hours" : ""}. You stay a ghost meanwhile.</li>
        <li><b>APPROVED</b> — you go live in the city, with 2 invite codes of your own.</li>
        <li>{APPLICATIONS_FREE ? <><b>NOT APPROVED</b> — you can still walk the city, and a member can invite you in.</> : <><b>NOT APPROVED</b> — your fee is refunded automatically.</>}</li>
      </ol>
    </div>
  );
}

const ELSEWHERE: { kind: Exclude<PlaceKind, "district">; title: string; placeholder: string; label: string }[] = [
  { kind: "local", title: "OTHER IN SINGAPORE", placeholder: "Bishan, Katong, Punggol…", label: "WHICH AREA?" },
  { kind: "city", title: "OTHER CITY", placeholder: "Kuala Lumpur, Jakarta, Bangkok…", label: "WHICH CITY?" },
];

/** Where do you hang out: one of the five districts, or somewhere else (an empty field to type it). */
function HangoutStep({ d, patch }: { d: Draft; patch: (p: Partial<Draft>) => void }) {
  // the chip you picked, not what the text spells: typing "Kampong Glam" into OTHER keeps the field open
  const [kind, setKind] = useState<PlaceKind>(() => placeKind(d.location));
  const typed = placeName(d.location);
  const pickDistrict = (name: string) => {
    setKind("district");
    patch({ location: name, spot: spotIn(name, d.spot) });
  };
  const pickElsewhere = (k: Exclude<PlaceKind, "district">) => {
    if (k === kind) return;
    setKind(k);
    patch({ location: k === "city" ? CITY_MARK : "" });
  };
  const type = (v: string) => {
    const name = v.replace(/^@+/, "").slice(0, 39);
    patch({ location: kind === "city" ? CITY_MARK + name : name });
  };
  const other = ELSEWHERE.find((e) => e.kind === kind);
  const district = kind === "district" ? districtOfLocation(d.location) : null;
  return (
    <div className="cr-fields">
      <span className="cr-label">YOUR NEIGHBOURHOOD</span>
      <div className="cr-chips cr-chips--tight">
        {DISTRICTS.map((n) => (
          <button key={n.id} className={`chip slant${district?.id === n.id ? " chip--on" : ""}`} onClick={() => pickDistrict(n.name)}>
            <span className="unslant chip-name">{n.title}</span>
          </button>
        ))}
        {ELSEWHERE.map((e) => (
          <button key={e.kind} className={`chip slant${kind === e.kind ? " chip--on" : ""}`} onClick={() => pickElsewhere(e.kind)}>
            <span className="unslant chip-name">{e.title}</span>
          </button>
        ))}
      </div>
      {other && (
        <div style={{ marginTop: 14 }}>
          <Field key={other.kind} label={other.label} value={typed} onChange={type} placeholder={other.placeholder} max={39} autoFocus />
        </div>
      )}
      {district && !district.built && (
        <span className="cr-gender-note" style={{ margin: "8px 0 0" }}>
          {district.title} isn’t built yet. You’ll be visiting {defaultDistrict().name} until it is.
        </span>
      )}
      {other && (
        <span className="cr-gender-note" style={{ margin: "8px 0 0" }}>
          {kind === "city"
            ? `You’ll be visiting Singapore: you’ll hang out in ${defaultDistrict().name}.`
            : `Your area isn’t built yet. You’ll be visiting ${defaultDistrict().name} until it is.`}
        </span>
      )}
    </div>
  );
}

/** Invite path, last step. */
function InviteGoLive({ d }: { d: Draft }) {
  const inviter = useAccess((s) => s.inviter);
  const signedIn = useDirectory((s) => !!s.userId);
  return (
    <div className="cr-live">
      <Summary d={d} />
      <p className="cr-copy">
        <b>{inviter?.name ?? "A member"}</b> vouched for you, so there’s no review.{" "}
        {signedIn ? (
          <>Go live and everyone in the city can see you straight away.</>
        ) : (
          <>
            Log in and we’ll email <b>{d.email}</b> a code. Type it in and you’re on the map.
          </>
        )}
      </p>
    </div>
  );
}

const RESULT: Record<string, { tag: string; title: string; chip: string; tone: "open" | "wait" | "bad" }> = {
  inbox: { tag: "INVITED", title: "CHECK YOUR EMAIL", chip: "NO REVIEW NEEDED", tone: "open" },
  confirm: { tag: "APPLICATION", title: "CHECK YOUR INBOX", chip: "CONFIRM YOUR EMAIL", tone: "wait" },
  saved: { tag: "APPLICATION", title: "ONE STEP LEFT", chip: APPLICATIONS_FREE ? "NOT SENT YET" : "PAYMENT PENDING", tone: "wait" },
  review: { tag: "APPLICATION", title: "YOU’RE ON THE WAITLIST", chip: "UNDER REVIEW", tone: "wait" },
  rejected: { tag: "APPLICATION", title: "NOT THIS TIME", chip: APPLICATIONS_FREE ? "NOT APPROVED" : "FEE REFUNDED", tone: "bad" },
  approved: { tag: "APPLICATION", title: "YOU’RE IN", chip: "APPROVED", tone: "open" },
};

/** After the steps (or when reopening with an application in flight). */
function ResultScreen({ onDone }: { onDone: () => void }) {
  const result = useAccess((s) => s.result) ?? "review";
  const signedIn = useDirectory((s) => !!s.userId);
  const choose = useAccess((s) => s.choose);
  const email = useOnboarding((s) => s.draft.email);
  const fee = useAccess((s) => s.fee);
  const paying = useAccess((s) => s.paying);
  const payError = useAccess((s) => s.payError);
  const reason = useAccess((s) => s.reason);
  const resend = useAccess((s) => s.resend);
  const pay = useAccess((s) => s.pay);
  const r = RESULT[result];
  return (
    <>
      <span className={`gate-chip gate-chip--${r.tone}`}>
        <span className="np-dot" /> {r.chip}
      </span>
      <h2 className="cr-title">{r.title}</h2>
      {/* invite path: signing in redeems the code (Session.tsx) and you're live, so the panel closes */}
      {result === "inbox" && <CodeEntry email={email} onResend={() => sendEmailCode(email)} onVerified={onDone} />}
      {result === "confirm" && (
        <>
          <p className="cr-copy gate-lede">Confirm it’s you: your application is saved the moment you sign in.</p>
          <CodeEntry email={email} onResend={() => sendEmailCode(email)} />
        </>
      )}
      {result === "saved" && (
        <>
          <p className="cr-copy gate-lede">
            {APPLICATIONS_FREE ? (
              <>Your profile and answers are saved. Send them and they go to a reviewer.</>
            ) : (
              <>
                Your profile and answers are saved. Pay the <b>{fee}</b> application fee and they go to a reviewer.
                Not approved? You get it all back.
              </>
            )}
          </p>
          {payError && <div className="cr-error">{payError}</div>}
          <p className="cr-copy gate-aside">Got an invite code meanwhile? Use it and you’re in straight away.</p>
        </>
      )}
      {result === "review" && (
        <>
          <p className="cr-copy gate-lede">
            We review every application within 72 hours. Keep an eye on <b>{email || "your inbox"}</b> — that’s
            where the decision lands. Until then you’re still a ghost, so explore all you like.
          </p>
          {!signedIn && (
            <p className="cr-copy gate-aside">
              Sign in once with that email (SIGN IN in the pause menu) so we know it’s yours. We can’t accept an
              application until its email is confirmed.
            </p>
          )}
          {signedIn && resend && (
            <p className="cr-copy gate-aside">
              This application was sent before your email was confirmed, so we can’t accept it yet. Check your profile
              and answers and send it again.{" "}
              <button className="gate-switch" onClick={() => choose("pay")}>
                SEND IT AGAIN ▸
              </button>
            </p>
          )}
          <p className="cr-copy gate-aside">
            {APPLICATIONS_FREE ? "Got an invite code meanwhile? Use it and you’re in straight away." : "Got an invite code meanwhile? Use it and your fee is refunded."}
          </p>
        </>
      )}
      {result === "rejected" && (
        <>
          <p className="cr-copy gate-lede">
            {APPLICATIONS_FREE
              ? "Your application wasn’t approved this time. You can still walk the city."
              : "Your application wasn’t approved, and your fee has been refunded in full. You can still walk the city."}
          </p>
          <div className="gate-note">
            <span className="cr-summary-k">REVIEWER’S NOTE</span>
            <p>{reason ?? (GATE_MOCK ? "The reviewer’s reason appears here." : "No note was left.")}</p>
          </div>
          <p className="cr-copy gate-aside">A member can still invite you in.</p>
        </>
      )}
      {result === "approved" && (
        <>
          <p className="cr-copy gate-lede">
            Welcome to the city. Sign in with your email and your avatar goes live.
          </p>
          <p className="cr-copy gate-aside">You also get <b>2 invite codes</b> — share them with people you’d vouch for.</p>
        </>
      )}
      {GATE_MOCK && <p className="gate-preview">PREVIEW · nothing was sent or charged</p>}
      <div className="cr-nav">
        {result === "saved" || result === "review" || result === "rejected" ? (
          <button className="pp-btn slant cr-back" onClick={() => choose("invite")}>
            <span className="unslant">I HAVE A CODE</span>
          </button>
        ) : (
          <span />
        )}
        {result === "saved" ? (
          <button className="btn-primary slant cr-next" autoFocus onClick={() => pay()} disabled={paying}>
            <span className="unslant">{APPLICATIONS_FREE ? (paying ? "SENDING…" : "SEND FOR REVIEW ▸") : paying ? "OPENING CHECKOUT…" : `PAY ${fee} ▸`}</span>
          </button>
        ) : (
          <button className="btn-primary slant cr-next" autoFocus onClick={onDone}>
            <span className="unslant">BACK TO THE CITY ▸</span>
          </button>
        )}
      </div>
    </>
  );
}

/** "Become visible" — the gate, then character creation + profile, over the live street. */
export function Create() {
  const phase = useGame((s) => s.phase);
  if (!guestOnly) return <AccountCreate />;
  return phase === "create" ? <GuestCreate /> : null;
}

function GuestCreate() {
  const { draft, patch, save, cancel } = useGuestPlayer();
  const [identity, setIdentity] = useState(false);
  const [error, setError] = useState(false);
  const [gender, setGender] = useState<Gender>(() => genderOf(draft?.character ?? "") ?? "f");
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);

  if (!draft) return null;
  const { character, look } = draft;
  const outfit = look.kind === "tailored" ? look : customOutfit(character);
  const exit = () => {
    cancel();
    useGame.getState().endCreate();
    requestLook();
  };
  const finish = () => {
    const result = save();
    if (result === "invalid") return setError(true);
    exit();
    useGame.getState().showToast(result === "saved" ? "PLAYER SAVED ON THIS DEVICE" : "STORAGE UNAVAILABLE · SAVED FOR THIS TAB ONLY");
  };

  return (
    <dialog ref={dialog} className={`cr ${styles.creator}`} aria-labelledby="guest-heading"
      onCancel={(e) => { e.preventDefault(); exit(); }}>
      <div className="select-shade" />
      <div className="cr-panel" key={String(identity)}>
        <div className="cr-top">
          <span className="cr-tag slant"><span className="unslant">LOCAL PLAYER</span></span>
          <span className="cr-step">STEP {identity ? 2 : 1} / 2</span>
          <button className="pp-close cr-close" onClick={exit} aria-label="Close"><span className="keycap">ESC</span></button>
        </div>
        <h2 className="cr-title" id="guest-heading">{identity ? "WHO ARE YOU?" : STEP_TITLE.look}</h2>
        {identity ? (
          <div className="cr-fields">
            <Field label="DISPLAY NAME" value={draft.name} max={GUEST_NAME_MAX} autoFocus={!isTouch}
              placeholder="Your name or nickname" onChange={name => { setError(false); patch({ name }); }} />
            {error && <div className="cr-error" role="alert">Add a name with a letter, number or emoji.</div>}
            <Answer label="WHAT I BELIEVE · OPTIONAL" value={draft.philosophy} rows={3} max={PHILOSOPHY_MAX}
              placeholder="Good design should…" onChange={philosophy => patch({ philosophy })} />
            <p className="cr-copy">Your name appears in local chat. Your beliefs stay in this browser, visible to anyone using it.</p>
          </div>
        ) : (
          <>
            <LookStep d={{ character, gender }} patch={changes => {
              if (changes.gender) setGender(changes.gender);
              if (changes.character && (styleOf(changes.character) !== styleOf(character) || genderOf(changes.character) !== genderOf(character)))
                patch({ character: changes.character, look: lookFromCharacter(changes.character) });
            }} />
            {outfit && <OutfitColours outfit={outfit} onChange={next => patch({ look: next ?? lookFromCharacter(character) })} />}
          </>
        )}
        <div className="cr-nav">
          <button className="pp-btn slant cr-back" onClick={identity ? () => setIdentity(false) : exit}>
            <span className="unslant">{identity ? "◀ BACK" : "CANCEL"}</span>
          </button>
          <button className="btn-primary slant cr-next" onClick={identity ? finish : () => setIdentity(true)}>
            <span className="unslant">{identity ? "SAVE PLAYER" : "NEXT ▸"}</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}

function AccountCreate() {
  const phase = useGame((s) => s.phase);
  const exit = useGame((s) => s.endCreate);
  const { step, draft: d, error, setStep, patch } = useOnboarding();
  const stage = useAccess((s) => s.stage);
  const path = useAccess((s) => s.path);
  const codeState = useAccess((s) => s.codeState);
  const accessStatus = useAccess((s) => s.status);
  const editing = useAccess((s) => s.editing);
  // Edit on your profile saves the profile, even for an applicant with a pending one
  const member = isMember(useDirectory((s) => s.me), accessStatus) || editing;
  const signedIn = useDirectory((s) => !!s.userId);
  const panel = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState(0);
  const [signinEmail, setSigninEmail] = useState("");
  const saving = useOnboarding((s) => s.mail === "sending" || s.saving);
  const paying = useAccess((s) => s.paying);
  const busy = saving || paying;
  const fee = useAccess((s) => s.fee);

  const keys: StepKey[] = stepsFor(member ? null : path);
  const key = keys[Math.min(step, keys.length - 1)];
  const last = keys.length - 1;

  const next = () => {
    const err = validateKey(key, d);
    if (err) return useOnboarding.setState({ error: err });
    if (step === last && !member) return useAccess.getState().finish();
    setStep(Math.min(last, step + 1));
  };
  const back = () => {
    if (step > 0) return setStep(step - 1);
    if (member) return exit();
    useAccess.getState().setStage(path === "invite" ? "code" : "gate");
  };

  // opening "Become visible": members skip the gate; an application in flight shows its status
  useEffect(() => {
    if (phase !== "create") return;
    useAccess.getState().open(isMember(useDirectory.getState().me, useAccess.getState().status));
    setSel(0);
    setSigninEmail(useOnboarding.getState().draft.email);
    // the edit intent lasts while this panel is open
    return () => useAccess.setState({ editing: false });
  }, [phase]);

  // the emailed code signed this tab in while the panel waits on "check your email":
  // a member is done — back to the street, no profile steps; an applicant sees where their application stands
  const userId = useDirectory((s) => s.userId);
  // Kept out of the public profile, application snapshots and browser drafts.
  const [note, setNote] = useState<(PrivateNote & { initial: string }) | null>(null);
  useEffect(() => {
    setNote(null);
    if (!member || !userId || !supabase || phase !== "create") return;
    let active = true;
    const version = directorySessionVersion();
    void supabase.from("member_settings").select("philosophy").eq("user_id", userId).maybeSingle()
      .then(({ data, error }) => {
        if (!active || error || version !== directorySessionVersion()) return;
        const initial = data?.philosophy ?? "";
        setNote({ owner: userId, initial, value: initial });
      });
    return () => { active = false; };
  }, [phase, member, userId]);
  const privateNote = note && note.owner === userId ? note : null;
  const outfit = member && key === "look" ? (isLook(d.look) && d.look.kind === "tailored" ? d.look : customOutfit(d.character)) : null;
  const loaded = useDirectory((s) => s.loaded);
  const directoryError = useDirectory((s) => s.error);
  useEffect(() => {
    if (phase !== "create" || !userId || !loaded || directoryError || useAccess.getState().stage !== "signin") return;
    let active = true;
    const owner = directorySessionVersion();
    void useAccess.getState().loadApplication().then(() => {
      if (!active || owner !== directorySessionVersion() || useGame.getState().phase !== "create" || useAccess.getState().stage !== "signin") return;
      if (isMember(useDirectory.getState().me, useAccess.getState().status)) return exit();
      useAccess.getState().open(false);
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, userId, loaded, directoryError]);

  useEffect(() => {
    if (phase !== "create") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.isComposing) return;
      if (e.code === "Escape") return exit();
      if (e.code === "Enter" && t.closest("button, summary")) {
        if (e.repeat) e.preventDefault();
        return;
      }
      // answers: Shift+Enter is a new line, Enter alone moves on
      if (e.code === "Enter" && e.shiftKey && t.tagName === "TEXTAREA") return;
      const a = useAccess.getState();

      if (a.stage === "gate") {
        const to = (i: number) => {
          if (OPTIONS[i]?.open) panel.current?.querySelectorAll<HTMLButtonElement>(".gate-opt")[i]?.focus();
        };
        if (e.code === "ArrowDown" || e.code === "KeyS") to(1);
        if (e.code === "ArrowUp" || e.code === "KeyW") to(0);
        if (e.code === "Digit1" || e.code === "Digit2") to(e.code === "Digit1" ? 0 : 1);
        if (e.code === "Enter" && !e.repeat && OPTIONS[sel].open) {
          e.preventDefault();
          a.choose(OPTIONS[sel].path);
        }
        return;
      }
      if (a.stage === "code") {
        if (e.code === "Enter" && !e.repeat) {
          e.preventDefault();
          if (a.codeState === "ok") a.setStage("steps");
          else void a.checkCode();
        }
        return;
      }
      if (a.stage === "signin") {
        if (e.code === "Enter" && !e.repeat && a.signin !== "sent" && a.signin !== "sending") {
          e.preventDefault();
          void a.signIn(signinEmail);
        }
        return;
      }
      if (a.stage === "result") return;

      // Enter advances from a field. Focused buttons keep native keyboard activation.
      if (e.code === "Enter" && (step < last || !member)) {
        e.preventDefault();
        if (!e.repeat) document.querySelector<HTMLButtonElement>(".cr-next")?.click(); // same path as clicking: validation + sound
        return;
      }

      // Pick your look: ← → / A D / ↑ ↓ all move through the styles.
      if (key === "look" && t.tagName !== "INPUT") {
        const dir =
          e.code === "ArrowLeft" || e.code === "KeyA" || e.code === "ArrowUp"
            ? -1
            : e.code === "ArrowRight" || e.code === "KeyD" || e.code === "ArrowDown"
              ? 1
              : 0;
        if (!dir) return;
        e.preventDefault();
        const i = PLAYABLE.findIndex((c) => c.id === styleOf(d.character));
        patch({
          character: withGender(
            PLAYABLE[(i + dir + PLAYABLE.length) % PLAYABLE.length].id,
            d.gender,
          ),
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (!isTouch) panel.current?.querySelector<HTMLElement>("input, textarea")?.focus();
  }, [step, stage]);

  if (phase !== "create") return null;
  const setStage = useAccess.getState().setStage;
  const tag = member && stage !== "signin"
    ? "EDIT PROFILE"
    : stage === "signin"
      ? "SIGN IN"
      : stage === "gate"
        ? "BECOME VISIBLE"
        : path === "invite"
          ? "BECOME VISIBLE · INVITED"
          : path === "pay"
            ? "BECOME VISIBLE · APPLICATION"
            : "BECOME VISIBLE";
  // a member who just signed in stays on the sign-in screen until the panel closes (never the profile steps)
  const gated = (!member || stage === "signin") && stage !== "steps";

  return (
    <div className="cr">
      <div className="select-shade" />
      <div className={`cr-panel${gated ? " cr-panel--gate" : ""}`} ref={panel} key={gated ? stage : `${path}-${step}`}>
        <div className="cr-top">
          <span className="cr-tag slant">
            <span className="unslant">{tag}</span>
          </span>
          {!gated && (
            <>
              <span className="cr-step">
                STEP {step + 1} / {keys.length}
              </span>
              <span className="cr-pips">
                {keys.map((_, i) => (
                  <span key={i} className={i <= step ? "on" : ""} />
                ))}
              </span>
            </>
          )}
          {/* phones have no Esc: the ✕ closes the flow from any screen (the draft is kept) */}
          <button className="pp-close cr-close" onClick={exit} aria-label="Close">
            <span className="keycap">ESC</span>
          </button>
        </div>

        {gated && stage === "gate" && <GateScreen sel={sel} setSel={setSel} />}
        {gated && stage === "code" && <CodeScreen />}
        {gated && stage === "result" && <ResultScreen onDone={exit} />}
        {gated && stage === "signin" && <SigninScreen email={signinEmail} setEmail={setSigninEmail} />}

        {!gated && <h2 className="cr-title">{STEP_TITLE[key]}</h2>}

        {!gated && key === "email" && (
          <div className="cr-fields">
            <label className="cr-field">
              <span className="cr-label">EMAIL</span>
              <input
                type="email"
                inputMode="email"
                value={d.email}
                placeholder="you@studio.com"
                autoComplete="email"
                spellCheck={false}
                onChange={(e) => patch({ email: e.target.value })}
              />
            </label>
            {path === "pay" && (
              <label className="cr-field">
                <span className="cr-label">
                  WHATSAPP <em>OPTIONAL · ONLY REVIEWERS SEE IT</em>
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={d.whatsapp}
                  placeholder="+65 9123 4567"
                  autoComplete="tel"
                  maxLength={20}
                  onChange={(e) => patch({ whatsapp: e.target.value })}
                />
              </label>
            )}
            <p className="cr-copy">
              {path === "invite"
                ? "Your sign-in code goes here once you’re done. No passwords."
                : APPLICATIONS_FREE
                  ? "Once you’re done, we’ll send a code here to confirm it’s you. The review decision comes here too, within 72 hours."
                  : "Before you pay, we’ll send a code here to confirm it’s you. The review decision comes here too."}
            </p>
          </div>
        )}

        {!gated && key === "look" && <LookStep d={d} patch={patch} />}

        {!gated && outfit && <OutfitColours outfit={outfit} onChange={look => patch({ look })} />}
        {!gated && key === "who" && (
          <div className="cr-fields">
            <Field
              label="NAME"
              value={d.name}
              onChange={(name) => patch({ name })}
              placeholder="Tan Wei Ling"
              max={40}
            />
            <Field
              label="ROLE"
              value={d.role}
              onChange={(role) => patch({ role })}
              placeholder="Product Designer"
              max={60}
            />
            <Field
              label="COMPANY"
              hint="optional"
              value={d.company}
              onChange={(company) => patch({ company })}
              placeholder="Where you work"
              max={60}
            />
            {privateNote && <Answer label="WHAT I BELIEVE · PRIVATE · OPTIONAL" value={privateNote.value} rows={3}
              max={PHILOSOPHY_MAX} placeholder="Good design should…" onChange={value => setNote({ ...privateNote, value })} />}
          </div>
        )}

        {!gated && key === "goal" && <GoalStep d={d} patch={patch} />}

        {!gated && key === "building" && (
          <div className="cr-fields">
            <Field
              label="CURRENTLY BUILDING"
              hint="optional"
              value={d.building}
              onChange={(building) => patch({ building })}
              placeholder="A side project, a startup, a design system…"
              max={80}
            />
            <Field
              label="PREVIOUSLY"
              hint="optional"
              value={d.previously}
              onChange={(previously) => patch({ previously })}
              placeholder="Past teams or studios"
              max={80}
            />
            <Field
              label="SKILLS"
              hint="comma separated"
              value={d.skills}
              onChange={(skills) => patch({ skills })}
              placeholder="Figma, Motion, Design systems"
              max={120}
            />
            <button
              className={`cr-toggle${d.openToWork ? " cr-toggle--on" : ""}`}
              onClick={() => patch({ openToWork: !d.openToWork })}
            >
              <span className="cr-switch" />
              <span>
                <b>OPEN TO WORK</b>
                <em>Shows a green tag on your nameplate</em>
              </span>
            </button>
          </div>
        )}

        {!gated && key === "links" && (
          <div className="cr-fields">
            <Field
              label="PORTFOLIO"
              hint="optional"
              value={d.portfolio}
              onChange={(portfolio) => patch({ portfolio })}
              placeholder="yourname.design"
              max={200}
            />
            <Field
              label="LINKEDIN"
              hint="optional"
              value={d.linkedin}
              onChange={(linkedin) => patch({ linkedin })}
              placeholder="linkedin.com/in/you"
              max={200}
            />
            <Field
              label="X"
              hint="optional"
              value={d.x}
              onChange={(x) => patch({ x })}
              placeholder="@handle"
              max={60}
            />
          </div>
        )}

        {!gated && key === "hangout" && <HangoutStep d={d} patch={patch} />}

        {!gated && key === "golive" && (member ? <GoLiveStep d={d} note={privateNote && privateNote.initial !== privateNote.value ? privateNote : undefined} /> : <InviteGoLive d={d} />)}
        {!gated && key === "why" && <QuestionStep d={d} patch={patch} />}
        {!gated && key === "pay" && <PayStep d={d} />}

        {error && <div className="cr-error">{error}</div>}

        {stage === "gate" && gated && (
          <div className="cr-nav">
            <button className="pp-btn slant cr-back" onClick={exit}>
              <span className="unslant">NOT NOW · STAY A GHOST</span>
            </button>
            <span className="gate-keys">
              <span className="keycap">↑</span>
              <span className="keycap">↓</span> CHOOSE <span className="keycap keycap--wide">ENTER</span>
            </span>
          </div>
        )}

        {stage === "code" && gated && (
          <div className="cr-nav">
            <button className="pp-btn slant cr-back" onClick={() => setStage("gate")}>
              <span className="unslant">◀ BACK</span>
            </button>
            <button className="btn-primary slant cr-next" disabled={codeState !== "ok"} onClick={() => setStage("steps")}>
              <span className="unslant">CONTINUE ▸</span>
            </button>
          </div>
        )}

        {!gated && (
          <div className="cr-nav">
            <button className="pp-btn slant cr-back" onClick={back}>
              <span className="unslant">◀ BACK</span>
            </button>
            {(step < last || !member) && (
              <button className="btn-primary slant cr-next" onClick={next} disabled={step === last && busy}>
                <span className="unslant">
                  {step < last
                    ? "NEXT ▸"
                    : busy
                      ? "ONE MOMENT…"
                      : key === "pay"
                        ? `SUBMIT + PAY ${fee} ▸`
                        : path === "pay" && !member
                          ? "SEND FOR REVIEW ▸"
                          : signedIn
                            ? "GO LIVE ▸"
                            : "LOG IN ▸"}
                </span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
