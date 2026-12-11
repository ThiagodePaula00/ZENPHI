type EmptyStateProps = {
  children: string;
};

export default function EmptyState({ children }: EmptyStateProps) {
  return (
    <p className="border-y border-border py-8 text-center text-sm text-foreground-muted">
      {children}
    </p>
  );
}
