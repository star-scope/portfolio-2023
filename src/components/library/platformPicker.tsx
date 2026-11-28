import React, { useState } from 'react';
import styles from './library.module.css';
import { ALL_PLATFORMS, PLATFORM_GROUPS, ownablePlatformsFor } from '../../lib/libraryTypes';

interface PlatformPickerProps {
  selected: string[];
  onToggle: (platform: string) => void;
  // What the game shipped on and where it is sold, used to narrow the list.
  availablePlatforms?: string[];
  stores?: string[];
  label?: string;
}

// Shared by the library editor and the GOTY picker so the two cannot drift
// apart on which platforms a game is allowed to be filed under.
const PlatformPicker: React.FC<PlatformPickerProps> = ({
  selected,
  onToggle,
  availablePlatforms,
  stores,
  label = 'OWNED ON',
}) => {
  const [showAll, setShowAll] = useState(false);

  const ownable = ownablePlatformsFor(availablePlatforms, stores);
  const narrowed = ownable.length < ALL_PLATFORMS.length;
  // Anything already ticked stays visible even when it falls outside the
  // narrowed set, so a choice made earlier can still be seen and removed.
  const allowed = new Set(showAll ? ALL_PLATFORMS : [...ownable, ...selected]);

  const groups = PLATFORM_GROUPS.map((group) => ({
    ...group,
    platforms: group.platforms.filter((p) => allowed.has(p)),
  })).filter((group) => group.platforms.length > 0);

  return (
    <>
      <span className={styles.fieldLabel}>
        {label}
        {narrowed && (
          <button type="button" className={styles.fieldAction} onClick={() => setShowAll(!showAll)}>
            {showAll ? 'SHOW ONLY ITS PLATFORMS' : 'SHOW ALL PLATFORMS'}
          </button>
        )}
      </span>

      {groups.map((group) => (
        <div key={group.group} className={styles.platformGroup}>
          <div className={styles.platformGroupName}>{group.group.toUpperCase()}</div>
          <div className={styles.optionRow}>
            {group.platforms.map((p) => {
              const active = selected.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                  style={active ? { backgroundColor: '#00a9fb' } : undefined}
                  onClick={() => onToggle(p)}
                >
                  {p}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
};

export default PlatformPicker;
