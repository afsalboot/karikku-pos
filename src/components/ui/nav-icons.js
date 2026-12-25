// Navigation icons drawn as in the design mockups (24px grid, round caps).
// Same props as lucide icons: size, strokeWidth, className, aria-*.
function makeIcon(d, displayName) {
  function Icon({ size = 20, strokeWidth = 1.8, ...rest }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...rest}
      >
        <path d={d} />
      </svg>
    );
  }
  Icon.displayName = displayName;
  return Icon;
}

export const DashboardIcon = makeIcon("M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z", "DashboardIcon");
export const SalesIcon = makeIcon("M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6", "SalesIcon");
export const OrdersIcon = makeIcon("M5 5h14v15H5zM5 9h14M9 3v4M15 3v4M9 14l2 2 4-4", "OrdersIcon");
export const ProductsIcon = makeIcon("M6 4h12l-1.5 16h-9zM6 9h12", "ProductsIcon");
export const CustomersIcon = makeIcon(
  "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2 .8 3 2.8 3 6",
  "CustomersIcon",
);
export const ExpensesIcon = makeIcon("M3 7h18v12H3zM3 7l3-3h12l3 3M16 13h2", "ExpensesIcon");
export const ReportsIcon = makeIcon("M4 20V10M10 20V4M16 20v-7M2 20h20", "ReportsIcon");
export const TablesIcon = makeIcon("M3 9h18M5 9l1-4h12l1 4M7 9v10M17 9v10M7 14h10", "TablesIcon");
export const ScreenIcon = makeIcon("M3 5h18v11H3zM8 20h8M12 16v4", "ScreenIcon");
export const HomeIcon = makeIcon("M4 11l8-7 8 7v9h-5v-6H9v6H4z", "HomeIcon");
export const MenuIcon = makeIcon("M4 7h16M4 12h16M4 17h16", "MenuIcon");
export const DayClosingIcon = makeIcon("M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", "DayClosingIcon");
export const SettingsIcon = makeIcon(
  "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4",
  "SettingsIcon",
);
export const AccountIcon = makeIcon("M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4.4 3.6-8 8-8s8 3.6 8 8", "AccountIcon");
export const LogOutIcon = makeIcon("M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10", "LogOutIcon");
export const PlusIcon = makeIcon("M12 5v14M5 12h14", "PlusIcon");
export const ShieldUserIcon = makeIcon(
  "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 16c.8-1.6 2.3-2.5 4-2.5s3.2.9 4 2.5",
  "ShieldUserIcon",
);
export const DrinkIcon = makeIcon("M6 8h12l-1.5 13h-9zM11 8l2-5h4M7 13h10", "DrinkIcon");
export const BellIcon = makeIcon("M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4", "BellIcon");
export const PrinterIcon = makeIcon("M7 9V4h10v5M7 17H4v-7h16v7h-3M7 14h10v6H7z", "PrinterIcon");
export const DownloadIcon = makeIcon("M12 4v11M7 10l5 5 5-5M5 20h14", "DownloadIcon");
