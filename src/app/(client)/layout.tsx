import { UiSoundEffects } from "./_components/ui-sound-effects";

export default function ClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <UiSoundEffects />
      {children}
    </>
  );
}
