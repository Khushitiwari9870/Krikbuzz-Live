import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatClock(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function eventSummary(event: string): string {
  switch (event) {
    case "DOT":
      return "Dot ball";
    case "SINGLE":
      return "Single";
    case "DOUBLE":
      return "Two runs";
    case "TRIPLE":
      return "Three runs";
    case "FOUR":
      return "Four";
    case "SIX":
      return "Six";
    case "WICKET":
      return "Wicket";
    case "WIDE":
      return "Wide";
    case "NO_BALL":
      return "No ball";
    case "BYE":
      return "Bye";
    case "LEG_BYE":
      return "Leg bye";
    default:
      return event;
  }
}
