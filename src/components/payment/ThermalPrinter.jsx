export default function ThermalPrinter() {
  return (
    <div
      className="thermal-printer-body relative z-[2] h-14 w-full rounded-xl bg-[#285c40] shadow-[inset_0_2px_2px_#ffffff20,inset_0_-3px_4px_#102a2630,0_4px_10px_#24473618]"
      aria-hidden="true"
    >
      <span className="thermal-printer-slot absolute inset-x-[13px] bottom-2.5 h-2 rounded bg-[#142f23] shadow-[inset_0_2px_3px_#0005,0_1px_1px_#ffffff25]" />
    </div>
  );
}
