// Zigzag tear edge drawn as a clip path under the paper.
const tearEdge = "polygon(0 0, 100% 0, 100% 40%, 98% 100%, 96% 40%, 94% 100%, 92% 40%, 90% 100%, 88% 40%, 86% 100%, 84% 40%, 82% 100%, 80% 40%, 78% 100%, 76% 40%, 74% 100%, 72% 40%, 70% 100%, 68% 40%, 66% 100%, 64% 40%, 62% 100%, 60% 40%, 58% 100%, 56% 40%, 54% 100%, 52% 40%, 50% 100%, 48% 40%, 46% 100%, 44% 40%, 42% 100%, 40% 40%, 38% 100%, 36% 40%, 34% 100%, 32% 40%, 30% 100%, 28% 40%, 26% 100%, 24% 40%, 22% 100%, 20% 40%, 18% 100%, 16% 40%, 14% 100%, 12% 40%, 10% 100%, 8% 40%, 6% 100%, 4% 40%, 2% 100%, 0 40%)";

export default function AnimatedReceipt({ children }) {
  return (
    <div
      className="thermal-feed-window absolute inset-x-5 bottom-0 top-[46px] z-[3] overflow-hidden px-[3px] pb-2 [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand group-data-[state=completed]/printer:overflow-y-auto motion-reduce:overflow-y-auto [&::-webkit-scrollbar]:hidden"
      tabIndex={0}
      role="region"
      aria-label="Invoice details"
    >
      <div className="thermal-paper relative [transform:translateY(calc(-100%+7px))] bg-white shadow-[0_2px_5px_#24473615] will-change-transform group-data-[state=completed]/printer:!transform-none group-data-[state=completed]/printer:will-change-auto motion-reduce:!transform-none motion-reduce:will-change-auto [&_.receipt]:m-0 [&_.receipt]:mx-auto [&_.receipt]:max-w-full [&_.receipt]:rounded-none [&_.receipt]:border-0 [&_.receipt]:shadow-none">
        {children}
        <div className="thermal-paper-edge h-[5px] bg-white" style={{ clipPath: tearEdge }} aria-hidden="true" />
      </div>
    </div>
  );
}
