import { ReactNode, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { api, PlayerProfile, PoolPlayer } from "../api";
import { useHold } from "../touch";

/** Usage profiles for every pool player, fetched once per slate and shared
 *  by Pool and Builder. Keyed by player_id; players without a snapshot
 *  (rookies, DST) are absent. */
export function usePoolProfiles(slateId: string | undefined) {
  const q = useQuery({
    queryKey: ["pool-profiles", slateId],
    queryFn: () => api.get<{ players: Record<string, PlayerProfile> }>(`/api/slates/${slateId}/pool/profiles`),
    staleTime: 10 * 60_000,
    enabled: !!slateId,
  });
  return q.data?.players ?? {};
}

export type Fmt = "pct" | "yd" | "x2";
export type Row = [key: string, label: string, fmt: Fmt];

const RECEIVING: Row[] = [
  ["snap_share", "Snap share", "pct"],
  ["target_share", "Target share", "pct"],
  ["air_yards_share", "Air yards share", "pct"],
  ["wopr", "WOPR", "x2"],
  ["rec_adot", "aDOT", "yd"],
  ["deep_target_rate", "Deep target rate (20+)", "pct"],
  ["ez_target_share", "End-zone target share", "pct"],
  ["targets_per_dropback", "Targets per team dropback", "pct"],
  ["ypr", "Yards per catch", "yd"],
  ["yac_per_rec", "YAC per catch", "yd"],
];

export const ROWS: Record<string, Row[]> = {
  QB: [
    ["snap_share", "Snap share", "pct"],
    ["ypa", "Yards per attempt", "yd"],
    ["adot", "aDOT", "yd"],
    ["deep_rate", "Deep attempt rate (20+)", "pct"],
    ["sack_rate", "Sack rate", "pct"],
    ["int_rate", "INT rate", "pct"],
    ["rush_att_per_dropback", "Rushes per dropback", "pct"],
    ["designed_rush_rate", "Designed rush rate", "pct"],
    ["scramble_rate", "Scramble rate", "pct"],
    ["ypc", "Yards per carry", "yd"],
  ],
  RB: [
    ["snap_share", "Snap share", "pct"],
    ["carry_share", "RB carry share", "pct"],
    ["gl_carry_share", "Goal-line carry share (≤5)", "pct"],
    ["target_share", "Target share", "pct"],
    ["targets_per_dropback", "Targets per team dropback", "pct"],
    ["wopr", "WOPR", "x2"],
    ["ypc", "Yards per carry", "yd"],
    ["ypr", "Yards per catch", "yd"],
    ["yac_per_rec", "YAC per catch", "yd"],
  ],
  WR: RECEIVING,
  TE: RECEIVING,
};

export function fmt(v: number, f: Fmt): string {
  if (f === "pct") return `${(v * 100).toFixed(1)}%`;
  if (f === "x2") return v.toFixed(2);
  return v.toFixed(1);
}

/** Percentile within position as a 0-100 bar plus the number. */
export function PctBar({ pct, width = 64 }: { pct: number | null; width?: number }) {
  if (pct === null) return <span className="text-[var(--mute)]">—</span>;
  return (
    <span className="flex items-center gap-1.5">
      <span className="relative h-1.5 rounded bg-[var(--raised)] overflow-hidden" style={{ width }}>
        <span className="absolute inset-y-0 left-0 bg-[var(--dim)]" style={{ width: `${pct}%` }} />
      </span>
      <span className="w-6 text-right">{pct}</span>
    </span>
  );
}

function Card({ player, profile }: { player: PoolPlayer; profile?: PlayerProfile }) {
  const feats = profile?.features ?? null;
  const rows = (ROWS[player.position] ?? []).filter(([k]) => feats?.[k]);
  return (
    <div className="panel shadow-2xl shadow-black/60 w-[min(340px,calc(100vw-16px))] p-3 space-y-2 text-xs">
      <div>
        <div className="flex items-center gap-2">
          <span className="font-bold text-[13px] leading-tight truncate">{player.name}</span>
          {profile?.label && (
            <span className="ml-auto shrink-0 px-1.5 py-0.5 rounded text-mini uppercase tracking-wider border hairline text-[var(--dim)] whitespace-nowrap">
              {profile.label}
            </span>
          )}
        </div>
        <div className="text-[var(--dim)] num text-small">
          {player.position} · {player.team} v {player.opponent}
        </div>
        {profile?.features && profile.week > 1 && (
          <div className="text-[var(--dim)] num text-small">
            {profile.season} season · {profile.games} {profile.games === 1 ? "game" : "games"} thru wk{profile.week - 1}
          </div>
        )}
      </div>

      {!profile ? (
        <div className="text-[var(--dim)] text-small">
          No usage profile. Rookie or no recent NFL snaps; the sim uses a projection-based cold start.
        </div>
      ) : !feats ? (
        <div className="text-[var(--dim)] text-small">
          No season stats yet. On the Slates page, click Refresh player profiles.
        </div>
      ) : rows.length === 0 ? (
        <div className="text-[var(--dim)] text-small">
          No {profile.season} games before wk{profile.week}.
        </div>
      ) : (
        <>
          <table className="w-full">
            <thead>
              <tr className="text-micro uppercase tracking-wider text-[var(--dim)]">
                <th className="text-left font-normal pb-1"></th>
                <th className="text-right font-normal pb-1">Value</th>
                <th className="text-left font-normal pb-1 pl-3">Pctl vs {player.position}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([k, label, f]) => {
                const feat = feats[k];
                return (
                  <tr key={k} title={feat.n !== null ? `Sample: ${Math.round(feat.n).toLocaleString()}` : undefined}>
                    <td className="py-0.5 pr-2 text-[var(--dim)] font-[family-name:var(--font-ui)] text-small">{label}</td>
                    <td className="py-0.5 text-right">{fmt(feat.value, f)}</td>
                    <td className="py-0.5 pl-3">
                      <PctBar pct={feat.pct} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="text-mini text-[var(--mute)] leading-snug">
            {profile.season} season to date, unweighted. Percentile vs {player.position}s
            with {profile.min_games}+ {profile.min_games === 1 ? "game" : "games"} this season.
          </div>
        </>
      )}
    </div>
  );
}

/** Wrap a player's name. Hovering for 150 ms shows the usage card beside it.
 *  The card renders in a portal so scrolling tables cannot clip it, and it
 *  ignores the pointer so it never blocks the row underneath.
 *  Touch: hold the name, or tap it where the row has no tap of its own
 *  (`tapOpens`). The card then stays until the next tap. */
export function PlayerHover({ player, profile, children, className = "", tapOpens }: {
  player: PoolPlayer; profile?: PlayerProfile; children: ReactNode; className?: string; tapOpens?: boolean;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const timer = useRef<number>();
  const card = useRef<HTMLDivElement>(null);
  const self = useRef<HTMLSpanElement>(null);
  const [byTouch, setByTouch] = useState(false);
  const open = () => {
    if (!self.current) return false;
    setByTouch(true);
    setAnchor(self.current.getBoundingClientRect());
    return true;
  };
  const hold = useHold({ onHold: open, onTap: tapOpens ? open : undefined });

  useLayoutEffect(() => {
    if (!anchor || !card.current) { setPos(null); return; }
    const { width, height } = card.current.getBoundingClientRect();
    const gap = 8, margin = 8;
    let left = anchor.right + gap;
    if (left + width > window.innerWidth - margin) left = Math.max(margin, anchor.left - gap - width);
    let top = Math.min(Math.max(margin, anchor.top - 8), window.innerHeight - height - margin);
    if (byTouch) {
      // no room beside the name on a phone: go under it, or above it
      const under = anchor.bottom + gap, over = anchor.top - gap - height;
      left = Math.max(margin, Math.min(anchor.left, window.innerWidth - width - margin));
      top = under + height <= window.innerHeight - margin ? under : Math.max(margin, over);
    }
    setPos({ left, top });
  }, [anchor, byTouch]);

  // Pointer events, not mouse events: iOS fakes mouseenter on a tap, and a
  // card opening from it makes the tap's own click disappear.
  const enter = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse") return;
    const el = e.currentTarget;
    setByTouch(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAnchor(el.getBoundingClientRect()), 150);
  };
  const leave = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(timer.current); setAnchor(null);
  };

  if (player.position === "DST") return <span className={className}>{children}</span>;

  return (
    <>
      <span ref={self} className={`hold ${className}`} onPointerEnter={enter} onPointerLeave={leave} {...hold}>
        {children}
      </span>
      {anchor && createPortal(
        // events bubble through portals: keep taps on the card out of the row
        <div onClick={(e) => e.stopPropagation()}>
          {byTouch && <div className="fixed inset-0 z-50" onClick={() => setAnchor(null)} />}
          <div ref={card} className={`fixed z-50 ${byTouch ? "max-h-[calc(100dvh-16px)] overflow-auto" : "pointer-events-none"}`}
            style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}>
            <Card player={player} profile={profile} />
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
