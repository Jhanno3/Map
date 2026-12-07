export function ErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-[#5A2A2A] bg-[#2A1616] px-4 py-3 text-sm text-[#F3B6B6]"
    >
      {message}
    </div>
  );
}
