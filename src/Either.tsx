// Two wordings in one spot, only one shown: both sit in the same grid cell, so the spot keeps the taller one's size
// and nothing on the page moves when it switches (our QNX, or the web server's backup while our PC is off).
export function Either({ first, then, second }: { first: string; then: string; second: boolean }) {
  return (
    <span className="either">
      <span aria-hidden={second || undefined}>{first}</span>
      <span aria-hidden={!second || undefined}>{then}</span>
    </span>
  );
}
