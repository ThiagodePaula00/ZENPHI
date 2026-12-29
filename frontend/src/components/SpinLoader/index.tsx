type SpinLoaderProps = {
  className?: string;
};

export function SpinLoader({ className = "" }: SpinLoaderProps) {
  const classes = `flex h-full w-full items-center justify-center ${className}`.trim();

  return (
    <div className={classes}>
      <svg
        className="animate-svg-rotate h-10 w-10"
        viewBox="22 22 44 44"
        role="img"
        aria-label="Carregando"
      >
        <circle
          className="animate-svg-dash text-foreground"
          cx="44"
          cy="44"
          r="20.2"
          fill="none"
          strokeWidth="4.5"
          strokeDasharray="80, 200"
          strokeDashoffset="0"
          strokeLinecap="round"
          stroke="currentColor"
        />
      </svg>
      <style>{`
        @keyframes svgRotate {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @keyframes svgDash {
          0% {
            stroke-dasharray: 1, 200;
            stroke-dashoffset: 0;
          }
          50% {
            stroke-dasharray: 89, 200;
            stroke-dashoffset: -35;
          }
          100% {
            stroke-dasharray: 89, 200;
            stroke-dashoffset: -124;
          }
        }
        .animate-svg-rotate {
          animation: svgRotate 1.4s linear infinite;
        }
        .animate-svg-dash {
          animation: svgDash 1.4s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-svg-rotate,
          .animate-svg-dash {
            animation: none;
          }
        }
      `}</style>
    </div>
  );
}
