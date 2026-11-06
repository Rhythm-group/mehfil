/**
 * GitHub-Style Identicon & Profile Picture Engine for Mehfil
 *
 * 1. Generates authentic GitHub-style 5x5 symmetrical identicons from username/ID.
 * 2. Supports custom user profile picture uploads (Data URL or image URL).
 * 3. 100% offline-compatible, vector SVG, zero external runtime dependencies.
 */

export interface GitHubIdenticonData {
  grid: boolean[][]; // 5 rows x 5 columns
  color: string;     // Primary pattern color (HSL)
  bgColor: string;   // Soft neutral background
}

/**
 * Deterministic integer hash for any string
 */
export function getHashCode(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 33) ^ str.charCodeAt(i);
  }
  return Math.abs(hash >>> 0);
}

/**
 * Generates GitHub 5x5 symmetrical identicon grid & color
 */
export function generateGitHubIdenticon(seed: string): GitHubIdenticonData {
  const hash = getHashCode(seed || "MehfilUser");

  // Generate pleasant, vibrant HSL color like GitHub
  const hue = hash % 360;
  const sat = 65 + (hash % 20); // 65% - 85%
  const light = 42 + (hash % 16); // 42% - 58%
  const color = `hsl(${hue}, ${sat}%, ${light}%)`;
  const bgColor = `hsl(${hue}, 25%, 96%)`;

  const grid: boolean[][] = [];

  // Generate 5 rows with vertical symmetry (cols 0, 1, 2 determine 3, 4)
  for (let row = 0; row < 5; row++) {
    const rowBits: boolean[] = [];
    for (let col = 0; col < 3; col++) {
      const bitIndex = row * 3 + col;
      // Deterministic bit extraction
      const bit = getHashCode(`${seed}-bit-${bitIndex}`) % 2 === 0;
      rowBits.push(bit);
    }
    // Symmetrical reflection: col 3 = col 1, col 4 = col 0
    rowBits.push(rowBits[1]);
    rowBits.push(rowBits[0]);
    grid.push(rowBits);
  }

  // Ensure at least 6 cells are active so the identicon is never empty
  let activeCount = grid.flat().filter(Boolean).length;
  if (activeCount < 6) {
    grid[2][2] = true;
    grid[1][2] = true;
    grid[3][2] = true;
    grid[2][1] = true;
    grid[2][3] = true;
  }

  return { grid, color, bgColor };
}

/**
 * Checks if a string is an uploaded photo (Data URL or HTTP URL)
 */
export function isUploadedPhoto(avatar?: string | null): boolean {
  if (!avatar) return false;
  return (
    avatar.startsWith("data:image/") ||
    avatar.startsWith("http://") ||
    avatar.startsWith("https://") ||
    avatar.startsWith("/")
  );
}
