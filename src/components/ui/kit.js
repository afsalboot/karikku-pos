// Shared Tailwind class recipes so every screen uses the same primitives.
// Radii: rounded-control 12px, rounded-card 16px, rounded-tile 18px,
// rounded-sheet 20px (tokens in globals.css). Touch targets stay 44px.
export const cx = (...parts) => parts.filter(Boolean).join(" ");

const btnBase =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control border font-semibold transition-[background-color,border-color,color,transform] duration-[120ms] active:scale-[.97] disabled:cursor-not-allowed disabled:active:scale-100";
export const btnSize = {
  sm: "min-h-11 px-3.5 py-2 text-[13px]",
  md: "min-h-11 px-4 py-2 text-[14px]",
  lg: "min-h-14 rounded-[14px] px-5 py-3 text-[16px] font-bold",
};
export const btnTone = {
  // Forest green: one primary action per screen.
  primary:
    "border-brand bg-brand text-on-brand hover:enabled:border-brand-strong hover:enabled:bg-brand-strong disabled:border-disabled disabled:bg-disabled disabled:text-white",
  // Amber is reserved for starting a sale.
  accent: "border-transparent bg-accent text-on-accent hover:enabled:brightness-95 disabled:bg-disabled",
  ink: "border-transparent bg-fg text-surface hover:enabled:opacity-85 disabled:opacity-45",
  secondary:
    "border-line bg-surface text-fg hover:enabled:border-line-strong hover:enabled:bg-surface-2 disabled:text-fg-4",
  danger:
    "border-transparent bg-danger text-white hover:enabled:brightness-95 disabled:bg-disabled dark:text-bg",
  // White with a red edge: a destructive action that sits beside others.
  dangerOutline:
    "border-danger/45 bg-surface text-danger-ink hover:enabled:border-danger hover:enabled:bg-danger-soft disabled:opacity-45",
  ghost: "border-transparent bg-transparent text-fg-2 hover:enabled:bg-surface-3 hover:enabled:text-fg disabled:opacity-45",
  soft: "border-transparent bg-brand-soft text-brand-ink hover:enabled:bg-brand-muted/60 disabled:opacity-45",
  // Red text button for Clear and Delete (DESIGN.md 7, text link).
  dangerText: "border-transparent bg-transparent px-2 text-danger-ink hover:enabled:bg-danger-soft disabled:opacity-45",
};
export const btn = (tone = "secondary", size = "md") =>
  cx(btnBase, btnSize[size], btnTone[tone]);

export const iconBtn =
  "inline-grid size-11 shrink-0 place-items-center rounded-control text-fg-2 transition-colors hover:enabled:bg-surface-3 hover:enabled:text-fg disabled:opacity-40";
// Row "more" button: a 36px bordered box inside a 44px tap area on tablet and
// desktop (TabProducts), plain dots in phone list rows.
export const moreBtn = cx(
  iconBtn,
  "md:-my-1 md:rounded-[14px] md:bg-surface md:bg-clip-content md:p-1 md:outline md:outline-1 md:-outline-offset-[5px] md:outline-line md:hover:enabled:bg-surface-2",
);
export const textBtn =
  "inline-flex min-h-11 items-center gap-1 self-start rounded-md text-[13px] font-semibold text-brand-fg underline-offset-4 hover:underline disabled:opacity-50";

// Inputs: 48px, 16px text so phones don't zoom (DESIGN.md 7). Focus is a 2px
// green edge (1px border + 1px inset) and a 4px soft ring; errors use aria-invalid.
export const control =
  "min-h-12 w-full min-w-0 rounded-control border border-line bg-surface px-3.5 py-2 text-[16px] text-fg placeholder:text-fg-4 transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus:border-brand focus:shadow-[inset_0_0_0_1px_var(--k-brand),var(--shadow-ring)] focus:outline-none disabled:bg-surface-2 disabled:text-fg-4 aria-invalid:border-danger aria-invalid:shadow-[inset_0_0_0_1px_var(--k-danger)]";
export const fieldError = "text-[13px] font-medium text-danger-ink animate-fade-in";
export const textarea = cx(control, "min-h-20 resize-y py-2.5");
export const label = "flex flex-col gap-1.5 text-[13px] font-semibold text-fg";
export const hint = "text-xs font-normal leading-relaxed text-fg-3";

// Sections are white cards with a hairline border on the sage page.
export const card = "min-w-0 rounded-card border border-line bg-surface";
export const cardPad = cx(card, "p-5 sm:p-6");
export const sectionTitle = "font-display text-[18px] font-semibold leading-6 text-fg";
// Overline group header ("RECENT SEARCHES", "ACCOUNT").
export const overline = "text-[12px] font-bold uppercase tracking-[0.06em] text-fg-2";
export const eyebrow = "text-[13px] font-medium text-fg-2";

// Page heading: Outfit 30px, a one-line purpose, actions on the right.
// H1: phone 24, tablet 26, desktop 30 (DESIGN.md 3).
export const pageTitle =
  "font-display text-[24px] font-semibold leading-tight tracking-[-0.01em] text-fg md:text-[26px] xl:text-[30px]";
export const pageLead = "mt-1 max-w-[65ch] text-[13px] text-fg-2 md:text-[14px]";

export const badgeTone = {
  neutral: "bg-surface-3 text-neutral-ink",
  brand: "bg-brand-soft text-brand-ink",
  success: "bg-brand-soft text-brand-ink",
  danger: "bg-danger-soft text-danger-ink",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
};
export const badge = (tone = "neutral") =>
  cx("inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold leading-none", badgeTone[tone]);
// Payment chips (DESIGN.md 2.2): differ in lightness as well as hue.
export const paymentTone = { UPI: "info", Cash: "warning", Card: "neutral", Split: "neutral", Other: "neutral" };

// Tables: tinted header row, soft row rules. Inside a padded card, pull the
// table to the card edges (-mx-5 sm:-mx-6) so the header tint runs full width.
export const table = "w-full border-separate border-spacing-0 whitespace-nowrap text-left";
export const th =
  "border-b border-line bg-surface-2 px-4 py-3 text-[12px] font-semibold text-fg-2";
export const td = "border-t border-line-soft px-4 py-3.5 align-middle text-[14px] text-fg [tr:first-child>&]:border-t-0";
export const tr = "hover:bg-surface-2";

export const menu =
  "absolute right-0 top-[calc(100%+6px)] z-40 w-52 rounded-control border border-line bg-surface p-1 shadow-pop animate-fade-in";
export const menuItem =
  "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[14px] text-fg hover:bg-surface-3 disabled:opacity-50";

export const alertTone = {
  danger: "border-danger/25 bg-danger-soft text-danger-ink",
  warning: "border-warning/25 bg-warning-soft text-warning",
  info: "border-info/25 bg-info-soft text-info",
  brand: "border-brand/25 bg-brand-soft text-brand-ink",
};
export const alert = (tone = "danger") =>
  cx("rounded-control border px-4 py-3 text-[13.5px]", alertTone[tone]);

export const skeleton = "sk";

// Recharts props shared by every chart.
export const chartAxis = {
  fontSize: 11,
  tickLine: false,
  axisLine: false,
  tick: { fill: "var(--k-chart-axis)" },
};
export const chartTooltip = {
  contentStyle: {
    background: "var(--k-surface)",
    border: "1px solid var(--k-line)",
    borderRadius: 12,
    color: "var(--k-fg)",
    boxShadow: "var(--shadow-pop)",
  },
  labelStyle: { color: "var(--k-fg)", fontWeight: 600 },
  itemStyle: { color: "var(--k-fg-2)" },
  cursor: { fill: "var(--k-surface-3)" },
};

export const modalBody = "flex flex-col gap-5 px-5 py-5 sm:px-6 sm:py-6";
// "modal-footer" is kept as a stable hook for the end-to-end tests.
export const modalFooter =
  "modal-footer sticky bottom-0 flex flex-wrap items-center justify-end gap-2.5 border-t border-line-soft bg-surface px-5 py-3.5 sm:px-6 [&>button]:min-h-12 [&>a]:min-h-12";

export const checkbox = "size-5.5 shrink-0 cursor-pointer accent-brand disabled:cursor-not-allowed";
export const switchInput =
  "relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-line-strong transition-colors before:absolute before:-inset-2 after:absolute after:left-[3px] after:top-[3px] after:size-5.5 after:rounded-full after:bg-white after:shadow-sm after:transition-[left] checked:bg-brand checked:after:left-[23px] disabled:cursor-not-allowed disabled:opacity-50";

// Segmented control: grey track, the chosen option lifts on a white thumb.
// Mark the chosen button with aria-pressed="true".
export const segmented = "inline-flex gap-0.5 rounded-control bg-track p-0.5";
export const segment =
  "min-h-11 rounded-[10px] px-3.5 text-[13px] font-semibold text-fg-2 transition-colors hover:text-fg aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-thumb";

// Page-level building blocks used by the list screens.
export const pageStack = "flex min-w-0 flex-col gap-4";
export const panel = "min-w-0";
export const toolbar = "flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-3";
export const searchWrap =
  "relative flex min-w-0 flex-1 items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3.5 [&>svg]:text-fg-2";
// Toolbar fields are 44px with 14px text from tablet up (TabSales).
export const toolbarControl = "md:min-h-11 md:text-[14px]";
export const searchInput = cx(control, "pl-10", toolbarControl);
// Headline figures: a row of white cards, four across on wide screens.
export const statGrid = "grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3";
export const statCard =
  "flex min-w-0 flex-col gap-1 rounded-card border border-line bg-surface px-3.5 py-3 md:px-4 md:py-3.5";
export const statLabel = "text-[12px] text-fg-2";
export const statValue = "figure text-[22px] leading-tight tabular-nums text-fg md:text-[24px]";
export const statNote = "text-[12px] text-fg-2";
export const tableScroll = "min-w-0 overflow-x-auto";
export const pagerBtn =
  "inline-grid h-11 min-w-11 place-items-center rounded-control border border-line bg-surface px-2.5 text-[13px] font-semibold text-fg-2 transition-colors hover:enabled:bg-surface-2 hover:enabled:text-fg aria-[current=page]:border-brand aria-[current=page]:bg-brand aria-[current=page]:text-on-brand disabled:opacity-40";
export const pagerBar =
  "flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-fg-2 sm:px-5";
export const emptyState = "flex flex-col items-center gap-2 px-6 py-14 text-center";
export const emptyTitle = "font-display text-lg font-semibold text-fg";
export const emptyText = "max-w-sm text-[13.5px] text-fg-2";
export const statusTone = { COMPLETED: "success", CANCELLED: "danger", REFUNDED: "warning" };
// Filter chips: white with a hairline; the chosen one is solid ink.
export const pill =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-[13px] font-semibold text-fg transition-colors hover:border-line-strong aria-pressed:border-fg aria-pressed:bg-fg aria-pressed:text-surface aria-expanded:border-fg";
// Floating action menus are portalled and positioned with inline top/left.
export const floatingMenu =
  "sales-action-menu fixed z-[100] flex w-[190px] flex-col rounded-control border border-line bg-surface p-1 shadow-pop animate-fade-in";
// A row with a title/description on the left and a switch on the right.
export const optionToggle =
  "flex cursor-pointer items-center justify-between gap-4 rounded-control border border-line px-4 py-3 transition-colors hover:bg-surface-2 [&>span]:flex [&>span]:flex-col [&>span]:gap-0.5 [&>span>strong]:text-[13px] [&>span>strong]:font-semibold [&>span>strong]:text-fg [&>span>small]:text-xs [&>span>small]:text-fg-3";
