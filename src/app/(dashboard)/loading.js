export default function Loading() {
  return (
    <div
      className="flex min-h-[50vh] items-center justify-center gap-3 text-fg-2"
      role="status"
    >
      <span className="size-5 animate-spin rounded-full border-2 border-line border-t-brand" />
      Loading workspace…
    </div>
  );
}
