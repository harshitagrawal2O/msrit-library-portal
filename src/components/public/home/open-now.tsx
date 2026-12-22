"use client";

import { useEffect, useState } from "react";
import type { Schedule } from "@/lib/hours";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const clock = (m: number) => {
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

/** "Open now, until 9:00 PM" or "Closed, opens at 8:00 AM", worked out in India time from the opening hours. */
export function OpenNow({ schedule, className }: { schedule: Schedule; className?: string }) {
  const [text, setText] = useState("Checking the hours");
  useEffect(() => {
    const compute = () => {
      const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
      const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
      const day = WEEKDAYS.indexOf(get("weekday"));
      const mins = (parseInt(get("hour"), 10) % 24) * 60 + parseInt(get("minute"), 10);
      const today = schedule[day];
      if (!today) return setText("Closed today");
      const [open, close] = today;
      setText(mins >= open && mins < close ? `Open now, until ${clock(close)}` : mins < open ? `Closed, opens at ${clock(open)}` : "Closed for today");
    };
    compute();
    const t = setInterval(compute, 60000);
    return () => clearInterval(t);
  }, [schedule]);
  return <span className={className}>{text}</span>;
}
