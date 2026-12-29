export default function ChatTypingDots() {
  return (
    <span className="d-inline-flex align-items-center py-1" aria-label="…">
      <span className="spinner-grow spinner-grow-sm text-secondary mr-1" style={{ width: 6, height: 6 }} />
      <span className="spinner-grow spinner-grow-sm text-secondary mr-1" style={{ width: 6, height: 6, animationDelay: "150ms" }} />
      <span className="spinner-grow spinner-grow-sm text-secondary" style={{ width: 6, height: 6, animationDelay: "300ms" }} />
    </span>
  );
}
