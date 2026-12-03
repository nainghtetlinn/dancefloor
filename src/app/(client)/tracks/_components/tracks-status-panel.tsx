import { Button } from "@/components/ui/button";

interface TracksStatusPanelProps {
  eyebrow: string;
  title: string;
  description: string;
  icon?: React.ReactNode;
  eyebrowClassName?: string;
  borderClassName?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function TracksStatusPanel({
  eyebrow,
  title,
  description,
  icon,
  eyebrowClassName = "text-accent",
  borderClassName = "border-white/10",
  actionLabel,
  onAction,
}: TracksStatusPanelProps) {
  return (
    <div
      className={`mx-auto max-w-md rounded-none border ${borderClassName} bg-[#141633]/80 p-10 text-center backdrop-blur-md`}
    >
      {icon}
      <p
        className={`font-mono text-xs uppercase tracking-[0.2em] ${eyebrowClassName}`}
      >
        {eyebrow}
      </p>
      <h2 className="mt-2 font-bold text-foreground text-xl">{title}</h2>
      <p className="mt-2 text-muted-foreground text-sm">{description}</p>
      {actionLabel && onAction && (
        <Button
          type="button"
          variant="outline"
          onClick={onAction}
          className="mt-5 h-9 rounded-none border-white/20 bg-white/[0.04] px-5 font-mono text-xs uppercase tracking-wider hover:border-accent/60 hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-accent"
        >
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
