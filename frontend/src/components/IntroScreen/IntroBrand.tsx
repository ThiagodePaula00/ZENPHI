import Image from "next/image";

import styles from "./intro-screen.module.css";

export default function IntroBrand() {
  return (
    <div className={styles.brand}>
      <Image
        className={styles.logo}
        src="/logo.svg"
        alt="ZENϕ"
        width={854}
        height={369}
        loading="eager"
      />
    </div>
  );
}
