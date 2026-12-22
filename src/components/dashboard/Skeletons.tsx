import { Card, Skeleton } from "../ui";

export function ProviderStatsSkeleton() {
  return (
    <Card>
      <Skeleton className="h-5 w-32" />
      <Skeleton className="mt-4 h-2 w-full" />
      <Skeleton className="mt-4 h-24 w-full" />
    </Card>
  );
}
