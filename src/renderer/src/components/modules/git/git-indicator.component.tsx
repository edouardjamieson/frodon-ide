import { cn } from 'cn';

/**
 * A count in a small square, as the header's git buttons carry them: commits
 * behind and ahead on pull and push, staged and changed files on the branch.
 *
 * In a file of its own because both the branch menu and the controls that
 * hold it draw one, and the controls already import the branch menu — the
 * square living in either of them would make the two import each other.
 *
 * Project-colored unless the caller says otherwise. **The number is exact.**
 * It used to stop at 9+, which read well and said nothing: ten commits to
 * push and two hundred are different situations, and the difference is the
 * reason to look at the header at all. So the square is a minimum rather
 * than a size — one digit keeps it square, more widen it into a pill — and
 * the digits are tabular, so a count ticking from 11 to 12 does not jiggle
 * the buttons beside it. The cost is a header that grows a few pixels on a
 * repository with a thousand untracked files, which is a repository worth
 * being told about.
 *
 * `title` says what is being counted, because three bare numbers side by
 * side do not.
 */
export default function Indicator({
  count,
  title,
  className,
}: {
  count: number;
  title?: string;
  className?: string;
}) {
  return (
    <div
      title={title}
      className={cn(
        'flex h-[14px] min-w-[14px] items-center justify-center rounded-sm border border-project bg-project/30 px-[2px] text-[11px] font-bold text-project tabular-nums',
        className
      )}
    >
      {count}
    </div>
  );
}

/** `1 file staged`, `3 files staged` — the hover text on a count. */
export function plural(count: number, noun: string, rest: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'} ${rest}`;
}
