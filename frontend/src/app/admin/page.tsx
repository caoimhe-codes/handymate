/* © 2026 Lonrú Consulting Ltd. | Active Architecture™ Powered by Lonrú Studios™ */
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged, User } from "firebase/auth";
import { collection, getDocs, limit, orderBy, query, Timestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/config";
import { isOwner } from "@/lib/owner";

type UsageRow = {
    id: string;
    uid: string;
    email: string;
    day: string;
    calls: number;
    scans: number;
    summaries: number;
    lastActive: Date | null;
};

type AccountSummary = {
    uid: string;
    email: string;
    firstDay: string;
    lastDay: string;
    lastActive: Date | null;
    activeDays: number;
    calls: number;
    scans: number;
    summaries: number;
};

const MAX_ROWS = 1000;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function formatDay(day: string) {
    const d = new Date(`${day}T00:00:00Z`);
    return Number.isNaN(d.getTime())
        ? day
        : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function formatWhen(d: Date | null) {
    return d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
}

export default function OwnerUsagePage() {
    const [user, setUser] = useState<User | null>(null);
    const [authChecked, setAuthChecked] = useState(false);
    const [rows, setRows] = useState<UsageRow[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        return onAuthStateChanged(auth, (u) => {
            setUser(u);
            setAuthChecked(true);
        });
    }, []);

    const owner = isOwner(user?.email);

    useEffect(() => {
        if (!owner) return;
        let cancelled = false;
        (async () => {
            try {
                const snap = await getDocs(query(collection(db, "usage"), orderBy("day", "desc"), limit(MAX_ROWS)));
                if (cancelled) return;
                setRows(
                    snap.docs.map((d) => {
                        const data = d.data();
                        return {
                            id: d.id,
                            uid: String(data.uid || ""),
                            email: String(data.email || ""),
                            day: String(data.day || ""),
                            calls: num(data.calls),
                            scans: num(data.scans),
                            summaries: num(data.summaries),
                            lastActive: data.lastActive instanceof Timestamp ? data.lastActive.toDate() : null,
                        };
                    })
                );
                setError(null);
            } catch (e) {
                console.error("Could not load usage", e);
                if (!cancelled) setError("Could not load the usage log. Check your connection and try again.");
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [owner, reloadKey]);

    const accounts = useMemo<AccountSummary[]>(() => {
        const byUid = new Map<string, AccountSummary>();
        for (const r of rows || []) {
            const a = byUid.get(r.uid);
            if (!a) {
                byUid.set(r.uid, {
                    uid: r.uid, email: r.email, firstDay: r.day, lastDay: r.day, lastActive: r.lastActive,
                    activeDays: 1, calls: r.calls, scans: r.scans, summaries: r.summaries,
                });
                continue;
            }
            a.activeDays += 1;
            a.calls += r.calls;
            a.scans += r.scans;
            a.summaries += r.summaries;
            if (r.day < a.firstDay) a.firstDay = r.day;
            if (r.day > a.lastDay) a.lastDay = r.day;
            if (r.lastActive && (!a.lastActive || r.lastActive > a.lastActive)) a.lastActive = r.lastActive;
            if (!a.email && r.email) a.email = r.email;
        }
        return [...byUid.values()].sort((x, y) => (y.lastActive?.getTime() || 0) - (x.lastActive?.getTime() || 0));
    }, [rows]);

    const totals = useMemo(
        () => (rows || []).reduce(
            (t, r) => ({ calls: t.calls + r.calls, scans: t.scans + r.scans, summaries: t.summaries + r.summaries }),
            { calls: 0, scans: 0, summaries: 0 }
        ),
        [rows]
    );

    const shell = (children: React.ReactNode) => (
        <div className="min-h-screen bg-teal-950 text-teal-50 px-4 py-8 sm:px-8">
            <div className="max-w-5xl mx-auto">
                <div className="flex items-center justify-between gap-4 mb-8">
                    <h1 className="text-2xl font-black tracking-tight">
                        <span className="text-white">Handy</span><span className="text-teal-400">Mate</span>
                        <span className="text-teal-200/70 font-semibold text-lg ml-3">Usage</span>
                    </h1>
                    <Link href="/" className="text-sm font-semibold text-teal-300 hover:text-teal-200">Back to app</Link>
                </div>
                {children}
                <p className="mt-10 text-xs text-teal-200/50">
                    Lonrú Consulting Ltd. Owner view. © 2026 Lonrú Consulting Ltd. All Rights Reserved.
                </p>
            </div>
        </div>
    );

    if (!authChecked) {
        return shell(<p className="text-teal-200/70 text-sm">Loading...</p>);
    }
    if (!user) {
        return shell(<p className="text-teal-200/80 text-sm">Sign in on the main page first, then come back here.</p>);
    }
    if (!owner) {
        return shell(<p className="text-teal-200/80 text-sm">This page is only available to the HandyMate owner account.</p>);
    }

    const card = "bg-teal-900/40 border border-teal-800/50 rounded-2xl p-5";
    const th = "text-left text-xs uppercase tracking-wider text-teal-300/70 font-semibold px-3 py-2 whitespace-nowrap";
    const td = "px-3 py-2 text-sm whitespace-nowrap";

    return shell(
        <>
            {error && (
                <p role="alert" className="mb-6 text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl p-3">
                    {error}
                </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
                {[
                    { label: "Accounts with activity", value: accounts.length },
                    { label: "Live calls", value: totals.calls },
                    { label: "Tool scans", value: totals.scans },
                    { label: "Summaries", value: totals.summaries },
                ].map((s) => (
                    <div key={s.label} className={card}>
                        <div className="text-xs uppercase tracking-wider text-teal-300/70 font-semibold">{s.label}</div>
                        <div className="text-3xl font-black mt-1 tabular-nums">{rows ? s.value : "..."}</div>
                    </div>
                ))}
            </div>

            <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-bold">Accounts</h2>
                <button
                    onClick={() => setReloadKey((k) => k + 1)}
                    className="text-sm font-semibold text-teal-300 hover:text-teal-200"
                >
                    Refresh
                </button>
            </div>
            <div className={`${card} p-0 overflow-x-auto mb-8`}>
                <table className="w-full">
                    <thead>
                        <tr className="border-b border-teal-800/50">
                            <th className={th}>Account</th>
                            <th className={th}>First active</th>
                            <th className={th}>Last active</th>
                            <th className={`${th} text-right`}>Days</th>
                            <th className={`${th} text-right`}>Calls</th>
                            <th className={`${th} text-right`}>Scans</th>
                            <th className={`${th} text-right`}>Summaries</th>
                        </tr>
                    </thead>
                    <tbody>
                        {accounts.map((a) => (
                            <tr key={a.uid} className="border-b border-teal-800/30 last:border-0">
                                <td className={td}>
                                    {a.email || a.uid}
                                    {isOwner(a.email) && <span className="ml-2 text-xs text-teal-300/70">(you)</span>}
                                </td>
                                <td className={td}>{formatDay(a.firstDay)}</td>
                                <td className={td}>{formatWhen(a.lastActive) || formatDay(a.lastDay)}</td>
                                <td className={`${td} text-right tabular-nums`}>{a.activeDays}</td>
                                <td className={`${td} text-right tabular-nums`}>{a.calls}</td>
                                <td className={`${td} text-right tabular-nums`}>{a.scans}</td>
                                <td className={`${td} text-right tabular-nums`}>{a.summaries}</td>
                            </tr>
                        ))}
                        {rows && accounts.length === 0 && (
                            <tr><td className={td} colSpan={7}>No activity recorded yet.</td></tr>
                        )}
                    </tbody>
                </table>
            </div>

            <h2 className="text-lg font-bold mb-3">Daily log</h2>
            <div className={`${card} p-0 overflow-x-auto`}>
                <table className="w-full">
                    <thead>
                        <tr className="border-b border-teal-800/50">
                            <th className={th}>Day (UTC)</th>
                            <th className={th}>Account</th>
                            <th className={`${th} text-right`}>Calls</th>
                            <th className={`${th} text-right`}>Scans</th>
                            <th className={`${th} text-right`}>Summaries</th>
                        </tr>
                    </thead>
                    <tbody>
                        {(rows || []).map((r) => (
                            <tr key={r.id} className="border-b border-teal-800/30 last:border-0">
                                <td className={td}>{formatDay(r.day)}</td>
                                <td className={td}>{r.email || r.uid}</td>
                                <td className={`${td} text-right tabular-nums`}>{r.calls}</td>
                                <td className={`${td} text-right tabular-nums`}>{r.scans}</td>
                                <td className={`${td} text-right tabular-nums`}>{r.summaries}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <p className="mt-6 text-xs text-teal-200/60 leading-relaxed max-w-2xl">
                Counts started on 27 December 2026 and cover accounts that have made at least one call, scan or summary.
                Someone who signed in and did nothing else appears only in Firebase Authentication. Shows the most
                recent {MAX_ROWS} daily records.
            </p>
        </>
    );
}
