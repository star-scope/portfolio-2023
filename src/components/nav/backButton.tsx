import React, { FC } from "react";
import Link from "next/link";

import styles from "./header.module.css";

const BackButton: FC = () => (
  <Link id={styles.backButton} href="/" aria-label="Back">
    <img src="/images/arrow-left.svg" alt=""/>
    <span id={styles.backButtonText}>BACK</span>
  </Link>
);

// The back button on its own, in the spot the full header would put it.
export const BackButtonBar: FC = () => (
  <div id={styles.headerContainer} className={styles.backBar}>
    <header className={styles.header}>
      <BackButton />
    </header>
  </div>
);

export default BackButton;
