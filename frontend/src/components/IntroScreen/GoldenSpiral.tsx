import styles from "./intro-screen.module.css";

const spiralPath =
  "M 0 1000 A 1000 1000 0 0 1 1000 0 A 618 618 0 0 1 1618 618 A 382 382 0 0 1 1236 1000 A 236 236 0 0 1 1000 764 A 146 146 0 0 1 1146 618 A 90 90 0 0 1 1236 708 A 56 56 0 0 1 1180 764";

export default function GoldenSpiral() {
  return (
    <svg
      className={styles.spiral}
      viewBox="-20 -20 1658 1040"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <filter id="intro-purple-neon" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="9" result="blur1" />
          <feGaussianBlur stdDeviation="24" result="blur2" />
          <feMerge>
            <feMergeNode in="blur2" />
            <feMergeNode in="blur1" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <g className={styles.grid}>
        <rect x="0" y="0" width="1618" height="1000" />
        <line x1="1000" y1="0" x2="1000" y2="1000" />
        <line x1="1000" y1="618" x2="1618" y2="618" />
        <line x1="1236" y1="618" x2="1236" y2="1000" />
        <line x1="1000" y1="764" x2="1236" y2="764" />
        <line x1="1146" y1="618" x2="1146" y2="764" />
        <line x1="1146" y1="708" x2="1236" y2="708" />
      </g>

      <path className={styles.spiralBase} d={spiralPath} />
      <path
        className={styles.spiralGlow}
        d={spiralPath}
        pathLength="1"
      />
    </svg>
  );
}
