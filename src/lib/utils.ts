import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// cn — merge Tailwind class names (used by Magic UI components).
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
