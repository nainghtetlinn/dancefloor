export { cn } from "cn";

export function formatTime(seconds: number) {
  if (Number.isNaN(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const secondsRemainder = Math.floor(seconds % 60);
  return `${minutes}:${secondsRemainder.toString().padStart(2, "0")}`;
}
